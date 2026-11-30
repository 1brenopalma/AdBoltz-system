import "server-only";
import { custoDaExecucao, itensDoDataset, lerExecucao, rodarAtor } from "@/lib/apify";

// Leitor de páginas do próprio sistema (D50). A leitura de sites não depende mais da ferramenta do Claude, que
// recusa alguns endereços (em 2026-11-28 recusou o site do UOL Host, o cliente do teste). Em camadas:
// 1. Leitura direta pelo servidor: grátis e rápida, resolve a maioria dos sites.
// 2. Se o site bloquear ou a página vier vazia (montada por JavaScript): o Website Content Crawler da Apify, com
//    navegador de verdade e proxy. Pago pelo uso da plataforma (centavos por página).
// 3. Se as duas falharem, o erro diz o motivo, para a tela pedir o texto colado.
// Quem chama fica com o texto inteiro da página: é nele que o código confere os trechos.

export const LEITOR = {
  ator: "apify/website-content-crawler",
  tempoDiretoMs: 20_000,
  // Menos que isto de texto numa página é sinal de página montada por JavaScript ou de tela de bloqueio.
  caracteresMinimos: 500,
  tetoNavegadorUsd: 0.1,
  // Estimativa para a tela: uma leitura pelo navegador, com proxy.
  custoEstimadoNavegadorUsd: 0.03,
  tamanhoMaximoBytes: 5 * 1024 * 1024,
  maxLinks: 60,
};

export type LinkDaPagina = { url: string; texto: string };
export type PaginaLida = {
  url: string;
  titulo: string;
  texto: string;
  links: LinkDaPagina[];
  via: "direta" | "navegador";
  custoUsd: number;
  // Por que a leitura direta não serviu, quando a página veio pelo navegador.
  motivoNavegador?: string;
};

const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ccedil: "ç", Ccedil: "Ç", atilde: "ã", Atilde: "Ã", otilde: "õ", Otilde: "Õ",
  aacute: "á", Aacute: "Á", eacute: "é", Eacute: "É", iacute: "í", Iacute: "Í", oacute: "ó", Oacute: "Ó", uacute: "ú", Uacute: "Ú",
  acirc: "â", Acirc: "Â", ecirc: "ê", Ecirc: "Ê", ocirc: "ô", Ocirc: "Ô", agrave: "à", Agrave: "À", ordm: "º", ordf: "ª", deg: "°",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", copy: "©", reg: "®", trade: "™", bull: "•",
};

function semEntidades(t: string): string {
  return t
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16) || 32))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d) || 32))
    .replace(/&([a-z]+\d*);/gi, (tudo, nome: string) => ENTIDADES[nome] ?? tudo);
}

