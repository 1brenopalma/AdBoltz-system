import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, campanhas, conceitos, lotes, roteiros, type Conceito } from "@/db/schema";
import type { AnaliseGuardada } from "@/lib/analise";
import { NOME_MIDIA, type PedidoLote } from "@/lib/conceitos";
import { dataHora } from "@/lib/formato";
import { personasAtivas } from "@/lib/personas";

type Roteiro = typeof roteiros.$inferSelect;

// Um lote com tudo o que a tela Copy mostra dele: os conceitos, as versões dos roteiros e as contagens.
export type LoteCompleto = {
  id: string;
  titulo: string;
  // Número do lote no cliente (L1, L2...); nulo só se a migração da D62 não rodou.
  numero: number | null;
  criadoEm: Date;
  campanha: string | null;
  pedido: PedidoLote;
  // Nomes das personas da análise que o lote usou (vazio em análise antiga).
  personas: string[];
  conceitos: Conceito[];
  // Versões dos roteiros dos conceitos aprovados, a mais nova primeiro.
  versoes: Roteiro[];
  // Situação do roteiro de cada conceito aprovado: o status da versão mais nova, ou null se ainda não há roteiro.
  roteiroDe: Map<string, string | null>;
  paraDecidir: number;
  aprovados: number;
  semRoteiro: number;
  aRevisar: number;
  roteirosAprovados: number;
  roteirosReprovados: number;
};

// Nome do lote na tela: o número do lote no cliente (o mesmo do código do anúncio, D62), a campanha (ou
// "Oferta padrão") e o dia em que foi pedido.
export function tituloDoLote(numero: number | null, campanha: string | null, criadoEm: Date): string {
  return `${numero ? `L${numero} · ` : ""}${campanha ?? "Oferta padrão"} · ${dataHora(criadoEm).slice(0, 5)}`;
}

// As mídias pedidas no lote, por extenso.
export function midiasDoPedido(pedido: PedidoLote): string {
  return [...new Set((pedido.midias ?? []).map((m) => NOME_MIDIA[m] ?? m))].join(", ");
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
  // Personas para escolher no conceito: as ativas do cliente (D68); sem personas na tabela, as da análise do lote.
  const ativas = (await personasAtivas(clienteId)).map((p) => p.nome);
  const todos = await db
    .select()
    .from(conceitos)
    .where(inArray(conceitos.loteId, lista.map((l) => l.id)))
    .orderBy(conceitos.ordem);
  const idsAprovados = todos.filter((c) => c.status === "aprovado").map((c) => c.id);
  const versoes = idsAprovados.length
    ? await db.select().from(roteiros).where(inArray(roteiros.conceitoId, idsAprovados)).orderBy(desc(roteiros.versao))
    : [];

  return lista.map((l) => {
    const doLote = todos.filter((c) => c.loteId === l.id);
    const aprovados = doLote.filter((c) => c.status === "aprovado");
    const ids = new Set(aprovados.map((c) => c.id));
    const versoesDoLote = versoes.filter((v) => ids.has(v.conceitoId));
    const roteiroDe = new Map<string, string | null>(aprovados.map((c) => [c.id, null]));
    for (const v of versoesDoLote) if (roteiroDe.get(v.conceitoId) === null) roteiroDe.set(v.conceitoId, v.status);
    const estados = [...roteiroDe.values()];
    const campanha = l.campanhaId ? (nomes.get(l.campanhaId) ?? null) : null;
    return {
      id: l.id,
      titulo: tituloDoLote(l.numero, campanha, l.criadoEm),
      numero: l.numero,
      criadoEm: l.criadoEm,
      campanha,
      pedido: l.pedido as PedidoLote,
      personas: ativas.length ? ativas : ((l.analiseId ? personas.get(l.analiseId) : null) ?? []),
      conceitos: doLote,
      versoes: versoesDoLote,
      roteiroDe,
      paraDecidir: doLote.filter((c) => c.status === "proposto").length,
      aprovados: aprovados.length,
      semRoteiro: estados.filter((s) => s === null).length,
      aRevisar: estados.filter((s) => s === "a_revisar").length,
      roteirosAprovados: estados.filter((s) => s === "aprovado").length,
      roteirosReprovados: estados.filter((s) => s === "reprovado").length,
    };
  });
}
