import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { itensAnalise, itensPersonas, personas } from "@/db/schema";

// Dores, desejos, objeções e reclamações ligados a personas (D79), muitos para muitos. O conceito só usa os itens
// ligados à persona dele, e a persona sem item ligado não entra no lote. Ligação com `proposta` (do "Ligar com o
// Claude") ainda não vale: espera o Breno aprovar.

export type LigacaoItemPersona = typeof itensPersonas.$inferSelect;
export type OrigemLigacao = "evidencias" | "claude" | "sugerir" | "breno";

// Todas as ligações das personas e dos itens do cliente (inclusive as propostas).
export async function ligacoesDoCliente(clienteId: string): Promise<LigacaoItemPersona[]> {
  const db = await getDb();
  return db
    .select({
      itemId: itensPersonas.itemId,
      personaId: itensPersonas.personaId,
      proposta: itensPersonas.proposta,
      origem: itensPersonas.origem,
      porque: itensPersonas.porque,
      criadoEm: itensPersonas.criadoEm,
    })
    .from(itensPersonas)
    .innerJoin(itensAnalise, eq(itensAnalise.id, itensPersonas.itemId))
    .where(eq(itensAnalise.clienteId, clienteId));
}

// Por persona, os ids dos itens ligados que valem (sem as propostas).
export async function itensPorPersona(clienteId: string): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>();
  for (const l of await ligacoesDoCliente(clienteId)) {
    if (l.proposta) continue;
    mapa.set(l.personaId, [...(mapa.get(l.personaId) ?? []), l.itemId]);
  }
  return mapa;
}

// Ligação automática, sem custo (D79): cada item atual com cada persona atual do cliente com quem partilha pelo menos
// uma evidência. Não mexe nas ligações que já existem, e as desligadas à mão (`itens_analise.desligadas`) não voltam.
// Devolve quantas ligações novas.
export async function ligarPorEvidencias(clienteId: string): Promise<number> {
  const db = await getDb();
  const r = await db.execute(sql`
    INSERT INTO "itens_personas" ("item_id", "persona_id", "proposta", "origem")
    SELECT i.id, p.id, false, 'evidencias'
    FROM "itens_analise" i
    JOIN "personas" p ON p.cliente_id = i.cliente_id
    WHERE i.cliente_id = ${clienteId} AND i.arquivado_em IS NULL AND p.arquivada_em IS NULL
      AND NOT i.desligadas @> jsonb_build_array(p.id::text)
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(i.evidencia_ids) a
        JOIN jsonb_array_elements_text(p.evidencia_ids) b ON a.value = b.value
      )
    ON CONFLICT DO NOTHING
    RETURNING "item_id"`);
  return (r as unknown as { rows?: unknown[] }).rows?.length ?? 0;
}

async function itemDoCliente(itemId: string) {
  const db = await getDb();
  const [i] = await db.select().from(itensAnalise).where(eq(itensAnalise.id, itemId));
  if (!i) throw new Error("Item não encontrado.");
  return i;
}

async function personaDoCliente(personaId: string, clienteId: string) {
  const db = await getDb();
  const [p] = await db.select({ id: personas.id, clienteId: personas.clienteId }).from(personas).where(eq(personas.id, personaId));
  if (!p || p.clienteId !== clienteId) throw new Error("A persona não é deste cliente.");
  return p;
}

// Liga à mão (tela ou chat). Ligação proposta que já existia vira aprovada.
export async function ligarItemPersona(itemId: string, personaId: string, origem: OrigemLigacao = "breno") {
  const i = await itemDoCliente(itemId);
  await personaDoCliente(personaId, i.clienteId);
  const db = await getDb();
  await db
    .insert(itensPersonas)
    .values({ itemId, personaId, origem, proposta: false })
    .onConflictDoUpdate({ target: [itensPersonas.itemId, itensPersonas.personaId], set: { proposta: false } });
  await lembrarDesligada(itemId, personaId, false);
}

// Desliga (ou recusa a proposta). Fica anotado no item, para a ligação automática por evidência não religar.
export async function desligarItemPersona(itemId: string, personaId: string) {
  await itemDoCliente(itemId);
  const db = await getDb();
  await db.delete(itensPersonas).where(and(eq(itensPersonas.itemId, itemId), eq(itensPersonas.personaId, personaId)));
  await lembrarDesligada(itemId, personaId, true);
}

