import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Db } from "@/db";
import { eventosExecucao, execucoes } from "@/db/schema";
import { paraParametros, textoDoAviso, versaoDoCodigo } from "@/lib/versao-codigo";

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

// Cria a linha da execução com o commit do código em `parametros` e, se houver arquivo alterado
// sem commit, já grava o aviso como primeiro evento. Devolve a lista como o `.returning()` do
// Drizzle, para quem chama continuar com `const [execucao] = await novaExecucao(...)`.
export async function novaExecucao(db: Db, valores: typeof execucoes.$inferInsert) {
  const versao = await versaoDoCodigo();
  const parametros = { ...((valores.parametros ?? {}) as Record<string, unknown>), ...paraParametros(versao) };
  const linhas = await db
    .insert(execucoes)
    .values({ ...valores, parametros })
    .returning({ id: execucoes.id });
  const aviso = textoDoAviso(versao);
  if (aviso) await db.insert(eventosExecucao).values({ execucaoId: linhas[0].id, tipo: "aviso", texto: aviso });
  return linhas;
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
