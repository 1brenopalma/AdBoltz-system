import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { and, desc, eq, inArray, isNull, max, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, evidencias, personas } from "@/db/schema";
import { codigosContraCliente, type AnaliseGuardada } from "@/lib/analise";
import { apoioDaPersona, ehHipotese, forcaPelasEvidencias, type SinalCompra, type TipoMotivacao } from "@/lib/apoio-persona";
import { personasArquivadas, personasAtuais, type Persona } from "@/lib/personas";
import { itensAtuais, itensParaPedido, itensPropostos } from "@/lib/itens-analise";
import { ligacoesDoCliente } from "@/lib/itens-personas";
import { darAvatares } from "@/lib/avatares";

// Persona criada ou editada pelo chat a partir de uma ideia do Breno (fatia "o chat faz tudo"). O chat procura
// evidências que sustentem a persona (buscar_evidencias) e liga as que achar, pelo id. O código confere que as
// evidências são do cliente, tira das falas de compra as que estão numa reclamação contra o cliente, calcula o sinal
// de compra e a força pela regra da análise (forcaPelasEvidencias) e diz se é hipótese (ehHipotese). Sem evidência:
// força baixa e "hipótese". A persona do chat não tem análise de origem (analiseId e original nulos) e já nasce
// "editada", para a análise seguinte não trocá-la sem o Breno ver (D68).

export type DadosPersona = {
  nome: string;
  quem: string;
  quer: string;
  trava: string;
  consciencia: string;
  motivacao: string | null;
  tipoMotivacao: TipoMotivacao | null;
  gatilho: string | null;
};

// Ids de evidência citados em reclamações contra o próprio cliente: as reclamações atuais da tabela itens_analise
// (D76, o que o Breno editou ou arquivou no Painel vale aqui) e as frases marcadas contra o cliente na análise mais recente.
async function idsContraCliente(clienteId: string): Promise<Set<string>> {
  const db = await getDb();
  const [a] = await db.select().from(analises).where(eq(analises.clienteId, clienteId)).orderBy(desc(analises.criadoEm)).limit(1);
  if (!a) return new Set();
  const c = a.conteudo as AnaliseGuardada;
  const reclamacoes = (await itensParaPedido(clienteId, c.codigos ?? {}))?.reclamacoesContraCliente ?? c.reclamacoesContraCliente;
  const codigos = codigosContraCliente(reclamacoes, c.frases ?? []);
  return new Set([...codigos].map((k) => c.codigos?.[k]).filter((x): x is string => Boolean(x)));
}

async function nomeLivre(clienteId: string, nome: string, exceto: string | null) {
  const db = await getDb();
  const filtros = [eq(personas.clienteId, clienteId), isNull(personas.arquivadaEm)];
  if (exceto) filtros.push(ne(personas.id, exceto));
  const atuais = await db.select({ nome: personas.nome }).from(personas).where(and(...filtros));
  if (atuais.some((p) => p.nome.trim().toLowerCase() === nome.trim().toLowerCase())) throw new Error("Já existe outra persona atual com esse nome.");
}

// Evidências ligadas e falas de compra conferidas, sinal de compra, força e hipótese. Também usado pela ligação
// automática de evidências (D76, src/lib/ligar-evidencias.ts).
export async function apoioCalculado(clienteId: string, evidenciaIds: string[], compraIds: string[], sinalDeclarado: "compra" | "intencao" | null) {
  const db = await getDb();
  const pedidos = [...new Set([...evidenciaIds, ...compraIds])];
  const achadas = pedidos.length
    ? await db
        .select({ id: evidencias.id, fonte: evidencias.fonte })
        .from(evidencias)
        .where(and(eq(evidencias.clienteId, clienteId), inArray(evidencias.id, pedidos)))
    : [];
  const fonte = new Map(achadas.map((e) => [e.id, e.fonte]));
  const avisos: string[] = [];
  const fora = pedidos.filter((i) => !fonte.has(i));
  if (fora.length) avisos.push(`${fora.length} evidência(s) não são deste cliente ou não existem: ficaram de fora.`);
  // Fala de compra também é evidência da persona.
  const ligadas = [...new Set([...evidenciaIds, ...compraIds])].filter((i) => fonte.has(i));
  const contra = await idsContraCliente(clienteId);
  const compraValidas = [...new Set(compraIds)].filter((i) => fonte.has(i) && !contra.has(i));
  if (compraIds.filter((i) => fonte.has(i)).length > compraValidas.length) {
    avisos.push("Fala de compra citada numa reclamação contra o cliente não conta como compra: saiu das falas de compra.");
  }
  // Sinal: compra ou intenção só com fala de compra válida; com evidências e sem ela, "só dúvida"; sem evidência, nenhum.
  const sinalCompra: SinalCompra | null = compraValidas.length ? (sinalDeclarado ?? "compra") : ligadas.length ? "duvida" : null;
  const { forca, porque } = forcaPelasEvidencias(ligadas.map((i) => fonte.get(i)), sinalCompra);
  const apoio = apoioDaPersona(ligadas, (i) => fonte.get(i));
  return { evidenciaIds: ligadas, compraEvidenciaIds: compraValidas, sinalCompra, forca, porque, apoio, hipotese: ehHipotese(sinalCompra, apoio), avisos };
}

