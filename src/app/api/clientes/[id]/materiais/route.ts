import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { campanhas, clientes, materiais } from "@/db/schema";
import { lerTexto, limparTexto, MATERIAL } from "@/lib/material";

// Material do cliente: arquivo (PDF, DOCX, TXT, MD) ou texto colado. Fica em data/materiais (fora do git).
const PASTA = path.join(process.cwd(), "data", "materiais");

export async function POST(request: NextRequest, ctx: RouteContext<"/api/clientes/[id]/materiais">) {
  const { id } = await ctx.params;
  const db = await getDb();
  const [cliente] = await db.select({ id: clientes.id }).from(clientes).where(eq(clientes.id, id));
  if (!cliente) return Response.json({ erro: "Cliente não encontrado." }, { status: 404 });

  const form = await request.formData();
  const descricao = String(form.get("descricao") ?? "").trim().slice(0, 300) || null;
  const arquivo = form.get("arquivo");
  const colado = String(form.get("texto") ?? "");
  const campanhaId = String(form.get("campanhaId") ?? "") || null;
  if (campanhaId) {
    const [c] = await db
      .select({ id: campanhas.id })
      .from(campanhas)
      .where(and(eq(campanhas.id, campanhaId), eq(campanhas.clienteId, id)));
    if (!c) return Response.json({ erro: "Campanha não encontrada." }, { status: 404 });
  }

  let nome = "Texto colado";
  let tipo = "texto";
  let texto = colado;
  let arquivoSalvo: string | null = null;

  if (arquivo instanceof File && arquivo.size > 0) {
    if (arquivo.size > MATERIAL.tamanhoMaximoBytes) {
      return Response.json({ erro: "O arquivo passa de 10 MB." }, { status: 400 });
    }
    const dados = new Uint8Array(await arquivo.arrayBuffer());
    try {
      ({ tipo, texto } = await lerTexto(arquivo.name, dados.slice()));
    } catch (erro) {
      return Response.json({ erro: erro instanceof Error ? erro.message : "Não foi possível ler o arquivo." }, { status: 400 });
    }
    nome = arquivo.name.slice(0, 200);
    await mkdir(PASTA, { recursive: true });
    arquivoSalvo = `${id}-${Date.now()}.${tipo}`;
    await writeFile(path.join(PASTA, arquivoSalvo), dados);
  }

  texto = limparTexto(texto);
  if (texto.length < 50) {
    return Response.json(
      { erro: arquivoSalvo ? "Não achei texto no arquivo. PDF escaneado não funciona: cole o texto." : "Cole um texto com pelo menos 50 caracteres." },
      { status: 400 },
    );
  }
  if (texto.length > MATERIAL.caracteresMaximos) {
    return Response.json(
      { erro: `O texto tem ${Math.round(texto.length / 1000)} mil caracteres; o limite é ${MATERIAL.caracteresMaximos / 1000} mil. Divida em partes.` },
      { status: 400 },
    );
  }

  await db.insert(materiais).values({ clienteId: id, campanhaId, nome, descricao, arquivo: arquivoSalvo, tipo, texto });
  revalidatePath("/clientes/[id]", "layout");
  return Response.json({ ok: true });
}
