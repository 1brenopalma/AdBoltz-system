// Preços oficiais em US$ por milhão de tokens, conferidos em
// platform.claude.com/docs/en/about-claude/pricing em 2026-11-09.
// O custo calculado aqui é estimativa; a fatura oficial está na Claude Console.

type Preco = {
  entrada: number;
  saida: number;
  cacheEscrita5m: number;
  cacheLeitura: number;
};

export const PRECOS: Record<string, Preco> = {
  "claude-opus-5-5": { entrada: 4, saida: 20, cacheEscrita5m: 5, cacheLeitura: 0.2 },
  "claude-sonnet-5-5": { entrada: 2, saida: 10, cacheEscrita5m: 2.5, cacheLeitura: 0.1 },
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
  const p = PRECOS[modelo];
  if (!p) throw new Error(`Modelo sem preço cadastrado: ${modelo}`);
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
