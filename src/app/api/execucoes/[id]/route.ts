import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { and, asc, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { eventosExecucao, execucoes } from "@/db/schema";

// Estado de uma execução e os eventos novos desde o último lido (?depois=<id do evento>).
// A tela consulta isto a cada segundo e meio enquanto a execução roda.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/execucoes/[id]">) {
  await connection();
  const { id } = await ctx.params;
  const depois = Number(request.nextUrl.searchParams.get("depois") ?? "0") || 0;
  const db = await getDb();

  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, id));
  if (!execucao) return Response.json({ erro: "Execução não encontrada" }, { status: 404 });

  const eventos = await db
    .select()
    .from(eventosExecucao)
    .where(and(eq(eventosExecucao.execucaoId, id), gt(eventosExecucao.id, depois)))
    .orderBy(asc(eventosExecucao.id))
    .limit(500);

  return Response.json({
    execucao: {
      status: execucao.status,
      custoUsd: execucao.custoUsd,
      iniciadoEm: execucao.iniciadoEm,
      concluidoEm: execucao.concluidoEm,
    },
    eventos,
  });
}
