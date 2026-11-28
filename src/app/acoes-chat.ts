"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { conversas } from "@/db/schema";
import { excluirArquivosDaConversa } from "@/lib/chat";

// Ações da tela do chat. Uso local, só o Breno; com equipe e login, passam a conferir o usuário.

// `ficar`: a conversa excluída não é a que está aberta (X da lista), então a tela continua onde está.
export async function excluirConversa(conversaId: string, ficar = false) {
  const db = await getDb();
  await db.delete(conversas).where(eq(conversas.id, conversaId));
  await excluirArquivosDaConversa(conversaId);
  revalidatePath("/chat", "layout");
  if (!ficar) redirect("/chat");
}

export async function renomearConversa(conversaId: string, titulo: string) {
  const limpo = titulo.trim().slice(0, 80);
  if (!limpo) return;
  const db = await getDb();
  await db.update(conversas).set({ titulo: limpo }).where(eq(conversas.id, conversaId));
  revalidatePath("/chat", "layout");
}
