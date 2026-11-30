// Formas de CTA do conceito (D64): a lista fixa que a criação de conceitos usa, que o redator segue e que vai como
// etiqueta no nome do anúncio. A chave vai para o banco (conceitos.forma_cta) e para o nome do anúncio.

export const FORMAS_CTA = {
  "convite-direto": { nome: "Convite direto", descricao: "chama para o próximo passo, sem rodeio" },
  pergunta: { nome: "Pergunta", descricao: "fecha com uma pergunta que leva ao clique" },
  desafio: { nome: "Desafio", descricao: "desafia a pessoa a conferir ou testar" },
  "continuacao-historia": { nome: "Continuação da história", descricao: "o próximo passo é o fim da história que foi contada" },
  "fala-porta-voz": { nome: "Fala do porta-voz", descricao: "quem fala no anúncio diz, do jeito dele, o que fazer agora" },
} as const;

export type FormaCta = keyof typeof FORMAS_CTA;
export const CHAVES_FORMA_CTA = Object.keys(FORMAS_CTA) as FormaCta[];

export function normalizarFormaCta(texto: string | null | undefined): FormaCta | null {
  if (!texto) return null;
  const t = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-");
  for (const chave of CHAVES_FORMA_CTA) {
    const nome = FORMAS_CTA[chave].nome
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/\s+/g, "-");
    if (t === chave || t === nome) return chave;
  }
  return null;
}
