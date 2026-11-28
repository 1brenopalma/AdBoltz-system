// Fontes da pesquisa que podem ser marcadas e rodadas juntas no cartão "Coletar pesquisa" do Estudo (D45), e os
// endereços e termos de cada uma, guardados no cliente (clientes.fontes_coleta) para coletar de novo sem digitar.
// Sem "server-only": a tela e o servidor usam os mesmos tipos.

// A ordem é a da fila: a fala do público primeiro (é o que mais pesa), depois o que o mercado promete (anúncios da
// Meta e os sites do cliente e dos concorrentes) e o contexto (notícias e mercado) por último.
// As quatro últimas são as partes da coleta pela navegação e têm o mesmo nome das categorias de coleta-web.ts.
export const CHAVES_WEB = ["site_cliente", "concorrente", "noticia", "mercado"] as const;
export type ChaveWeb = (typeof CHAVES_WEB)[number];
// As fontes de fala que têm endereços do cliente e de concorrentes (mesmas chaves de FONTES_PUBLICO).
export const CHAVES_PUBLICO = ["reclame_aqui", "google"] as const;
export type ChavePublico = (typeof CHAVES_PUBLICO)[number];
export const CHAVES_FONTE = ["youtube", "reclame_aqui", "google", "meta", ...CHAVES_WEB] as const;

// Os três grupos do cartão (D48): cada um responde a uma pergunta da análise.
export const GRUPOS_FONTE = [
  { nome: "O que o público diz", apoio: "Falas reais de consumidores. É o que mais pesa na análise.", chaves: ["youtube", "reclame_aqui", "google"] },
  { nome: "O que o mercado promete", apoio: "O que o cliente e os concorrentes dizem para vender.", chaves: ["site_cliente", "concorrente", "meta"] },
  { nome: "Contexto", apoio: "O que está acontecendo no nicho.", chaves: ["noticia", "mercado"] },
] as const;
export type ChaveFonte = (typeof CHAVES_FONTE)[number];

export type AlvosFonte = { doCliente: string[]; concorrentes: string[]; quantidade: number };
// Página do Facebook de um anunciante, achada pelo preparo das fontes: a coleta da Meta lê os anúncios da página,
// em vez de buscar pelo nome (que só acha anúncio cujo texto cita o nome e falha quando a página tem outro nome).
export type PaginaMeta = { nome: string; url: string };
export type FontesColeta = {
  youtube?: { termos: string[]; links: string[] };
  meta?: { paginas: PaginaMeta[] };
  reclame_aqui?: AlvosFonte;
  google?: AlvosFonte;
};

const lista = (v: unknown, maximo: number): string[] =>
  Array.isArray(v)
    ? [...new Set(v.filter((i): i is string => typeof i === "string").map((i) => i.trim().slice(0, 500)).filter(Boolean))].slice(0, maximo)
    : [];

function alvos(v: unknown): AlvosFonte | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const quantidade = Math.round(Number(o.quantidade));
  return { doCliente: lista(o.doCliente, 10), concorrentes: lista(o.concorrentes, 10), quantidade: Number.isFinite(quantidade) ? quantidade : 0 };
}

// Deixa só o que é esperado, com tamanho limitado, antes de guardar o que veio da tela.
export function limparFontes(bruto: unknown): FontesColeta {
  const o = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  const yt = (o.youtube && typeof o.youtube === "object" ? o.youtube : {}) as Record<string, unknown>;
  return {
    youtube: { termos: lista(yt.termos, 20), links: lista(yt.links, 40) },
    reclame_aqui: alvos(o.reclame_aqui),
    google: alvos(o.google),
    meta: { paginas: paginas((o.meta as Record<string, unknown> | undefined)?.paginas) },
  };
}

export const PADRAO_PAGINA_FACEBOOK = /^https:\/\/www\.facebook\.com\/(?:p\/)?[\w.%-]+\/?$/;

function paginas(v: unknown): PaginaMeta[] {
  if (!Array.isArray(v)) return [];
  const lista: PaginaMeta[] = [];
  for (const i of v) {
    const o = (i && typeof i === "object" ? i : {}) as Record<string, unknown>;
    const nome = typeof o.nome === "string" ? o.nome.trim().slice(0, 120) : "";
    const url = typeof o.url === "string" ? o.url.trim() : "";
    if (nome && PADRAO_PAGINA_FACEBOOK.test(url) && !lista.some((l) => l.url === url)) lista.push({ nome, url });
  }
  return lista.slice(0, 12);
}

const simples = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

// A página do Facebook guardada para um anunciante do cadastro, se houver (nomes comparados sem acento nem espaço).
export function paginaDe(nome: string, guardadas: PaginaMeta[] | undefined): PaginaMeta | undefined {
  const n = simples(nome);
  return n ? (guardadas ?? []).find((g) => simples(g.nome) === n) : undefined;
}

// Análise ao fim da coleta (D45): o custo dela depende do que a coleta trouxer, então a tela soma à entrada atual
// uma folga por fonte marcada. Fala: até 60 evidências de cerca de 150 tokens. Sites e notícias: cerca de 130 trechos.
// Cada parte da navegação: cerca de 30 trechos. Anúncios da Meta: até 240 anúncios, com a fala dos vídeos (D51).
export const TOKENS_NOVOS_ANALISE = { fala: 9000, web: 5000, meta: 45000 };

// Anunciantes da coleta da Meta feita pela fila: o próprio cliente e os concorrentes do cadastro, pelo nome.
export function anunciantesDoCadastro(nome: string, concorrentes: string | null, maximo: number): string[] {
  const lista: string[] = [];
  for (const n of [nome, ...(concorrentes ?? "").split("\n")]) {
    const limpo = n.trim();
    if (limpo && !lista.some((l) => l.toLowerCase() === limpo.toLowerCase())) lista.push(limpo);
  }
  return lista.slice(0, maximo);
}
