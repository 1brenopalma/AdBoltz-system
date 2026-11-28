import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { execucoes } from "@/db/schema";
import { ANALISE, carregarEvidenciasParaAnalise, custoMaximoAnalise, executarAnalise, tokensEstimados } from "@/lib/analise";
import { COLETA_META, executarColetaMeta, type AlvoColeta } from "@/lib/coleta-meta";
import { COLETA_WEB, executarColetaWeb, tetoDaColetaWeb } from "@/lib/coleta-web";
import { custoMaximoColetaPublico, executarColetaPublico, FONTES_PUBLICO, type AlvoPublico, type FontePublico } from "@/lib/coleta-publico";
import { abrirExtracao, executarExtracaoMaterial, substituirColetasAnteriores } from "@/lib/material";

// Várias fontes marcadas de uma vez (D45). Cada cliente só roda uma execução por vez, então as fontes marcadas
// viram uma fila: cada passo abre a própria execução (com custo, passo a passo e botão Parar) quando chega a vez.
export type PassoFila =
  | { tipo: "extracao"; materialId: string }
  | { tipo: "publico"; fonte: FontePublico; alvos: AlvoPublico[]; quantidade: number }
  | { tipo: "meta"; anunciantes: AlvoColeta[] }
  // As partes marcadas da coleta pela navegação rodam numa execução só.
  | { tipo: "web"; categorias: string[] }
  // Sempre o último passo: lê tudo o que o cliente tem, inclusive o que acabou de entrar.
  | { tipo: "analise" };

async function ocupado(clienteId: string): Promise<boolean> {
  const db = await getDb();
  const rodando = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  return rodando.length > 0;
}

async function parada(execucaoId: string): Promise<boolean> {
  const db = await getDb();
  const [e] = await db.select({ status: execucoes.status }).from(execucoes).where(eq(execucoes.id, execucaoId));
  return e?.status === "interrompida";
}

// Roda a extração de um material. Devolve false quando a fila deve parar (o Breno parou a execução).
async function extrair(materialId: string): Promise<boolean> {
  const extracao = await abrirExtracao(materialId);
  // Sem conseguir começar, o arquivo fica "sem extrair" na pasta Cliente; a fila segue.
  if (!("execucaoId" in extracao)) return true;
  await executarExtracaoMaterial(extracao.execucaoId);
  await substituirColetasAnteriores(materialId);
  return !(await parada(extracao.execucaoId));
}

// Roda os passos um depois do outro. Erro num passo não cancela os seguintes; "Parar" cancela o resto da fila
// (inclusive a análise do fim), e a fila também para se outra execução do cliente tiver sido iniciada no meio.
export async function rodarFila(clienteId: string, fila: PassoFila[]): Promise<void> {
  const db = await getDb();
  for (const passo of fila) {
    if (await ocupado(clienteId)) return;

    if (passo.tipo === "extracao") {
      if (!(await extrair(passo.materialId))) return;
      continue;
    }

    if (passo.tipo === "publico") {
      const [execucao] = await db
        .insert(execucoes)
        .values({
          clienteId,
          tipo: "coleta_publico",
          status: "rodando",
          modelo: FONTES_PUBLICO[passo.fonte].ator,
          parametros: {
            fonte: passo.fonte,
            alvos: passo.alvos,
            quantidade: passo.quantidade,
            tetoUsd: custoMaximoColetaPublico(passo.fonte, passo.alvos.length, passo.quantidade),
          },
        })
        .returning({ id: execucoes.id });
      const materialId = await executarColetaPublico(execucao.id);
      if (await parada(execucao.id)) return;
      if (materialId && !(await extrair(materialId))) return;
      continue;
    }

    if (passo.tipo === "meta") {
      const [execucao] = await db
        .insert(execucoes)
        .values({
          clienteId,
          tipo: "coleta_meta",
          status: "rodando",
          modelo: COLETA_META.ator,
          parametros: { tetoUsd: COLETA_META.tetoUsd, anunciantes: passo.anunciantes },
        })
        .returning({ id: execucoes.id });
      await executarColetaMeta(execucao.id);
      if (await parada(execucao.id)) return;
      continue;
    }

    if (passo.tipo === "analise") {
      const lista = await carregarEvidenciasParaAnalise(clienteId);
      if (lista.length === 0) return;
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
      await executarAnalise(execucao.id);
      return;
    }

    const [execucao] = await db
      .insert(execucoes)
      .values({
        clienteId,
        tipo: "coleta_web",
        status: "rodando",
        modelo: COLETA_WEB.modelo,
        parametros: {
          tetoUsd: tetoDaColetaWeb(passo.categorias.length),
          categorias: passo.categorias,
          buscasPorCategoria: COLETA_WEB.buscasPorCategoria,
          leiturasPorCategoria: COLETA_WEB.leiturasPorCategoria,
        },
      })
      .returning({ id: execucoes.id });
    await executarColetaWeb(execucao.id);
    if (await parada(execucao.id)) return;
  }
}
