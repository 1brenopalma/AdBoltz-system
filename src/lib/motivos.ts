// Motivos do conceito (D69, parte 4), sem banco. O conceito nasce de UM motivo: um item da análise (dor, desejo,
// objeção) ou a motivação e o gatilho de uma persona ativa. A criação recebe a lista numerada (M1, M2...) e aponta o
// código; o código guarda o texto, o tipo e a força da lista, e confere que nenhum motivo se repete no lote.
// Desde a D79, cada motivo diz para quais personas serve: o item, para as personas ligadas a ele (com personas no
// pedido, item sem persona ligada não vira motivo); a motivação, só para a própria persona, e só quando não repete um
// item ligado a ela. Item hipótese e motivação de persona hipótese viram motivo marcado como hipótese, só para
// conceito de exploração.

export const TIPOS_MOTIVO = {
  dor: "dor",
  desejo: "desejo",
  momento: "momento de vida",
  status: "status",
  objecao: "objeção",
} as const;
export type TipoMotivo = keyof typeof TIPOS_MOTIVO;

export type OrigemMotivo = { tipo: "analise"; item: string; itemId?: string } | { tipo: "persona"; personaId: string; persona: string };

export type Motivo = {
  codigo: string;
  texto: string;
  // Explicação do item da análise, ou o gatilho da persona.
  detalhe: string;
  tipo: TipoMotivo;
  // "baixa" só no motivo hipótese (D79).
  forca: "alta" | "media" | "baixa";
  // Hipótese (D79): item sem evidência ou motivação de persona hipótese; só em conceito de exploração.
  hipotese: boolean;
  // As personas que este motivo serve (D79); lista vazia = qualquer uma (cliente sem personas ou sem ligação).
  personas: { id: string; nome: string }[];
  origem: OrigemMotivo;
  evidencias: string[];
  // Já teve conceito neste cliente (a exploração vai para os que ainda não tiveram).
  jaUsado: boolean;
  // Códigos de outros motivos apoiados quase nas mesmas evidências: o mesmo assunto com outras palavras.
  parecidos: string[];
};

// `personas` e `hipotese` (D79) vêm da tabela itens_analise; sem eles (itens da própria análise), valem para todas.
type ItemAnalise = { id?: string; titulo: string; explicacao: string; forca: string; evidencias: string[]; personas?: string[]; hipotese?: boolean };
type PersonaMotivo = {
  id: string;
  nome: string;
  forca: string;
  motivacao: string | null;
  gatilho: string | null;
  tipoMotivacao: string | null;
  evidencias?: string[];
  hipotese?: boolean;
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const forcaDe = (f: string): "alta" | "media" | "baixa" => {
  const v = semAcento(f);
  return v.startsWith("alt") ? "alta" : v.startsWith("baix") ? "baixa" : "media";
};
export const chaveDoMotivo = (texto: string) => semAcento(texto).replace(/\s+/g, " ");

// Palavras de conteúdo (4 letras ou mais), para ver se dois textos dizem a mesma coisa.
const palavras = (t: string) => new Set(semAcento(t).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 4));

// A motivação da persona diz o mesmo que um item ligado a ela (D79)? O mesmo texto, ou pelo menos metade das palavras
// de conteúdo em comum. Não compara evidências: item e persona ligados partilham evidência por definição.
export function mesmoTexto(a: string, b: string): boolean {
  if (chaveDoMotivo(a) === chaveDoMotivo(b)) return true;
  const x = palavras(a);
  const y = palavras(b);
  if (!x.size || !y.size) return false;
  const comuns = [...x].filter((w) => y.has(w)).length;
  return comuns / Math.min(x.size, y.size) >= 0.5;
}

