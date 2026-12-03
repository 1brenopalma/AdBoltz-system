"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, max } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, execucoes, itensFicha, produtos } from "@/db/schema";
import { executarRascunhoFicha, prepararRascunho } from "@/lib/rascunho-ficha";
import { RASCUNHO_FICHA, type PreviaRascunho } from "@/lib/rascunho-custo";
import { confirmavelEmBloco, hojeLocal, SITUACOES_ITEM, tipoItemValido } from "@/lib/ficha-tipos";
import { novaExecucao } from "@/lib/execucao-util";

// Ficha do produto (D69), parte 2: produtos e itens editados pelo Breno na aba Produto da página do cliente (D76). Sem custo.

const revalidar = () => revalidatePath("/clientes/[id]", "layout");

const texto = (form: FormData, campo: string, limite = 2000) => String(form.get(campo) ?? "").trim().slice(0, limite);
const dataOuNulo = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const ORIGENS_MANUAIS: string[] = ["breno", "cliente"];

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
  // Origem escolhida na tela: "você" ou "o cliente disse". Página lida e evidência só vêm do sistema, nunca à mão.
  const origemEscolhida = texto(form, "origem", 20);
  if (itemId) {
    const [antes] = await db.select().from(itensFicha).where(and(eq(itensFicha.id, itemId), eq(itensFicha.clienteId, clienteId)));
    if (!antes) throw new Error("Item não encontrado.");
    const origem = ORIGENS_MANUAIS.includes(origemEscolhida) ? origemEscolhida : antes.origem;
    // Item de página com texto ou URL mudados: o trecho conferido não garante mais o item; sai do confirmar em bloco.
    const perdeuConferencia = antes.origem === "pagina" && (campos.texto !== antes.texto || campos.url !== antes.url);
    await db
      .update(itensFicha)
      .set({
        ...campos,
        origem,
        ...(perdeuConferencia || origem !== "pagina" ? { verificado: false } : {}),
        ...(situacao !== antes.situacao ? { confirmadoEm: situacao === "confirmado" ? new Date() : null } : {}),
      })
      .where(eq(itensFicha.id, itemId));
  } else {
    const [ultimo] = await db.select({ ordem: max(itensFicha.ordem) }).from(itensFicha).where(eq(itensFicha.clienteId, clienteId));
    await db.insert(itensFicha).values({
      clienteId,
      ...campos,
      origem: ORIGENS_MANUAIS.includes(origemEscolhida) ? origemEscolhida : "breno",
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
// Preço, oferta e item com pergunta aberta ficam de fora (confirmavelEmBloco). Confirma só os ids que a tela mostrou
// ao Breno, lado a lado com o trecho, e que ainda passam na regra.
export async function confirmarItensDoSiteDeHoje(clienteId: string, ids: string[]) {
  const db = await getDb();
  const todos = await db.select().from(itensFicha).where(eq(itensFicha.clienteId, clienteId));
  const hoje = hojeLocal();
  const validos = todos
    .filter((i) => ids.includes(i.id) && confirmavelEmBloco({ ...i, lidoEm: i.lidoEm?.toISOString() ?? null }, hoje))
    .map((i) => i.id);
  if (validos.length === 0) return;
  await db
    .update(itensFicha)
    .set({ situacao: "confirmado", confirmadoEm: new Date(), atualizadoEm: new Date() })
    .where(inArray(itensFicha.id, validos));
  revalidar();
}

// Rascunho da ficha pelo Claude (D69, parte 3). Preparar é grátis: lê o site só pela leitura direta e mostra as
// páginas e o custo. Rodar é pago, com teto de RASCUNHO_FICHA.tetoUsd.
export async function prepararRascunhoFicha(clienteId: string): Promise<PreviaRascunho> {
  return prepararRascunho(clienteId);
}

export async function iniciarRascunhoFicha(clienteId: string, urls: string[], observacao = "") {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  await semExecucaoRodando(clienteId);
  const db = await getDb();
  const [cliente] = await db.select({ site: clientes.site }).from(clientes).where(eq(clientes.id, clienteId));
  if (!cliente?.site) throw new Error("Preencha o site do cliente (página do cliente, aba Dados).");
  // Só páginas do próprio site do cliente.
  const dominio = new URL(/^https?:\/\//i.test(cliente.site) ? cliente.site : `https://${cliente.site}`).hostname.replace(/^www\./, "");
  const validas = [...new Set(urls)]
    .filter((u) => {
      try {
        return new URL(u).hostname.replace(/^www\./, "") === dominio;
      } catch {
        return false;
      }
    })
    .slice(0, RASCUNHO_FICHA.maxPaginas + 1);
  if (validas.length === 0) throw new Error("Nenhuma página do site do cliente para ler.");
  const [execucao] = await novaExecucao(db, {
      clienteId,
      tipo: "rascunho_ficha",
      status: "rodando",
      modelo: RASCUNHO_FICHA.modelo,
      parametros: { urls: validas, tetoUsd: RASCUNHO_FICHA.tetoUsd, observacao: observacao.trim().slice(0, 1000) },
    });
  after(() => executarRascunhoFicha(execucao.id));
  revalidar();
}
