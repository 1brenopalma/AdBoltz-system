import type { Execucao } from "@/db/schema";
import type { ResumoExecucao } from "@/components/painel-execucao";

// Nome de cada tipo de execução nas telas.
export const TITULO_TIPO: Record<string, string> = {
  coleta_web: "Coleta de sites e notícias",
  coleta_meta: "Coleta de anúncios da Meta",
  descoberta_meta: "Descoberta de anunciantes da Meta",
  analise: "Análise da pesquisa",
  refazer_personas: "Refazer personas",
  sugerir_personas: "Sugerir personas",
  ligacao_evidencias: "Ligação de evidências",
  rascunho_ficha: "Rascunho da ficha do produto",
  extracao_material: "Evidências de material",
  coleta_publico: "Coleta de falas do público",
  preparo_fontes: "Preparo das fontes da coleta",
  conceitos: "Criação de conceitos",
  escrita: "Escrita de roteiros (imediata)",
  escrita_lote: "Escrita de roteiros (na fila)",
  checagem_chat: "Checagem de roteiro escrito no chat",
  conferencia_esquema: "Conferência do esquema",
  teste_checagem: "Teste da checagem",
};

export function paraPainel(e: Execucao): ResumoExecucao {
  const parametros = (e.parametros ?? {}) as {
    tetoUsd?: number;
    buscasPorCategoria?: number;
    commit?: string | null;
    alteradosSemCommit?: string[];
    totalAlteradosSemCommit?: number;
    servidorVelho?: string[];
  };
  return {
    id: e.id,
    titulo: TITULO_TIPO[e.tipo] ?? e.tipo,
    status: e.status,
    modelo: e.modelo,
    custoUsd: e.custoUsd,
    tetoUsd: parametros.tetoUsd ?? null,
    buscasPorCategoria: parametros.buscasPorCategoria ?? null,
    iniciadoEm: e.iniciadoEm.toISOString(),
    concluidoEm: e.concluidoEm ? e.concluidoEm.toISOString() : null,
    buscas: e.buscas,
    leituras: e.leituras,
    tokensEntrada: e.tokensEntrada,
    tokensSaida: e.tokensSaida,
    tokensCacheEscrita: e.tokensCacheEscrita,
    tokensCacheLeitura: e.tokensCacheLeitura,
    resumo: e.resumo,
    erro: e.erro,
    // Execuções de antes de 2026-12-02 não guardam o commit.
    commit: parametros.commit ?? null,
    alteradosSemCommit: parametros.alteradosSemCommit ?? [],
    totalAlteradosSemCommit: parametros.totalAlteradosSemCommit ?? 0,
    servidorVelho: parametros.servidorVelho ?? [],
  };
}
