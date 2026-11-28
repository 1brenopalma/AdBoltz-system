import "server-only";

// Cliente mínimo da API da Apify (https://docs.apify.com/api/v2), conferido no OpenAPI oficial:
// POST /v2/actors/{actorId}/runs (com maxTotalChargeUsd e waitForFinish até 60 s),
// GET /v2/actor-runs/{runId}, POST /v2/actor-runs/{runId}/abort, GET /v2/datasets/{datasetId}/items.
// O token fica em APIFY_TOKEN no .env.local e vai no cabeçalho Authorization (recomendado pela Apify).

const BASE = "https://api.apify.com/v2";

export type ExecucaoApify = {
  id: string;
  status: string;
  defaultDatasetId: string;
  usageTotalUsd?: number;
  // Atores cobrados por evento: quantos eventos de cada tipo foram cobrados, e o preço de cada um.
  chargedEventCounts?: Record<string, number>;
  pricingInfo?: { pricingPerEvent?: { actorChargeEvents?: Record<string, { eventPriceUsd?: number }> } };
};

// Custo de uma execução terminada. O usageTotalUsd pode vir zerado por alguns segundos depois do fim
// (visto em 2026-11-27: 0 na hora, US$ 0,15 um minuto depois), então soma também os eventos cobrados
// e fica com o maior dos dois.
export function custoDaExecucao(run: ExecucaoApify): number {
  const precos = run.pricingInfo?.pricingPerEvent?.actorChargeEvents ?? {};
  const porEventos = Object.entries(run.chargedEventCounts ?? {}).reduce(
    (soma, [evento, qtd]) => soma + qtd * (precos[evento]?.eventPriceUsd ?? 0),
    0,
  );
  return Math.max(run.usageTotalUsd ?? 0, porEventos);
}

const FINAIS = new Set(["SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"]);

function token(): string {
  const t = process.env.APIFY_TOKEN;
  if (!t) throw new Error("Falta a chave APIFY_TOKEN no arquivo .env.local.");
  return t;
}

async function chamar<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  const resp = await fetch(`${BASE}${caminho}`, {
    ...init,
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (!resp.ok) {
    const corpo = await resp.text().catch(() => "");
    if (resp.status === 401) throw new Error("Chave da Apify inválida. Confira o APIFY_TOKEN no .env.local.");
    throw new Error(`Erro da Apify (${resp.status}): ${corpo.slice(0, 300)}`);
  }
  return (await resp.json()) as T;
}

export async function iniciarAtor(
  ator: string,
  entrada: unknown,
  opcoes: { maxTotalChargeUsd: number; timeoutSegundos: number },
): Promise<ExecucaoApify> {
  const q = new URLSearchParams({
    maxTotalChargeUsd: String(opcoes.maxTotalChargeUsd),
    timeout: String(opcoes.timeoutSegundos),
    waitForFinish: "0",
  });
  const r = await chamar<{ data: ExecucaoApify }>(`/actors/${ator.replace("/", "~")}/runs?${q}`, {
    method: "POST",
    body: JSON.stringify(entrada),
  });
  return r.data;
}

export async function lerExecucao(id: string): Promise<ExecucaoApify> {
  // waitForFinish segura a resposta até 60 s ou até a execução terminar.
  const r = await chamar<{ data: ExecucaoApify }>(`/actor-runs/${id}?waitForFinish=30`);
  return r.data;
}

export async function abortarExecucao(id: string): Promise<void> {
  await chamar(`/actor-runs/${id}/abort`, { method: "POST" }).catch(() => undefined);
}

export async function itensDoDataset<T>(datasetId: string): Promise<T[]> {
  return chamar<T[]>(`/datasets/${datasetId}/items?clean=true&format=json`);
}

// Inicia, espera terminar (abortando se o sinal disparar) e devolve a execução final.
export async function rodarAtor(
  ator: string,
  entrada: unknown,
  opcoes: { maxTotalChargeUsd: number; timeoutSegundos: number; sinal: AbortSignal },
): Promise<ExecucaoApify> {
  let execucao = await iniciarAtor(ator, entrada, opcoes);
  while (!FINAIS.has(execucao.status)) {
    if (opcoes.sinal.aborted) {
      await abortarExecucao(execucao.id);
      throw new Error("Parada por você.");
    }
    execucao = await lerExecucao(execucao.id);
  }
  return execucao;
}
