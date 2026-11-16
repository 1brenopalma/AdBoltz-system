import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { campanhas, materiais, type Campanha } from "@/db/schema";

// Campanha pontual (Black Friday, aniversário...): oferta, regras e materiais que valem só nos lotes dela.
// Os materiais da campanha entram inteiros no contexto (briefing costuma ser curto), sem extração paga.

export const CAMPANHA = {
  // Teto do texto dos materiais de uma campanha no contexto (cerca de 10 mil tokens).
  caracteresMateriais: 40_000,
};

export type SituacaoCampanha = "no ar" | "agendada" | "encerrada" | "sem data";

export function situacaoCampanha(c: Pick<Campanha, "inicio" | "fim">, hoje = new Date()): SituacaoCampanha {
  const dia = hoje.toISOString().slice(0, 10);
  if (!c.inicio && !c.fim) return "sem data";
  if (c.inicio && dia < c.inicio) return "agendada";
  if (c.fim && dia > c.fim) return "encerrada";
  return "no ar";
}

function dataBr(d: string | null) {
  return d ? d.split("-").reverse().join("/") : null;
}

export function periodoCampanha(c: Pick<Campanha, "inicio" | "fim">): string {
  const i = dataBr(c.inicio);
  const f = dataBr(c.fim);
  if (i && f) return `${i} a ${f}`;
  if (i) return `a partir de ${i}`;
  if (f) return `até ${f}`;
  return "sem data";
}

// Texto da campanha para o Claude: oferta, regras e materiais. Nulo quando o lote não é de campanha.
export async function blocoCampanha(campanhaId: string | null | undefined): Promise<string | null> {
  if (!campanhaId) return null;
  const db = await getDb();
  const [c] = await db.select().from(campanhas).where(eq(campanhas.id, campanhaId));
  if (!c) return null;
  const lista = await db
    .select({ nome: materiais.nome, descricao: materiais.descricao, texto: materiais.texto })
    .from(materiais)
    .where(eq(materiais.campanhaId, campanhaId))
    .orderBy(asc(materiais.criadoEm));

  let restante = CAMPANHA.caracteresMateriais;
  const blocos: string[] = [];
  for (const m of lista) {
    if (restante <= 0) break;
    const texto = m.texto.length > restante ? `${m.texto.slice(0, restante)}\n[cortado]` : m.texto;
    restante -= texto.length;
    blocos.push(`## Material: ${m.descricao?.trim() || m.nome}\n${texto}`);
  }

  return [
    `# CAMPANHA: ${c.nome} (${periodoCampanha(c)})`,
    "Este lote é desta campanha. Todos os criativos vendem a oferta da campanha. Os fatos da campanha valem acima dos fatos da base quando conflitarem (preço, condição, prazo). Para citar um fato da campanha, use o código CAMPANHA.",
    `## Oferta da campanha\n${c.oferta.trim() || "Não informada."}`,
    `## Regras da campanha\n${c.regras.trim() || "Nenhuma regra específica."}`,
    ...blocos,
  ].join("\n\n");
}
