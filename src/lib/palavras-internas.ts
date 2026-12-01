// Palavras internas da AdBoltz que não podem vazar para o anúncio (D69, pedido do Breno). O pedido de conceitos proíbe
// as cinco nos campos que vão para o redator. No roteiro, a checagem por código reprova só "ficha" e "conceito";
// "motivo", "ligação" e "item" são fala comum ("por esse motivo", "uma ligação resolve") e ficam para a checagem
// pelo Claude, que diz se soam como termo do sistema.
export const PALAVRAS_INTERNAS = ["ficha", "conceito", "motivo", "ligação", "item"] as const;
export const PALAVRAS_QUE_REPROVAM = ["ficha", "conceito"] as const;

// Com plurais e sem acento ("ligacao"); a fronteira de palavra aceita letras acentuadas.
const PADRAO = /(?<![\p{L}\p{N}])(fichas?|conceitos?|motivos?|liga[çc](?:ão|ao|ões|oes)|ite(?:m|ns))(?![\p{L}\p{N}])/giu;

// As palavras internas encontradas no texto, sem repetir, em minúsculas. `soAsQueReprovam`: só "ficha" e "conceito".
export function palavrasInternas(texto: string, soAsQueReprovam = false): string[] {
  const achadas = [...new Set((texto.match(PADRAO) ?? []).map((p) => p.toLowerCase()))];
  return soAsQueReprovam ? achadas.filter((p) => /^(fichas?|conceitos?)$/.test(p)) : achadas;
}
