import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, execucoes } from "@/db/schema";

// Leituras usadas pelo layout e pelas telas do cliente. O cache() evita repetir a consulta na mesma requisição.
export const carregarCliente = cache(async (id: string) => {
  const db = await getDb();
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, id));
  if (!cliente) notFound();
  return cliente;
});

export const execucoesRodando = cache(async (clienteId: string) => {
  const db = await getDb();
  return db
    .select()
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
});

// O que habilita ou trava os botões de cada etapa.
export async function situacao(clienteId: string) {
  const rodando = (await execucoesRodando(clienteId)).length > 0;
  return {
    rodando,
    temChave: Boolean(process.env.ANTHROPIC_API_KEY),
    temApify: Boolean(process.env.APIFY_TOKEN),
    temMeta: Boolean(process.env.META_ACCESS_TOKEN),
    temYoutube: Boolean(process.env.YOUTUBE_API_KEY),
  };
}

export const SEM_CHAVE = "Falta a chave ANTHROPIC_API_KEY no arquivo .env.local (veja o README).";
export const SEM_APIFY = "Falta a chave APIFY_TOKEN no arquivo .env.local (veja o README).";
export const SEM_META = "Falta o token META_ACCESS_TOKEN no arquivo .env.local (veja o README).";
export const SEM_YOUTUBE = "Falta a chave YOUTUBE_API_KEY no arquivo .env.local (veja o README).";
export const AGUARDE = "Aguarde a execução em andamento.";
