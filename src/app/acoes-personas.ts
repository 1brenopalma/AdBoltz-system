"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq, isNull, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { execucoes, personas } from "@/db/schema";
import { custoMaximoRefazer, executarRefazerPersonas, montarEntradaRefazer, REFAZER } from "@/lib/refazer-personas";
import { NIVEIS_CONSCIENCIA } from "@/lib/conceitos";
import { SINAIS_COMPRA, TIPOS_MOTIVACAO } from "@/lib/apoio-persona";
import { importarPersonasDaAnalise } from "@/lib/personas";
import { novaExecucao } from "@/lib/execucao-util";

// Personas editáveis (D68, P2): editar, renomear, desativar, reativar uma arquivada e trocar pelas da análise nova.

const FORCAS = ["alta", "media", "baixa"];

async function daPersona(id: string) {
  const db = await getDb();
  const [p] = await db.select().from(personas).where(eq(personas.id, id));
  if (!p) throw new Error("Persona não encontrada.");
  return p;
}

// Duas personas atuais com o mesmo nome confundiriam a ligação com os conceitos (que também guardam o nome).
async function nomeLivre(clienteId: string, nome: string, exceto: string) {
  const db = await getDb();
  const atuais = await db
    .select({ nome: personas.nome })
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), isNull(personas.arquivadaEm), ne(personas.id, exceto)));
  if (atuais.some((p) => p.nome.trim().toLowerCase() === nome.trim().toLowerCase())) throw new Error("Já existe outra persona com esse nome.");
}

export async function salvarPersona(id: string, form: FormData) {
  const campo = (n: string) => String(form.get(n) ?? "").trim();
  const dados = { nome: campo("nome"), quem: campo("quem"), quer: campo("quer"), trava: campo("trava"), forca: campo("forca"), consciencia: campo("consciencia") };
  if (!dados.nome || !dados.quem || !dados.quer || !dados.trava) throw new Error("Preencha nome, quem é, o que quer e o que trava.");
  if (!FORCAS.includes(dados.forca)) throw new Error("Escolha a força.");
  if (!(NIVEIS_CONSCIENCIA as readonly string[]).includes(dados.consciencia)) throw new Error("Escolha o nível de consciência.");
  // Campos da P4 (D68): só mudam quando o formulário os envia.
  const tipo = campo("tipoMotivacao");
  const sinal = campo("sinalCompra");
  if (tipo && !(tipo in TIPOS_MOTIVACAO)) throw new Error("Tipo de motivação desconhecido.");
  if (sinal && !(sinal in SINAIS_COMPRA)) throw new Error("Sinal de compra desconhecido.");
  const p4 = {
    ...(form.has("motivacao") ? { motivacao: campo("motivacao") || null } : {}),
    ...(form.has("tipoMotivacao") ? { tipoMotivacao: tipo || null } : {}),
    ...(form.has("gatilho") ? { gatilho: campo("gatilho") || null } : {}),
    ...(form.has("sinalCompra") ? { sinalCompra: sinal || null } : {}),
  };
  const p = await daPersona(id);
  await nomeLivre(p.clienteId, dados.nome, id);
  const db = await getDb();
  await db.update(personas).set({ ...dados, ...p4, editada: true, atualizadoEm: new Date() }).where(eq(personas.id, id));
  revalidatePath("/clientes/[id]", "layout");
}

export async function definirPersonaAtiva(id: string, ativa: boolean) {
  await daPersona(id);
  const db = await getDb();
  await db.update(personas).set({ ativa, atualizadoEm: new Date() }).where(eq(personas.id, id));
  revalidatePath("/clientes/[id]", "layout");
}

// Traz de volta uma persona arquivada, ativa, junto das atuais.
export async function reativarPersona(id: string) {
  const p = await daPersona(id);
  if (p.descartadaEm) throw new Error("Esta é uma proposta descartada: recupere pelo \"ver descartadas\" do Público.");
  await nomeLivre(p.clienteId, p.nome, id);
  const db = await getDb();
  await db.update(personas).set({ arquivadaEm: null, ativa: true, atualizadoEm: new Date() }).where(eq(personas.id, id));
  revalidatePath("/clientes/[id]", "layout");
}

// Arquiva uma persona atual (D71, item 7): sai das atuais e da criação de conceitos; volta com reativarPersona.
export async function arquivarPersona(id: string) {
  const p = await daPersona(id);
  if (p.arquivadaEm) throw new Error("Esta persona já está arquivada.");
  const db = await getDb();
  await db.update(personas).set({ arquivadaEm: new Date(), ativa: false, atualizadoEm: new Date() }).where(eq(personas.id, id));
  revalidatePath("/clientes/[id]", "layout");
}

// "Refazer personas" (D68, P3): uma chamada só de personas, paga. As atuais vão para as arquivadas, inclusive as editadas.
export async function iniciarRefazerPersonas(clienteId: string) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const db = await getDb();
  const rodando = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (rodando.length) throw new Error("Já há uma execução rodando para este cliente.");
  const entrada = await montarEntradaRefazer(clienteId);
  if (!entrada) throw new Error("Rode a análise antes de refazer as personas.");
  const [execucao] = await novaExecucao(db, {
      clienteId,
      tipo: "refazer_personas",
      status: "rodando",
      modelo: REFAZER.modelo,
      parametros: { tetoUsd: custoMaximoRefazer(entrada), evidencias: entrada.evidencias, analiseId: entrada.analiseId },
    });
  after(() => executarRefazerPersonas(execucao.id));
  revalidatePath("/clientes/[id]", "layout");
}

// Troca as personas atuais pelas da análise mais recente; as atuais vão para as arquivadas.
export async function substituirPersonas(clienteId: string) {
  await importarPersonasDaAnalise(clienteId);
  revalidatePath("/clientes/[id]", "layout");
}
