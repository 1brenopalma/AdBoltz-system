import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { avatares } from "@/db/schema";

// Banco de avatares (D76): as imagens ficam no computador, em data/avatares (fora do git), e só são servidas por
// /api/avatares/[id]. Recebe vários arquivos de uma vez ("arquivo"); as etiquetas se põem depois, na tela Avatares.
const PASTA_AVATARES = path.join(process.cwd(), "data", "avatares");
const TAMANHO_MAXIMO = 3 * 1024 * 1024;
const POR_ENVIO = 20;
// SVG fica de fora: pode carregar script e seria servido pelo mesmo endereço da plataforma.
const TIPOS_AVATAR: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const arquivos = form.getAll("arquivo").filter((a): a is File => a instanceof File && a.size > 0);
  if (arquivos.length === 0) return Response.json({ erro: "Escolha pelo menos uma imagem." }, { status: 400 });
  if (arquivos.length > POR_ENVIO) return Response.json({ erro: `Mande até ${POR_ENVIO} imagens por vez.` }, { status: 400 });
  for (const a of arquivos) {
    if (!TIPOS_AVATAR[a.type]) return Response.json({ erro: `${a.name}: use PNG, JPG ou WEBP.` }, { status: 400 });
    if (a.size > TAMANHO_MAXIMO) return Response.json({ erro: `${a.name}: a imagem passa de 3 MB.` }, { status: 400 });
  }
  await mkdir(PASTA_AVATARES, { recursive: true });
  const db = await getDb();
  for (const a of arquivos) {
    const nome = `${randomUUID()}.${TIPOS_AVATAR[a.type]}`;
    await writeFile(path.join(PASTA_AVATARES, nome), new Uint8Array(await a.arrayBuffer()));
    await db.insert(avatares).values({ arquivo: nome });
  }
  revalidatePath("/avatares");
  return Response.json({ ok: true, recebidos: arquivos.length });
}
