import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { referencias, type Referencia } from "@/db/schema";
import { listaParaPedido, normalizarMecanismo } from "@/lib/mecanismos";
import { custoUsd } from "@/lib/precos";
import { baseDoTexto, listarReferencias, mecanismoDa } from "@/lib/referencia";

// Classificação das referências pelo mecanismo do gancho (D61): uma chamada só, para todas as que ainda não têm
// classificação válida. O resultado fica em referencias.dados (mecanismo_sistema e a marca do texto), nunca no
// Obsidian. Serve para escolher as 3 referências de cada roteiro com mecanismos diferentes.
// Não é de um cliente: o custo fica no retorno, sem linha em `execucoes` (como a curadoria, D37).

export const CLASSIFICACAO = {
  modelo: "claude-sonnet-5-5",
  maxTokensSaida: 6000,
  // Quanto do começo de cada roteiro vai no pedido: o bastante para conter os ganchos.
  caracteresDoComeco: 450,
  // Caracteres por token em português (medido na pesquisa dos roteiros).
  caracteresPorToken: 2.2,
};

const SISTEMA = `Você classifica o gancho (a abertura) de roteiros de anúncio em vídeo. Para cada roteiro, escolha UM mecanismo da lista, o que melhor descreve como a primeira frase prende a atenção. Use só as chaves da lista.

Mecanismos:
${listaParaPedido()}

Se o começo trouxer mais de um gancho, classifique o primeiro. Se o roteiro tiver um "tipo de gancho" anotado, use como pista, mas decida pelo texto.`;

const Saida = z.object({
  itens: z.array(z.object({ codigo: z.string().describe("O código do roteiro (R1, R2...)"), mecanismo: z.string().describe("A chave do mecanismo") })),
});

const tokens = (caracteres: number) => Math.ceil(caracteres / CLASSIFICACAO.caracteresPorToken);

function pedido(lista: Referencia[]): string {
  return lista
    .map((r, i) => {
      const gancho = String((r.dados as Record<string, string> | null)?.gancho_tipo ?? "").trim();
      return [`[R${i + 1}] ${r.titulo}`, gancho ? `Tipo de gancho anotado: ${gancho}` : "", `Começo: ${r.texto.slice(0, CLASSIFICACAO.caracteresDoComeco).replace(/\s+/g, " ")}`]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

async function pendentes(forcar: boolean): Promise<Referencia[]> {
  return (await listarReferencias(true)).filter((r) => forcar || !mecanismoDa(r));
}

// Custo máximo: entrada estimada mais a saída máxima.
export async function estimarClassificacao(forcar = false) {
  const lista = await pendentes(forcar);
  const entrada = tokens(SISTEMA.length + pedido(lista).length) + 200;
  const saidaProvavel = 40 * lista.length + 600;
  return {
    referencias: lista.length,
    tokensEntrada: entrada,
    custoProvavelUsd: custoUsd(CLASSIFICACAO.modelo, { entrada, saida: saidaProvavel, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 }),
    custoMaximoUsd: custoUsd(CLASSIFICACAO.modelo, { entrada, saida: CLASSIFICACAO.maxTokensSaida, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 }),
  };
}

export async function classificarReferencias(tetoUsd: number, forcar = false) {
  const lista = await pendentes(forcar);
  if (lista.length === 0) return { classificadas: 0, semClasse: [] as string[], custoUsd: 0 };
  const { custoMaximoUsd } = await estimarClassificacao(forcar);
  if (custoMaximoUsd > tetoUsd) throw new Error(`O custo máximo (US$ ${custoMaximoUsd.toFixed(3)}) passa do teto de US$ ${tetoUsd.toFixed(2)}.`);

  const resposta = await new Anthropic().messages.create({
    model: CLASSIFICACAO.modelo,
    max_tokens: CLASSIFICACAO.maxTokensSaida,
    system: SISTEMA,
    output_config: { effort: "low", format: zodOutputFormat(Saida) },
    messages: [{ role: "user", content: pedido(lista) }],
  });
  const gasto = custoUsd(CLASSIFICACAO.modelo, {
    entrada: resposta.usage.input_tokens,
    saida: resposta.usage.output_tokens,
    cacheEscrita: resposta.usage.cache_creation_input_tokens ?? 0,
    cacheLeitura: resposta.usage.cache_read_input_tokens ?? 0,
    buscas: 0,
  });
  if (resposta.stop_reason === "max_tokens") throw new Error(`A resposta veio cortada. Nada foi gravado. Custo: US$ ${gasto.toFixed(3)}.`);
  const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
  const lida = Saida.safeParse(JSON.parse(texto));
  if (!lida.success) throw new Error(`A resposta veio num formato inesperado. Nada foi gravado. Custo: US$ ${gasto.toFixed(3)}.`);

  const db = await getDb();
  const porCodigo = new Map(lida.data.itens.map((x) => [x.codigo.trim().toUpperCase(), normalizarMecanismo(x.mecanismo)]));
  let classificadas = 0;
  const semClasse: string[] = [];
  for (const [i, r] of lista.entries()) {
    const mecanismo = porCodigo.get(`R${i + 1}`);
    if (!mecanismo) {
      semClasse.push(r.titulo);
      continue;
    }
    const dados = { ...((r.dados as Record<string, string> | null) ?? {}), mecanismo_sistema: mecanismo, mecanismo_sistema_base: baseDoTexto(r.texto) };
    await db.update(referencias).set({ dados }).where(eq(referencias.id, r.id));
    classificadas++;
  }
  return { classificadas, semClasse, custoUsd: gasto };
}
