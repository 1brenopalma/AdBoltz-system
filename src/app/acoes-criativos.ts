"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { proximoNumeroDeLote } from "@/lib/codigo-anuncio-banco";
import { analises, campanhas, clientes, conceitos, estruturas, execucoes, formatosAnuncio, lotes, materiais, referencias, roteiros } from "@/db/schema";
import { listarEstruturas, validarEstrutura } from "@/lib/estrutura";
import { validarReferencia } from "@/lib/referencia";
import { blocoCampanha } from "@/lib/campanha";
import { blocoAprendizado, escolhasDeFormato } from "@/lib/aprendizado-formato";
import { codigosDosFormatos, formatosDoPedido, listarFormatosAnuncio, serveParaMidia, validarFormatoAnuncio } from "@/lib/formato-anuncio";
import { cargaDoRoteiro, ESCRITA, estimarEscrita, executarEscritaImediata, executarEscritaLote } from "@/lib/roteiro";
import { metodoAtual, metodoGlobal, metodoGlobalDoPedido, metodoParaConceitos, salvarMetodo, type BlocosMetodo } from "@/lib/metodo";
import {
  aplicarPersonaFixa,
  codigosDasEstruturas,
  custoMaximoConceitos,
  DURACOES,
  motivosEFicha,
  produtoDoFoco,
  executarConceitos,
  MIDIAS,
  montarEntradaConceitos,
  textoDoPedido,
  tokensDoTexto,
  type Midia,
  type PedidoLote,
} from "@/lib/conceitos";
import type { AnaliseGuardada } from "@/lib/analise";
import { analiseComPersonasDoCliente, idDaPersona } from "@/lib/personas";
import { novaExecucao } from "@/lib/execucao-util";

// Ações do método de escrita e da criação de conceitos.
// Uso local, só o Breno. Com equipe e login, toda ação aqui passa a conferir o usuário.

