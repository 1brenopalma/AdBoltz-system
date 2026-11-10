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
