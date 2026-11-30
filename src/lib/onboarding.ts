import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

// Lista do que pedir ao cliente sobre quem compra (D68, P4). Sai de docs/onboarding-cliente.md, seção "Quem compra",
// para a tela e o documento não divergirem: mudou o documento, mudou a tela.

export type PedidoAoCliente = { grupo: string; itens: { informacao: string; uso: string; prioridade: string }[] };

const ARQUIVO = path.join(process.cwd(), "docs", "onboarding-cliente.md");

export async function pedidosQuemCompra(): Promise<PedidoAoCliente[]> {
  let texto: string;
  try {
    texto = await readFile(ARQUIVO, "utf8");
  } catch {
    return [];
  }
  const inicio = texto.indexOf("## Quem compra");
  if (inicio < 0) return [];
  const fim = texto.indexOf("\n## ", inicio + 3);
  const secao = texto.slice(inicio, fim < 0 ? undefined : fim);
  const grupos: PedidoAoCliente[] = [];
  for (const linha of secao.split("\n").map((l) => l.trim())) {
    const titulo = linha.match(/^\*\*(.+)\*\*$/);
    if (titulo) {
      grupos.push({ grupo: titulo[1], itens: [] });
      continue;
    }
    if (!linha.startsWith("|") || !grupos.length) continue;
    const celulas = linha.split("|").slice(1, -1).map((c) => c.trim());
    if (celulas.length < 3 || celulas[0] === "Informação" || /^-+$/.test(celulas[0].replace(/\s/g, ""))) continue;
    grupos[grupos.length - 1].itens.push({ informacao: celulas[0], uso: celulas[1], prioridade: celulas[2] });
  }
  return grupos.filter((g) => g.itens.length);
}
