import "server-only";

// Cliente mínimo da YouTube Data API v3 (oficial e gratuita, com cota diária de 10.000 unidades).
// Custo em unidades: search.list = 100; videos.list = 1; commentThreads.list = 1 (até 100 comentários).
// A chave fica em YOUTUBE_API_KEY no .env.local e vai no cabeçalho X-goog-api-key, fora do endereço.

const BASE = "https://www.googleapis.com/youtube/v3";

export type VideoYoutube = {
  id: string;
  titulo: string;
  canal: string;
  comentarios: number; // total de comentários do vídeo, segundo o YouTube
  visualizacoes: number;
};

export type ComentarioYoutube = { texto: string; curtidas: number; respostas: number };

export class ErroYoutube extends Error {
  constructor(
    mensagem: string,
    public motivo: string,
  ) {
    super(mensagem);
  }
}

function chave(): string {
  const c = process.env.YOUTUBE_API_KEY;
  if (!c) throw new ErroYoutube("Falta a chave YOUTUBE_API_KEY no arquivo .env.local.", "semChave");
  return c;
}

const MENSAGENS: Record<string, string> = {
  quotaExceeded: "A cota gratuita do YouTube de hoje acabou. Ela volta amanhã (por volta das 5h, horário de Brasília).",
  dailyLimitExceeded: "A cota gratuita do YouTube de hoje acabou. Ela volta amanhã.",
  keyInvalid: "Chave do YouTube inválida. Confira o YOUTUBE_API_KEY no .env.local.",
  API_KEY_INVALID: "Chave do YouTube inválida. Confira o YOUTUBE_API_KEY no .env.local.",
  accessNotConfigured: "A YouTube Data API v3 não está ativada no projeto do Google Cloud dessa chave.",
  API_KEY_SERVICE_BLOCKED: "A chave está restrita a outra API. Libere a YouTube Data API v3 nas restrições da chave.",
};

async function chamar<T>(recurso: string, params: Record<string, string>): Promise<T> {
  const resp = await fetch(`${BASE}/${recurso}?${new URLSearchParams(params)}`, {
    headers: { "X-goog-api-key": chave() },
    cache: "no-store",
  });
  if (!resp.ok) {
    const corpo = (await resp.json().catch(() => ({}))) as {
      error?: { message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] };
    };
    const motivo = corpo.error?.errors?.[0]?.reason ?? corpo.error?.details?.[0]?.reason ?? String(resp.status);
    throw new ErroYoutube(MENSAGENS[motivo] ?? `Erro do YouTube (${resp.status}): ${(corpo.error?.message ?? "").slice(0, 200)}`, motivo);
  }
  return (await resp.json()) as T;
}

// Tira o id de um link do YouTube (watch, youtu.be, shorts, embed) ou aceita o id puro.
export function idDoVideo(link: string): string | null {
  const t = link.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  try {
    const u = new URL(t.startsWith("http") ? t : `https://${t}`);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    if (host === "youtu.be") return u.pathname.slice(1, 12) || null;
    if (!host.endsWith("youtube.com")) return null;
    const v = u.searchParams.get("v");
    if (v) return v;
    const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/);
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

// Ids dos vídeos mais relevantes para o termo, no Brasil e em português (100 unidades de cota).
export async function buscarVideos(termo: string, maximo: number): Promise<string[]> {
  const r = await chamar<{ items?: { id?: { videoId?: string } }[] }>("search", {
    part: "id",
    type: "video",
    q: termo,
    regionCode: "BR",
    relevanceLanguage: "pt",
    order: "relevance",
    maxResults: String(Math.min(Math.max(maximo, 1), 50)),
  });
  return (r.items ?? []).map((i) => i.id?.videoId).filter((id): id is string => Boolean(id));
}

// Título, canal e números dos vídeos (1 unidade de cota para até 50 vídeos).
export async function detalhesDosVideos(ids: string[]): Promise<VideoYoutube[]> {
  if (ids.length === 0) return [];
  const r = await chamar<{
    items?: {
      id: string;
      snippet?: { title?: string; channelTitle?: string };
      statistics?: { commentCount?: string; viewCount?: string };
    }[];
  }>("videos", { part: "snippet,statistics", id: ids.slice(0, 50).join(","), maxResults: "50" });
  return (r.items ?? []).map((v) => ({
    id: v.id,
    titulo: v.snippet?.title ?? "",
    canal: v.snippet?.channelTitle ?? "",
    comentarios: Number(v.statistics?.commentCount ?? 0),
    visualizacoes: Number(v.statistics?.viewCount ?? 0),
  }));
}

// Os comentários mais relevantes de um vídeo, em texto puro (1 unidade de cota).
// Vídeo com comentários desligados ou indisponível devolve lista vazia.
export async function comentariosDoVideo(videoId: string, maximo: number): Promise<ComentarioYoutube[]> {
  try {
    const r = await chamar<{
      items?: {
        snippet?: {
          totalReplyCount?: number;
          topLevelComment?: { snippet?: { textOriginal?: string; textDisplay?: string; likeCount?: number } };
        };
      }[];
    }>("commentThreads", {
      part: "snippet",
      videoId,
      order: "relevance",
      textFormat: "plainText",
      maxResults: String(Math.min(Math.max(maximo, 1), 100)),
    });
    return (r.items ?? []).map((i) => ({
      texto: i.snippet?.topLevelComment?.snippet?.textOriginal ?? i.snippet?.topLevelComment?.snippet?.textDisplay ?? "",
      curtidas: i.snippet?.topLevelComment?.snippet?.likeCount ?? 0,
      respostas: i.snippet?.totalReplyCount ?? 0,
    }));
  } catch (erro) {
    if (erro instanceof ErroYoutube && ["commentsDisabled", "videoNotFound", "forbidden"].includes(erro.motivo)) return [];
    throw erro;
  }
}
