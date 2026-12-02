// Motivos do conceito (D69, parte 4), sem banco. O conceito nasce de UM motivo: um item da análise (dor, desejo,
// objeção) ou a motivação e o gatilho de uma persona ativa. A criação recebe a lista numerada (M1, M2...) e aponta o
// código; o código guarda o texto, o tipo e a força da lista, e confere que nenhum motivo se repete no lote.

export const TIPOS_MOTIVO = {
  dor: "dor",
  desejo: "desejo",
  momento: "momento de vida",
  status: "status",
  objecao: "objeção",
} as const;
export type TipoMotivo = keyof typeof TIPOS_MOTIVO;

export type OrigemMotivo = { tipo: "analise"; item: string } | { tipo: "persona"; personaId: string; persona: string };

export type Motivo = {
  codigo: string;
  texto: string;
  // Explicação do item da análise, ou o gatilho da persona.
  detalhe: string;
  tipo: TipoMotivo;
  forca: "alta" | "media";
  origem: OrigemMotivo;
  evidencias: string[];
  // Já teve conceito neste cliente (a exploração vai para os que ainda não tiveram).
  jaUsado: boolean;
  // Códigos de outros motivos apoiados quase nas mesmas evidências: o mesmo assunto com outras palavras.
  parecidos: string[];
};

type ItemAnalise = { titulo: string; explicacao: string; forca: string; evidencias: string[] };
type PersonaMotivo = {
  id: string;
  nome: string;
  forca: string;
  motivacao: string | null;
  gatilho: string | null;
  tipoMotivacao: string | null;
  evidencias?: string[];
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const forcaDe = (f: string): "alta" | "media" | "baixa" => {
  const v = semAcento(f);
  return v.startsWith("alt") ? "alta" : v.startsWith("baix") ? "baixa" : "media";
};
export const chaveDoMotivo = (texto: string) => semAcento(texto).replace(/\s+/g, " ");

// Monta a lista: força alta antes de média; força baixa fica fora (não vira criativo, D38). `usados`: textos de
// motivos que já tiveram conceito neste cliente.
export function montarMotivos(
  analise: { dores?: ItemAnalise[]; desejos?: ItemAnalise[]; objecoes?: ItemAnalise[] },
  personas: PersonaMotivo[],
  usados: string[],
): Motivo[] {
  const jaUsados = new Set(usados.map(chaveDoMotivo));
  const brutos: Omit<Motivo, "codigo" | "parecidos">[] = [];
  const daAnalise = (lista: ItemAnalise[] | undefined, tipo: TipoMotivo) => {
    for (const i of lista ?? []) {
      const forca = forcaDe(i.forca);
      if (forca === "baixa") continue;
      brutos.push({
        texto: i.titulo.trim(),
        detalhe: i.explicacao.trim(),
        tipo,
        forca,
        origem: { tipo: "analise", item: i.titulo.trim() },
        evidencias: i.evidencias,
        jaUsado: jaUsados.has(chaveDoMotivo(i.titulo)),
      });
    }
  };
  daAnalise(analise.dores, "dor");
  daAnalise(analise.desejos, "desejo");
  daAnalise(analise.objecoes, "objecao");
  for (const p of personas) {
    const forca = forcaDe(p.forca);
    if (forca === "baixa" || !p.motivacao?.trim()) continue;
    const tipo = (p.tipoMotivacao && p.tipoMotivacao in TIPOS_MOTIVO ? p.tipoMotivacao : "dor") as TipoMotivo;
    brutos.push({
      texto: p.motivacao.trim(),
      detalhe: p.gatilho?.trim() ? `Gatilho de compra: ${p.gatilho.trim()}` : "",
      tipo,
      forca,
      origem: { tipo: "persona", personaId: p.id, persona: p.nome },
      evidencias: p.evidencias ?? [],
      jaUsado: jaUsados.has(chaveDoMotivo(p.motivacao)),
    });
  }
  const ordenados = [...brutos.filter((m) => m.forca === "alta"), ...brutos.filter((m) => m.forca === "media")].map((m, n) => ({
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
      const origem = m.origem.tipo === "persona" ? `da persona "${m.origem.persona}"` : "da análise";
      const marcas = [
        TIPOS_MOTIVO[m.tipo],
        `força ${m.forca}`,
        origem,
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
