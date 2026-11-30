import "server-only";
import { and, count, eq, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db";
import { clientes, conceitos, lotes, roteiros } from "@/db/schema";
import { lerCodigo, limparSigla, PADRAO_SIGLA } from "@/lib/codigo-anuncio";

// Parte do código do anúncio que usa o banco (D62): número do lote, regras da sigla e a leitura de volta.

// Próximo número de lote do cliente. O contador só sobe: um lote excluído não devolve o número, para um anúncio
// antigo no ar nunca apontar para outro lote.
export async function proximoNumeroDeLote(db: Db, clienteId: string): Promise<number> {
  const [c] = await db
    .update(clientes)
    .set({ ultimoLote: sql`${clientes.ultimoLote} + 1` })
    .where(eq(clientes.id, clienteId))
    .returning({ numero: clientes.ultimoLote });
  if (!c) throw new Error("Cliente não encontrado.");
  return c.numero;
}

// A sigla trava quando o cliente já tem roteiro, porque aí já existe código (e pode haver anúncio no ar com ele).
export async function siglaTravada(clienteId: string): Promise<boolean> {
  const db = await getDb();
  const [r] = await db
    .select({ n: count() })
    .from(roteiros)
    .innerJoin(conceitos, eq(conceitos.id, roteiros.conceitoId))
    .innerJoin(lotes, eq(lotes.id, conceitos.loteId))
    .where(eq(lotes.clienteId, clienteId));
  return (r?.n ?? 0) > 0;
}

// Define ou troca a sigla. Única entre todos os clientes, contando as siglas anteriores de cada um.
// Com a sigla travada, só troca com `trocar` (confirmado na tela): a antiga vai para siglasAnteriores.
export async function definirSigla(clienteId: string, texto: string, trocar: boolean): Promise<string> {
  const sigla = limparSigla(texto);
  if (!PADRAO_SIGLA.test(sigla)) throw new Error("A sigla tem de 2 a 5 letras ou números e começa por letra (ex.: UOL).");
  const db = await getDb();
  const todos = await db.select({ id: clientes.id, nome: clientes.nome, sigla: clientes.sigla, anteriores: clientes.siglasAnteriores }).from(clientes);
  const atual = todos.find((c) => c.id === clienteId);
  if (!atual) throw new Error("Cliente não encontrado.");
  if (atual.sigla === sigla) return sigla;
  const dono = todos.find((c) => c.id !== clienteId && (c.sigla === sigla || (c.anteriores ?? []).includes(sigla)));
  if (dono) throw new Error(`A sigla ${sigla} já é (ou foi) de ${dono.nome}.`);
  const travada = Boolean(atual.sigla) && (await siglaTravada(clienteId));
  if (travada && !trocar) throw new Error("A sigla está travada: este cliente já tem roteiros com código. Use “Trocar sigla”.");
  const anteriores = travada && atual.sigla ? [...new Set([...(atual.anteriores ?? []), atual.sigla])].filter((s) => s !== sigla) : (atual.anteriores ?? []);
  await db.update(clientes).set({ sigla, siglasAnteriores: anteriores }).where(eq(clientes.id, clienteId));
  return sigla;
}

// Lê o código de um nome de anúncio (como veio da Meta) e acha o roteiro, o conceito e o gancho.
// Aceita a sigla atual e as anteriores. Devolve null se o nome não tiver código ou se o código não existir mais.
export async function acharPeloNome(nome: string | null | undefined) {
  const lido = lerCodigo(nome);
  if (!lido) return null;
  const db = await getDb();
  const todos = await db.select({ id: clientes.id, sigla: clientes.sigla, anteriores: clientes.siglasAnteriores }).from(clientes);
  const cliente = todos.find((c) => c.sigla === lido.sigla) ?? todos.find((c) => (c.anteriores ?? []).includes(lido.sigla));
  if (!cliente) return null;
  const [lote] = await db.select().from(lotes).where(and(eq(lotes.clienteId, cliente.id), eq(lotes.numero, lido.lote)));
  if (!lote) return null;
  const [conceito] = await db.select().from(conceitos).where(and(eq(conceitos.loteId, lote.id), eq(conceitos.ordem, lido.ordem)));
  if (!conceito) return null;
  const [roteiro] = await db.select().from(roteiros).where(and(eq(roteiros.conceitoId, conceito.id), eq(roteiros.versao, lido.versao)));
  return { codigo: lido, clienteId: cliente.id, lote, conceito, roteiro: roteiro ?? null, gancho: lido.gancho };
}
