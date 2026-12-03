import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { registrarCarga } from "@/lib/versao-codigo";
import { avatares, personas } from "@/db/schema";
import { perfilDaPersona, pontosDoAvatar } from "@/lib/avatar-tipos";

// Banco de avatares (D76). Quando a persona nasce (análise, "Refazer personas", "Sugerir personas", tela, chat), o
// sistema escolhe o avatar que mais combina com o perfil dela, lido das palavras (perfilDaPersona), e grava a escolha;
// depois ela só muda pelo Breno, na gaveta. Sem avatar no banco, fica o desenho montado pelo id.

export type Avatar = typeof avatares.$inferSelect;

export async function listarAvatares(): Promise<Avatar[]> {
  const db = await getDb();
  return db.select().from(avatares).orderBy(asc(avatares.criadoEm));
}

// Endereço da imagem; muda quando o arquivo muda.
export const enderecoDoAvatar = (a: { id: string; arquivo: string }) => `/api/avatares/${a.id}?v=${encodeURIComponent(a.arquivo)}`;

function numeroDe(texto: string): number {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

type PersonaParaAvatar = { id: string; nome: string; quem: string; motivacao: string | null; quer: string };

// O melhor avatar para a persona: mais pontos; no empate, o menos usado pelas personas atuais do cliente (para as
// personas de um cliente não ficarem com o mesmo rosto) e, por fim, um sorteio fixo pelo id. Nulo sem avatares.
export function melhorAvatar(p: PersonaParaAvatar, lista: Avatar[], usos: Map<string, number>): string | null {
  if (lista.length === 0) return null;
  const perfil = perfilDaPersona(p);
  const nota = (a: Avatar) => pontosDoAvatar(perfil, a) - 1.5 * (usos.get(a.id) ?? 0);
  return [...lista].sort((a, b) => nota(b) - nota(a) || numeroDe(p.id + a.id) - numeroDe(p.id + b.id))[0].id;
}

// Quantas personas atuais (não arquivadas) do cliente usam cada avatar.
async function usosNoCliente(clienteId: string): Promise<Map<string, number>> {
  const db = await getDb();
  const linhas = await db
    .select({ avatarId: personas.avatarId })
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), isNull(personas.arquivadaEm), isNotNull(personas.avatarId)));
  const usos = new Map<string, number>();
  for (const l of linhas) usos.set(l.avatarId!, (usos.get(l.avatarId!) ?? 0) + 1);
  return usos;
}

// Dá avatar às personas indicadas que ainda não têm (as que acabaram de nascer, ou as antigas pelo botão da tela
// Avatares). Nunca troca um avatar já escolhido. Devolve quantas receberam.
export async function darAvatares(clienteId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const lista = await listarAvatares();
  if (lista.length === 0) return 0;
  const db = await getDb();
  const alvo = await db
    .select({ id: personas.id, nome: personas.nome, quem: personas.quem, motivacao: personas.motivacao, quer: personas.quer })
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), inArray(personas.id, ids), isNull(personas.avatarId)))
    .orderBy(asc(personas.ordem), asc(personas.criadoEm));
  const usos = await usosNoCliente(clienteId);
  for (const p of alvo) {
    const escolhido = melhorAvatar(p, lista, usos);
    if (!escolhido) continue;
    await db.update(personas).set({ avatarId: escolhido }).where(eq(personas.id, p.id));
    usos.set(escolhido, (usos.get(escolhido) ?? 0) + 1);
  }
  return alvo.length;
}

// Personas atuais, de todos os clientes, ainda sem avatar (para o botão da tela Avatares).
export async function personasSemAvatar(): Promise<{ clienteId: string; id: string }[]> {
  const db = await getDb();
  return db
    .select({ clienteId: personas.clienteId, id: personas.id })
    .from(personas)
    .where(and(isNull(personas.arquivadaEm), isNull(personas.avatarId)));
}

// Carga do módulo (D72, D74): usado pelas execuções que criam personas.
registrarCarga("src/lib/avatares.ts");
