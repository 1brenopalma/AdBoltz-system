"use server";

import { revalidatePath } from "next/cache";
import { and, eq, max } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, itensAnalise, personas, produtos } from "@/db/schema";
import { NIVEIS_CONSCIENCIA } from "@/lib/conceitos";
import { importarItensDaAnalise, TIPOS_ITEM_ANALISE, type TipoItemAnalise } from "@/lib/itens-analise";
import { criarPersonaDoChat } from "@/lib/persona-chat";
import { TIPOS_MOTIVACAO, type TipoMotivacao } from "@/lib/apoio-persona";

// Ações do Painel do cliente (D76): produto em foco, criar e apagar personas, e editar, criar, arquivar e apagar
// dores, desejos, objeções e reclamações (tabela itens_analise). Sem custo. Editar persona, ativar, arquivar e
// reativar continuam em acoes-personas.ts.

const FORCAS = ["alta", "media", "baixa"];
const revalidar = () => revalidatePath("/clientes/[id]", "layout");

export async function definirProdutoFoco(clienteId: string, produtoId: string | null) {
  const db = await getDb();
  if (produtoId) {
    const [p] = await db.select({ id: produtos.id }).from(produtos).where(and(eq(produtos.id, produtoId), eq(produtos.clienteId, clienteId)));
    if (!p) throw new Error("Produto não encontrado na ficha deste cliente.");
  }
  await db.update(clientes).set({ produtoFocoId: produtoId }).where(eq(clientes.id, clienteId));
  revalidar();
}

// Persona nova pela tela: mesma regra da criada pelo chat. Sem evidência ligada, nasce com força baixa e hipótese;
// o Breno ajusta depois. Nasce "editada", para a análise seguinte não trocá-la sem ele ver (D68).
export async function criarPersona(clienteId: string, form: FormData) {
  const campo = (n: string) => String(form.get(n) ?? "").trim();
  const nome = campo("nome");
  const quem = campo("quem");
  if (!nome || !quem) throw new Error("Preencha o nome e quem é.");
  const consciencia = campo("consciencia") || NIVEIS_CONSCIENCIA[1];
  if (!(NIVEIS_CONSCIENCIA as readonly string[]).includes(consciencia)) throw new Error("Escolha o nível de consciência.");
  const tipo = campo("tipoMotivacao");
  if (tipo && !(tipo in TIPOS_MOTIVACAO)) throw new Error("Tipo de motivação desconhecido.");
  await criarPersonaDoChat(
    clienteId,
    {
      nome,
      quem,
      quer: campo("quer"),
      trava: campo("trava"),
      consciencia,
      motivacao: campo("motivacao") || null,
      tipoMotivacao: (tipo || null) as TipoMotivacao | null,
      gatilho: campo("gatilho") || null,
    },
    [],
    [],
    null,
  );
  revalidar();
}

// Apaga de verdade (D44). Os conceitos que a usaram guardam o nome e perdem só a ligação (persona_id fica nulo).
export async function excluirPersona(id: string) {
  const db = await getDb();
  const [p] = await db.select({ id: personas.id }).from(personas).where(eq(personas.id, id));
  if (!p) throw new Error("Persona não encontrada.");
  await db.delete(personas).where(eq(personas.id, id));
  revalidar();
}

async function doItem(id: string) {
  const db = await getDb();
  const [i] = await db.select().from(itensAnalise).where(eq(itensAnalise.id, id));
  if (!i) throw new Error("Item não encontrado.");
  return i;
}

function camposDoItem(form: FormData, tipo: string) {
  const campo = (n: string) => String(form.get(n) ?? "").trim();
  const titulo = campo("titulo");
  const forca = campo("forca");
  if (!titulo) throw new Error("Dê um título ao item.");
  if (!FORCAS.includes(forca)) throw new Error("Escolha a força.");
  return {
    titulo,
    explicacao: campo("explicacao"),
    forca,
    ...(tipo === "reclamacao" ? { comoResponder: campo("comoResponder") || null } : {}),
  };
}

export async function salvarItemAnalise(id: string, form: FormData) {
  const i = await doItem(id);
  const db = await getDb();
  await db
    .update(itensAnalise)
    .set({ ...camposDoItem(form, i.tipo), editado: true, atualizadoEm: new Date() })
    .where(eq(itensAnalise.id, id));
  revalidar();
}

// Item novo do Breno: entra no fim do tipo, sem evidência ligada, já "editado".
export async function criarItemAnalise(clienteId: string, tipo: TipoItemAnalise, form: FormData) {
  if (!(tipo in TIPOS_ITEM_ANALISE)) throw new Error("Tipo desconhecido.");
  const db = await getDb();
  const base = TIPOS_ITEM_ANALISE[tipo].base;
  const [ultimo] = await db
    .select({ ordem: max(itensAnalise.ordem) })
    .from(itensAnalise)
    .where(and(eq(itensAnalise.clienteId, clienteId), eq(itensAnalise.tipo, tipo)));
  await db.insert(itensAnalise).values({
    clienteId,
    analiseId: null,
    tipo,
    ordem: Math.max(base, ultimo?.ordem ?? base) + 1,
    ...camposDoItem(form, tipo),
    editado: true,
  });
  revalidar();
}

export async function arquivarItemAnalise(id: string) {
  const i = await doItem(id);
  if (i.arquivadoEm) throw new Error("Este item já está arquivado.");
  const db = await getDb();
  await db.update(itensAnalise).set({ arquivadoEm: new Date(), atualizadoEm: new Date() }).where(eq(itensAnalise.id, id));
  revalidar();
}

export async function reativarItemAnalise(id: string) {
  await doItem(id);
  const db = await getDb();
  await db.update(itensAnalise).set({ arquivadoEm: null, atualizadoEm: new Date() }).where(eq(itensAnalise.id, id));
  revalidar();
}

// Apaga de verdade (D44). Conceitos que partiram do item guardam o texto do motivo; só a contagem do Painel some.
export async function excluirItemAnalise(id: string) {
  await doItem(id);
  const db = await getDb();
  await db.delete(itensAnalise).where(eq(itensAnalise.id, id));
  revalidar();
}

// Troca os itens atuais pelos da análise mais recente; os atuais vão para os arquivados.
export async function substituirItensAnalise(clienteId: string) {
  await importarItensDaAnalise(clienteId);
  revalidar();
}
