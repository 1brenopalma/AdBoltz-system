"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { curadorias } from "@/db/schema";
import { CURADORIA, estimarFichaDoFormato, refazerFichaDoFormato, type PreviaFicha } from "@/lib/curadoria";
import { mensagemDeErro, usd } from "@/lib/execucao-util";
import { cargasRegistradas, cargasVelhas, paraParametros, textoServidorVelho, versaoDoCodigo } from "@/lib/versao-codigo";

// "Refazer a ficha" de um formato (D73): prévia sem custo, depois a curadoria paga só daquele formato, em segundo
// plano. Fica na tabela `curadorias` (não em `execucoes`, que é por cliente).

export async function estimarRefazerFicha(formatoId: string): Promise<PreviaFicha> {
  return estimarFichaDoFormato(formatoId);
}

// `tetoMaximo`: o teto que o Breno aprovou, quando é menor que o calculado pela prévia.
export async function iniciarRefazerFicha(formatoId: string, tetoMaximo?: number): Promise<{ id: string }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const db = await getDb();
  const [rodando] = await db.select({ id: curadorias.id }).from(curadorias).where(eq(curadorias.status, "rodando"));
  if (rodando) throw new Error("Já há uma curadoria rodando. Espere terminar.");
  const previa = await estimarFichaDoFormato(formatoId);
  const teto = Math.min(previa.tetoUsd, tetoMaximo ?? Infinity);
  // Servidor com código velho (D74): o mesmo aviso das execuções, no começo do resumo.
  const versao = await versaoDoCodigo();
  const velhas = cargasVelhas(cargasRegistradas());
  const avisoVelho = velhas.length ? textoServidorVelho(velhas, versao.commit) : "";
  const [linha] = await db
    .insert(curadorias)
    .values({
      formatoAnuncioId: formatoId,
      tipo: "ficha_formato",
      status: "rodando",
      modelo: CURADORIA.modelo,
      tetoUsd: teto,
      parametros: {
        roteiros: previa.roteiros,
        anotar: previa.anotar,
        ...paraParametros(versao),
        ...(velhas.length > 0 && { servidorVelho: velhas.map((c) => c.arquivo) }),
      },
    })
    .returning({ id: curadorias.id });
  after(async () => {
    try {
      const r = await refazerFichaDoFormato(formatoId, teto);
      const resumo = [
        avisoVelho,
        r.fichas.length ? `Ficha reescrita: ${r.fichas.join(", ")}.` : "A ficha não foi reescrita.",
        r.notasAnotadas ? `${r.notasAnotadas} roteiro(s) anotado(s).` : "",
        r.evitarTirados.length ? `Tirados do O que evitar: ${r.evitarTirados.join("; ")}.` : "",
        r.parouNoTeto ? `Parou no teto de ${usd(teto)}.` : "",
        r.falhas.length ? `Falhas: ${r.falhas.join("; ")}` : "",
      ]
        .filter(Boolean)
        .join(" ");
      await db
        .update(curadorias)
        .set({ status: r.fichas.length ? "concluida" : "erro", custoUsd: r.custoUsd, resumo, copia: r.copia, concluidoEm: new Date() })
        .where(eq(curadorias.id, linha.id));
    } catch (erro) {
      await db.update(curadorias).set({ status: "erro", erro: mensagemDeErro(erro), concluidoEm: new Date() }).where(eq(curadorias.id, linha.id));
    }
    revalidatePath("/formatos");
  });
  revalidatePath("/formatos");
  return { id: linha.id };
}

export async function estadoCuradoria(id: string) {
  const db = await getDb();
  const [c] = await db.select().from(curadorias).where(eq(curadorias.id, id));
  if (!c) throw new Error("Curadoria não encontrada.");
  return { status: c.status, custoUsd: c.custoUsd, resumo: c.resumo, erro: c.erro, copia: c.copia };
}
