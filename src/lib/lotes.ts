import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, campanhas, direcoes, lotes, roteiros } from "@/db/schema";
import type { AnaliseGuardada } from "@/lib/analise";
import { NOME_MIDIA, type PedidoLote } from "@/lib/direcao";
import { dataHora } from "@/lib/formato";

type Pauta = typeof direcoes.$inferSelect;
type Roteiro = typeof roteiros.$inferSelect;

// Um lote com tudo o que a tela Copy mostra dele: as pautas, as versões dos roteiros e as contagens.
export type LoteCompleto = {
  id: string;
  titulo: string;
  criadoEm: Date;
  campanha: string | null;
  pedido: PedidoLote;
  // Nomes das personas da análise que o lote usou (vazio em análise antiga).
  personas: string[];
  pautas: Pauta[];
  // Versões dos roteiros das pautas aprovadas, a mais nova primeiro.
  versoes: Roteiro[];
  // Situação do roteiro de cada pauta aprovada: o status da versão mais nova, ou null se ainda não há roteiro.
  roteiroDe: Map<string, string | null>;
  paraDecidir: number;
  aprovadas: number;
  semRoteiro: number;
  aRevisar: number;
  roteirosAprovados: number;
  roteirosReprovados: number;
};

// Nome do lote na tela: a campanha (ou "Oferta padrão") e o dia em que foi pedido.
export function tituloDoLote(campanha: string | null, criadoEm: Date): string {
  return `${campanha ?? "Oferta padrão"} · ${dataHora(criadoEm).slice(0, 5)}`;
}

// As mídias pedidas no lote, por extenso.
export function midiasDoPedido(pedido: PedidoLote): string {
  return [...new Set((pedido.formatos ?? []).map((m) => NOME_MIDIA[m] ?? m))].join(", ");
}

// Todos os lotes do cliente, do mais novo para o mais antigo.
export async function lotesDoCliente(clienteId: string): Promise<LoteCompleto[]> {
  const db = await getDb();
  const lista = await db.select().from(lotes).where(eq(lotes.clienteId, clienteId)).orderBy(desc(lotes.criadoEm));
  if (lista.length === 0) return [];
  const nomes = new Map(
    (await db.select({ id: campanhas.id, nome: campanhas.nome }).from(campanhas).where(eq(campanhas.clienteId, clienteId))).map((c) => [c.id, c.nome]),
  );
  const idsAnalises = [...new Set(lista.map((l) => l.analiseId).filter((x): x is string => Boolean(x)))];
  const personas = new Map(
    (idsAnalises.length ? await db.select({ id: analises.id, conteudo: analises.conteudo }).from(analises).where(inArray(analises.id, idsAnalises)) : []).map(
      (a) => [a.id, ((a.conteudo as AnaliseGuardada | null)?.personas ?? []).map((p) => p.nome)],
    ),
  );
  const pautas = await db
    .select()
    .from(direcoes)
    .where(inArray(direcoes.loteId, lista.map((l) => l.id)))
    .orderBy(direcoes.ordem);
  const idsAprovadas = pautas.filter((p) => p.status === "aprovada").map((p) => p.id);
  const versoes = idsAprovadas.length
    ? await db.select().from(roteiros).where(inArray(roteiros.direcaoId, idsAprovadas)).orderBy(desc(roteiros.versao))
    : [];

  return lista.map((l) => {
    const doLote = pautas.filter((p) => p.loteId === l.id);
    const aprovadas = doLote.filter((p) => p.status === "aprovada");
    const ids = new Set(aprovadas.map((p) => p.id));
    const versoesDoLote = versoes.filter((v) => ids.has(v.direcaoId));
    const roteiroDe = new Map<string, string | null>(aprovadas.map((p) => [p.id, null]));
    for (const v of versoesDoLote) if (roteiroDe.get(v.direcaoId) === null) roteiroDe.set(v.direcaoId, v.status);
    const estados = [...roteiroDe.values()];
    const campanha = l.campanhaId ? (nomes.get(l.campanhaId) ?? null) : null;
    return {
      id: l.id,
      titulo: tituloDoLote(campanha, l.criadoEm),
      criadoEm: l.criadoEm,
      campanha,
      pedido: l.pedido as PedidoLote,
      personas: (l.analiseId ? personas.get(l.analiseId) : null) ?? [],
      pautas: doLote,
      versoes: versoesDoLote,
      roteiroDe,
      paraDecidir: doLote.filter((p) => p.status === "proposta").length,
      aprovadas: aprovadas.length,
      semRoteiro: estados.filter((s) => s === null).length,
      aRevisar: estados.filter((s) => s === "a_revisar").length,
      roteirosAprovados: estados.filter((s) => s === "aprovado").length,
      roteirosReprovados: estados.filter((s) => s === "reprovado").length,
    };
  });
}
