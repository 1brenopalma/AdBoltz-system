"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { definirSigla } from "@/lib/codigo-anuncio-banco";
import { analises, clientes, evidencias, execucoes } from "@/db/schema";
import { abrirExtracao, executarExtracaoMaterial, substituirColetasAnteriores } from "@/lib/material";
import { COLETA_WEB, executarColetaWeb } from "@/lib/coleta-web";
import { pararExecucaoAtiva } from "@/lib/execucoes-ativas";
import {
  COLETA_META,
  DESCOBERTA_META,
  executarColetaMeta,
  executarDescobertaMeta,
  type AlvoColeta,
} from "@/lib/coleta-meta";
import {
  ANALISE,
  carregarEvidenciasParaAnalise,
  custoMaximoAnalise,
  executarAnalise,
  tokensEstimados,
} from "@/lib/analise";

// Uso local, só o Breno. Quando houver equipe e login, toda ação aqui passa a conferir o usuário.

function texto(form: FormData, campo: string): string | null {
  const valor = form.get(campo);
  if (typeof valor !== "string") return null;
  const limpo = valor.trim();
  return limpo === "" ? null : limpo;
}

export async function criarCliente(form: FormData) {
  const nome = texto(form, "nome");
  if (!nome) throw new Error("Informe o nome do cliente.");
  const db = await getDb();
  const [novo] = await db
    .insert(clientes)
    .values({
      nome,
      site: texto(form, "site"),
      descricao: texto(form, "descricao"),
      concorrentes: texto(form, "concorrentes"),
      publico: texto(form, "publico"),
    })
    .returning({ id: clientes.id });
  revalidatePath("/", "layout");
  redirect(`/clientes/${novo.id}/estudo`);
}

export async function atualizarCliente(clienteId: string, form: FormData) {
  const nome = texto(form, "nome");
  if (!nome) throw new Error("Informe o nome do cliente.");
  const db = await getDb();
  await db
    .update(clientes)
    .set({
      nome,
      site: texto(form, "site"),
      descricao: texto(form, "descricao"),
      concorrentes: texto(form, "concorrentes"),
      publico: texto(form, "publico"),
    })
    .where(eq(clientes.id, clienteId));
  revalidatePath("/", "layout");
  redirect(`/clientes/${clienteId}/estudo`);
}

// Sigla do cliente no código do anúncio (D62). Devolve o erro em vez de lançar, para o formulário mostrar.
export async function salvarSigla(clienteId: string, sigla: string, trocar: boolean): Promise<{ erro?: string; sigla?: string }> {
  try {
    const nova = await definirSigla(clienteId, sigla, trocar);
    revalidatePath("/clientes/[id]", "layout");
    return { sigla: nova };
  } catch (erro) {
    return { erro: erro instanceof Error ? erro.message : String(erro) };
  }
}

export async function iniciarColetaWeb(clienteId: string) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  }
  const db = await getDb();
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(
      and(
        eq(execucoes.clienteId, clienteId),
        eq(execucoes.tipo, "coleta_web"),
        eq(execucoes.status, "rodando"),
      ),
    );
  if (emAndamento.length > 0) return;

  const [execucao] = await db
    .insert(execucoes)
    .values({
      clienteId,
      tipo: "coleta_web",
      status: "rodando",
      modelo: COLETA_WEB.modelo,
      parametros: {
        tetoUsd: COLETA_WEB.tetoUsd,
        buscasPorCategoria: COLETA_WEB.buscasPorCategoria,
        leiturasPorCategoria: COLETA_WEB.leiturasPorCategoria,
      },
    })
    .returning({ id: execucoes.id });

  // Roda depois de responder à tela; a página acompanha o andamento pelo banco.
  after(() => executarColetaWeb(execucao.id));
  revalidatePath("/clientes/[id]", "layout");
}

