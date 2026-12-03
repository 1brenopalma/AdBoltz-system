import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { formatosAnuncio, type FormatoAnuncio } from "@/db/schema";
import { ESQUELETO_PADRAO, ESQUELETOS_INICIAIS } from "@/lib/esqueletos-iniciais";
import { FORMATOS_INICIAIS, formatoDeImagem, formatoServeMidia, type MidiaDoFormato } from "@/lib/formatos-iniciais";

export type ParteDoFormato = { rotulo: string; instrucao: string; opcional?: boolean };

// Formato com menos referências que isto é provisório (D74): a tela marca e o pedido do roteiro avisa.
export const REFERENCIAS_PARA_FIRMAR = 3;

// Biblioteca de formatos de anúncio (Falando para câmera, Depoimento, Tela Verde...): quem aparece, como o
// criativo é executado e o esqueleto do vídeo (as partes depois dos 3 ganchos). Não confundir com a mídia
// (vídeo, estático, carrossel). O Breno edita na tela "Formatos"; a criação de conceitos sugere um por conceito
// e ele escolhe. As antigas "estruturas" do método foram absorvidas pelo esqueleto do formato (D32).

export const MIDIAS_DO_FORMATO: Record<MidiaDoFormato, string> = {
  video: "Vídeo",
  estatico: "Estático",
  carrossel: "Carrossel",
  ambos: "Vídeo e estático",
};

// Como são os 3 ganchos do formato (D73). "mecanismos" é o padrão: 3 mecanismos diferentes, para o teste dizer
// qual prende. "mesma_pergunta": a mesma pergunta do público dita de 3 jeitos (Caixinha); o corpo começa pela resposta.
export const GANCHOS_DO_FORMATO = {
  mecanismos: "3 mecanismos diferentes (padrão)",
  mesma_pergunta: "3 jeitos da mesma pergunta",
} as const;
export type GanchosDoFormato = keyof typeof GANCHOS_DO_FORMATO;

export function mesmaPergunta(formato: Pick<FormatoAnuncio, "ganchos"> | null | undefined): boolean {
  return formato?.ganchos === "mesma_pergunta";
}

// Lista os formatos; cria os iniciais na primeira vez.
export async function listarFormatosAnuncio(apenasAtivos = false): Promise<FormatoAnuncio[]> {
  const db = await getDb();
  const ordem = [asc(formatosAnuncio.numero), asc(formatosAnuncio.criadoEm)];
  let lista = await db.select().from(formatosAnuncio).orderBy(...ordem);
  if (lista.length === 0) {
    await db
      .insert(formatosAnuncio)
      .values(
        // Sem esqueleto próprio = só um jeito de gravar: usa a estrutura do conceito (D63).
        FORMATOS_INICIAIS.map((f) => ({ ...f, partes: ESQUELETOS_INICIAIS[f.numero] ?? ESQUELETO_PADRAO, usaEstrutura: !ESQUELETOS_INICIAIS[f.numero] })),
      );
    lista = await db.select().from(formatosAnuncio).orderBy(...ordem);
  }
  // Esqueletos (D31): a lista já existia quando eles chegaram. Se nenhum formato tem esqueleto ainda,
  // preenche uma vez os que têm um inicial, pelo número.
  if (lista.every((f) => f.partes === null)) {
    for (const f of lista) {
      const esqueleto = f.numero != null ? ESQUELETOS_INICIAIS[f.numero] : undefined;
      if (esqueleto) await db.update(formatosAnuncio).set({ partes: esqueleto }).where(eq(formatosAnuncio.id, f.id));
    }
    lista = await db.select().from(formatosAnuncio).orderBy(...ordem);
  }
  // Todo formato que serve a vídeo tem esqueleto (D32): os que ainda não têm recebem o padrão.
  const semEsqueleto = lista.filter((f) => !formatoDeImagem(f.midia) && !partesDoFormato(f));
  if (semEsqueleto.length) {
    for (const f of semEsqueleto) await db.update(formatosAnuncio).set({ partes: ESQUELETO_PADRAO }).where(eq(formatosAnuncio.id, f.id));
    lista = await db.select().from(formatosAnuncio).orderBy(...ordem);
  }
  return apenasAtivos ? lista.filter((f) => f.ativa) : lista;
}

