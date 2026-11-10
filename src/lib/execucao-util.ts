import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Db } from "@/db";
import { eventosExecucao } from "@/db/schema";

// Peças comuns a toda execução paga (coleta, análise e as próximas).

export function normalizar(texto: string): string {
  return texto
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[“”"'‘’]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function encurtar(texto: string, max = 300): string {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length > max ? `${limpo.slice(0, max - 3)}...` : limpo;
}

export function usd(v: number) {
  return `US$ ${v.toFixed(2).replace(".", ",")}`;
}

// Grava eventos na ordem em que acontecem, sem travar o streaming.
export function criarRegistro(db: Db, execucaoId: string) {
  let fila: Promise<unknown> = Promise.resolve();
  const registrar = (tipo: string, texto: string, url?: string) => {
    fila = fila
      .then(() => db.insert(eventosExecucao).values({ execucaoId, tipo, texto, url: url ?? null }))
      .catch(() => undefined);
  };
  return { registrar, aguardar: () => fila };
}

export function mensagemDeErro(erro: unknown): string {
  if (erro instanceof Anthropic.AuthenticationError)
    return "Chave de API inválida ou ausente. Confira o ANTHROPIC_API_KEY no arquivo .env.local.";
  if (erro instanceof Anthropic.RateLimitError) return "Limite de uso da API atingido. Tente de novo em alguns minutos.";
  if (erro instanceof Anthropic.APIError) return `Erro da API (${erro.status}): ${erro.message}`;
  if (erro instanceof Error) return erro.message;
  return String(erro);
}
