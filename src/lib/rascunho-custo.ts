// Custo do rascunho da ficha do produto (D69, parte 3), sem banco: a tela recalcula ao marcar e desmarcar páginas.
import { PRECOS, tokensDe } from "@/lib/precos";

export const RASCUNHO_FICHA = {
  modelo: "claude-sonnet-5-5",
  // O Sonnet 5.5 raciocina por padrão (esforço "high") e o raciocínio conta neste limite: na primeira execução
  // (2026-11-30) ele gastou quase 10 mil dos 12 mil tokens pensando e o JSON veio cortado. Esforço "low" e mais folga; o Breno subiu para "medium" (separar preço de oferta, ler condições e achar contradição pedem raciocínio que o código não confere).
  esforco: "medium" as const,
  maxTokensSaida: 16000,
  tetoUsd: 0.3,
  // Páginas lidas além da home.
  maxPaginas: 10,
  // Corte por página no pedido (as de produto do UOL Host têm de 2 a 15 mil caracteres).
  caracteresPorPagina: 16000,
};

// Máximo do Claude para um pedido com tantos caracteres (páginas, texto de sistema e ficha atual).
export function custoMaximoClaude(caracteres: number): number {
  const p = PRECOS[RASCUNHO_FICHA.modelo];
  return (p.entrada * (tokensDe(caracteres) + 1500) + p.saida * RASCUNHO_FICHA.maxTokensSaida) / 1_000_000;
}

export type PaginaPrevista = { url: string; titulo: string; caracteres: number; lida: boolean; motivo?: string };

export type PreviaRascunho = {
  paginas: PaginaPrevista[];
  // Caracteres fixos do pedido (texto de sistema e ficha atual).
  fixoCaracteres: number;
  // Leitura pelo navegador da Apify, por página bloqueada: estimativa média e teto.
  navegador: { estimado: number; teto: number };
};

// Esperado e máximo para as páginas marcadas. Esperado: a entrada inteira e um terço da saída máxima, mais as
// leituras pelo navegador pela média. Máximo: saída máxima e o teto de cada leitura pelo navegador, nunca acima do teto.
export function estimarRascunho(previa: PreviaRascunho, urls: string[]): { esperado: number; maximo: number; bloqueadas: number } {
  const marcadas = previa.paginas.filter((p) => urls.includes(p.url));
  const caracteres =
    previa.fixoCaracteres +
    marcadas.reduce((s, p) => s + Math.min(p.caracteres || RASCUNHO_FICHA.caracteresPorPagina, RASCUNHO_FICHA.caracteresPorPagina), 0);
  const bloqueadas = marcadas.filter((p) => !p.lida).length;
  const preco = PRECOS[RASCUNHO_FICHA.modelo];
  const esperado = (preco.entrada * tokensDe(caracteres) + (preco.saida * RASCUNHO_FICHA.maxTokensSaida) / 3) / 1_000_000 + bloqueadas * previa.navegador.estimado;
  const maximo = Math.min(RASCUNHO_FICHA.tetoUsd, custoMaximoClaude(caracteres) + bloqueadas * previa.navegador.teto);
  return { esperado, maximo, bloqueadas };
}