// Monta a lista: força alta antes de média, e os motivos hipótese por último; força baixa fica fora (não vira
// criativo, D38), salvo o motivo hipótese (D79). `usados`: textos de motivos que já tiveram conceito neste cliente.
// `porPersona` (D79): com personas no pedido e itens da tabela, item sem persona ligada (entre as do pedido) fica fora.
export function montarMotivos(
  analise: { dores?: ItemAnalise[]; desejos?: ItemAnalise[]; objecoes?: ItemAnalise[] },
  personas: PersonaMotivo[],
  usados: string[],
  opcoes: { porPersona?: boolean } = {},
): Motivo[] {
  const jaUsados = new Set(usados.map(chaveDoMotivo));
  const nomeDe = new Map(personas.map((p) => [p.id, p.nome]));
  const brutos: Omit<Motivo, "codigo" | "parecidos">[] = [];
  const daAnalise = (lista: ItemAnalise[] | undefined, tipo: TipoMotivo) => {
    for (const i of lista ?? []) {
      const forca = forcaDe(i.forca);
      const hipotese = Boolean(i.hipotese);
      if (forca === "baixa" && !hipotese) continue;
      const ligadas = (i.personas ?? []).filter((id) => nomeDe.has(id));
      if (opcoes.porPersona && ligadas.length === 0) continue;
      brutos.push({
        texto: i.titulo.trim(),
        detalhe: i.explicacao.trim(),
        tipo,
        forca,
        hipotese,
        personas: opcoes.porPersona ? ligadas.map((id) => ({ id, nome: nomeDe.get(id)! })) : [],
        origem: { tipo: "analise", item: i.titulo.trim(), ...(i.id ? { itemId: i.id } : {}) },
        evidencias: i.evidencias,
        jaUsado: jaUsados.has(chaveDoMotivo(i.titulo)),
      });
    }
  };
  daAnalise(analise.dores, "dor");
  daAnalise(analise.desejos, "desejo");
  daAnalise(analise.objecoes, "objecao");
  const dosItens = [...brutos];
  for (const p of personas) {
    const forca = forcaDe(p.forca);
    const hipotese = Boolean(p.hipotese);
    if ((forca === "baixa" && !hipotese) || !p.motivacao?.trim()) continue;
    // Já há um item ligado a ela que diz o mesmo: fica o item, que tem evidência (D79).
    if (dosItens.some((m) => m.personas.some((x) => x.id === p.id) && mesmoTexto(m.texto, p.motivacao!))) continue;
    const tipo = (p.tipoMotivacao && p.tipoMotivacao in TIPOS_MOTIVO ? p.tipoMotivacao : "dor") as TipoMotivo;
    brutos.push({
      texto: p.motivacao.trim(),
      detalhe: p.gatilho?.trim() ? `Gatilho de compra: ${p.gatilho.trim()}` : "",
      tipo,
      forca,
      hipotese,
      personas: [{ id: p.id, nome: p.nome }],
      origem: { tipo: "persona", personaId: p.id, persona: p.nome },
      evidencias: p.evidencias ?? [],
      jaUsado: jaUsados.has(chaveDoMotivo(p.motivacao)),
    });
  }
  const ordenados = [
    ...brutos.filter((m) => !m.hipotese && m.forca === "alta"),
    ...brutos.filter((m) => !m.hipotese && m.forca !== "alta"),
    ...brutos.filter((m) => m.hipotese),
  ].map((m, n) => ({
    ...m,
    codigo: `M${n + 1}`,
  }));
  return ordenados.map((m) => ({ ...m, parecidos: ordenados.filter((o) => o.codigo !== m.codigo && parecidos(m.evidencias, o.evidencias)).map((o) => o.codigo) }));
}

// Dois motivos são o mesmo assunto quando pelo menos metade das evidências do menor está no outro (mínimo 2 em comum).
export function parecidos(a: string[], b: string[]): boolean {
  const x = new Set(a.map((c) => c.trim().toUpperCase()));
  const y = new Set(b.map((c) => c.trim().toUpperCase()));
  const comuns = [...x].filter((c) => y.has(c)).length;
  return comuns >= 2 && comuns >= Math.min(x.size, y.size) / 2;
}

// Bloco do pedido da criação de conceitos.
export function blocoMotivos(motivos: Motivo[]): string {
  if (motivos.length === 0) return "Nenhum motivo de força alta ou média na análise nem nas personas.";
  return motivos
    .map((m) => {
      const origem = m.origem.tipo === "persona" ? `motivação da persona "${m.origem.persona}"` : "da pesquisa";
      const marcas = [
        TIPOS_MOTIVO[m.tipo],
        `força ${m.forca}`,
        m.hipotese ? "hipótese, sem evidência: só em conceito de exploração" : null,
        origem,
        m.personas.length ? `para ${m.personas.map((p) => `"${p.nome}"`).join(", ")}` : null,
        m.jaUsado ? "já teve conceito neste cliente" : null,
        m.parecidos.length ? `apoiado nas mesmas evidências que ${m.parecidos.join(", ")}: só use os dois se o motivo for diferente de verdade` : null,
      ]
        .filter(Boolean)
        .join(", ");
      return `[${m.codigo}] (${marcas}) ${m.texto}${m.detalhe ? `. ${m.detalhe}` : ""}${m.evidencias.length ? ` Evidências: ${m.evidencias.join(", ")}.` : ""}`;
    })
    .join("\n");
}

// Carga do módulo (D72, D74). Este arquivo também vai para o navegador (lista de conceitos), então não importa
// versao-codigo: no servidor, marca que foi avaliado, e o registro lê a carga na próxima consulta.
if (typeof window === "undefined") ((globalThis as { __adboltzAvaliados?: string[] }).__adboltzAvaliados ??= []).push("src/lib/motivos.ts");
