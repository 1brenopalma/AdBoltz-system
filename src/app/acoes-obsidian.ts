"use server";

import { revalidatePath } from "next/cache";
import { sincronizarObsidian, type ResultadoSincronia } from "@/lib/obsidian";

// Lê a pasta do Obsidian e atualiza os roteiros de referência (D34). Local e sem custo.
// Com `pasta`, passa a usar essa pasta (e cria a pasta e os arquivos de apoio se não existirem).
export async function sincronizarObsidianAcao(pasta?: string): Promise<ResultadoSincronia> {
  const r = await sincronizarObsidian(pasta);
  revalidatePath("/formatos");
  return r;
}
