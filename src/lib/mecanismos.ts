// Mecanismos de gancho (método v5, D59): a lista fixa usada para classificar as referências (D61), para o tipo de
// gancho do conceito e para as etiquetas do nome do anúncio. A chave vai para o banco e para o nome do anúncio;
// o nome e a descrição vão para a tela e para o Claude.
// O contraste montado ("não é X, é Y") é uma forma do mecanismo "contrário do esperado".

export const MECANISMOS = {
  "fala-publico": { nome: "Fala literal do público", descricao: "abre com a frase do público, como ele diz (reclamação, dúvida, comentário)" },
  numero: { nome: "Número ou resultado", descricao: "abre com um número, valor, prazo ou resultado concreto" },
  demonstracao: { nome: "Demonstração na tela", descricao: "abre mostrando algo acontecendo: o produto em uso, uma tela, um antes e depois, uma cena que se vê" },
  problema: { nome: "Problema afirmado", descricao: "abre afirmando o problema ou a dor sem rodeio" },
  pergunta: { nome: "Pergunta", descricao: "abre com uma pergunta, como o público pergunta" },
  "filtro-promessa": { nome: "Filtro com promessa", descricao: "abre chamando um público específico e prometendo algo a ele (\"se você tem X, precisa ver isso\")" },
  objecao: { nome: "Objeção com descrença", descricao: "abre com a objeção dita em tom de dúvida (\"duvido que dá pra...\", \"isso não funciona\")" },
  contrario: { nome: "Contrário do esperado", descricao: "abre dizendo o oposto do que a pessoa espera ouvir, inclusive o contraste \"não é X, é Y\"" },
} as const;

export type Mecanismo = keyof typeof MECANISMOS;
export const CHAVES_MECANISMO = Object.keys(MECANISMOS) as Mecanismo[];

function semAcento(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

// Aceita a chave ou o nome, com ou sem acento e maiúsculas. Fora da lista, devolve null.
export function normalizarMecanismo(texto: string | null | undefined): Mecanismo | null {
  if (!texto) return null;
  const t = semAcento(texto).replace(/[\s_]+/g, "-");
  for (const chave of CHAVES_MECANISMO) {
    if (t === chave || t === semAcento(MECANISMOS[chave].nome).replace(/\s+/g, "-")) return chave;
  }
  return null;
}

// A lista para um pedido ao Claude: "- chave: nome (descrição)".
export function listaParaPedido(): string {
  return CHAVES_MECANISMO.map((c) => `- ${c}: ${MECANISMOS[c].nome} (${MECANISMOS[c].descricao})`).join("\n");
}

// Gancho que abre com rótulo seguido de dois-pontos ("Categoria: ..."), D67: não é como alguém fala. O assunto
// fica no começo, dito como fala. Pela regra de código, conta como rótulo o texto antes dos primeiros dois-pontos
// quando tem até 6 palavras, sem ponto, interrogação ou exclamação antes, e os dois-pontos não estão dentro de aspas.
// Devolve o rótulo achado, ou null. Vale para o início do gancho do conceito e para os 3 ganchos do roteiro.
export const PALAVRAS_MAX_ROTULO = 6;

export function aberturaComRotulo(gancho: string | null | undefined): string | null {
  const texto = (gancho ?? "").trim();
  const i = texto.indexOf(":");
  if (i <= 0) return null;
  const antes = texto.slice(0, i);
  if (/[.?!]/.test(antes)) return null;
  if ((antes.match(/["“”]/g) ?? []).length % 2 === 1) return null;
  const palavras = antes.split(/\s+/).filter(Boolean).length;
  return palavras >= 1 && palavras <= PALAVRAS_MAX_ROTULO ? antes.trim() : null;
}
