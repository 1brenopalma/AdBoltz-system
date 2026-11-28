"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, execucoes } from "@/db/schema";
import { rodarFila, type PassoFila } from "@/lib/coleta-fila";
import { coletarYoutube, FONTES_PUBLICO, validarPedidoPublico, type FontePublico } from "@/lib/coleta-publico";
import { COLETA_META } from "@/lib/coleta-meta";
import { anunciantesDoCadastro, CHAVES_FONTE, CHAVES_PUBLICO, CHAVES_WEB, limparFontes, paginaDe, type AlvosFonte, type ChaveFonte } from "@/lib/fontes-coleta";
import { executarPreparoFontes, PREPARO_FONTES } from "@/lib/preparo-fontes";

// Uso local, só o Breno. Quando houver equipe e login, toda ação aqui passa a conferir o usuário.

// Guarda os endereços e termos das fontes no cliente (D45). Não gasta nada.
export async function salvarFontesColeta(clienteId: string, fontesBrutas: unknown) {
  const db = await getDb();
  await db.update(clientes).set({ fontesColeta: limparFontes(fontesBrutas) }).where(eq(clientes.id, clienteId));
}

const alvosDe = (a: AlvosFonte | undefined) => [
  ...(a?.doCliente ?? []).map((url) => ({ url, doCliente: true })),
  ...(a?.concorrentes ?? []).map((url) => ({ url, doCliente: false })),
];

// Roda as fontes marcadas no cartão "Coletar pesquisa", uma depois da outra. Guarda antes os endereços usados.
// A coleta do YouTube (grátis, rápida) acontece aqui mesmo; o resto vira fila e roda depois da resposta.
// Com `analisar`, a análise da pesquisa roda no fim da fila, sobre tudo o que o cliente tiver.
// Devolve avisos do que não pôde ser coletado.
export async function coletarFontes(
  clienteId: string,
  fontesBrutas: unknown,
  marcadasBrutas: string[],
  analisar: boolean,
): Promise<{ avisos: string[] }> {
  const fontes = limparFontes(fontesBrutas);
  const marcadas = CHAVES_FONTE.filter((k) => marcadasBrutas.includes(k));
  if (marcadas.length === 0) throw new Error("Marque pelo menos uma fonte.");
  const tem = (k: ChaveFonte) => marcadas.includes(k);

  // Todas as fontes passam pelo Claude: sites e notícias na coleta, as falas do público na extração.
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  if ((CHAVES_PUBLICO.some((k) => tem(k)) || tem("meta")) && !process.env.APIFY_TOKEN) throw new Error("Falta a chave APIFY_TOKEN no arquivo .env.local.");
  if (tem("youtube") && !process.env.YOUTUBE_API_KEY) throw new Error("Falta a chave YOUTUBE_API_KEY no arquivo .env.local.");

  // Confere tudo antes de começar qualquer coisa: endereço errado numa fonte não deixa as outras pela metade.
  const publico: Extract<PassoFila, { tipo: "publico" }>[] = [];
  for (const k of CHAVES_PUBLICO as readonly FontePublico[]) {
    if (!tem(k)) continue;
    try {
      publico.push({ tipo: "publico", fonte: k, ...validarPedidoPublico(k, alvosDe(fontes[k]), fontes[k]?.quantidade || FONTES_PUBLICO[k].padrao) });
    } catch (e) {
      throw new Error(`${FONTES_PUBLICO[k].nome}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const youtube = fontes.youtube ?? { termos: [], links: [] };
  if (tem("youtube") && youtube.termos.length === 0 && youtube.links.length === 0) {
    throw new Error("YouTube: informe pelo menos um termo de busca ou o link de um vídeo.");
  }

  const db = await getDb();
  const [cliente] = await db.select({ nome: clientes.nome, concorrentes: clientes.concorrentes }).from(clientes).where(eq(clientes.id, clienteId));
  if (!cliente) throw new Error("Cliente não encontrado.");
  await db.update(clientes).set({ fontesColeta: fontes }).where(eq(clientes.id, clienteId));
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (emAndamento.length > 0) throw new Error("Já há uma execução rodando para este cliente.");

  const avisos: string[] = [];
  const fila: PassoFila[] = [];
  if (tem("youtube")) {
    try {
      const r = await coletarYoutube(clienteId, youtube);
      fila.push({ tipo: "extracao", materialId: r.materialId });
    } catch (e) {
      avisos.push(`YouTube não coletado: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  fila.push(...publico);
  // Anúncios da Meta: o próprio cliente e os concorrentes do cadastro, pelo nome.
  // Quem tem a página do Facebook guardada (preparo das fontes) é coletado pela página; os outros, pelo nome.
  if (tem("meta")) {
    fila.push({
      tipo: "meta",
      anunciantes: anunciantesDoCadastro(cliente.nome, cliente.concorrentes, COLETA_META.maxAnunciantes).map((nome) => {
        const pagina = paginaDe(nome, fontes.meta?.paginas);
        return pagina ? { nome, paginaUrl: pagina.url } : nome;
      }),
    });
  }
  const partesWeb = CHAVES_WEB.filter((k) => tem(k));
  if (partesWeb.length > 0) fila.push({ tipo: "web", categorias: [...partesWeb] });

  if (fila.length > 0 && analisar === true) fila.push({ tipo: "analise" });
  if (fila.length > 0) after(() => rodarFila(clienteId, fila));
  revalidatePath("/clientes/[id]", "layout");
  return { avisos };
}

// Preparo das fontes (D46): o Claude busca os termos do YouTube e os endereços do Reclame Aqui e do Google a partir
// dos dados do cliente e preenche clientes.fontes_coleta. Paga (API do Claude, com teto). O Breno confere depois.
export async function iniciarPreparoFontes(clienteId: string) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const db = await getDb();
  const [cliente] = await db.select({ descricao: clientes.descricao }).from(clientes).where(eq(clientes.id, clienteId));
  if (!cliente) throw new Error("Cliente não encontrado.");
  if (!cliente.descricao?.trim()) throw new Error("Preencha antes o que o cliente vende (pasta Cliente, aba Dados): é disso que o Claude parte.");
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")));
  if (emAndamento.length > 0) throw new Error("Já há uma execução rodando para este cliente.");
  const [execucao] = await db
    .insert(execucoes)
    .values({
      clienteId,
      tipo: "preparo_fontes",
      status: "rodando",
      modelo: PREPARO_FONTES.modelo,
      parametros: { tetoUsd: PREPARO_FONTES.tetoUsd },
    })
    .returning({ id: execucoes.id });
  after(() => executarPreparoFontes(execucao.id));
  revalidatePath("/clientes/[id]", "layout");
}
