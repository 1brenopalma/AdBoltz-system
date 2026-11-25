"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, campanhas, clientes, direcoes, estruturas, execucoes, lotes, materiais, roteiros } from "@/db/schema";
import { blocoCampanha } from "@/lib/campanha";
import { validarEstrutura, type Parte } from "@/lib/estrutura";
import { ESCRITA, estimarEscrita, executarEscritaImediata, executarEscritaLote } from "@/lib/roteiro";
import { metodoAtual, metodoGlobal, salvarMetodo } from "@/lib/metodo";
import {
  codigosDasEstruturas,
  custoMaximoDirecao,
  DURACOES,
  estruturasDoPedido,
  executarDirecao,
  FORMATOS,
  montarEntradaDirecao,
  textoDoPedido,
  tokensDoTexto,
  type Formato,
  type PedidoLote,
} from "@/lib/direcao";
import type { AnaliseGuardada } from "@/lib/analise";

// Ações do método de escrita e da direção dos criativos.
// Uso local, só o Breno. Com equipe e login, toda ação aqui passa a conferir o usuário.

export async function salvarMetodoAcao(clienteId: string | null, form: FormData) {
  const texto = String(form.get("texto") ?? "").trim();
  const nota = String(form.get("nota") ?? "").trim() || null;
  const atual = await metodoAtual(clienteId);
  if (!clienteId && !texto) throw new Error("O método global não pode ficar vazio.");
  if (atual && atual.texto.trim() === texto) return; // nada mudou, não cria versão nova
  await salvarMetodo(clienteId, texto, nota);
  if (clienteId) revalidatePath("/clientes/[id]", "layout");
  else revalidatePath("/metodo");
}

// Compliance do cliente (D24): texto livre; vazio desliga a regra na escrita e na checagem.
export async function salvarCompliance(clienteId: string, form: FormData) {
  const texto = String(form.get("texto") ?? "").trim().slice(0, 6000);
  const db = await getDb();
  await db.update(clientes).set({ compliance: texto || null }).where(eq(clientes.id, clienteId));
  revalidatePath("/clientes/[id]", "layout");
}

function validarPedido(p: PedidoLote): PedidoLote {
  const quantidade = Math.round(Number(p.quantidade));
  if (!(quantidade >= 1 && quantidade <= 10)) throw new Error("Escolha de 1 a 10 criativos.");
  const formatos = p.formatos.filter((f): f is Formato => f in FORMATOS);
  if (formatos.length === 0) throw new Error("Escolha pelo menos um formato.");
  const duracoes = p.duracoes.filter((d) => (DURACOES as readonly string[]).includes(d));
  const temVideo = formatos.some((f) => f.startsWith("video"));
  if (temVideo && duracoes.length === 0) throw new Error("Escolha pelo menos uma duração para os vídeos.");
  const estruturasPedidas = (p.estruturas ?? []).filter((id) => typeof id === "string").slice(0, 20);
  const campanhaId = typeof p.campanhaId === "string" && p.campanhaId ? p.campanhaId : null;
  return {
    quantidade,
    formatos,
    duracoes,
    estruturas: estruturasPedidas,
    campanhaId,
    observacao: (p.observacao ?? "").trim().slice(0, 1000),
  };
}

// Estimativa do custo máximo da direção, sem chamar a API.
export async function estimarDirecao(clienteId: string, pedido: PedidoLote): Promise<number | null> {
  const { cliente, analise, maisAntigos } = await montarEntradaDirecao(clienteId);
  if (!cliente || !analise) return null;
  const global = await metodoGlobal();
  const doCliente = await metodoAtual(clienteId);
  const texto = textoDoPedido({
    metodoGlobal: global.texto,
    metodoCliente: doCliente?.texto ?? null,
    cliente,
    analise: analise.conteudo as AnaliseGuardada,
    anuncios: maisAntigos.map((a) => a.trecho.slice(0, 300)).join("\n"),
    pedido,
    estruturas: codigosDasEstruturas(await estruturasDoPedido(pedido)),
    campanha: await blocoCampanha(pedido.campanhaId),
  });
  return custoMaximoDirecao(tokensDoTexto(texto));
}

