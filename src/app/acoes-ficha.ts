"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, max } from "drizzle-orm";
import { getDb } from "@/db";
import { execucoes, itensFicha, produtos } from "@/db/schema";
import { confirmavelEmBloco, hojeLocal, ORIGENS_ITEM, SITUACOES_ITEM, tipoItemValido } from "@/lib/ficha-tipos";

// Ficha do produto (D69), parte 2: produtos e itens editados pelo Breno na aba Produto da pasta Cliente. Sem custo.

const revalidar = () => revalidatePath("/clientes/[id]", "layout");

const texto = (form: FormData, campo: string, limite = 2000) => String(form.get(campo) ?? "").trim().slice(0, limite);
const dataOuNulo = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

async function semExecucaoRodando(clienteId: string) {
  const db = await getDb();
  const rodando = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (rodando.length) throw new Error("Há uma execução rodando para este cliente. Espere terminar.");
}

export async function salvarProduto(clienteId: string, produtoId: string | null, form: FormData) {
  const nome = texto(form, "nome", 200);
  if (!nome) throw new Error("Dê um nome ao produto ou plano.");
  const descricao = texto(form, "descricao") || null;
  const db = await getDb();
  if (produtoId) {
    await db
      .update(produtos)
      .set({ nome, descricao, atualizadoEm: new Date() })
      .where(and(eq(produtos.id, produtoId), eq(produtos.clienteId, clienteId)));
  } else {
    const [ultimo] = await db.select({ ordem: max(produtos.ordem) }).from(produtos).where(eq(produtos.clienteId, clienteId));
    await db.insert(produtos).values({ clienteId, nome, descricao, ordem: (ultimo?.ordem ?? -1) + 1 });
  }
  revalidar();
}

export async function definirProdutoAtivo(produtoId: string, ativo: boolean) {
  const db = await getDb();
  await db.update(produtos).set({ ativo, atualizadoEm: new Date() }).where(eq(produtos.id, produtoId));
  revalidar();
}

// Apaga o produto e os itens dele; os conceitos que apontavam para ele ficam sem produto.
export async function excluirProduto(produtoId: string) {
  const db = await getDb();
  const [p] = await db.select({ clienteId: produtos.clienteId }).from(produtos).where(eq(produtos.id, produtoId));
  if (!p) return;
  await semExecucaoRodando(p.clienteId);
  await db.delete(produtos).where(eq(produtos.id, produtoId));
  revalidar();
}

export async function salvarItem(clienteId: string, itemId: string | null, form: FormData) {
  const tipo = texto(form, "tipo", 40);
  if (!tipoItemValido(tipo)) throw new Error("Escolha o tipo do item.");
  const conteudo = texto(form, "texto");
  if (!conteudo) throw new Error("Escreva o item.");
  const situacao = texto(form, "situacao", 20);
  if (!(situacao in SITUACOES_ITEM)) throw new Error("Situação inválida.");
  const produtoId = texto(form, "produtoId", 60) || null;
  const db = await getDb();
  if (produtoId) {
    const [p] = await db.select({ id: produtos.id }).from(produtos).where(and(eq(produtos.id, produtoId), eq(produtos.clienteId, clienteId)));
    if (!p) throw new Error("Produto não encontrado.");
  }
  const campos = {
    produtoId,
    tipo,
    texto: conteudo,
    prova: texto(form, "prova") || null,
    situacao,
    vistoEm: dataOuNulo(texto(form, "vistoEm", 10)),
    validoAte: dataOuNulo(texto(form, "validoAte", 10)),
    pergunta: texto(form, "pergunta") || null,
    url: texto(form, "url", 500) || null,
    atualizadoEm: new Date(),
  };
  if (itemId) {
    const [antes] = await db.select({ situacao: itensFicha.situacao }).from(itensFicha).where(and(eq(itensFicha.id, itemId), eq(itensFicha.clienteId, clienteId)));
    if (!antes) throw new Error("Item não encontrado.");
    await db
      .update(itensFicha)
      .set({ ...campos, ...(situacao !== antes.situacao ? { confirmadoEm: situacao === "confirmado" ? new Date() : null } : {}) })
      .where(eq(itensFicha.id, itemId));
  } else {
    const origem = texto(form, "origem", 20);
    const [ultimo] = await db.select({ ordem: max(itensFicha.ordem) }).from(itensFicha).where(eq(itensFicha.clienteId, clienteId));
    await db.insert(itensFicha).values({
      clienteId,
      ...campos,
      origem: origem === "cliente" ? "cliente" : origem in ORIGENS_ITEM && origem !== "pagina" ? origem : "breno",
      confirmadoEm: situacao === "confirmado" ? new Date() : null,
      ordem: (ultimo?.ordem ?? -1) + 1,
    });
  }
  revalidar();
}

export async function definirSituacaoItem(itemId: string, situacao: "confirmado" | "a_confirmar") {
  const db = await getDb();
  await db
    .update(itensFicha)
    .set({ situacao, confirmadoEm: situacao === "confirmado" ? new Date() : null, atualizadoEm: new Date() })
    .where(eq(itensFicha.id, itemId));
  revalidar();
}

export async function excluirItem(itemId: string) {
  const db = await getDb();
  await db.delete(itensFicha).where(eq(itensFicha.id, itemId));
  revalidar();
}

// "Confirmar os itens do site lidos hoje": em bloco, só o que veio direto de página lida hoje, com o trecho conferido.
// Ofertas ficam de fora: cada uma é conferida à mão, por causa da validade.
export async function confirmarItensDoSiteDeHoje(clienteId: string) {
  const db = await getDb();
  const todos = await db.select().from(itensFicha).where(eq(itensFicha.clienteId, clienteId));
  const hoje = hojeLocal();
  const ids = todos
    .filter((i) => confirmavelEmBloco({ ...i, lidoEm: i.lidoEm?.toISOString() ?? null }, hoje))
    .map((i) => i.id);
  if (ids.length === 0) return;
  await db
    .update(itensFicha)
    .set({ situacao: "confirmado", confirmadoEm: new Date(), atualizadoEm: new Date() })
    .where(inArray(itensFicha.id, ids));
  revalidar();
}
