// De onde vem cada persona (D68, P1): o código conta as evidências citadas pela persona por fonte. As personas saem
// das falas do público, que mostram quem comenta, não necessariamente quem compra; por isso a tela marca a persona
// que só se apoia em comentário e reclamação, sem nada do cliente. Sem banco: serve à tela e ao servidor.

// Tipos de motivação central e de sinal de compra da persona (D68, P4): chave guardada e nome por extenso.
export const TIPOS_MOTIVACAO = { dor: "dor", desejo: "desejo", momento: "momento de vida", status: "status" } as const;
export type TipoMotivacao = keyof typeof TIPOS_MOTIVACAO;
export const SINAIS_COMPRA = { compra: "comprou ou usa", intencao: "intenção explícita", duvida: "só dúvida ou reclamação" } as const;
export type SinalCompra = keyof typeof SINAIS_COMPRA;

export type ApoioPersona = {
  publico: number; // comentários, reclamações, reviews (fonte "publico")
  material: number; // material do cliente (call, briefing: fonte "material")
  site: number; // site do cliente (fonte "site_cliente")
  anuncio: number; // anúncios da Meta (fonte "anuncio_meta")
  outros: number; // concorrente, mercado, notícia
  semFonte: number; // evidência que não existe mais (apagada por uma coleta nova depois da análise)
  total: number;
  // Todas as evidências achadas são do público: só comentário e reclamação.
  soPublico: boolean;
  // Nenhuma evidência do material nem do site do cliente.
  nadaDoCliente: boolean;
};

// Toda persona é hipótese (D68, P4); a que não tem fala de compra nem dado do cliente aparece marcada como tal.
// Quem confirma é o resultado na Meta, pela etiqueta da persona no nome do anúncio.
export function ehHipotese(sinalCompra: string | null | undefined, apoio: ApoioPersona): boolean {
  return sinalCompra !== "compra" && sinalCompra !== "intencao" && apoio.nadaDoCliente;
}

// Força de uma persona criada pelo chat a partir das evidências ligadas, pela regra da análise (REGRAS_PERSONAS e o
// SISTEMA de src/lib/analise.ts), aplicada pelo código: sem evidência, ou só uma, ou só notícia e mercado, é baixa
// (menção isolada; contexto não sustenta persona); alta exige fala de compra ou intenção explícita e várias falas ou
// fontes diferentes; o resto é média. `fontes`: a fonte de cada evidência ligada (undefined se não existe mais).
export function forcaPelasEvidencias(fontes: (string | undefined)[], sinalCompra: SinalCompra | null): { forca: "alta" | "media" | "baixa"; porque: string } {
  const achadas = fontes.filter((f): f is string => Boolean(f));
  const relevantes = achadas.filter((f) => f !== "noticia" && f !== "mercado");
  if (achadas.length === 0) return { forca: "baixa", porque: "nenhuma evidência ligada" };
  if (relevantes.length === 0) return { forca: "baixa", porque: "só notícia ou dado de mercado, que são contexto" };
  if (relevantes.length === 1) return { forca: "baixa", porque: "uma evidência só (menção isolada)" };
  const comCompra = sinalCompra === "compra" || sinalCompra === "intencao";
  const varias = relevantes.length >= 3 || new Set(relevantes).size >= 2;
  if (comCompra && varias) return { forca: "alta", porque: `fala de compra ou intenção e ${relevantes.length} evidências de ${new Set(relevantes).size} fonte(s)` };
  if (!comCompra) return { forca: "media", porque: "sem fala de compra ou intenção explícita, não passa de média" };
  return { forca: "media", porque: "fala de compra, mas poucas evidências de uma fonte só" };
}

// Força de uma dor, desejo ou objeção pelas evidências ligadas (D76), pela regra da análise ("alta quando aparece em
// várias falas do público ou em fontes diferentes; baixa quando é uma menção isolada ou quando só notícia ou dado de
// mercado sustenta"), aplicada pelo código. A "dor intensa" da regra o código não mede: fica para o Breno ajustar.
export function forcaDoItemPelasEvidencias(fontes: (string | undefined)[]): { forca: "alta" | "media" | "baixa"; porque: string } {
  const achadas = fontes.filter((f): f is string => Boolean(f));
  const relevantes = achadas.filter((f) => f !== "noticia" && f !== "mercado");
  if (achadas.length === 0) return { forca: "baixa", porque: "nenhuma evidência ligada" };
  if (relevantes.length === 0) return { forca: "baixa", porque: "só notícia ou dado de mercado, que são contexto" };
  if (relevantes.length === 1) return { forca: "baixa", porque: "uma evidência só (menção isolada)" };
  const publico = relevantes.filter((f) => f === "publico").length;
  const fontesDiferentes = new Set(relevantes).size;
  if (publico >= 3) return { forca: "alta", porque: `${publico} falas do público` };
  if (fontesDiferentes >= 2 && relevantes.length >= 3) return { forca: "alta", porque: `${relevantes.length} evidências de ${fontesDiferentes} fontes` };
  return { forca: "media", porque: `${relevantes.length} evidências${publico ? `, ${publico} do público` : ""}` };
}

// Conta pelas evidências (ids). As personas guardam ids, não códigos E__ (D68, P2).
export function apoioDaPersona(evidenciaIds: string[], fonteDaEvidencia: (id: string) => string | undefined): ApoioPersona {
  const a = { publico: 0, material: 0, site: 0, anuncio: 0, outros: 0, semFonte: 0 };
  for (const id of new Set(evidenciaIds)) {
    const fonte = fonteDaEvidencia(id);
    if (!fonte) a.semFonte++;
    else if (fonte === "publico") a.publico++;
    else if (fonte === "material") a.material++;
    else if (fonte === "site_cliente") a.site++;
    else if (fonte === "anuncio_meta") a.anuncio++;
    else a.outros++;
  }
  const achadas = a.publico + a.material + a.site + a.anuncio + a.outros;
  return {
    ...a,
    total: achadas + a.semFonte,
    soPublico: achadas > 0 && a.publico === achadas,
    nadaDoCliente: a.material + a.site === 0,
  };
}
