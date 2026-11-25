// Formatação de data e hora igual no servidor e no navegador.
// toLocaleString("pt-BR") sai diferente no Node e no navegador e quebra a hidratação do React.

const dois = (n: number) => String(n).padStart(2, "0");

export function dataHora(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

export function hora(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return `${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`;
}

// Números no padrão brasileiro, montados à mão pelo mesmo motivo (Intl pode sair diferente no Node e no navegador).
function milhares(inteiro: string): string {
  return inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function numero(valor: number, casas = 0): string {
  const negativo = valor < 0;
  const [int, dec] = Math.abs(valor).toFixed(casas).split(".");
  return `${negativo ? "-" : ""}${milhares(int)}${dec ? `,${dec}` : ""}`;
}

const SIMBOLO: Record<string, string> = { BRL: "R$", USD: "US$", EUR: "€" };

export function dinheiro(valor: number, moeda = "BRL"): string {
  return `${SIMBOLO[moeda] ?? moeda} ${numero(valor, 2)}`;
}

// Para eixos de gráfico: R$ 0, R$ 250, R$ 1,2 mil.
export function dinheiroCurto(valor: number, moeda = "BRL"): string {
  const s = SIMBOLO[moeda] ?? moeda;
  if (Math.abs(valor) >= 1_000_000) return `${s} ${numero(valor / 1_000_000, 1)} mi`;
  if (Math.abs(valor) >= 10_000) return `${s} ${numero(valor / 1000, 0)} mil`;
  if (Math.abs(valor) >= 1000) return `${s} ${numero(valor / 1000, 1)} mil`;
  return `${s} ${numero(valor, valor < 10 && valor % 1 !== 0 ? 2 : 0)}`;
}

export function percentual(valor: number, casas = 1): string {
  return `${numero(valor * 100, casas)}%`;
}

// "2026-11-18" -> "18/11"
export function diaMes(data: string): string {
  return `${data.slice(8, 10)}/${data.slice(5, 7)}`;
}