export async function iniciarDirecao(clienteId: string, pedidoBruto: PedidoLote) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const pedido = validarPedido(pedidoBruto);
  const db = await getDb();
  if (pedido.campanhaId) {
    const [c] = await db
      .select({ id: campanhas.id })
      .from(campanhas)
      .where(and(eq(campanhas.id, pedido.campanhaId), eq(campanhas.clienteId, clienteId)));
    if (!c) throw new Error("Campanha não encontrada.");
  }
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (emAndamento.length > 0) throw new Error("Já há uma execução rodando para este cliente.");

  const [ultimaAnalise] = await db
    .select({ id: analises.id })
    .from(analises)
    .where(eq(analises.clienteId, clienteId))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  if (!ultimaAnalise) throw new Error("Rode a análise da pesquisa antes de propor direções.");

  const global = await metodoGlobal();
  const doCliente = await metodoAtual(clienteId);
  const maximo = await estimarDirecao(clienteId, pedido);

  const [execucao] = await db
    .insert(execucoes)
    .values({
      clienteId,
      tipo: "direcao",
      status: "rodando",
      modelo: "claude-opus-5-5",
      parametros: { tetoUsd: maximo },
    })
    .returning({ id: execucoes.id });
  const [lote] = await db
    .insert(lotes)
    .values({
      clienteId,
      execucaoId: execucao.id,
      analiseId: ultimaAnalise.id,
      metodoGlobalId: global.id,
      metodoClienteId: doCliente?.id ?? null,
      campanhaId: pedido.campanhaId ?? null,
      pedido,
    })
    .returning({ id: lotes.id });
  await db
    .update(execucoes)
    .set({ parametros: { tetoUsd: maximo, loteId: lote.id } })
    .where(eq(execucoes.id, execucao.id));

  after(() => executarDirecao(execucao.id));
  revalidatePath("/clientes/[id]", "layout");
}

async function clienteDaDirecao(direcaoId: string): Promise<string | null> {
  const db = await getDb();
  const [linha] = await db
    .select({ clienteId: lotes.clienteId })
    .from(direcoes)
    .innerJoin(lotes, eq(direcoes.loteId, lotes.id))
    .where(eq(direcoes.id, direcaoId));
  return linha?.clienteId ?? null;
}

export async function definirStatusDirecao(direcaoId: string, status: "aprovada" | "descartada" | "proposta") {
  const db = await getDb();
  await db.update(direcoes).set({ status, atualizadoEm: new Date() }).where(eq(direcoes.id, direcaoId));
  const clienteId = await clienteDaDirecao(direcaoId);
  if (clienteId) revalidatePath("/clientes/[id]", "layout");
}

export async function aprovarPropostas(loteId: string) {
  const db = await getDb();
  await db
    .update(direcoes)
    .set({ status: "aprovada", atualizadoEm: new Date() })
    .where(and(eq(direcoes.loteId, loteId), eq(direcoes.status, "proposta")));
  const [lote] = await db.select({ clienteId: lotes.clienteId }).from(lotes).where(eq(lotes.id, loteId));
  if (lote) revalidatePath("/clientes/[id]", "layout");
}

export async function editarDirecao(direcaoId: string, form: FormData) {
  const campo = (n: string) => String(form.get(n) ?? "").trim();
  const obrigatorios = ["publico", "angulo", "tipoGancho", "inicioGancho", "promessa"];
  for (const n of obrigatorios) if (!campo(n)) throw new Error("Preencha todos os campos da direção.");
  const db = await getDb();
  await db
    .update(direcoes)
    .set({
      publico: campo("publico"),
      angulo: campo("angulo"),
      tipoGancho: campo("tipoGancho"),
      inicioGancho: campo("inicioGancho"),
      promessa: campo("promessa"),
      consciencia: campo("consciencia") || undefined,
      duracao: campo("duracao") || null,
      ...(campo("estruturaId") ? { estruturaId: campo("estruturaId") } : {}),
      editada: true,
      atualizadoEm: new Date(),
    })
    .where(eq(direcoes.id, direcaoId));
  const clienteId = await clienteDaDirecao(direcaoId);
  if (clienteId) revalidatePath("/clientes/[id]", "layout");
}