// O formato serve para esta mídia? Carrossel é mídia própria desde a D76 (antes contava como estático).
export function serveParaMidia(formato: Pick<FormatoAnuncio, "midia">, midia: string): boolean {
  return formatoServeMidia(formato.midia, midia);
}

// Formatos que valem para o pedido: os marcados e ainda ativos (nenhum marcado = todos os ativos),
// só os que servem a alguma das mídias pedidas.
export async function formatosDoPedido(pedido: { midias: string[]; formatosAnuncio?: string[] }): Promise<FormatoAnuncio[]> {
  const ativos = await listarFormatosAnuncio(true);
  const marcados = ativos.filter((f) => pedido.formatosAnuncio?.includes(f.id));
  return (marcados.length ? marcados : ativos).filter((f) => pedido.midias.some((m) => serveParaMidia(f, m)));
}

// Códigos curtos para o Claude escolher (F1, F2...).
export function codigosDosFormatos(lista: FormatoAnuncio[]): { codigo: string; formato: FormatoAnuncio }[] {
  return lista.map((formato, i) => ({ codigo: `F${i + 1}`, formato }));
}

// As partes do esqueleto do formato, ou null quando ele não tem (só formato de estático, ou dado antigo).
export function partesDoFormato(formato: Pick<FormatoAnuncio, "partes"> | null): ParteDoFormato[] | null {
  const partes = formato?.partes as ParteDoFormato[] | null | undefined;
  return partes && partes.length ? partes : null;
}

// Limpa e valida o que vem da tela.
// `usaEstrutura` e `ganchos` sem valor ficam como estão no formato (o chat pode não mandar).
export function validarFormatoAnuncio(dados: {
  nome: string;
  midia: string;
  comoExecutar: string;
  partes?: ParteDoFormato[];
  usaEstrutura?: boolean;
  ganchos?: string;
}) {
  const nome = dados.nome.trim().slice(0, 80);
  if (!nome) throw new Error("Dê um nome para o formato.");
  if (!(dados.midia in MIDIAS_DO_FORMATO)) throw new Error("Escolha em que mídia o formato serve.");
  const comoExecutar = dados.comoExecutar.trim().slice(0, 800);
  if (!comoExecutar) throw new Error("Descreva como executar o formato: é o que o Claude lê para escolher e escrever.");
  const partes = (dados.partes ?? [])
    .map((p) => ({ rotulo: p.rotulo.trim().toUpperCase().slice(0, 40), instrucao: p.instrucao.trim().slice(0, 1500), ...(p.opcional ? { opcional: true } : {}) }))
    .filter((p) => p.rotulo);
  if (partes.length && partes[partes.length - 1].opcional) throw new Error("A última parte (o CTA) não pode ser opcional.");
  const rotulos = partes.map((p) => p.rotulo);
  if (new Set(rotulos).size !== rotulos.length) throw new Error("Duas partes com o mesmo nome. Use nomes diferentes.");
  if (rotulos.some((r) => /^HOOK/.test(r))) throw new Error("Os 3 ganchos já vêm antes; não inclua HOOK nas partes.");
  if (!formatoDeImagem(dados.midia) && partes.length === 0) {
    throw new Error("Formato que serve a vídeo precisa de pelo menos uma parte no esqueleto (por exemplo, DESENVOLVIMENTO e CTA).");
  }
  if (dados.ganchos !== undefined && !(dados.ganchos in GANCHOS_DO_FORMATO)) throw new Error("Escolha como são os ganchos do formato.");
  return {
    nome,
    midia: dados.midia as MidiaDoFormato,
    comoExecutar,
    partes: partes.length ? partes : null,
    ...(dados.usaEstrutura !== undefined ? { usaEstrutura: !formatoDeImagem(dados.midia) && dados.usaEstrutura } : {}),
    ...(dados.ganchos !== undefined ? { ganchos: dados.ganchos as GanchosDoFormato } : {}),
  };
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/formato-anuncio.ts");
