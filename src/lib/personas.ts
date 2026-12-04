import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, evidencias, personas } from "@/db/schema";
import type { AnaliseGuardada, PersonaGuardada } from "@/lib/analise";
import { itensParaPedido } from "@/lib/itens-analise";
import { itensPorPersona, ligarPorEvidencias, personasComItens } from "@/lib/itens-personas";
import { darAvatares } from "@/lib/avatares";
import { apoioDaPersona, ehHipotese, SINAIS_COMPRA, TIPOS_MOTIVACAO, type ApoioPersona, type SinalCompra, type TipoMotivacao } from "@/lib/apoio-persona";

// Personas do cliente (D68, P2): copiadas da análise para a tabela personas, onde o Breno edita, renomeia e desativa.
// A criação de conceitos usa as ativas, na versão editada. As evidências ficam pelo id (os códigos E__ mudam a cada
// análise); a conversão para os códigos da análise atual só acontece ao montar o pedido.

export type Persona = typeof personas.$inferSelect;
type PersonaDaAnalise = PersonaGuardada;

const normal = (t: string) => t.trim().toLowerCase();

// As que valem agora (não arquivadas), ativas e desativadas, na ordem da análise.
export async function personasAtuais(clienteId: string): Promise<Persona[]> {
  const db = await getDb();
  return db
    .select()
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), isNull(personas.arquivadaEm)))
    .orderBy(asc(personas.ordem), asc(personas.criadoEm));
}

// Arquivadas, sem as propostas descartadas (que também têm `arquivada_em`, mas ficam na lista delas).
export async function personasArquivadas(clienteId: string): Promise<Persona[]> {
  const db = await getDb();
  return db
    .select()
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), isNotNull(personas.arquivadaEm), isNull(personas.descartadaEm)))
    .orderBy(desc(personas.arquivadaEm), asc(personas.ordem));
}

// Propostas do "Sugerir personas" descartadas pelo Breno (D76): guardadas para não serem sugeridas de novo.
export async function personasDescartadas(clienteId: string): Promise<Persona[]> {
  const db = await getDb();
  return db
    .select()
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), isNotNull(personas.descartadaEm)))
    .orderBy(desc(personas.descartadaEm), asc(personas.ordem));
}

export async function personasAtivas(clienteId: string): Promise<Persona[]> {
  return (await personasAtuais(clienteId)).filter((p) => p.ativa);
}

// Produto em foco na criação de conceitos (D76, fatia 5): persona ligada a outro produto fica de fora; persona sem
// produto (as da análise, as do chat) vale para todos. Sem produto em foco, todas combinam.
export function combinaComProduto(p: { produtoId: string | null }, produtoId: string | null | undefined): boolean {
  return !produtoId || !p.produtoId || p.produtoId === produtoId;
}

// A persona no formato da análise, com os códigos convertidos em ids pela tabela de códigos de quem a gerou.
function paraTabela(p: PersonaDaAnalise, codigos: Record<string, string>) {
  const ids = (lista: string[] | undefined) =>
    [...new Set((lista ?? []).map((c) => codigos[c.trim().toUpperCase()]).filter((x): x is string => Boolean(x)))];
  return {
    nome: p.nome,
    quem: p.quem,
    quer: p.quer,
    trava: p.trava,
    forca: p.forca,
    consciencia: p.consciencia,
    motivacao: p.motivacao || null,
    tipoMotivacao: p.tipoMotivacao || null,
    gatilho: p.gatilho || null,
    sinalCompra: p.sinalCompra || null,
    evidenciaIds: ids(p.evidencias),
    compraEvidenciaIds: ids(p.evidenciasCompra),
  };
}

// Arquiva as personas atuais do cliente e grava as novas (da análise ou do "Refazer personas").
export async function gravarPersonas(clienteId: string, analiseId: string | null, novas: PersonaDaAnalise[], codigos: Record<string, string>) {
  const db = await getDb();
  const agora = new Date();
  await db
    .update(personas)
    .set({ arquivadaEm: agora, atualizadoEm: agora })
    .where(and(eq(personas.clienteId, clienteId), isNull(personas.arquivadaEm)));
  if (novas.length) {
    const gravadas = await db
      .insert(personas)
      .values(novas.map((p, i) => ({ clienteId, analiseId, ordem: i + 1, ...paraTabela(p, codigos), original: p })))
      .returning({ id: personas.id });
    // Avatar do banco, escolhido ao nascer (D76).
    await darAvatares(clienteId, gravadas.map((g) => g.id));
    // D79: ligadas, sem custo, aos itens atuais com quem partilham evidência.
    await ligarPorEvidencias(clienteId);
  }
}

