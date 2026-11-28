import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { connection, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { evidencias, execucoes, materiais } from "@/db/schema";

const PASTA = path.join(process.cwd(), "data", "materiais");
const TIPO_CONTEUDO: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  csv: "text/plain; charset=utf-8",
};

async function buscar(clienteId: string, materialId: string) {
  const db = await getDb();
  const [material] = await db
    .select()
    .from(materiais)
    .where(and(eq(materiais.id, materialId), eq(materiais.clienteId, clienteId)));
  return { db, material };
}

// Abre o material: o arquivo original, ou o texto quando foi colado (ou o arquivo sumiu).
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/clientes/[id]/materiais/[materialId]">) {
  await connection();
  const { id, materialId } = await ctx.params;
  const { material } = await buscar(id, materialId);
  if (!material) return new Response("Material não encontrado.", { status: 404 });
  const cabecalhos = { "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" };
  if (material.arquivo) {
    try {
      const dados = await readFile(path.join(PASTA, material.arquivo));
      return new Response(new Uint8Array(dados), {
        headers: {
          ...cabecalhos,
          "Content-Type": TIPO_CONTEUDO[material.tipo] ?? "application/octet-stream",
          "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(material.nome)}`,
        },
      });
    } catch {
      // segue para o texto guardado
    }
  }
  return new Response(material.texto, { headers: { ...cabecalhos, "Content-Type": "text/plain; charset=utf-8" } });
}

// Exclui o material, o arquivo e as evidências tiradas dele.
export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/clientes/[id]/materiais/[materialId]">) {
  const { id, materialId } = await ctx.params;
  const { db, material } = await buscar(id, materialId);
  if (!material) return Response.json({ erro: "Material não encontrado." }, { status: 404 });
  const [rodando] = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, id), eq(execucoes.tipo, "extracao_material"), eq(execucoes.status, "rodando")));
  if (rodando) return Response.json({ erro: "Espere a extração terminar." }, { status: 409 });
  await db.delete(evidencias).where(and(eq(evidencias.clienteId, id), eq(evidencias.url, `/api/clientes/${id}/materiais/${materialId}`)));
  await db.delete(materiais).where(eq(materiais.id, materialId));
  if (material.arquivo) await unlink(path.join(PASTA, material.arquivo)).catch(() => undefined);
  revalidatePath("/clientes/[id]", "layout");
  return Response.json({ ok: true });
}