// ---------- Estruturas de vídeo ----------

export async function salvarEstrutura(id: string | null, dados: { nome: string; descricao: string; partes: Parte[] }) {
  const limpo = validarEstrutura(dados);
  const db = await getDb();
  if (id) await db.update(estruturas).set({ ...limpo, atualizadoEm: new Date() }).where(eq(estruturas.id, id));
  else await db.insert(estruturas).values(limpo);
  revalidatePath("/metodo");
  revalidatePath("/clientes/[id]", "layout");
}

export async function definirEstruturaAtiva(id: string, ativa: boolean) {
  const db = await getDb();
  if (!ativa) {
    const ativas = await db.select({ id: estruturas.id }).from(estruturas).where(eq(estruturas.ativa, true));
    if (ativas.length <= 1) throw new Error("Deixe pelo menos uma estrutura ativa.");
  }
  await db.update(estruturas).set({ ativa, atualizadoEm: new Date() }).where(eq(estruturas.id, id));
  revalidatePath("/metodo");
  revalidatePath("/clientes/[id]", "layout");
}

// ---------- Roteiros ----------

// A escrita usa sempre o método atual (global e do cliente); a execução registra quais versões usou.
async function metodosAtuais(clienteId: string) {
  const global = await metodoGlobal();
  const doCliente = await metodoAtual(clienteId);
  return { metodoGlobalId: global.id, metodoClienteId: doCliente?.id ?? null };
}

async function direcoesSemRoteiro(loteId: string): Promise<string[]> {
  const db = await getDb();
  const aprovadas = await db
    .select({ id: direcoes.id })
    .from(direcoes)
    .where(and(eq(direcoes.loteId, loteId), eq(direcoes.status, "aprovada")));
  if (aprovadas.length === 0) return [];
  const comRoteiro = await db
    .select({ direcaoId: roteiros.direcaoId })
    .from(roteiros)
    .where(inArray(roteiros.direcaoId, aprovadas.map((a) => a.id)));
  const ja = new Set(comRoteiro.map((r) => r.direcaoId));
  return aprovadas.map((a) => a.id).filter((id) => !ja.has(id));
}

export async function estimarEscritaAcao(loteId: string) {
  const pendentes = await direcoesSemRoteiro(loteId);
  if (pendentes.length === 0) return { quantidade: 0, imediatoMax: 0, loteMax: 0 };
  const db = await getDb();
  const [lote] = await db.select({ clienteId: lotes.clienteId }).from(lotes).where(eq(lotes.id, loteId));
  const e = await estimarEscrita(loteId, pendentes.length, lote ? await metodosAtuais(lote.clienteId) : {});
  return { quantidade: pendentes.length, ...e };
}

async function semExecucaoRodando(clienteId: string) {
  const db = await getDb();
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (emAndamento.length > 0) throw new Error("Já há uma execução rodando para este cliente.");
}

export async function iniciarEscrita(loteId: string, modo: "imediato" | "lote") {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const db = await getDb();
  const [lote] = await db.select().from(lotes).where(eq(lotes.id, loteId));
  if (!lote) throw new Error("Lote não encontrado.");
  await semExecucaoRodando(lote.clienteId);
  const pendentes = await direcoesSemRoteiro(loteId);
  if (pendentes.length === 0) throw new Error("Aprove pelo menos uma direção que ainda não tenha roteiro.");
  const usados = await metodosAtuais(lote.clienteId);
  const estimativa = await estimarEscrita(loteId, pendentes.length, usados);
  if (modo === "lote" && estimativa.loteMax > ESCRITA.tetoUsd) {
    throw new Error("O lote passaria do teto de US$ 1. Aprove menos direções de uma vez.");
  }
  const [execucao] = await db
    .insert(execucoes)
    .values({
      clienteId: lote.clienteId,
      tipo: modo === "lote" ? "escrita_lote" : "escrita",
      status: "rodando",
      modelo: ESCRITA.modelo,
      parametros: {
        loteId,
        direcaoIds: pendentes,
        modo,
        ...usados,
        tetoUsd: modo === "lote" ? estimativa.loteMax : Math.min(ESCRITA.tetoUsd, estimativa.imediatoMax),
      },
    })
    .returning({ id: execucoes.id });
  after(() => (modo === "lote" ? executarEscritaLote(execucao.id) : executarEscritaImediata(execucao.id)));
  revalidatePath("/clientes/[id]", "layout");
}