export async function salvarMetodoAcao(clienteId: string | null, form: FormData) {
  const nota = String(form.get("nota") ?? "").trim() || null;
  const atual = await metodoAtual(clienteId);
  if (!clienteId) {
    // Método global: os três blocos vêm separados da tela (D64).
    const blocos: BlocosMetodo = {
      comum: String(form.get("comum") ?? "").trim(),
      conceito: String(form.get("conceito") ?? "").trim(),
      escrita: String(form.get("escrita") ?? "").trim(),
    };
    const antes = atual?.blocos as BlocosMetodo | null | undefined;
    if (antes && antes.comum === blocos.comum && antes.conceito === blocos.conceito && antes.escrita === blocos.escrita) return;
    await salvarMetodo(null, "", nota, blocos);
    revalidatePath("/metodo");
    return;
  }
  const texto = String(form.get("texto") ?? "").trim();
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
  const midias = p.midias.filter((f): f is Midia => f in MIDIAS);
  if (midias.length === 0) throw new Error("Escolha pelo menos uma mídia.");
  const duracoes = p.duracoes.filter((d) => (DURACOES as readonly string[]).includes(d));
  const temVideo = midias.some((f) => f.startsWith("video"));
  if (temVideo && duracoes.length === 0) throw new Error("Escolha pelo menos uma duração para os vídeos.");
  const formatosPedidos = (p.formatosAnuncio ?? []).filter((id) => typeof id === "string").slice(0, 200);
  const campanhaId = typeof p.campanhaId === "string" && p.campanhaId ? p.campanhaId : null;
  // Persona e gancho fixos (D71, item 4): pedido direto do Breno, sem exploração.
  const personaFixaId = typeof p.personaFixaId === "string" && /^[0-9a-f-]{36}$/i.test(p.personaFixaId) ? p.personaFixaId : null;
  const ganchoFixo = typeof p.ganchoFixo === "string" ? p.ganchoFixo.replace(/\s+/g, " ").trim().slice(0, 300) || null : null;
  // Produto em foco (D76, fatia 5): nulo = todos os produtos. Quem confere se é do cliente e ativo é produtoDoFoco.
  const produtoFocoId = typeof p.produtoFocoId === "string" && /^[0-9a-f-]{36}$/i.test(p.produtoFocoId) ? p.produtoFocoId : null;
  // Personas marcadas no formulário (D76): nulo = todas as ativas; lista vazia não serve.
  const personasIds = Array.isArray(p.personasIds)
    ? [...new Set(p.personasIds.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 200)
    : null;
  if (personasIds && personasIds.length === 0 && !personaFixaId) throw new Error("Marque pelo menos uma persona.");
  // Exploração (D66): padrão de 2 em 10; no máximo metade do lote, para a maior parte continuar nas dores fortes.
  const exploracao =
    personaFixaId || ganchoFixo ? 0 : Math.min(Math.floor(quantidade / 2), Math.max(0, Math.round(Number(p.exploracao ?? quantidade / 5)) || 0));
  return {
    quantidade,
    exploracao,
    personaFixaId,
    ganchoFixo,
    produtoFocoId,
    personasIds: personaFixaId ? null : personasIds,
    midias,
    formatosAnuncio: formatosPedidos,
    duracoes,
    campanhaId,
    observacao: (p.observacao ?? "").trim().slice(0, 1000),
  };
}

// Estimativa do custo máximo da criação de conceitos, sem chamar a API.
export async function estimarConceitos(clienteId: string, pedidoBruto: PedidoLote): Promise<number | null> {
  const pedido = validarPedido(pedidoBruto);
  const { cliente, analise, maisAntigos } = await montarEntradaConceitos(clienteId);
  if (!cliente || !analise) return null;
  const global = await metodoGlobal();
  const doCliente = await metodoAtual(clienteId);
  // Produto em foco (D76, fatia 5): as mesmas personas, motivos e ficha da execução.
  const produtoFoco = await produtoDoFoco(clienteId, pedido.produtoFocoId);
  const analiseDoPedido = await analiseComPersonasDoCliente(clienteId, analise.conteudo as AnaliseGuardada, {
    produtoId: produtoFoco?.id,
    personasIds: pedido.personasIds,
    soComItens: true,
  });
  // Persona fixa (D71, item 4): só ela no pedido.
  const personaFixa = await aplicarPersonaFixa(clienteId, analiseDoPedido, pedido.personaFixaId, produtoFoco?.id);
  const { motivos, ficha } = await motivosEFicha(clienteId, analiseDoPedido, undefined, {
    soPersonaId: pedido.personaFixaId,
    produtoId: produtoFoco?.id,
    personasIds: pedido.personasIds,
  });
  const texto = textoDoPedido({
    metodoGlobal: metodoParaConceitos(global),
    metodoCliente: doCliente?.texto ?? null,
    cliente,
    analise: analiseDoPedido,
    anuncios: maisAntigos.map((a) => a.trecho.slice(0, 300)).join("\n"),
    pedido,
    formatosAnuncio: codigosDosFormatos(await formatosDoPedido(pedido)),
    estruturas: codigosDasEstruturas(await listarEstruturas(true)),
    aprendizado: blocoAprendizado(await escolhasDeFormato(clienteId)),
    campanha: await blocoCampanha(pedido.campanhaId),
    motivos,
    ficha,
    personaFixa: personaFixa?.nome ?? null,
    produtoFoco: produtoFoco?.nome ?? null,
  });
  return custoMaximoConceitos(tokensDoTexto(texto));
}

export async function iniciarConceitos(clienteId: string, pedidoBruto: PedidoLote) {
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
  if (!ultimaAnalise) throw new Error("Rode a análise da pesquisa antes de criar conceitos.");

  const global = await metodoGlobal();
  const doCliente = await metodoAtual(clienteId);
  const maximo = await estimarConceitos(clienteId, pedido);

  const [execucao] = await novaExecucao(db, {
      clienteId,
      tipo: "conceitos",
      status: "rodando",
      modelo: "claude-opus-5-5",
      parametros: { tetoUsd: maximo },
    });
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
      numero: await proximoNumeroDeLote(db, clienteId),
    })
    .returning({ id: lotes.id });
  await db
    .update(execucoes)
    .set({ parametros: { tetoUsd: maximo, loteId: lote.id } })
    .where(eq(execucoes.id, execucao.id));

  after(() => executarConceitos(execucao.id));
  revalidatePath("/clientes/[id]", "layout");
}