export async function criarPersonaDoChat(
  clienteId: string,
  dados: DadosPersona,
  evidenciaIds: string[],
  compraIds: string[],
  sinal: "compra" | "intencao" | null,
) {
  await nomeLivre(clienteId, dados.nome, null);
  const calc = await apoioCalculado(clienteId, evidenciaIds, compraIds, sinal);
  const db = await getDb();
  const [ultima] = await db.select({ ordem: max(personas.ordem) }).from(personas).where(eq(personas.clienteId, clienteId));
  const [nova] = await db
    .insert(personas)
    .values({
      clienteId,
      analiseId: null,
      ordem: (ultima?.ordem ?? 0) + 1,
      ...dados,
      forca: calc.forca,
      sinalCompra: calc.sinalCompra,
      evidenciaIds: calc.evidenciaIds,
      compraEvidenciaIds: calc.compraEvidenciaIds,
      editada: true,
    })
    .returning();
  // Avatar do banco, escolhido ao nascer (D76).
  await darAvatares(clienteId, [nova.id]);
  return resumo(nova, calc);
}

type Ligacao = { evidenciaIds?: string[]; compraIds?: string[]; sinal?: "compra" | "intencao" | null };

// A persona e o apoio calculado com a ligação nova (ou a de hoje), sem gravar.
async function personaECalculo(personaId: string, ligacao: Ligacao) {
  const db = await getDb();
  const [p] = await db.select().from(personas).where(eq(personas.id, personaId));
  if (!p) throw new Error("Persona não encontrada.");
  const sinalAtual = p.sinalCompra === "compra" || p.sinalCompra === "intencao" ? p.sinalCompra : null;
  const calc = await apoioCalculado(
    p.clienteId,
    ligacao.evidenciaIds ?? p.evidenciaIds,
    ligacao.compraIds ?? p.compraEvidenciaIds,
    ligacao.sinal !== undefined ? ligacao.sinal : sinalAtual,
  );
  return { p, calc };
}

// Força de hoje e a calculada pelas evidências (com a ligação nova, se houver), para o Breno ver antes de recalcular.
export async function previaDaForca(personaId: string, ligacao: Ligacao) {
  const { p, calc } = await personaECalculo(personaId, ligacao);
  return { nome: p.nome, forcaHoje: p.forca, forcaCalculada: calc.forca, porque: calc.porque };
}

// A força de uma persona que já existe só muda quando o Breno pede na conversa: uma força escolhida por ele
// ("alta", "media", "baixa") ou "calculada" (a da regra da análise). Sem pedido, a força de hoje fica, mesmo com as
// evidências mudando; a calculada volta no resultado para o chat mostrar.
export async function editarPersonaDoChat(
  personaId: string,
  mudancas: Partial<DadosPersona>,
  ligacao: Ligacao,
  forcaPedida?: "alta" | "media" | "baixa" | "calculada",
) {
  const db = await getDb();
  const { p, calc } = await personaECalculo(personaId, ligacao);
  if (mudancas.nome) await nomeLivre(p.clienteId, mudancas.nome, p.id);
  const mudouApoio = ligacao.evidenciaIds !== undefined || ligacao.compraIds !== undefined || ligacao.sinal !== undefined;
  const forca = forcaPedida === "calculada" ? calc.forca : (forcaPedida ?? p.forca);
  const [nova] = await db
    .update(personas)
    .set({
      ...Object.fromEntries(Object.entries(mudancas).filter(([, v]) => v !== undefined)),
      ...(mudouApoio ? { evidenciaIds: calc.evidenciaIds, compraEvidenciaIds: calc.compraEvidenciaIds, sinalCompra: calc.sinalCompra } : {}),
      forca,
      editada: true,
      atualizadoEm: new Date(),
    })
    .where(eq(personas.id, personaId))
    .returning();
  return {
    ...resumo(nova, {
      ...calc,
      forca,
      porque:
        forcaPedida === "calculada"
          ? `recalculada a pedido do Breno: ${calc.porque}`
          : forcaPedida
            ? "força definida pelo Breno"
            : "força de hoje mantida (só muda se o Breno pedir)",
    }),
    forcaAntes: p.forca,
    forcaCalculada: calc.forca,
    porqueDaCalculada: calc.porque,
  };
}

