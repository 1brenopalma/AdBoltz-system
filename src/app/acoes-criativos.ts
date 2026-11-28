"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, campanhas, clientes, direcoes, execucoes, formatosAnuncio, lotes, materiais, referencias, roteiros } from "@/db/schema";
import { validarReferencia } from "@/lib/referencia";
import { blocoCampanha } from "@/lib/campanha";
import { blocoAprendizado, escolhasDeFormato } from "@/lib/aprendizado-formato";
import { codigosDosFormatos, formatosDoPedido, listarFormatosAnuncio, serveParaMidia, validarFormatoAnuncio } from "@/lib/formato-anuncio";
import { ESCRITA, estimarEscrita, executarEscritaImediata, executarEscritaLote } from "@/lib/roteiro";
import { metodoAtual, metodoGlobal, salvarMetodo } from "@/lib/metodo";
import {
  custoMaximoDirecao,
  DURACOES,
  executarDirecao,
  MIDIAS,
  montarEntradaDirecao,
  textoDoPedido,
  tokensDoTexto,
  type Midia,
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
  const formatos = p.formatos.filter((f): f is Midia => f in MIDIAS);
  if (formatos.length === 0) throw new Error("Escolha pelo menos uma mídia.");
  const duracoes = p.duracoes.filter((d) => (DURACOES as readonly string[]).includes(d));
  const temVideo = formatos.some((f) => f.startsWith("video"));
  if (temVideo && duracoes.length === 0) throw new Error("Escolha pelo menos uma duração para os vídeos.");
  const formatosPedidos = (p.formatosAnuncio ?? []).filter((id) => typeof id === "string").slice(0, 200);
  const campanhaId = typeof p.campanhaId === "string" && p.campanhaId ? p.campanhaId : null;
  return {
    quantidade,
    formatos,
    formatosAnuncio: formatosPedidos,
    duracoes,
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
    formatosAnuncio: codigosDosFormatos(await formatosDoPedido(pedido)),
    aprendizado: blocoAprendizado(await escolhasDeFormato(clienteId)),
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
  if (!ultimaAnalise) throw new Error("Rode a análise da pesquisa antes de criar pautas.");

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

// Direções que ainda precisam de formato: sem formato escolhido, havendo formato ativo que sirva à mídia (D30).
async function semFormatoEscolhido(lista: { id: string; ordem: number; formato: string; formatoAnuncioId: string | null }[]) {
  const ativos = await listarFormatosAnuncio(true);
  return lista.filter((d) => !d.formatoAnuncioId && ativos.some((f) => serveParaMidia(f, d.formato)));
}

export async function definirStatusDirecao(direcaoId: string, status: "aprovada" | "descartada" | "proposta") {
  const db = await getDb();
  if (status === "aprovada") {
    const [d] = await db.select().from(direcoes).where(eq(direcoes.id, direcaoId));
    if (d && (await semFormatoEscolhido([d])).length) throw new Error("Escolha o formato desta pauta antes de aprovar.");
  }
  await db.update(direcoes).set({ status, atualizadoEm: new Date() }).where(eq(direcoes.id, direcaoId));
  const clienteId = await clienteDaDirecao(direcaoId);
  if (clienteId) revalidatePath("/clientes/[id]", "layout");
}

export async function aprovarPropostas(loteId: string) {
  const db = await getDb();
  const propostas = await db
    .select()
    .from(direcoes)
    .where(and(eq(direcoes.loteId, loteId), eq(direcoes.status, "proposta")));
  const faltando = await semFormatoEscolhido(propostas);
  if (faltando.length) {
    throw new Error(
      `Falta escolher o formato de ${faltando.length} ${faltando.length === 1 ? "pauta" : "pautas"} (${faltando.map((d) => `#${d.ordem}`).join(", ")}). Escolha em cada uma ou use "Aceitar as sugestões de formato".`,
    );
  }
  await db
    .update(direcoes)
    .set({ status: "aprovada", atualizadoEm: new Date() })
    .where(and(eq(direcoes.loteId, loteId), eq(direcoes.status, "proposta")));
  const [lote] = await db.select({ clienteId: lotes.clienteId }).from(lotes).where(eq(lotes.id, loteId));
  if (lote) revalidatePath("/clientes/[id]", "layout");
}

// O Breno escolhe o formato de uma pauta (ou tira a escolha, com null).
export async function escolherFormato(direcaoId: string, formatoId: string | null) {
  const db = await getDb();
  const [d] = await db.select().from(direcoes).where(eq(direcoes.id, direcaoId));
  if (!d) throw new Error("Pauta não encontrada.");
  if (formatoId) {
    const formato = (await listarFormatosAnuncio()).find((f) => f.id === formatoId);
    if (!formato) throw new Error("Formato não encontrado.");
    if (!serveParaMidia(formato, d.formato)) throw new Error(`${formato.nome} não serve para esta mídia.`);
  }
  await db.update(direcoes).set({ formatoAnuncioId: formatoId, atualizadoEm: new Date() }).where(eq(direcoes.id, direcaoId));
  revalidatePath("/clientes/[id]", "layout");
}

// Aceita a sugestão do Claude em todas as pautas do lote que ainda estão sem formato.
export async function aceitarSugestoesDeFormato(loteId: string) {
  const db = await getDb();
  const lista = await db.select().from(direcoes).where(eq(direcoes.loteId, loteId));
  for (const d of lista) {
    if (!d.formatoAnuncioId && d.formatoSugeridoId && d.status !== "descartada") {
      await db.update(direcoes).set({ formatoAnuncioId: d.formatoSugeridoId, atualizadoEm: new Date() }).where(eq(direcoes.id, d.id));
    }
  }
  revalidatePath("/clientes/[id]", "layout");
}

// Tira do aprendizado todas as escolhas de formato feitas até agora neste cliente. As direções e os roteiros ficam.
export async function limparAprendizadoDeFormato(clienteId: string) {
  const db = await getDb();
  const doCliente = await db.select({ id: lotes.id }).from(lotes).where(eq(lotes.clienteId, clienteId));
  if (doCliente.length) {
    await db.update(direcoes).set({ foraDoAprendizado: true }).where(inArray(direcoes.loteId, doCliente.map((l) => l.id)));
  }
  revalidatePath("/clientes/[id]", "layout");
}

export async function editarDirecao(direcaoId: string, form: FormData) {
  const campo = (n: string) => String(form.get(n) ?? "").trim();
  const obrigatorios = ["publico", "angulo", "tipoGancho", "inicioGancho", "promessa"];
  for (const n of obrigatorios) if (!campo(n)) throw new Error("Preencha todos os campos da pauta.");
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
      // Campos novos: só mudam quando o formulário os envia (direções antigas não têm).
      ...(form.has("persona") ? { persona: campo("persona") || null } : {}),
      ...(form.has("formatoAnuncioId") ? { formatoAnuncioId: campo("formatoAnuncioId") || null } : {}),
      duracao: campo("duracao") || null,
      editada: true,
      atualizadoEm: new Date(),
    })
    .where(eq(direcoes.id, direcaoId));
  const clienteId = await clienteDaDirecao(direcaoId);
  if (clienteId) revalidatePath("/clientes/[id]", "layout");
}