export async function reescreverRoteiro(direcaoId: string, instrucao: string) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const db = await getDb();
  const [d] = await db.select().from(direcoes).where(eq(direcoes.id, direcaoId));
  if (!d) throw new Error("Direção não encontrada.");
  const [lote] = await db.select().from(lotes).where(eq(lotes.id, d.loteId));
  await semExecucaoRodando(lote.clienteId);
  const usados = await metodosAtuais(lote.clienteId);
  const estimativa = await estimarEscrita(d.loteId, 1, usados);
  const [execucao] = await db
    .insert(execucoes)
    .values({
      clienteId: lote.clienteId,
      tipo: "escrita",
      status: "rodando",
      modelo: ESCRITA.modelo,
      parametros: {
        loteId: d.loteId,
        direcaoIds: [direcaoId],
        modo: "imediato",
        ...usados,
        instrucao: instrucao.trim().slice(0, 1500) || null,
        tetoUsd: estimativa.imediatoMax,
      },
    })
    .returning({ id: execucoes.id });
  after(() => executarEscritaImediata(execucao.id));
  revalidatePath("/clientes/[id]", "layout");
}

export async function avaliarRoteiro(roteiroId: string, status: "aprovado" | "reprovado" | "a_revisar", motivo: string) {
  if (status === "reprovado" && !motivo.trim()) throw new Error("Diga o motivo da reprovação: é o que ensina o sistema.");
  const db = await getDb();
  await db
    .update(roteiros)
    .set({ status, motivo: motivo.trim() || null, avaliadoEm: status === "a_revisar" ? null : new Date() })
    .where(eq(roteiros.id, roteiroId));
  const [linha] = await db
    .select({ clienteId: lotes.clienteId })
    .from(roteiros)
    .innerJoin(direcoes, eq(roteiros.direcaoId, direcoes.id))
    .innerJoin(lotes, eq(direcoes.loteId, lotes.id))
    .where(eq(roteiros.id, roteiroId));
  if (linha) revalidatePath("/clientes/[id]", "layout");
}

// ---------- Campanhas ----------

function dataOuNulo(valor: FormDataEntryValue | null): string | null {
  const v = String(valor ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

export async function salvarCampanha(clienteId: string, campanhaId: string | null, form: FormData) {
  const nome = String(form.get("nome") ?? "").trim().slice(0, 120);
  if (!nome) throw new Error("Dê um nome à campanha.");
  const inicio = dataOuNulo(form.get("inicio"));
  const fim = dataOuNulo(form.get("fim"));
  if (inicio && fim && fim < inicio) throw new Error("O fim vem antes do início.");
  const dados = {
    nome,
    inicio,
    fim,
    oferta: String(form.get("oferta") ?? "").trim().slice(0, 5000),
    regras: String(form.get("regras") ?? "").trim().slice(0, 5000),
  };
  const db = await getDb();
  if (campanhaId) {
    await db
      .update(campanhas)
      .set({ ...dados, atualizadoEm: new Date() })
      .where(and(eq(campanhas.id, campanhaId), eq(campanhas.clienteId, clienteId)));
  } else {
    await db.insert(campanhas).values({ clienteId, ...dados });
  }
  revalidatePath("/clientes/[id]", "layout");
}

// Exclui a campanha e os materiais dela. Lotes feitos com ela ficam, sem a ligação.
export async function excluirCampanha(campanhaId: string) {
  const db = await getDb();
  const lista = await db.select({ arquivo: materiais.arquivo }).from(materiais).where(eq(materiais.campanhaId, campanhaId));
  await db.delete(campanhas).where(eq(campanhas.id, campanhaId));
  const { unlink } = await import("node:fs/promises");
  const path = await import("node:path");
  for (const m of lista) {
    if (m.arquivo) await unlink(path.join(process.cwd(), "data", "materiais", m.arquivo)).catch(() => undefined);
  }
  revalidatePath("/clientes/[id]", "layout");
}
