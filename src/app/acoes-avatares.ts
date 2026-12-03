"use server";

import { unlink } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { avatares, personas } from "@/db/schema";
import { ESTILOS, FAIXAS_IDADE, GENEROS } from "@/lib/avatar-tipos";
import { darAvatares, definirNomeFicticio, personasSemAvatar, trocarAvatar } from "@/lib/avatares";

// Banco de avatares (D76): etiquetas, apagar, trocar o avatar de uma persona e dar avatar às personas antigas.

const CAMPOS = {
  genero: { coluna: "genero", valores: GENEROS },
  faixaIdade: { coluna: "faixaIdade", valores: FAIXAS_IDADE },
  estilo: { coluna: "estilo", valores: ESTILOS },
} as const;

export async function salvarEtiquetaAvatar(id: string, campo: keyof typeof CAMPOS, valor: string) {
  const c = CAMPOS[campo];
  if (!c) throw new Error("Etiqueta desconhecida.");
  if (valor && !(valor in c.valores)) throw new Error("Valor de etiqueta desconhecido.");
  const db = await getDb();
  await db.update(avatares).set({ [c.coluna]: valor || null }).where(eq(avatares.id, id));
  revalidatePath("/avatares");
}

// Apaga a imagem e a linha; as personas que usavam o avatar voltam ao desenho.
export async function excluirAvatar(id: string) {
  const db = await getDb();
  const [a] = await db.delete(avatares).where(eq(avatares.id, id)).returning();
  if (a) await unlink(path.join(process.cwd(), "data", "avatares", path.basename(a.arquivo))).catch(() => undefined);
  revalidatePath("/avatares");
  revalidatePath("/clientes/[id]", "layout");
}

// Troca pelo Breno, na gaveta: um avatar do banco ou nulo (o desenho). Avatar de outro gênero ou idade refaz o nome
// fictício, se ele não foi escrito à mão.
export async function definirAvatarPersona(personaId: string, avatarId: string | null): Promise<string | void> {
  const nome = await trocarAvatar(personaId, avatarId);
  revalidatePath("/clientes/[id]", "layout");
  if (nome) return `Avatar trocado. Nome novo, para combinar com ele: ${nome}.`;
}

// Nome fictício escrito pelo Breno na gaveta; vazio volta ao automático.
export async function definirNomeFicticioPersona(personaId: string, nome: string) {
  await definirNomeFicticio(personaId, nome);
  revalidatePath("/clientes/[id]", "layout");
}

// As personas que já existiam antes do banco (ou nasceram com ele vazio) recebem avatar e nome fictício pela mesma
// regra. Quem já tem avatar ou nome não muda.
export async function darAvatarAsPersonasSemAvatar(): Promise<string> {
  const lista = await personasSemAvatar();
  const porCliente = new Map<string, string[]>();
  for (const p of lista) porCliente.set(p.clienteId, [...(porCliente.get(p.clienteId) ?? []), p.id]);
  let avatares = 0;
  let nomes = 0;
  for (const [clienteId, ids] of porCliente) {
    const r = await darAvatares(clienteId, ids);
    avatares += r.avatares;
    nomes += r.nomes;
  }
  const db = await getDb();
  const restam = await db.select({ id: personas.id }).from(personas).where(and(isNull(personas.arquivadaEm), isNull(personas.avatarId)));
  revalidatePath("/avatares");
  revalidatePath("/clientes/[id]", "layout");
  if (avatares === 0 && nomes === 0) return "Nenhuma persona sem avatar ou sem nome.";
  return `${avatares} persona(s) receberam avatar e ${nomes} receberam nome.${restam.length ? ` ${restam.length} continuam sem avatar (banco vazio?).` : ""}`;
}
