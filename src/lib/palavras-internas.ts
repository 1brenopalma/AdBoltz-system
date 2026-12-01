// Palavras internas da AdBoltz que não podem vazar para o anúncio (D69, pedido do Breno): o pedido de conceitos as
// proíbe nos campos que vão para o redator, e a checagem por código do roteiro reprova quem as usa no texto.
export const PALAVRAS_INTERNAS = ["ficha", "conceito", "motivo", "ligação", "item"] as const;

// Com plurais e sem acento ("ligacao"); a fronteira de palavra aceita letras acentuadas.
const PADRAO = /(?<![\p{L}\p{N}])(fichas?|conceitos?|motivos?|liga[çc](?:ão|ao|ões|oes)|ite(?:m|ns))(?![\p{L}\p{N}])/giu;

// As palavras internas encontradas no texto, sem repetir, em minúsculas.
export function palavrasInternas(texto: string): string[] {
  return [...new Set((texto.match(PADRAO) ?? []).map((p) => p.toLowerCase()))];
}