const semMarcacao = (html: string) => semEntidades(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

// Tira o texto visível e os links de um HTML. Sem biblioteca: basta para ler, não para reproduzir a página.
export function textoDoHtml(html: string, base: string): { titulo: string; texto: string; links: LinkDaPagina[] } {
  const titulo = semMarcacao(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const corpo = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ");

  const links: LinkDaPagina[] = [];
  const vistos = new Set<string>();
  for (const m of corpo.matchAll(/<a\b([^>]*?href\s*=\s*["']([^"'#]+)[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi)) {
    let url: URL;
    try {
      url = new URL(semEntidades(m[2].trim()), base);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    url.hash = "";
    const chave = url.toString();
    // Link só com ícone (o caso das redes sociais no rodapé) não tem texto: vale o rótulo do link ou o domínio.
    const rotulo = (
      semMarcacao(m[3]) ||
      semEntidades(m[1].match(/(?:aria-label|title)\s*=\s*["']([^"']+)["']/i)?.[1] ?? "") ||
      url.hostname.replace(/^www\./, "")
    ).slice(0, 80);
    if (vistos.has(chave) || !rotulo) continue;
    vistos.add(chave);
    links.push({ url: chave, texto: rotulo });
  }

  const texto = semEntidades(
    corpo
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/header|\/footer|\/td|\/th)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const faq = perguntasFrequentes(html);
  return { titulo, texto: faq ? `${texto}\n\n${faq}` : texto, links };
}

// Respostas das perguntas frequentes que ficam só nos dados estruturados da página (JSON-LD do tipo FAQPage), fora do
// texto visível: muitas vezes é onde estão as condições (D69, ficha do produto). Vão no fim do texto, para o código
// conferir trechos delas como confere o resto da página.
function perguntasFrequentes(html: string): string {
  const linhas: string[] = [];
  const visitar = (no: unknown) => {
    if (Array.isArray(no)) return no.forEach(visitar);
    if (!no || typeof no !== "object") return;
    const o = no as Record<string, unknown>;
    if (o["@type"] === "Question" && typeof o.name === "string") {
      const resposta = (o.acceptedAnswer as { text?: unknown } | undefined)?.text;
      if (typeof resposta === "string") linhas.push(`P: ${semMarcacao(o.name)}\nR: ${semMarcacao(resposta)}`);
      return;
    }
    Object.values(o).forEach(visitar);
  };
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visitar(JSON.parse(m[1]));
    } catch {
      // JSON-LD quebrado: ignora o bloco.
    }
  }
  return linhas.length ? `Perguntas frequentes da página:\n${linhas.join("\n")}` : "";
}

// Só endereços públicos da web: nada de arquivo local nem de máquina da rede interna.
function conferirEndereco(bruto: string): URL {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(bruto.trim()) ? bruto.trim() : `https://${bruto.trim()}`);
  } catch {
    throw new Error(`Endereço inválido: ${bruto}`);
  }
  const h = url.hostname.toLowerCase();
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    h === "localhost" ||
    h.endsWith(".local") ||
    !h.includes(".") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(h) ||
    h.includes(":")
  ) {
    throw new Error(`Endereço não permitido: ${bruto}`);
  }
  return url;
}

// Redes sociais primeiro (são poucas e ficam no fim da página; não podem cair no corte), depois os links da
// própria página (os que levam a preços, planos, sobre, depoimentos) e por último os de fora.
const REDES = /(^|\.)(instagram|facebook|tiktok|youtube|linkedin)\.com$/i;
function ordenarLinks(links: LinkDaPagina[], pagina: URL): LinkDaPagina[] {
  const dominio = pagina.hostname.replace(/^www\./, "");
  const hostDe = (l: LinkDaPagina) => new URL(l.url).hostname.replace(/^www\./, "");
  const redes = links.filter((l) => REDES.test(hostDe(l))).slice(0, 12);
  const resto = links.filter((l) => !REDES.test(hostDe(l)));
  const doSite = (l: LinkDaPagina) => hostDe(l).endsWith(dominio);
  return [...redes, ...resto.filter(doSite), ...resto.filter((l) => !doSite(l))].slice(0, LEITOR.maxLinks);
}

async function lerDireto(url: URL, sinal: AbortSignal): Promise<Omit<PaginaLida, "via" | "custoUsd">> {
  const resp = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.any([sinal, AbortSignal.timeout(LEITOR.tempoDiretoMs)]),
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.6",
    },
  });
  if (!resp.ok) throw new Error(`o site respondeu ${resp.status}`);
  const tipo = resp.headers.get("content-type") ?? "";
  if (!/html|text\/plain/i.test(tipo)) throw new Error(`não é uma página de texto (${tipo || "tipo desconhecido"})`);
  const dados = new Uint8Array(await resp.arrayBuffer());
  if (dados.byteLength > LEITOR.tamanhoMaximoBytes) throw new Error("a página passa de 5 MB");
  // Muito site brasileiro antigo ainda usa ISO-8859-1: lê a codificação do cabeçalho ou da própria página.
  const inicio = new TextDecoder("latin1").decode(dados.slice(0, 2048));
  const codificacao = (tipo.match(/charset=([\w-]+)/i)?.[1] ?? inicio.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1] ?? "utf-8").toLowerCase();
  let html: string;
  try {
    html = new TextDecoder(codificacao).decode(dados);
  } catch {
    html = new TextDecoder("utf-8").decode(dados);
  }
  const final = new URL(resp.url || url);
  const { titulo, texto, links } = textoDoHtml(html, final.toString());
  if (texto.length < LEITOR.caracteresMinimos) throw new Error(`a página veio quase sem texto (${texto.length} caracteres), sinal de conteúdo montado por JavaScript`);
  return { url: final.toString(), titulo: titulo || final.hostname, texto, links: ordenarLinks(links, final) };
}