// ---------- Formatos de anúncio ----------

export async function salvarFormatoAnuncio(
  id: string | null,
  dados: { nome: string; midia: string; comoExecutar: string; partes?: { rotulo: string; instrucao: string }[] },
) {
  const limpo = validarFormatoAnuncio(dados);
  const db = await getDb();
  if (id) await db.update(formatosAnuncio).set({ ...limpo, atualizadoEm: new Date() }).where(eq(formatosAnuncio.id, id));
  else await db.insert(formatosAnuncio).values(limpo);
  revalidatePath("/formatos");
  revalidatePath("/clientes/[id]", "layout");
}

export async function definirFormatoAnuncioAtivo(id: string, ativa: boolean) {
  const db = await getDb();
  await db.update(formatosAnuncio).set({ ativa, atualizadoEm: new Date() }).where(eq(formatosAnuncio.id, id));
  revalidatePath("/formatos");
  revalidatePath("/clientes/[id]", "layout");
}

// ---------- Roteiros de referência ----------

export async function salvarReferencia(
  id: string | null,
  dados: { titulo: string; formatoAnuncioId: string | null; texto: string; porque: string },
) {
  const limpo = validarReferencia(dados);
  const db = await getDb();
  if (id) await recusarSeDoObsidian(id);
  if (id) await db.update(referencias).set({ ...limpo, atualizadoEm: new Date() }).where(eq(referencias.id, id));
  else await db.insert(referencias).values(limpo);
  revalidatePath("/formatos");
}