// Anunciante pelo nome (texto) ou pela página (nome + código, vindo da descoberta).
export async function iniciarColetaMeta(clienteId: string, anunciantes: AlvoColeta[]) {
  if (!process.env.APIFY_TOKEN) {
    throw new Error("Falta a chave APIFY_TOKEN no arquivo .env.local.");
  }
  const vistos = new Set<string>();
  const lista: AlvoColeta[] = [];
  for (const a of anunciantes) {
    const alvo: AlvoColeta | null =
      typeof a === "string"
        ? a.trim() || null
        : "paginaId" in a && /^\d+$/.test(a.paginaId) && a.nome.trim()
          ? { nome: a.nome.trim(), paginaId: a.paginaId }
          : null;
    const chave = alvo === null ? "" : typeof alvo === "string" ? alvo.toLowerCase() : alvo.paginaId;
    if (!alvo || vistos.has(chave)) continue;
    vistos.add(chave);
    lista.push(alvo);
  }
  lista.splice(COLETA_META.maxAnunciantes);
  if (lista.length === 0) throw new Error("Informe pelo menos um anunciante.");
  const db = await getDb();
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (emAndamento.length > 0) throw new Error("Já há uma execução rodando para este cliente.");

  const [execucao] = await db
    .insert(execucoes)
    .values({
      clienteId,
      tipo: "coleta_meta",
      status: "rodando",
      modelo: COLETA_META.ator,
      parametros: { tetoUsd: COLETA_META.tetoUsd, anunciantes: lista },
    })
    .returning({ id: execucoes.id });

  after(() => executarColetaMeta(execucao.id));
  revalidatePath("/clientes/[id]", "layout");
}

export async function iniciarDescobertaMeta(clienteId: string, termos: string[]) {
  if (!process.env.APIFY_TOKEN) {
    throw new Error("Falta a chave APIFY_TOKEN no arquivo .env.local.");
  }
  const lista = [...new Set(termos.map((t) => t.trim()).filter(Boolean))].slice(0, DESCOBERTA_META.maxTermos);
  if (lista.length === 0) throw new Error("Informe pelo menos um termo.");
  const db = await getDb();
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (emAndamento.length > 0) throw new Error("Já há uma execução rodando para este cliente.");

  const [execucao] = await db
    .insert(execucoes)
    .values({
      clienteId,
      tipo: "descoberta_meta",
      status: "rodando",
      modelo: COLETA_META.ator,
      parametros: { tetoUsd: DESCOBERTA_META.tetoUsd, termos: lista },
    })
    .returning({ id: execucoes.id });

  after(() => executarDescobertaMeta(execucao.id));
  revalidatePath("/clientes/[id]", "layout");
}

export async function iniciarAnalise(clienteId: string) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  }
  const db = await getDb();
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (emAndamento.length > 0) throw new Error("Já há uma execução rodando para este cliente.");

  const lista = await carregarEvidenciasParaAnalise(clienteId);
  if (lista.length === 0) throw new Error("Rode a coleta antes: não há evidências para analisar.");

  const [execucao] = await db
    .insert(execucoes)
    .values({
      clienteId,
      tipo: "analise",
      status: "rodando",
      modelo: ANALISE.modelo,
      parametros: { tetoUsd: custoMaximoAnalise(tokensEstimados(lista)), evidencias: lista.length },
    })
    .returning({ id: execucoes.id });

  after(() => executarAnalise(execucao.id));
  revalidatePath("/clientes/[id]", "layout");
}

export async function iniciarExtracaoMaterial(materialId: string) {
  const r = await abrirExtracao(materialId);
  if ("motivo" in r) throw new Error(r.motivo);
  after(() => executarExtracaoMaterial(r.execucaoId));
  revalidatePath("/clientes/[id]", "layout");
}