// Traz as personas de uma análise (a mais recente, se não disser qual): arquiva as atuais e grava as novas.
// Quem decide se pode trocar é quem chama (aoGuardarAnalise ou o botão "Substituir" da tela).
export async function importarPersonasDaAnalise(clienteId: string, analiseId?: string): Promise<number> {
  const db = await getDb();
  const [analise] = analiseId
    ? await db.select().from(analises).where(and(eq(analises.id, analiseId), eq(analises.clienteId, clienteId)))
    : await db.select().from(analises).where(eq(analises.clienteId, clienteId)).orderBy(desc(analises.criadoEm)).limit(1);
  if (!analise) throw new Error("Este cliente ainda não tem análise.");
  const conteudo = analise.conteudo as AnaliseGuardada;
  const novas = conteudo.personas ?? [];
  await gravarPersonas(clienteId, analise.id, novas, conteudo.codigos ?? {});
  return novas.length;
}

// Ao terminar uma análise: troca as personas, a não ser que o Breno tenha editado alguma das atuais (D68).
// Nesse caso nada muda e a tela mostra a pendência com o botão "Substituir".
export async function aoGuardarAnalise(clienteId: string, analiseId: string): Promise<{ trocou: boolean; editadas: number }> {
  const editadas = (await personasAtuais(clienteId)).filter((p) => p.editada).length;
  if (editadas > 0) return { trocou: false, editadas };
  await importarPersonasDaAnalise(clienteId, analiseId);
  return { trocou: true, editadas: 0 };
}

export type PendenciaPersonas = { analiseId: string; criadoEm: Date; novas: number; editadas: number };

// A análise mais recente trouxe personas que ainda não vieram para a tabela?
export async function pendenciaDePersonas(clienteId: string): Promise<PendenciaPersonas | null> {
  const db = await getDb();
  const [analise] = await db
    .select({ id: analises.id, criadoEm: analises.criadoEm, conteudo: analises.conteudo })
    .from(analises)
    .where(eq(analises.clienteId, clienteId))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  const novas = (analise?.conteudo as AnaliseGuardada | undefined)?.personas?.length ?? 0;
  if (!analise || novas === 0) return null;
  const [ja] = await db
    .select({ id: personas.id })
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), eq(personas.analiseId, analise.id)))
    .limit(1);
  if (ja) return null;
  const editadas = (await personasAtuais(clienteId)).filter((p) => p.editada).length;
  return { analiseId: analise.id, criadoEm: analise.criadoEm, novas, editadas };
}

// As personas ativas no formato da análise, com as evidências nos códigos da análise usada no pedido (E1, E2...).
// Evidência que não está nessa análise fica de fora do pedido. Nulo se o cliente nunca teve personas na tabela:
// quem chama usa as personas da própria análise.
// `hipotese` (só quando é): sem fala de compra nem dado do cliente (ehHipotese). No lote automático, persona hipótese só
// entra em conceito de exploração (src/lib/conceitos.ts).
export type PersonaDoPedido = PersonaDaAnalise & { hipotese?: true };

export async function personasParaPedido(
  clienteId: string,
  codigosDaAnalise: Record<string, string>,
  produtoId?: string | null,
  personasIds?: string[] | null,
  // D79: só as personas com pelo menos uma dor, desejo ou objeção ligada (criação de conceitos).
  soComItens = false,
): Promise<PersonaDoPedido[] | null> {
  const db = await getDb();
  const [alguma] = await db.select({ id: personas.id }).from(personas).where(eq(personas.clienteId, clienteId)).limit(1);
  if (!alguma) return null;
  const codigoDoId = new Map(Object.entries(codigosDaAnalise).map(([codigo, id]) => [id, codigo]));
  const codigosDe = (ids: string[]) => ids.map((id) => codigoDoId.get(id)).filter((c): c is string => Boolean(c));
  const comItens = soComItens ? await personasComItens(clienteId) : null;
  const ativas = (await personasAtivas(clienteId)).filter(
    (p) => combinaComProduto(p, produtoId) && (!personasIds || personasIds.includes(p.id)) && (!comItens?.temItens || comItens.ids.has(p.id)),
  );
  const fontes = await fontesDasEvidencias(ativas);
  // Campos da P4 por extenso no pedido; personas anteriores à P4 não os têm.
  return ativas.map((p) => ({
    nome: p.nome,
    quem: p.quem,
    ...(p.motivacao ? { motivacao: p.motivacao } : {}),
    ...(p.tipoMotivacao ? { tipoMotivacao: TIPOS_MOTIVACAO[p.tipoMotivacao as TipoMotivacao] ?? p.tipoMotivacao } : {}),
    ...(p.gatilho ? { gatilho: p.gatilho } : {}),
    ...(p.sinalCompra ? { sinalCompra: SINAIS_COMPRA[p.sinalCompra as SinalCompra] ?? p.sinalCompra } : {}),
    ...(p.compraEvidenciaIds.length ? { evidenciasCompra: codigosDe(p.compraEvidenciaIds) } : {}),
    quer: p.quer,
    trava: p.trava,
    forca: p.forca as PersonaDaAnalise["forca"],
    consciencia: p.consciencia,
    evidencias: codigosDe(p.evidenciaIds),
    ...(ehHipotese(p.sinalCompra, apoioDaPersona(p.evidenciaIds, (id) => fontes.get(id))) ? { hipotese: true as const } : {}),
  }));
}

