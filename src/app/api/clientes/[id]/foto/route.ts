import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { connection, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes } from "@/db/schema";

// Foto do cliente: fica no computador, em data/fotos (fora do git), e só é servida por esta rota.
const PASTA = path.join(process.cwd(), "data", "fotos");
const TAMANHO_MAXIMO = 3 * 1024 * 1024;
// SVG fica de fora: pode carregar script e seria servido pelo mesmo endereço da plataforma.
const TIPOS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};
const TIPO_DA_EXTENSAO = Object.fromEntries(Object.entries(TIPOS).map(([tipo, ext]) => [ext, tipo]));

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/clientes/[id]/foto">) {
  await connection();
  const { id } = await ctx.params;
  const db = await getDb();
  const [cliente] = await db.select({ foto: clientes.foto }).from(clientes).where(eq(clientes.id, id));
  if (!cliente?.foto) return new Response(null, { status: 404 });
  try {
    const dados = await readFile(path.join(PASTA, cliente.foto));
    const ext = cliente.foto.split(".").pop() ?? "";
    return new Response(new Uint8Array(dados), {
      headers: {
        "Content-Type": TIPO_DA_EXTENSAO[ext] ?? "application/octet-stream",
        // O endereço muda a cada troca de foto (?v=<arquivo>), então pode guardar por muito tempo.
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/clientes/[id]/foto">) {
  const { id } = await ctx.params;
  const db = await getDb();
  const [cliente] = await db.select({ foto: clientes.foto }).from(clientes).where(eq(clientes.id, id));
  if (!cliente) return Response.json({ erro: "Cliente não encontrado." }, { status: 404 });

  const form = await request.formData();
  const arquivo = form.get("foto");
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return Response.json({ erro: "Escolha um arquivo de imagem." }, { status: 400 });
  }
  const ext = TIPOS[arquivo.type];
  if (!ext) return Response.json({ erro: "Use PNG, JPG, WEBP ou GIF." }, { status: 400 });
  if (arquivo.size > TAMANHO_MAXIMO) return Response.json({ erro: "A imagem passa de 3 MB." }, { status: 400 });

  await mkdir(PASTA, { recursive: true });
  const nome = `${id}-${Date.now()}.${ext}`;
  await writeFile(path.join(PASTA, nome), new Uint8Array(await arquivo.arrayBuffer()));
  await db.update(clientes).set({ foto: nome }).where(eq(clientes.id, id));
  if (cliente.foto) await unlink(path.join(PASTA, cliente.foto)).catch(() => undefined);

  revalidatePath("/clientes/[id]", "layout");
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/clientes/[id]/foto">) {
  const { id } = await ctx.params;
  const db = await getDb();
  const [cliente] = await db.select({ foto: clientes.foto }).from(clientes).where(eq(clientes.id, id));
  if (!cliente) return Response.json({ erro: "Cliente não encontrado." }, { status: 404 });
  await db.update(clientes).set({ foto: null }).where(eq(clientes.id, id));
  if (cliente.foto) await unlink(path.join(PASTA, cliente.foto)).catch(() => undefined);
  revalidatePath("/clientes/[id]", "layout");
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
}