type ItemCrawler = { url?: string; text?: string; markdown?: string; metadata?: { title?: string } };

async function lerPeloNavegador(url: URL, sinal: AbortSignal): Promise<Omit<PaginaLida, "via">> {
  if (!process.env.APIFY_TOKEN) throw new Error("falta a chave APIFY_TOKEN no .env.local para a leitura pelo navegador");
  const run = await rodarAtor(
    LEITOR.ator,
    {
      startUrls: [{ url: url.toString() }],
      crawlerType: "playwright:firefox",
      maxCrawlDepth: 0,
      maxCrawlPages: 1,
      maxResults: 1,
      proxyConfiguration: { useApifyProxy: true },
      htmlTransformer: "readableTextIfPossible",
      // Mantém cabeçalho e rodapé do site: é onde costumam estar os links de preços, planos e sobre.
      removeElementsCssSelector: "script, style, noscript, svg, img[src^='data:'], [aria-modal=\"true\"]",
      saveMarkdown: true,
      removeCookieWarnings: true,
      requestTimeoutSecs: 60,
    },
    { maxTotalChargeUsd: LEITOR.tetoNavegadorUsd, timeoutSegundos: 180, sinal },
  );
  const custoUsd = custoDaExecucao(await lerExecucao(run.id).catch(() => run));
  if (run.status !== "SUCCEEDED") throw Object.assign(new Error(`a leitura pelo navegador terminou com status ${run.status}`), { custoUsd });
  const [item] = await itensDoDataset<ItemCrawler>(run.defaultDatasetId);
  const texto = (item?.text ?? "").trim();
  if (texto.length < LEITOR.caracteresMinimos) throw Object.assign(new Error("o navegador abriu a página, mas ela veio sem texto (bloqueio, login ou captcha)"), { custoUsd });
  const final = new URL(item?.url ?? url);
  const links: LinkDaPagina[] = [];
  for (const m of (item?.markdown ?? "").matchAll(/\[([^\]]{1,80})\]\((https?:\/\/[^)\s]+)\)/g)) {
    if (!links.some((l) => l.url === m[2])) links.push({ url: m[2], texto: m[1].trim() });
  }
  return { url: final.toString(), titulo: item?.metadata?.title?.trim() || final.hostname, texto, links: ordenarLinks(links, final), custoUsd };
}

// Lê uma página. Lança erro com o motivo (e o que foi gasto, em `custoUsd`) quando nenhuma camada consegue.
// Com `soDireta`, não usa o navegador pago: para leituras de apoio, em que não vale pagar pela página.
export async function lerPagina(endereco: string, sinal: AbortSignal, opcoes: { soDireta?: boolean } = {}): Promise<PaginaLida> {
  const url = conferirEndereco(endereco);
  let motivo: string;
  try {
    return { ...(await lerDireto(url, sinal)), via: "direta", custoUsd: 0 };
  } catch (erro) {
    if (sinal.aborted) throw erro;
    motivo = erro instanceof Error ? erro.message : String(erro);
  }
  if (opcoes.soDireta) throw Object.assign(new Error(`Não foi possível ler ${url.hostname}: ${motivo}.`), { custoUsd: 0 });
  try {
    return { ...(await lerPeloNavegador(url, sinal)), via: "navegador", motivoNavegador: motivo };
  } catch (erro) {
    if (sinal.aborted) throw erro;
    const segundo = erro instanceof Error ? erro.message : String(erro);
    throw Object.assign(new Error(`Não foi possível ler ${url.hostname}: leitura direta falhou (${motivo}) e ${segundo}.`), {
      custoUsd: (erro as { custoUsd?: number }).custoUsd ?? 0,
    });
  }
}