async function clienteDoConceito(conceitoId: string): Promise<string | null> {
  const db = await getDb();
  const [linha] = await db
    .select({ clienteId: lotes.clienteId })
    .from(conceitos)
    .innerJoin(lotes, eq(conceitos.loteId, lotes.id))
    .where(eq(conceitos.id, conceitoId));
  return linha?.clienteId ?? null;
}

// O id da persona atual do cliente do conceito com esse nome (D68).
async function idDaPersonaDoConceito(conceitoId: string, nome: string): Promise<string | null> {
  const clienteId = await clienteDoConceito(conceitoId);
  return clienteId ? idDaPersona(clienteId, nome) : null;
}

// Conceitos que ainda precisam de formato: sem formato escolhido, havendo formato ativo que sirva à mídia (D30).
async function semFormatoEscolhido(lista: { id: string; ordem: number; midia: string; formatoAnuncioId: string | null }[]) {
  const ativos = await listarFormatosAnuncio(true);
  return lista.filter((d) => !d.formatoAnuncioId && ativos.some((f) => serveParaMidia(f, d.midia)));
}

export async function definirStatusConceito(conceitoId: string, status: "aprovado" | "descartado" | "proposto") {
  const db = await getDb();
  if (status === "aprovado") {
    const [d] = await db.select().from(conceitos).where(eq(conceitos.id, conceitoId));
    if (d && (await semFormatoEscolhido([d])).length) throw new Error("Escolha o formato deste conceito antes de aprovar.");
  }
  await db.update(conceitos).set({ status, atualizadoEm: new Date() }).where(eq(conceitos.id, conceitoId));
  const clienteId = await clienteDoConceito(conceitoId);
  if (clienteId) revalidatePath("/clientes/[id]", "layout");
}

export async function aprovarConceitos(loteId: string) {
  const db = await getDb();
  const propostos = await db
    .select()
    .from(conceitos)
    .where(and(eq(conceitos.loteId, loteId), eq(conceitos.status, "proposto")));
  const faltando = await semFormatoEscolhido(propostos);
  if (faltando.length) {
    throw new Error(
      `Falta escolher o formato de ${faltando.length} ${faltando.length === 1 ? "conceito" : "conceitos"} (${faltando.map((d) => `#${d.ordem}`).join(", ")}). Escolha em cada um ou use "Aceitar as sugestões de formato".`,
    );
  }
  await db
    .update(conceitos)
    .set({ status: "aprovado", atualizadoEm: new Date() })
    .where(and(eq(conceitos.loteId, loteId), eq(conceitos.status, "proposto")));
  const [lote] = await db.select({ clienteId: lotes.clienteId }).from(lotes).where(eq(lotes.id, loteId));
  if (lote) revalidatePath("/clientes/[id]", "layout");
}

// O Breno escolhe o formato de um conceito (ou tira a escolha, com null).
export async function escolherFormato(conceitoId: string, formatoId: string | null) {
  const db = await getDb();
  const [d] = await db.select().from(conceitos).where(eq(conceitos.id, conceitoId));
  if (!d) throw new Error("Conceito não encontrado.");
  if (formatoId) {
    const formato = (await listarFormatosAnuncio()).find((f) => f.id === formatoId);
    if (!formato) throw new Error("Formato não encontrado.");
    if (!serveParaMidia(formato, d.midia)) throw new Error(`${formato.nome} não serve para esta mídia.`);
  }
  await db.update(conceitos).set({ formatoAnuncioId: formatoId, atualizadoEm: new Date() }).where(eq(conceitos.id, conceitoId));
  revalidatePath("/clientes/[id]", "layout");
}

