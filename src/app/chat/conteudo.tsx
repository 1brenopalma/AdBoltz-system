import { connection } from "next/server";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, conversas } from "@/db/schema";
import { TelaChat } from "@/components/tela-chat";
import { confirmacaoPendente, mensagensDaConversa, paraTela } from "@/lib/chat";
import { MODELOS_CHAT } from "@/lib/chat-modelos";

// Leitura comum à conversa nova (/chat) e a uma conversa aberta (/chat/[id]).
export async function ConteudoChat({ conversaId }: { conversaId: string | null }) {
  await connection();
  const db = await getDb();
  const lista = await db.select().from(conversas).orderBy(desc(conversas.atualizadoEm)).limit(100);
  const listaClientes = await db.select({ id: clientes.id, nome: clientes.nome }).from(clientes).orderBy(asc(clientes.nome));
  let atual = null;
  if (conversaId) {
    const [c] = /^[0-9a-f-]{36}$/.test(conversaId) ? await db.select().from(conversas).where(eq(conversas.id, conversaId)) : [];
    if (!c) notFound();
    atual = c;
  }
  const mensagens = atual ? await mensagensDaConversa(atual.id) : [];
  return (
    <TelaChat
      // Trocar de conversa recomeça a tela do zero (rascunho, anexos, resposta em andamento).
      key={atual?.id ?? "nova"}
      conversas={lista.map((c) => ({ id: c.id, titulo: c.titulo, custoUsd: c.custoUsd }))}
      clientes={listaClientes}
      modelos={MODELOS_CHAT.map((m) => ({ ...m }))}
      temChave={Boolean(process.env.ANTHROPIC_API_KEY)}
      atual={atual ? { id: atual.id, titulo: atual.titulo, modelo: atual.modelo, clienteId: atual.clienteId, custoUsd: atual.custoUsd } : null}
      mensagens={paraTela(mensagens)}
      confirmacao={await confirmacaoPendente(mensagens)}
    />
  );
}