// Ids das personas ativas que são hipótese (sem fala de compra nem dado do cliente).
export async function idsDePersonasHipotese(clienteId: string): Promise<Set<string>> {
  const ativas = await personasAtivas(clienteId);
  const fontes = await fontesDasEvidencias(ativas);
  return new Set(ativas.filter((p) => ehHipotese(p.sinalCompra, apoioDaPersona(p.evidenciaIds, (id) => fontes.get(id)))).map((p) => p.id));
}

// O id da persona atual (não arquivada) com esse nome, sem diferença de maiúsculas e espaços.
export async function idDaPersona(clienteId: string, nome: string | null | undefined): Promise<string | null> {
  if (!nome?.trim()) return null;
  return (await personasAtuais(clienteId)).find((p) => normal(p.nome) === normal(nome))?.id ?? null;
}

export type PersonaComApoio = {
  id: string;
  produtoId: string | null;
  nome: string;
  // Nome fictício (D76), só para mostrar: "Nome · resumo".
  nomeFicticio: string | null;
  // Avatar do banco (D76) e quantas evidências estão ligadas, para a lista de personas do Criar conceitos.
  avatarId: string | null;
  evidencias: number;
  forca: string;
  consciencia: string;
  ativa: boolean;
  editada: boolean;
  apoio: ApoioPersona;
  hipotese: boolean;
  // D79: quantas dores, desejos e objeções ligados valem; nulo quando o cliente não tem itens na tabela (a regra da
  // persona sem item não se aplica).
  itens: number | null;
};

// Fonte de cada evidência das personas, para a contagem de onde vem cada uma (D68, P1).
export async function fontesDasEvidencias(lista: Persona[]): Promise<Map<string, string>> {
  const ids = [...new Set(lista.flatMap((p) => p.evidenciaIds))];
  if (ids.length === 0) return new Map();
  const db = await getDb();
  return new Map((await db.select({ id: evidencias.id, fonte: evidencias.fonte }).from(evidencias).where(inArray(evidencias.id, ids))).map((e) => [e.id, e.fonte]));
}

// Personas atuais do cliente com a contagem de evidências por fonte. Lista vazia sem personas.
export async function personasComApoio(clienteId: string): Promise<PersonaComApoio[]> {
  const lista = await personasAtuais(clienteId);
  const fontes = await fontesDasEvidencias(lista);
  const comItens = await personasComItens(clienteId);
  const porPersona = await itensPorPersona(clienteId);
  return lista.map((p) => {
    const apoio = apoioDaPersona(p.evidenciaIds, (id) => fontes.get(id));
    return {
      id: p.id,
      produtoId: p.produtoId,
      nome: p.nome,
      nomeFicticio: p.nomeFicticio,
      avatarId: p.avatarId,
      evidencias: p.evidenciaIds.length,
      forca: p.forca,
      consciencia: p.consciencia,
      ativa: p.ativa,
      editada: p.editada,
      apoio,
      hipotese: ehHipotese(p.sinalCompra, apoio),
      itens: comItens.temItens ? (comItens.ids.has(p.id) ? (porPersona.get(p.id)?.length ?? 0) : 0) : null,
    };
  });
}

// A análise como vai para o pedido da criação de conceitos: as personas são as ativas da tabela, na versão editada,
// com as evidências nos códigos desta análise (D68); dores, desejos, objeções e reclamações são os atuais da tabela
// itens_analise (D76), também na versão editada. Sem linhas numa tabela, ficam os da própria análise.
// `produtoId`: o produto em foco do lote (D76, fatia 5); as personas ligadas a outro produto ficam de fora.
// `personasIds`: as marcadas no formulário Criar conceitos (D76); nulo = todas as ativas.
export async function analiseComPersonasDoCliente(
  clienteId: string,
  conteudo: AnaliseGuardada,
  opcoes: { produtoId?: string | null; personasIds?: string[] | null; soComItens?: boolean } = {},
): Promise<AnaliseGuardada> {
  const daTabela = await personasParaPedido(clienteId, conteudo.codigos ?? {}, opcoes.produtoId, opcoes.personasIds, opcoes.soComItens);
  const itens = await itensParaPedido(clienteId, conteudo.codigos ?? {});
  return { ...conteudo, ...(daTabela ? { personas: daTabela } : {}), ...(itens ?? {}) };
}
