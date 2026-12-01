// Tipos e regras da ficha do produto (D69), sem banco: usados pela tela e pelo servidor.
// Os tipos seguem a seção "A oferta" de docs/onboarding-cliente.md.

export const TIPOS_ITEM = {
  incluso: { nome: "O que inclui", dica: "O que vem no produto ou plano." },
  preco: { nome: "Preço", dica: "Valor de cada plano." },
  cobranca: { nome: "Como é cobrado", dica: "Mensal, anual, à vista ou parcelado; período mínimo." },
  renovacao: { nome: "Fidelidade e renovação", dica: "Fidelidade, período mínimo e preço de renovação." },
  oferta: { nome: "Promoção ou cupom", dica: "Oferta vigente; precisa de validade para entrar em conceito." },
  garantia: { nome: "Garantia", dica: "Teste grátis, reembolso, garantia." },
  uso: { nome: "Como é usar", dica: "Como a pessoa usa o produto no dia a dia." },
  depois: { nome: "Depois da compra", dica: "Ativação, entrega, prazo, primeiro passo." },
  destino: { nome: "Página de destino", dica: "Link para onde o anúncio leva." },
  diferencial: { nome: "Diferencial com prova", dica: "O que dá para provar, com a prova (print, número, certificação)." },
  prova_social: { nome: "Prova social", dica: "Números citáveis (clientes, anos, nota), com a fonte." },
  nao_prometer: { nome: "Não prometer", dica: "O que não pode ser dito ou prometido." },
} as const;

export type TipoItem = keyof typeof TIPOS_ITEM;

export const SITUACOES_ITEM = { confirmado: "confirmado", a_confirmar: "a confirmar" } as const;
export type SituacaoItem = keyof typeof SITUACOES_ITEM;

export const ORIGENS_ITEM = { pagina: "página lida", evidencia: "evidência", cliente: "o cliente disse", breno: "você" } as const;
export type OrigemItem = keyof typeof ORIGENS_ITEM;

export function tipoItemValido(t: string): t is TipoItem {
  return t in TIPOS_ITEM;
}

// Data de hoje no fuso do Breno (AAAA-MM-DD).
export function hojeLocal(d: Date = new Date()): string {
  return d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

type ItemRegra = { tipo: string; situacao: string; validoAte: string | null };

// Só item confirmado pode ser prometido; oferta precisa também de validade conhecida e vigente (D69).
// "Não prometer" nunca é promessa: é regra para a checagem.
export function podePrometer(item: ItemRegra, hoje: string = hojeLocal()): boolean {
  if (item.tipo === "nao_prometer" || item.situacao !== "confirmado") return false;
  if (item.tipo === "oferta") return Boolean(item.validoAte && item.validoAte >= hoje);
  return true;
}

// Por que o item não entra em conceito (texto curto da tela), ou null se entra.
export function motivoDeFora(item: ItemRegra, hoje: string = hojeLocal()): string | null {
  if (item.tipo === "nao_prometer") return null;
  if (item.situacao !== "confirmado") return "a confirmar: não entra em conceito";
  if (item.tipo === "oferta" && !item.validoAte) return "validade desconhecida: não entra em conceito";
  if (item.tipo === "oferta" && item.validoAte! < hoje) return "oferta vencida: não entra em conceito";
  return null;
}

// Itens que o botão "Confirmar os itens do site lidos hoje" confirma: tirados de página lida hoje, com o trecho
// conferido no texto da página, ainda a confirmar, que não são preço nem oferta (esses o Breno confere um a um,
// olhando o site) e sem pergunta aberta (confirmar tira o item da lista de perguntas, e a parte em aberto nunca seria
// perguntada).
export function confirmavelEmBloco(
  item: { origem: string; verificado: boolean; lidoEm: string | null; situacao: string; tipo: string; pergunta: string | null },
  hoje: string = hojeLocal(),
): boolean {
  return (
    item.origem === "pagina" &&
    item.verificado &&
    item.situacao === "a_confirmar" &&
    item.tipo !== "oferta" &&
    item.tipo !== "preco" &&
    !item.pergunta?.trim() &&
    item.lidoEm !== null &&
    hojeLocal(new Date(item.lidoEm)) === hoje
  );
}
