import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { and, asc, desc, eq, isNotNull, isNull, max } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, conceitos, itensAnalise, lotes } from "@/db/schema";
import { chaveDoMotivo } from "@/lib/motivos";
import { ligarPorEvidencias } from "@/lib/itens-personas";
import type { AnaliseGuardada } from "@/lib/analise";

// Dores, desejos, objeções e reclamações do cliente (D76), como as personas (D68): copiados da análise para a tabela
// itens_analise, onde o Breno edita, cria e arquiva. O pedido da criação de conceitos e a lista de motivos usam a
// versão da tabela; as reclamações não viram motivo. As evidências ficam pelo id; a conversão para os códigos E__ da
// análise do pedido só acontece ao montar o pedido.

export type ItemAnalise = typeof itensAnalise.$inferSelect;

export const TIPOS_ITEM_ANALISE = {
  dor: { nome: "dor", plural: "Dores", campo: "dores", base: 0 },
  desejo: { nome: "desejo", plural: "Desejos", campo: "desejos", base: 1000 },
  objecao: { nome: "objeção", plural: "Objeções", campo: "objecoes", base: 2000 },
  reclamacao: { nome: "reclamação", plural: "Reclamações", campo: "reclamacoesContraCliente", base: 3000 },
} as const;
export type TipoItemAnalise = keyof typeof TIPOS_ITEM_ANALISE;
const TIPOS = Object.keys(TIPOS_ITEM_ANALISE) as TipoItemAnalise[];

type ItemDaAnalise = { titulo: string; explicacao: string; forca: string; evidencias: string[]; comoResponder?: string };

// Os que valem agora (não arquivados), na ordem da análise: dores, desejos, objeções, reclamações. Sem os propostos
// junto de uma persona proposta (D79), que só valem quando o Breno aprova a persona.
export async function itensAtuais(clienteId: string): Promise<ItemAnalise[]> {
  const db = await getDb();
  return db
    .select()
    .from(itensAnalise)
    .where(and(eq(itensAnalise.clienteId, clienteId), isNull(itensAnalise.arquivadoEm), eq(itensAnalise.proposta, false)))
    .orderBy(asc(itensAnalise.ordem), asc(itensAnalise.criadoEm));
}

// Itens novos propostos pelo "Sugerir personas" junto de uma persona proposta (D79), ainda não aprovados.
export async function itensPropostos(clienteId: string): Promise<ItemAnalise[]> {
  const db = await getDb();
  return db
    .select()
    .from(itensAnalise)
    .where(and(eq(itensAnalise.clienteId, clienteId), isNull(itensAnalise.arquivadoEm), eq(itensAnalise.proposta, true)))
    .orderBy(asc(itensAnalise.ordem), asc(itensAnalise.criadoEm));
}

// Arquivados, sem os descartados junto de uma persona proposta descartada (D79), que voltam com ela.
export async function itensArquivados(clienteId: string): Promise<ItemAnalise[]> {
  const db = await getDb();
  return db
    .select()
    .from(itensAnalise)
    .where(and(eq(itensAnalise.clienteId, clienteId), isNotNull(itensAnalise.arquivadoEm), isNull(itensAnalise.descartadoEm)))
    .orderBy(desc(itensAnalise.arquivadoEm), asc(itensAnalise.ordem));
}

// Códigos E__ em ids pela tabela de códigos da análise, na ordem em que vieram, sem repetir (igual à migração).
function idsDosCodigos(lista: string[] | undefined, codigos: Record<string, string>): string[] {
  return [...new Set((lista ?? []).map((c) => codigos[c.trim().toUpperCase()]).filter((x): x is string => Boolean(x)))];
}

// Arquiva os itens atuais do cliente e grava os da análise.
export async function gravarItens(clienteId: string, analiseId: string, conteudo: AnaliseGuardada) {
  const db = await getDb();
  const agora = new Date();
  await db
    .update(itensAnalise)
    .set({ arquivadoEm: agora, atualizadoEm: agora })
    .where(and(eq(itensAnalise.clienteId, clienteId), isNull(itensAnalise.arquivadoEm)));
  const codigos = conteudo.codigos ?? {};
  const novos = TIPOS.flatMap((tipo) =>
    (((conteudo as Record<string, unknown>)[TIPOS_ITEM_ANALISE[tipo].campo] as ItemDaAnalise[] | undefined) ?? []).map((i, n) => ({
      clienteId,
      analiseId,
      tipo,
      ordem: TIPOS_ITEM_ANALISE[tipo].base + n + 1,
      titulo: i.titulo ?? "",
      explicacao: i.explicacao ?? "",
      forca: i.forca ?? "media",
      comoResponder: tipo === "reclamacao" ? (i.comoResponder ?? null) : null,
      evidenciaIds: idsDosCodigos(i.evidencias, codigos),
      original: i,
    })),
  );
  if (novos.length) await db.insert(itensAnalise).values(novos);
  // D79: os itens novos ficam ligados, sem custo, às personas atuais com quem partilham evidência.
  await ligarPorEvidencias(clienteId);
}

// Traz os itens de uma análise (a mais recente, se não disser qual): arquiva os atuais e grava os novos.
export async function importarItensDaAnalise(clienteId: string, analiseId?: string): Promise<number> {
  const db = await getDb();
  const [analise] = analiseId
    ? await db.select().from(analises).where(and(eq(analises.id, analiseId), eq(analises.clienteId, clienteId)))
    : await db.select().from(analises).where(eq(analises.clienteId, clienteId)).orderBy(desc(analises.criadoEm)).limit(1);
  if (!analise) throw new Error("Este cliente ainda não tem análise.");
  await gravarItens(clienteId, analise.id, analise.conteudo as AnaliseGuardada);
  return (await itensAtuais(clienteId)).length;
}

