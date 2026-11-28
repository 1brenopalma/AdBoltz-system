"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { conversas } from "@/db/schema";
import { excluirArquivosDaConversa } from "@/lib/chat";

// Ações da tela do chat. Uso local, só o Breno; com equipe e login, passam a conferir o usuário.

export async function excluirConversa(conversaId: string) {
  const db = await getDb();
  await db.delete(conversas).where(eq(conversas.id, conversaId));
  await excluirArquivosDaConversa(conversaId);
  revalidatePath("/chat", "layout");
  redirect("/chat");
}

export async function renomearConversa(conversaId: string, titulo: string) {
  const limpo = titulo.trim().slice(0, 80);
  if (!limpo) return;
  const db = await getDb();
  await db.update(conversas).set({ titulo: limpo }).where(eq(conversas.id, conversaId));
  revalidatePath("/chat", "layout");
}
