import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, evidencias } from "@/db/schema";
import type { AnaliseGuardada } from "@/lib/analise";
import { apoioDaPersona, type ApoioPersona } from "@/lib/apoio-persona";

export type PersonaComApoio = { nome: string; forca: string; consciencia: string; apoio: ApoioPersona };

// Personas da última análise do cliente, com a contagem de evidências por fonte (D68, P1). Nulo sem análise;
// lista vazia em análise anterior às personas.
export async function personasComApoio(clienteId: string): Promise<PersonaComApoio[] | null> {
  const db = await getDb();
  const [analise] = await db
    .select({ conteudo: analises.conteudo })
    .from(analises)
    .where(eq(analises.clienteId, clienteId))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  if (!analise) return null;
  const conteudo = analise.conteudo as AnaliseGuardada;
  const personas = conteudo.personas ?? [];
  const codigos = conteudo.codigos ?? {};
  const ids = [...new Set(personas.flatMap((p) => p.evidencias.map((c) => codigos[c.trim().toUpperCase()]).filter(Boolean)))];
  const fontes = ids.length
    ? new Map((await db.select({ id: evidencias.id, fonte: evidencias.fonte }).from(evidencias).where(inArray(evidencias.id, ids))).map((e) => [e.id, e.fonte]))
    : new Map<string, string>();
  return personas.map((p) => ({
    nome: p.nome,
    forca: p.forca,
    consciencia: p.consciencia,
    apoio: apoioDaPersona(p.evidencias, codigos, (id) => fontes.get(id)),
  }));
}
