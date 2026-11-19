"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, metaCampanhas } from "@/db/schema";
import { ErroMeta, lerConta, listarCampanhas, normalizarConta } from "@/lib/meta-ads";

// Ações da tela Desempenho (acompanhamento das campanhas na Meta). Só leitura na Meta, sem custo.
// Uso local, só o Breno. Quando houver equipe e login, toda ação aqui passa a conferir o usuário.

export type ResultadoConexao =
  | { ok: true; conta: string; campanhas: number; ativas: number }
  | { ok: false; erro: string };

export async function salvarContaMeta(clienteId: string, form: FormData) {
  const bruto = form.get("conta");
  const texto = typeof bruto === "string" ? bruto.trim() : "";
  const contaId = texto ? normalizarConta(texto) : null;
  if (texto && !contaId) {
    throw new Error("Número de conta inválido. Use o número da conta de anúncios (ex.: act_1234567890 ou 1234567890).");
  }
  const db = await getDb();
  const [atual] = await db.select({ metaContaId: clientes.metaContaId }).from(clientes).where(eq(clientes.id, clienteId));
  if (atual?.metaContaId === contaId) return;
  await db.update(clientes).set({ metaContaId: contaId, metaConta: null }).where(eq(clientes.id, clienteId));
  // Campanhas de outra conta saem da lista; os números já sincronizados ficam (são lidos sempre pela conta atual).
  await db
    .delete(metaCampanhas)
    .where(contaId ? and(eq(metaCampanhas.clienteId, clienteId), ne(metaCampanhas.contaId, contaId)) : eq(metaCampanhas.clienteId, clienteId));
  revalidatePath("/clientes/[id]", "layout");
}

// Lê a conta e as campanhas na Meta e guarda no banco. Serve de teste da ligação.
export async function testarConexaoMeta(clienteId: string): Promise<ResultadoConexao> {
  const db = await getDb();
  const [cliente] = await db.select({ metaContaId: clientes.metaContaId }).from(clientes).where(eq(clientes.id, clienteId));
  const contaId = cliente?.metaContaId;
  if (!contaId) return { ok: false, erro: "Informe e salve o número da conta de anúncios antes." };

  try {
    const conta = await lerConta(contaId);
    const campanhas = await listarCampanhas(contaId);
    const agora = new Date();
    await db
      .update(clientes)
      .set({ metaConta: { nome: conta.nome, moeda: conta.moeda, fuso: conta.fuso, status: conta.status, conferidaEm: agora.toISOString() } })
      .where(eq(clientes.id, clienteId));
    if (campanhas.length > 0) {
      await db
        .insert(metaCampanhas)
        .values(
          campanhas.map((c) => ({
            id: c.id,
            clienteId,
            contaId,
            nome: c.nome,
            objetivo: c.objetivo,
            status: c.status,
            criadaNaMeta: c.criadaEm ? new Date(c.criadaEm) : null,
            atualizadoEm: agora,
          })),
        )
        .onConflictDoUpdate({
          target: metaCampanhas.id,
          set: {
            nome: sql`excluded.nome`,
            objetivo: sql`excluded.objetivo`,
            status: sql`excluded.status`,
            atualizadoEm: sql`excluded.atualizado_em`,
          },
        });
    }
    revalidatePath("/clientes/[id]", "layout");
    return {
      ok: true,
      conta: conta.nome,
      campanhas: campanhas.length,
      ativas: campanhas.filter((c) => c.status === "ACTIVE").length,
    };
  } catch (erro) {
    if (erro instanceof ErroMeta) return { ok: false, erro: erro.message };
    throw erro;
  }
}
