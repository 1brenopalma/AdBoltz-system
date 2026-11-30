// Preços oficiais em US$ por milhão de tokens, conferidos em
// platform.claude.com/docs/en/about-claude/pricing em 2026-11-09 (Opus e Sonnet) e 2026-11-27 (Fable e Haiku).
// O custo calculado aqui é estimativa; a fatura oficial está na Claude Console.

type Preco = {
  entrada: number;
  saida: number;
  cacheEscrita5m: number;
  cacheLeitura: number;
};

export const PRECOS: Record<string, Preco> = {
  "claude-fable-5-2": { entrada: 8, saida: 40, cacheEscrita5m: 10, cacheLeitura: 0.2 },
  "claude-opus-5-5": { entrada: 4, saida: 20, cacheEscrita5m: 5, cacheLeitura: 0.2 },
  "claude-sonnet-5-5": { entrada: 2, saida: 10, cacheEscrita5m: 2.5, cacheLeitura: 0.1 },
  // Haiku 5.5: este é o preço de pedidos com até 100 mil tokens de entrada; acima disso vale PRECOS_LONGOS.
  "claude-haiku-5-5": { entrada: 0.1, saida: 0.5, cacheEscrita5m: 0.125, cacheLeitura: 0.01 },
};

// Modelos que cobram mais quando a entrada do pedido (tokens novos, de cache lido e de cache escrito) passa do limite.
const PRECOS_LONGOS: Record<string, { acimaDe: number; preco: Preco }> = {
  "claude-haiku-5-5": { acimaDe: 100_000, preco: { entrada: 0.5, saida: 2.5, cacheEscrita5m: 0.625, cacheLeitura: 0.05 } },
};

// Busca na web: US$ 10 por mil buscas. Leitura de página (web_fetch): só tokens.
export const PRECO_BUSCA_USD = 10 / 1000;

export type Consumo = {
  entrada: number;
  saida: number;
  cacheEscrita: number;
  cacheLeitura: number;
  buscas: number;
};

export function custoUsd(modelo: string, c: Consumo): number {
  const base = PRECOS[modelo];
  if (!base) throw new Error(`Modelo sem preço cadastrado: ${modelo}`);
  // Vale para UM pedido: quem soma vários pedidos deve calcular o custo de cada um e somar os custos.
  const longo = PRECOS_LONGOS[modelo];
  const p = longo && c.entrada + c.cacheEscrita + c.cacheLeitura > longo.acimaDe ? longo.preco : base;
  const porToken = (precoPorMilhao: number, tokens: number) => (precoPorMilhao * tokens) / 1_000_000;
  return (
    porToken(p.entrada, c.entrada) +
    porToken(p.saida, c.saida) +
    porToken(p.cacheEscrita5m, c.cacheEscrita) +
    porToken(p.cacheLeitura, c.cacheLeitura) +
    c.buscas * PRECO_BUSCA_USD
  );
}

export function formatarUsd(valor: number): string {
  return `US$ ${valor.toFixed(2).replace(".", ",")}`;
}

// Caracteres por token em português, medido na pesquisa dos roteiros (D65). A conta antiga (4) subestimava a entrada
// pela metade: a tela mostrava cerca de 10 mil tokens numa criação de conceitos que usava de 18 a 27 mil.
export const CARACTERES_POR_TOKEN = 2.2;
export const tokensDe = (caracteres: number) => Math.ceil(caracteres / CARACTERES_POR_TOKEN);