// Coleta comentários do YouTube pela API oficial (grátis, por isso a coleta não vira execução) e guarda como
// material de falas do público. A extração das evidências (paga) começa em seguida (D45). Devolve o resumo.
export async function coletarYoutubeAcao(clienteId: string, termos: string[], links: string[]): Promise<string> {
  const { coletarYoutube } = await import("@/lib/coleta-publico");
  const r = await coletarYoutube(clienteId, { termos, links });
  const extracao = await abrirExtracao(r.materialId);
  if ("execucaoId" in extracao) {
    after(async () => {
      await executarExtracaoMaterial(extracao.execucaoId);
      await substituirColetasAnteriores(r.materialId);
    });
  }
  revalidatePath("/clientes/[id]", "layout");
  const guardado = `${r.comentarios} comentários de ${r.videos} vídeos guardados${r.semComentarios ? ` (${r.semComentarios} vídeos sem comentário útil ficaram de fora)` : ""}.`;
  return "execucaoId" in extracao
    ? `${guardado} A extração das evidências já começou.`
    : `${guardado} A extração não começou: ${extracao.motivo} Use "Extrair evidências" no arquivo, na pasta Cliente.`;
}

// Coleta paga da fala do público pela Apify (Reclame Aqui ou avaliações do Google). Vira execução, com teto.
// Quando termina, a extração das evidências do que foi coletado começa sozinha, como outra execução (D45).
export async function iniciarColetaPublico(
  clienteId: string,
  fonte: string,
  alvosBrutos: { url: string; doCliente: boolean }[],
  quantidadeBruta: number,
) {
  if (!process.env.APIFY_TOKEN) throw new Error("Falta a chave APIFY_TOKEN no arquivo .env.local.");
  const { custoMaximoColetaPublico, executarColetaPublico, FONTES_PUBLICO, validarPedidoPublico } = await import(
    "@/lib/coleta-publico"
  );
  if (!(fonte in FONTES_PUBLICO)) throw new Error("Fonte desconhecida.");
  const f = fonte as keyof typeof FONTES_PUBLICO;
  const { alvos, quantidade } = validarPedidoPublico(f, alvosBrutos, quantidadeBruta);
  const db = await getDb();
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (emAndamento.length > 0) throw new Error("Já há uma execução rodando para este cliente.");

  const [execucao] = await db
    .insert(execucoes)
    .values({
      clienteId,
      tipo: "coleta_publico",
      status: "rodando",
      modelo: FONTES_PUBLICO[f].ator,
      parametros: { fonte: f, alvos, quantidade, tetoUsd: custoMaximoColetaPublico(f, alvos.length, quantidade) },
    })
    .returning({ id: execucoes.id });

  after(async () => {
    const materialId = await executarColetaPublico(execucao.id);
    if (!materialId) return;
    const extracao = await abrirExtracao(materialId);
    if (!("execucaoId" in extracao)) return;
    await executarExtracaoMaterial(extracao.execucaoId);
    await substituirColetasAnteriores(materialId);
  });
  revalidatePath("/clientes/[id]", "layout");
}

// Exclui uma execução terminada e o passo a passo dela.
// Com levarDados, exclui também os trechos de evidência ou a análise que ela gerou.
export async function excluirExecucao(execucaoId: string, levarDados: boolean) {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  if (execucao.status === "rodando") throw new Error("Pare a execução antes de excluir.");
  if (levarDados) {
    await db.delete(evidencias).where(eq(evidencias.execucaoId, execucaoId));
    await db.delete(analises).where(eq(analises.execucaoId, execucaoId));
  }
  await db.delete(execucoes).where(eq(execucoes.id, execucaoId));
  revalidatePath("/clientes/[id]", "layout");
}

export async function pararExecucao(execucaoId: string) {
  // Se está rodando neste processo, corta a chamada; a própria execução registra a parada.
  if (pararExecucaoAtiva(execucaoId)) return;
  // Se não está (ex.: servidor reiniciado), só marca como interrompida.
  const db = await getDb();
  await db
    .update(execucoes)
    .set({ status: "interrompida", concluidoEm: new Date(), erro: "Parada por você." })
    .where(and(eq(execucoes.id, execucaoId), eq(execucoes.status, "rodando")));
}