// As personas desligadas à mão ficam no item, para a ligação automática por evidência não religar.
async function lembrarDesligada(itemId: string, personaId: string, desligada: boolean) {
  const db = await getDb();
  const [i] = await db.select({ desligadas: itensAnalise.desligadas }).from(itensAnalise).where(eq(itensAnalise.id, itemId));
  const lista = new Set(i?.desligadas ?? []);
  if (desligada === lista.has(personaId)) return;
  if (desligada) lista.add(personaId);
  else lista.delete(personaId);
  await db.update(itensAnalise).set({ desligadas: [...lista] }).where(eq(itensAnalise.id, itemId));
}

export async function aprovarLigacao(itemId: string, personaId: string) {
  const db = await getDb();
  await db.update(itensPersonas).set({ proposta: false }).where(and(eq(itensPersonas.itemId, itemId), eq(itensPersonas.personaId, personaId)));
}

// Aprova de uma vez as ligações propostas do cliente. Devolve quantas.
export async function aprovarLigacoesPropostas(clienteId: string): Promise<number> {
  const db = await getDb();
  const doCliente = db.select({ id: itensAnalise.id }).from(itensAnalise).where(eq(itensAnalise.clienteId, clienteId));
  const feitas = await db
    .update(itensPersonas)
    .set({ proposta: false })
    .where(and(eq(itensPersonas.proposta, true), inArray(itensPersonas.itemId, doCliente)))
    .returning({ itemId: itensPersonas.itemId });
  return feitas.length;
}

// Personas com pelo menos uma dor, desejo ou objeção ligada que vale (item atual, não proposto, ligação aprovada).
// `temItens`: o cliente tem itens na tabela; sem eles (cliente anterior à D76), a regra da D79 não se aplica.
export async function personasComItens(clienteId: string): Promise<{ ids: Set<string>; temItens: boolean }> {
  const db = await getDb();
  const atuais = await db
    .select({ id: itensAnalise.id })
    .from(itensAnalise)
    .where(and(eq(itensAnalise.clienteId, clienteId), isNull(itensAnalise.arquivadoEm), eq(itensAnalise.proposta, false), sql`${itensAnalise.tipo} <> 'reclamacao'`));
  const valem = new Set(atuais.map((i) => i.id));
  const ids = new Set((await ligacoesDoCliente(clienteId)).filter((l) => !l.proposta && valem.has(l.itemId)).map((l) => l.personaId));
  return { ids, temItens: atuais.length > 0 };
}

// Itens atuais (não arquivados, não propostos) sem nenhuma ligação que valha, fora as reclamações.
export async function itensSemPersona(clienteId: string) {
  const db = await getDb();
  const atuais = await db
    .select()
    .from(itensAnalise)
    .where(and(eq(itensAnalise.clienteId, clienteId), isNull(itensAnalise.arquivadoEm), eq(itensAnalise.proposta, false)));
  const ligados = new Set((await ligacoesDoCliente(clienteId)).map((l) => l.itemId));
  return atuais.filter((i) => !ligados.has(i.id));
}

// Contagem por cliente para o relatório: itens atuais (sem reclamação), quantos têm persona e quantos não.
export async function resumoDaLigacao(clienteId: string) {
  const db = await getDb();
  const atuais = await db
    .select({ id: itensAnalise.id, tipo: itensAnalise.tipo })
    .from(itensAnalise)
    .where(and(eq(itensAnalise.clienteId, clienteId), isNull(itensAnalise.arquivadoEm), eq(itensAnalise.proposta, false)));
  const valem = new Set((await ligacoesDoCliente(clienteId)).filter((l) => !l.proposta).map((l) => l.itemId));
  const motivos = atuais.filter((i) => i.tipo !== "reclamacao");
  return {
    itens: motivos.length,
    ligados: motivos.filter((i) => valem.has(i.id)).length,
    reclamacoes: atuais.length - motivos.length,
    reclamacoesLigadas: atuais.filter((i) => i.tipo === "reclamacao" && valem.has(i.id)).length,
  };
}

registrarCarga("src/lib/itens-personas.ts");
