import { readFile } from "node:fs/promises";
import path from "node:path";
import { connection, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { avatares } from "@/db/schema";

const PASTA = path.join(process.cwd(), "data", "avatares");
const TIPO: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

// Imagem de um avatar do banco (D76). O endereço leva ?v=<arquivo>, então pode guardar por muito tempo.
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/avatares/[id]">) {
  await connection();
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const db = await getDb();
  const [a] = await db.select({ arquivo: avatares.arquivo }).from(avatares).where(eq(avatares.id, id));
  if (!a) return new Response(null, { status: 404 });
  try {
    const dados = await readFile(path.join(PASTA, path.basename(a.arquivo)));
    return new Response(new Uint8Array(dados), {
      headers: {
        "Content-Type": TIPO[a.arquivo.split(".").pop() ?? ""] ?? "application/octet-stream",
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