// Aceita a sugestão do Claude em todos os conceitos do lote que ainda estão sem formato.
export async function aceitarSugestoesDeFormato(loteId: string) {
  const db = await getDb();
  const lista = await db.select().from(conceitos).where(eq(conceitos.loteId, loteId));
  for (const d of lista) {
    if (!d.formatoAnuncioId && d.formatoSugeridoId && d.status !== "descartado") {
      await db.update(conceitos).set({ formatoAnuncioId: d.formatoSugeridoId, atualizadoEm: new Date() }).where(eq(conceitos.id, d.id));
    }
  }
  revalidatePath("/clientes/[id]", "layout");
}

// Tira do aprendizado todas as escolhas de formato feitas até agora neste cliente. Os conceitos e os roteiros ficam.
export async function limparAprendizadoDeFormato(clienteId: string) {
  const db = await getDb();
  const doCliente = await db.select({ id: lotes.id }).from(lotes).where(eq(lotes.clienteId, clienteId));
  if (doCliente.length) {
    await db.update(conceitos).set({ foraDoAprendizado: true }).where(inArray(conceitos.loteId, doCliente.map((l) => l.id)));
  }
  revalidatePath("/clientes/[id]", "layout");
}

export async function editarConceito(conceitoId: string, form: FormData) {
  const campo = (n: string) => String(form.get(n) ?? "").trim();
  // D80: só ângulo e promessa são obrigatórios; público, gancho e mecanismo saíram do conceito (o formulário não os
  // manda mais) e só mudam se vierem.
  const obrigatorios = ["angulo", "promessa"];
  for (const n of obrigatorios) if (!campo(n)) throw new Error("Preencha o ângulo e a promessa.");
  const db = await getDb();
  const [antes] = await db.select({ falaQueAbre: conceitos.falaQueAbre }).from(conceitos).where(eq(conceitos.id, conceitoId));
  // Campos da D64: só mudam quando o formulário os envia. Fala trocada à mão perde a conferência no trecho da evidência.
  const opcional = (n: string) => (form.has(n) ? { [n]: campo(n) || null } : {});
  const falaMudou = form.has("falaQueAbre") && (campo("falaQueAbre") || null) !== (antes?.falaQueAbre ?? null);
  await db
    .update(conceitos)
    .set({
      angulo: campo("angulo"),
      promessa: campo("promessa"),
      ...(form.has("publico") ? { publico: campo("publico") } : {}),
      ...(form.has("tipoGancho") ? { tipoGancho: campo("tipoGancho") } : {}),
      ...(form.has("inicioGancho") ? { inicioGancho: campo("inicioGancho") } : {}),
      ...(form.has("consciencia") && campo("consciencia") ? { consciencia: campo("consciencia") } : {}),
      // Campos novos: só mudam quando o formulário os envia (conceitos antigos não têm).
      ...(form.has("persona") ? { persona: campo("persona") || null, personaId: await idDaPersonaDoConceito(conceitoId, campo("persona")) } : {}),
      ...(form.has("formatoAnuncioId") ? { formatoAnuncioId: campo("formatoAnuncioId") || null } : {}),
      ...opcional("situacao"),
      ...opcional("provaAMostrar"),
      ...opcional("falaQueAbre"),
      ...opcional("portaVoz"),
      ...opcional("formaCta"),
      ...(falaMudou ? { falaVerificada: null, falaQueAbreEvidencia: null } : {}),
      duracao: campo("duracao") || null,
      editado: true,
      atualizadoEm: new Date(),
    })
    .where(eq(conceitos.id, conceitoId));
  const clienteId = await clienteDoConceito(conceitoId);
  if (clienteId) revalidatePath("/clientes/[id]", "layout");
}

// ---------- Formatos de anúncio ----------