// Ao terminar uma análise: troca os itens, a não ser que o Breno tenha editado ou criado algum dos atuais. Nesse caso
// nada muda e o Painel mostra "Substituir pelos novos".
export async function aoGuardarAnaliseItens(clienteId: string, analiseId: string): Promise<{ trocou: boolean; editados: number }> {
  const editados = (await itensAtuais(clienteId)).filter((i) => i.editado).length;
  if (editados > 0) return { trocou: false, editados };
  await importarItensDaAnalise(clienteId, analiseId);
  return { trocou: true, editados: 0 };
}

export type PendenciaItens = { analiseId: string; criadoEm: Date; editados: number };

// A análise mais recente ainda não veio para a tabela (porque havia item editado)?
export async function pendenciaDeItens(clienteId: string): Promise<PendenciaItens | null> {
  const db = await getDb();
  const [analise] = await db
    .select({ id: analises.id, criadoEm: analises.criadoEm })
    .from(analises)
    .where(eq(analises.clienteId, clienteId))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  if (!analise) return null;
  const [ja] = await db
    .select({ id: itensAnalise.id })
    .from(itensAnalise)
    .where(and(eq(itensAnalise.clienteId, clienteId), eq(itensAnalise.analiseId, analise.id)))
    .limit(1);
  if (ja) return null;
  const editados = (await itensAtuais(clienteId)).filter((i) => i.editado).length;
  return { analiseId: analise.id, criadoEm: analise.criadoEm, editados };
}

// Os itens atuais no formato da análise, com as evidências nos códigos da análise usada no pedido (E1, E2...).
// Evidência que não está nessa análise fica de fora do pedido. Nulo se o cliente nunca teve itens na tabela: quem
// chama usa os da própria análise.
export async function itensParaPedido(
  clienteId: string,
  codigosDaAnalise: Record<string, string>,
): Promise<Pick<AnaliseGuardada, "dores" | "desejos" | "objecoes" | "reclamacoesContraCliente"> | null> {
  const db = await getDb();
  const [algum] = await db.select({ id: itensAnalise.id }).from(itensAnalise).where(eq(itensAnalise.clienteId, clienteId)).limit(1);
  if (!algum) return null;
  const codigoDoId = new Map(Object.entries(codigosDaAnalise).map(([codigo, id]) => [id, codigo]));
  const atuais = await itensAtuais(clienteId);
  const doTipo = (tipo: TipoItemAnalise) =>
    atuais
      .filter((i) => i.tipo === tipo)
      .map((i) => ({
        titulo: i.titulo,
        explicacao: i.explicacao,
        forca: i.forca,
        evidencias: i.evidenciaIds.map((id) => codigoDoId.get(id)).filter((c): c is string => Boolean(c)),
      }));
  return {
    dores: doTipo("dor"),
    desejos: doTipo("desejo"),
    objecoes: doTipo("objecao"),
    reclamacoesContraCliente: atuais
      .filter((i) => i.tipo === "reclamacao")
      .map((i, n) => ({ ...doTipo("reclamacao")[n], comoResponder: i.comoResponder ?? "Sem fato do cliente para responder" })),
  };
}

// Item novo do Breno (tela ou chat, D76): entra no fim do tipo, sem evidência ligada, já "editado". Devolve o id.
export async function inserirItem(
  clienteId: string,
  tipo: TipoItemAnalise,
  campos: { titulo: string; explicacao: string; forca: string; comoResponder?: string | null },
  // D79: item proposto pelo "Sugerir personas" junto de uma persona proposta, e item hipótese.
  extra: { hipotese?: boolean; proposta?: boolean; personaPropostaId?: string | null } = {},
): Promise<string> {
  if (!(tipo in TIPOS_ITEM_ANALISE)) throw new Error("Tipo desconhecido.");
  const db = await getDb();
  const base = TIPOS_ITEM_ANALISE[tipo].base;
  const [ultimo] = await db
    .select({ ordem: max(itensAnalise.ordem) })
    .from(itensAnalise)
    .where(and(eq(itensAnalise.clienteId, clienteId), eq(itensAnalise.tipo, tipo)));
  const [novo] = await db
    .insert(itensAnalise)
    .values({
      clienteId,
      analiseId: null,
      tipo,
      ordem: Math.max(base, ultimo?.ordem ?? base) + 1,
      titulo: campos.titulo,
      explicacao: campos.explicacao,
      forca: campos.forca,
      ...(tipo === "reclamacao" ? { comoResponder: campos.comoResponder ?? null } : {}),
      editado: true,
      hipotese: extra.hipotese ?? false,
      proposta: extra.proposta ?? false,
      personaPropostaId: extra.personaPropostaId ?? null,
    })
    .returning({ id: itensAnalise.id });
  return novo.id;
}

// Quantos conceitos do cliente partiram do item: pelo motivo de origem (item da análise) ou pelo texto do motivo, como
// a contagem do Painel. Para o aviso antes de apagar.
export async function conceitosDoItem(clienteId: string, titulo: string): Promise<number> {
  const db = await getDb();
  const linhas = await db
    .select({ motivo: conceitos.motivo, origem: conceitos.motivoOrigem })
    .from(conceitos)
    .innerJoin(lotes, eq(lotes.id, conceitos.loteId))
    .where(eq(lotes.clienteId, clienteId));
  const chave = chaveDoMotivo(titulo);
  return linhas.filter((c) => {
    const o = c.origem as { tipo?: string; item?: string } | null;
    return (o?.tipo === "analise" && o.item && chaveDoMotivo(o.item) === chave) || (c.motivo && chaveDoMotivo(c.motivo) === chave);
  }).length;
}

registrarCarga("src/lib/itens-analise.ts");
