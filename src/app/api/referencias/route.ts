import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { referencias } from "@/db/schema";
import { listarFormatosAnuncio } from "@/lib/formato-anuncio";
import { lerTexto, limparTexto } from "@/lib/material";
import { REFERENCIA, separarRoteiros, validarReferencia } from "@/lib/referencia";

// Sobe roteiros de referência para um formato (tela Formatos): um ou vários arquivos (PDF, DOCX, TXT, MD)
// ou texto colado. Só lê e guarda o texto, no computador: não chama o Claude e não custa nada.
// Um arquivo pode trazer vários roteiros, separados por linhas "FORMATO:", "POR QUE É BOM:" e "ROTEIRO:".
const TAMANHO_MAXIMO = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const formatoDaTela = String(form.get("formatoAnuncioId") ?? "") || null;
  const porqueDaTela = String(form.get("porque") ?? "");
  const colado = String(form.get("texto") ?? "");
  const tituloColado = String(form.get("titulo") ?? "");
  const arquivos = form.getAll("arquivo").filter((a): a is File => a instanceof File && a.size > 0);

  const formatos = await listarFormatosAnuncio();
  if (formatoDaTela && !formatos.some((f) => f.id === formatoDaTela)) {
    return Response.json({ erro: "Formato não encontrado." }, { status: 404 });
  }
  const idPeloNome = (nome: string | null) => {
    const alvo = nome?.trim().toLowerCase();
    return alvo ? formatos.find((f) => f.nome.trim().toLowerCase() === alvo)?.id ?? null : null;
  };

  // Cada entrada é um texto com um nome (do arquivo ou o título digitado).
  const entradas: { nome: string; texto: string }[] = [];
  const erros: string[] = [];
  if (colado.trim()) entradas.push({ nome: tituloColado.trim(), texto: colado });
  for (const arquivo of arquivos.slice(0, 30)) {
    if (arquivo.size > TAMANHO_MAXIMO) {
      erros.push(`${arquivo.name}: passa de 5 MB.`);
      continue;
    }
    try {
      const { texto } = await lerTexto(arquivo.name, new Uint8Array(await arquivo.arrayBuffer()));
      entradas.push({ nome: arquivo.name.replace(/\.[^.]+$/, ""), texto });
    } catch (erro) {
      erros.push(`${arquivo.name}: ${erro instanceof Error ? erro.message : "não foi possível ler."}`);
    }
  }
  if (entradas.length === 0 && erros.length === 0) {
    return Response.json({ erro: "Envie pelo menos um arquivo ou cole um roteiro." }, { status: 400 });
  }

  const novas: (typeof referencias.$inferInsert)[] = [];
  for (const entrada of entradas) {
    const blocos = separarRoteiros(limparTexto(entrada.texto));
    blocos.forEach((bloco, i) => {
      try {
        novas.push(
          validarReferencia({
            titulo: blocos.length > 1 ? `${entrada.nome || "Roteiro"} (${i + 1})` : entrada.nome,
            // O formato escrito no arquivo vale quando existe na lista; senão, o formato da tela.
            formatoAnuncioId: idPeloNome(bloco.formato) ?? formatoDaTela,
            texto: bloco.texto,
            porque: bloco.porque || porqueDaTela,
          }),
        );
      } catch (erro) {
        erros.push(`${entrada.nome || "Texto colado"}${blocos.length > 1 ? `, roteiro ${i + 1}` : ""}: ${erro instanceof Error ? erro.message : "inválido."}`);
      }
    });
  }
  if (novas.length) {
    const db = await getDb();
    await db.insert(referencias).values(novas);
    revalidatePath("/formatos");
  }
  return Response.json(
    { criadas: novas.length, erros, limite: REFERENCIA.caracteresMaximos },
    { status: novas.length ? 200 : 400 },
  );
}