// Referência que veio do Obsidian só muda na nota (D34): alterar aqui seria desfeito na sincronização seguinte.
async function recusarSeDoObsidian(id: string) {
  const db = await getDb();
  const [r] = await db.select({ origem: referencias.origem, arquivo: referencias.arquivo }).from(referencias).where(eq(referencias.id, id));
  if (r?.origem === "obsidian") throw new Error(`Este roteiro vem do Obsidian (${r.arquivo}). Altere ou apague a nota lá e sincronize.`);
}

export async function definirReferenciaAtiva(id: string, ativa: boolean) {
  await recusarSeDoObsidian(id);
  const db = await getDb();
  await db.update(referencias).set({ ativa, atualizadoEm: new Date() }).where(eq(referencias.id, id));
  revalidatePath("/formatos");
}

export async function excluirReferencia(id: string) {
  await recusarSeDoObsidian(id);
  const db = await getDb();
  await db.delete(referencias).where(eq(referencias.id, id));
  revalidatePath("/formatos");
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
  if (pendentes.length === 0) throw new Error("Aprove pelo menos uma pauta que ainda não tenha roteiro.");
  const usados = await metodosAtuais(lote.clienteId);
  const estimativa = await estimarEscrita(loteId, pendentes.length, usados);
  if (modo === "lote" && estimativa.loteMax > ESCRITA.tetoUsd) {
    throw new Error("O lote passaria do teto de US$ 1. Aprove menos pautas de uma vez.");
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
  if (!d) throw new Error("Pauta não encontrada.");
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

// ---------- Exclusão (D44) ----------
// Apaga de verdade, sem desfazer. O banco leva junto o que depende: lote apaga as pautas, pauta apaga os roteiros.
// Nada é excluído com execução rodando no cliente: uma escrita em andamento gravaria em linhas que sumiram.

export async function excluirLote(loteId: string) {
  const db = await getDb();
  const [lote] = await db.select({ clienteId: lotes.clienteId }).from(lotes).where(eq(lotes.id, loteId));
  if (!lote) throw new Error("Lote não encontrado.");
  await semExecucaoRodando(lote.clienteId);
  await db.delete(lotes).where(eq(lotes.id, loteId));
  revalidatePath("/clientes/[id]", "layout");
}

export async function excluirPauta(direcaoId: string) {
  const clienteId = await clienteDaDirecao(direcaoId);
  if (!clienteId) throw new Error("Pauta não encontrada.");
  await semExecucaoRodando(clienteId);
  const db = await getDb();
  await db.delete(direcoes).where(eq(direcoes.id, direcaoId));
  revalidatePath("/clientes/[id]", "layout");
}

// Apaga todas as versões do roteiro de uma pauta. A pauta continua aprovada e volta a ficar sem roteiro.
export async function excluirRoteiro(direcaoId: string) {
  const clienteId = await clienteDaDirecao(direcaoId);
  if (!clienteId) throw new Error("Pauta não encontrada.");
  await semExecucaoRodando(clienteId);
  const db = await getDb();
  await db.delete(roteiros).where(eq(roteiros.direcaoId, direcaoId));
  revalidatePath("/clientes/[id]", "layout");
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
