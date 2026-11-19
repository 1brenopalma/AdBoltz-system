import "server-only";
import { createHmac } from "node:crypto";

// Cliente mínimo da Marketing API da Meta (Graph API), só leitura (permissão ads_read).
// Versão v27.0 (lançada em 2026-11-04, conferida em developers.facebook.com, changelog de versões, em 2026-11-18).
// O token é de um usuário do sistema do Business Manager da AdBoltz e fica em META_ACCESS_TOKEN no .env.local.
// Vai no cabeçalho Authorization, não na URL, para não aparecer em log. META_APP_SECRET é opcional: com ele,
// cada chamada leva o appsecret_proof que a Meta recomenda para chamadas de servidor.

export const META_API = {
  versao: "v27.0",
  base: "https://graph.facebook.com/v27.0",
  // Teto de páginas por listagem, para uma conta enorme não prender a tela.
  maxPaginas: 20,
};

export type ContaMeta = {
  id: string;
  nome: string;
  moeda: string;
  fuso: string;
  status: number;
};

export type CampanhaMeta = {
  id: string;
  nome: string;
  objetivo: string | null;
  status: string | null;
  criadaEm: string | null;
};

// Situação da conta de anúncios (campo account_status da Meta).
export const STATUS_CONTA: Record<number, string> = {
  1: "ativa",
  2: "desativada",
  3: "com pagamento pendente",
  7: "em análise de risco",
  8: "aguardando acerto de pagamento",
  9: "em período de carência",
  100: "em encerramento",
  101: "encerrada",
};

export class ErroMeta extends Error {}

// Aceita "act_123", "123" ou o link do Gerenciador de Anúncios (com act=123). Devolve "act_123" ou null.
export function normalizarConta(entrada: string): string | null {
  const limpo = entrada.trim();
  if (!limpo) return null;
  const doLink = limpo.match(/[?&]act=(\d+)/)?.[1];
  const direto = limpo.match(/^(?:act_)?(\d{5,20})$/)?.[1];
  const numero = doLink ?? direto;
  return numero ? `act_${numero}` : null;
}

function token(): string {
  const t = process.env.META_ACCESS_TOKEN;
  if (!t) throw new ErroMeta("Falta o token META_ACCESS_TOKEN no arquivo .env.local.");
  return t;
}

function comProva(url: URL): URL {
  const segredo = process.env.META_APP_SECRET;
  if (segredo) url.searchParams.set("appsecret_proof", createHmac("sha256", segredo).update(token()).digest("hex"));
  return url;
}

type ErroGraph = { error?: { message?: string; code?: number; error_subcode?: number; fbtrace_id?: string } };

// Traduz os erros mais comuns da Graph API para o que o Breno precisa fazer.
function explicar(status: number, corpo: ErroGraph): string {
  const e = corpo.error ?? {};
  const codigo = e.code;
  const original = e.message ? ` (Meta: ${e.message})` : "";
  if (codigo === 190) return `O token da Meta é inválido ou foi revogado. Gere outro no usuário do sistema e troque o META_ACCESS_TOKEN no .env.local.${original}`;
  if (codigo === 100 && e.error_subcode === 33)
    return `A conta de anúncios não existe ou não está liberada para o usuário do sistema. Confira o número da conta, se o cliente compartilhou com o Business Manager da AdBoltz e se a conta foi atribuída ao usuário do sistema.${original}`;
  if (codigo === 10 || codigo === 200 || codigo === 294 || (codigo !== undefined && codigo >= 200 && codigo < 300))
    return `Sem permissão para ler esta conta. O token precisa da permissão ads_read e a conta precisa estar atribuída ao usuário do sistema.${original}`;
  if (codigo === 4 || codigo === 17 || codigo === 32 || codigo === 613 || codigo === 80000 || codigo === 80004)
    return `A Meta limitou o número de chamadas. Espere alguns minutos e tente de novo.${original}`;
  return `Erro da Meta (${status}${codigo !== undefined ? `, código ${codigo}` : ""})${original}`;
}

async function chamar<T>(url: URL): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(comProva(url), { headers: { Authorization: `Bearer ${token()}` }, cache: "no-store" });
  } catch {
    throw new ErroMeta("Não foi possível falar com a Meta. Confira a internet e tente de novo.");
  }
  const corpo = (await resp.json().catch(() => ({}))) as T & ErroGraph;
  if (!resp.ok || corpo.error) throw new ErroMeta(explicar(resp.status, corpo));
  return corpo;
}

function url(caminho: string, parametros: Record<string, string>): URL {
  const u = new URL(`${META_API.base}/${caminho}`);
  for (const [k, v] of Object.entries(parametros)) u.searchParams.set(k, v);
  return u;
}

// Percorre as páginas de uma listagem (paging.next) até o fim ou até o teto.
async function listar<T>(primeira: URL): Promise<T[]> {
  const itens: T[] = [];
  let proxima: URL | null = primeira;
  for (let i = 0; proxima && i < META_API.maxPaginas; i++) {
    const pagina: { data: T[]; paging?: { next?: string } } = await chamar(proxima);
    itens.push(...pagina.data);
    proxima = pagina.paging?.next ? new URL(pagina.paging.next) : null;
  }
  return itens;
}

export async function lerConta(contaId: string): Promise<ContaMeta> {
  const r = await chamar<{ id: string; name: string; currency: string; timezone_name: string; account_status: number }>(
    url(contaId, { fields: "name,currency,timezone_name,account_status" }),
  );
  return { id: r.id, nome: r.name, moeda: r.currency, fuso: r.timezone_name, status: r.account_status };
}

export async function listarCampanhas(contaId: string): Promise<CampanhaMeta[]> {
  const brutas = await listar<{ id: string; name: string; objective?: string; effective_status?: string; created_time?: string }>(
    url(`${contaId}/campaigns`, { fields: "name,objective,effective_status,created_time", limit: "200" }),
  );
  return brutas.map((c) => ({
    id: c.id,
    nome: c.name,
    objetivo: c.objective ?? null,
    status: c.effective_status ?? null,
    criadaEm: c.created_time ?? null,
  }));
}