export async function salvarFormatoAnuncio(
  id: string | null,
  dados: { nome: string; midia: string; comoExecutar: string; partes?: { rotulo: string; instrucao: string }[]; usaEstrutura?: boolean; ganchos?: string },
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

// ---------- Estruturas narrativas (D63) ----------

export async function salvarEstrutura(
  id: string | null,
  dados: { nome: string; descricao: string; partes: { rotulo: string; instrucao: string }[]; formatosEquivalentes: string[] },
) {
  const limpo = validarEstrutura(dados);
  const db = await getDb();
  if (id) await db.update(estruturas).set({ ...limpo, atualizadoEm: new Date() }).where(eq(estruturas.id, id));
  else await db.insert(estruturas).values(limpo);
  revalidatePath("/formatos");
  revalidatePath("/clientes/[id]", "layout");
}

export async function definirEstruturaAtiva(id: string, ativa: boolean) {
  const db = await getDb();
  await db.update(estruturas).set({ ativa, atualizadoEm: new Date() }).where(eq(estruturas.id, id));
  revalidatePath("/formatos");
  revalidatePath("/clientes/[id]", "layout");
}

// O Breno troca a estrutura de um conceito (ou tira, com null). Não é obrigatório: quem escolhe é o Claude (D63).
export async function escolherEstrutura(conceitoId: string, estruturaId: string | null) {
  const db = await getDb();
  await db.update(conceitos).set({ estruturaId, editado: true, atualizadoEm: new Date() }).where(eq(conceitos.id, conceitoId));
  const clienteId = await clienteDoConceito(conceitoId);
  if (clienteId) revalidatePath("/clientes/[id]", "layout");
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

// Exemplar (D78): só as da tela; as do Obsidian vêm da propriedade "exemplar" da nota.
export async function definirReferenciaExemplar(id: string, exemplar: boolean) {
  await recusarSeDoObsidian(id);
  const db = await getDb();
  await db.update(referencias).set({ exemplar, atualizadoEm: new Date() }).where(eq(referencias.id, id));
  revalidatePath("/formatos");
}

export async function excluirReferencia(id: string) {
  await recusarSeDoObsidian(id);
  const db = await getDb();
  await db.delete(referencias).where(eq(referencias.id, id));
  revalidatePath("/formatos");
}

// ---------- Roteiros ----------

// A escrita usa sempre o método atual (global e do cliente); a execução registra quais versões usou. O global segue a
// versão do pedido (D74): o pedido "atual" usa a última versão anterior à v9.
async function metodosAtuais(clienteId: string) {
  const global = await metodoGlobalDoPedido(ESCRITA.pedidoPadrao);
  const doCliente = await metodoAtual(clienteId);
  return { metodoGlobalId: global.id, metodoClienteId: doCliente?.id ?? null };
}

async function conceitosSemRoteiro(loteId: string): Promise<string[]> {
  const db = await getDb();
  const aprovados = await db
    .select({ id: conceitos.id })
    .from(conceitos)
    .where(and(eq(conceitos.loteId, loteId), eq(conceitos.status, "aprovado")));
  if (aprovados.length === 0) return [];
  const comRoteiro = await db
    .select({ conceitoId: roteiros.conceitoId })
    .from(roteiros)
    .where(inArray(roteiros.conceitoId, aprovados.map((a) => a.id)));
  const ja = new Set(comRoteiro.map((r) => r.conceitoId));
  return aprovados.map((a) => a.id).filter((id) => !ja.has(id));
}

export async function estimarEscritaAcao(loteId: string) {
  const pendentes = await conceitosSemRoteiro(loteId);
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
  const pendentes = await conceitosSemRoteiro(loteId);
  if (pendentes.length === 0) throw new Error("Aprove pelo menos um conceito que ainda não tenha roteiro.");
  const usados = await metodosAtuais(lote.clienteId);
  const estimativa = await estimarEscrita(loteId, pendentes.length, usados);
  if (modo === "lote" && estimativa.loteMax > ESCRITA.tetoUsd) {
    throw new Error("O lote passaria do teto de US$ 1. Aprove menos conceitos de uma vez.");
  }
  const [execucao] = await novaExecucao(db, {
      clienteId: lote.clienteId,
      tipo: modo === "lote" ? "escrita_lote" : "escrita",
      status: "rodando",
      modelo: ESCRITA.modelo,
      parametros: {
        loteId,
        conceitoIds: pendentes,
        modo,
        ...usados,
        // Versão do pedido do redator (D74, item 10).
        pedido: ESCRITA.pedidoPadrao,
        tetoUsd: modo === "lote" ? estimativa.loteMax : Math.min(ESCRITA.tetoUsd, estimativa.imediatoMax),
      },
    }, [cargaDoRoteiro()]);
  after(() => (modo === "lote" ? executarEscritaLote(execucao.id) : executarEscritaImediata(execucao.id)));
  revalidatePath("/clientes/[id]", "layout");
}

export async function reescreverRoteiro(conceitoId: string, instrucao: string) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const db = await getDb();
  const [d] = await db.select().from(conceitos).where(eq(conceitos.id, conceitoId));
  if (!d) throw new Error("Conceito não encontrado.");
  const [lote] = await db.select().from(lotes).where(eq(lotes.id, d.loteId));
  await semExecucaoRodando(lote.clienteId);
  const usados = await metodosAtuais(lote.clienteId);
  const estimativa = await estimarEscrita(d.loteId, 1, usados);
  const [execucao] = await novaExecucao(db, {
      clienteId: lote.clienteId,
      tipo: "escrita",
      status: "rodando",
      modelo: ESCRITA.modelo,
      parametros: {
        loteId: d.loteId,
        conceitoIds: [conceitoId],
        modo: "imediato",
        ...usados,
        instrucao: instrucao.trim().slice(0, 1500) || null,
        pedido: ESCRITA.pedidoPadrao,
        tetoUsd: estimativa.imediatoMax,
      },
    }, [cargaDoRoteiro()]);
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
    .innerJoin(conceitos, eq(roteiros.conceitoId, conceitos.id))
    .innerJoin(lotes, eq(conceitos.loteId, lotes.id))
    .where(eq(roteiros.id, roteiroId));
  if (linha) revalidatePath("/clientes/[id]", "layout");
}

// ---------- Exclusão (D44) ----------
// Apaga de verdade, sem desfazer. O banco leva junto o que depende: lote apaga os conceitos, conceito apaga os roteiros.
// Nada é excluído com execução rodando no cliente: uma escrita em andamento gravaria em linhas que sumiram.

export async function excluirLote(loteId: string) {
  const db = await getDb();
  const [lote] = await db.select({ clienteId: lotes.clienteId }).from(lotes).where(eq(lotes.id, loteId));
  if (!lote) throw new Error("Lote não encontrado.");
  await semExecucaoRodando(lote.clienteId);
  await db.delete(lotes).where(eq(lotes.id, loteId));
  revalidatePath("/clientes/[id]", "layout");
}

export async function excluirConceito(conceitoId: string) {
  const clienteId = await clienteDoConceito(conceitoId);
  if (!clienteId) throw new Error("Conceito não encontrado.");
  await semExecucaoRodando(clienteId);
  const db = await getDb();
  await db.delete(conceitos).where(eq(conceitos.id, conceitoId));
  revalidatePath("/clientes/[id]", "layout");
}

// Apaga todas as versões do roteiro de um conceito. O conceito continua aprovado e volta a ficar sem roteiro.
export async function excluirRoteiro(conceitoId: string) {
  const clienteId = await clienteDoConceito(conceitoId);
  if (!clienteId) throw new Error("Conceito não encontrado.");
  await semExecucaoRodando(clienteId);
  const db = await getDb();
  await db.delete(roteiros).where(eq(roteiros.conceitoId, conceitoId));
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