function resumo(p: Persona, calc: { forca: string; porque: string; hipotese: boolean; apoio: unknown; avisos: string[] }) {
  return {
    personaId: p.id,
    nome: p.nome,
    forca: p.forca,
    porqueDaForca: calc.porque,
    hipotese: calc.hipotese,
    sinalCompra: p.sinalCompra,
    evidencias: p.evidenciaIds.length,
    falasDeCompra: p.compraEvidenciaIds.length,
    apoio: calc.apoio,
    ativa: p.ativa,
    avisos: calc.avisos,
  };
}

// As personas do cliente para o chat: atuais (ativas e desativadas) com evidências, força, hipótese e de onde veio
// cada uma; as arquivadas só com nome e data.
export async function personasParaOChat(clienteId: string) {
  const atuais = await personasAtuais(clienteId);
  // D79: as dores, desejos e objeções ligados a cada uma (e as ligações propostas, à parte).
  const ligacoes = await ligacoesDoCliente(clienteId);
  const itens = new Map([...(await itensAtuais(clienteId)), ...(await itensPropostos(clienteId))].map((i) => [i.id, i]));
  const itensDa = (personaId: string, proposta: boolean) =>
    ligacoes
      .filter((l) => l.personaId === personaId && l.proposta === proposta && itens.has(l.itemId))
      .map((l) => ({ itemId: l.itemId, tipo: itens.get(l.itemId)!.tipo, titulo: itens.get(l.itemId)!.titulo, ...(itens.get(l.itemId)!.hipotese ? { hipotese: true } : {}) }));
  const ids = [...new Set(atuais.flatMap((p) => p.evidenciaIds))];
  const db = await getDb();
  const evs = ids.length
    ? await db.select({ id: evidencias.id, fonte: evidencias.fonte, trecho: evidencias.trecho, url: evidencias.url }).from(evidencias).where(inArray(evidencias.id, ids))
    : [];
  const porId = new Map(evs.map((e) => [e.id, e]));
  return {
    atuais: atuais.map((p) => {
      const apoio = apoioDaPersona(p.evidenciaIds, (i) => porId.get(i)?.fonte);
      return {
        personaId: p.id,
        nome: p.nome,
        nomeFicticio: p.nomeFicticio,
        ativa: p.ativa,
        // Proposta do "Sugerir personas" (D76): fora dos conceitos até aprovar_persona_proposta.
        ...(p.proposta ? { proposta: true } : {}),
        ...(p.produtoId ? { produtoId: p.produtoId } : {}),
        origem: p.analiseId ? "análise" : "chat ou à mão",
        editada: p.editada,
        forca: p.forca,
        hipotese: ehHipotese(p.sinalCompra, apoio),
        consciencia: p.consciencia,
        quem: p.quem,
        quer: p.quer,
        trava: p.trava,
        motivacao: p.motivacao,
        tipoMotivacao: p.tipoMotivacao,
        gatilho: p.gatilho,
        sinalCompra: p.sinalCompra,
        apoio,
        evidencias: p.evidenciaIds.map((i) => {
          const e = porId.get(i);
          return e ? { id: i, fonte: e.fonte, compra: p.compraEvidenciaIds.includes(i), trecho: e.trecho.slice(0, 240), url: e.url } : { id: i, fonte: null };
        }),
        itensLigados: itensDa(p.id, false),
        ...(itensDa(p.id, true).length ? { ligacoesPropostas: itensDa(p.id, true) } : {}),
      };
    }),
    arquivadas: (await personasArquivadas(clienteId)).map((p) => ({ personaId: p.id, nome: p.nome, nomeFicticio: p.nomeFicticio, arquivadaEm: p.arquivadaEm })),
  };
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/persona-chat.ts");
