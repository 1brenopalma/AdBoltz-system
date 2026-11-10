import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { evidencias, execucoes } from "@/db/schema";
import { itensDoDataset, rodarAtor } from "@/lib/apify";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, mensagemDeErro, usd } from "@/lib/execucao-util";

// Coleta de anúncios ativos na Biblioteca de Anúncios da Meta (Brasil), via Apify.
// Ator escolhido pelo Breno em 2026-11-09: memo23/facebook-ads-library-scraper-ppe.
// No plano grátis da Apify, cada execução traz no máximo 30 anúncios e um só alvo de busca,
// por isso roda uma execução por anunciante. Sem transcrição nesta etapa (ela é cobrada à parte).

export const COLETA_META = {
  ator: "memo23/facebook-ads-library-scraper-ppe",
  anunciosPorAnunciante: 30,
  // Teto do Breno: no máximo US$ 1 por coleta. Cada execução da Apify também tem teto próprio.
  tetoUsd: 1.0,
  tetoPorAnuncianteUsd: 0.1,
  // Preço do ator no plano grátis, conferido em 2026-11-09: US$ 0,005 por início e US$ 0,0005 por anúncio.
  custoEstimadoPorAnuncianteUsd: 0.005 + 30 * 0.0005,
  maxAnunciantes: 8,
};

// Formato do item devolvido pelo ator (só os campos usados).
type AnuncioApify = {
  ad_archive_id?: string;
  page_name?: string;
  "FB AD Link"?: string;
  start_date?: number;
  end_date?: number;
  is_active?: boolean;
  total_active_time?: number | null;
  hasVideo?: boolean;
  videoUrls?: string[];
  imageUrls?: string[];
  publisher_platform?: string[];
  snapshot?: {
    body?: { text?: string } | null;
    title?: string | null;
    caption?: string | null;
    cta_text?: string | null;
    link_url?: string | null;
    display_format?: string | null;
    cards?: { body?: string; title?: string | null; cta_text?: string | null }[];
  };
};

export type MetadadosAnuncio = {
  tipo: "anuncio_meta";
  adId: string;
  anunciante: string;
  termoBuscado: string;
  inicio: string | null; // ISO
  diasNoAr: number | null;
  ativo: boolean;
  formato: string;
  temVideo: boolean;
  videoUrl: string | null;
  imagemUrl: string | null;
  cta: string | null;
  linkDestino: string | null;
  plataformas: string[];
  transcricao?: string;
  ganchoFalado?: string;
};

// A busca é por palavra e traz páginas que só citam o termo (ex.: "KingHost" trouxe apps de novela).
// Fica só o anúncio cuja página tem o nome do anunciante buscado.
function simplificar(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function paginaDoAnunciante(pagina: string | undefined, termo: string): boolean {
  if (!pagina) return false;
  const p = simplificar(pagina);
  const t = simplificar(termo);
  return p.length > 0 && t.length > 0 && (p.includes(t) || t.includes(p));
}

function textoDoAnuncio(a: AnuncioApify): string {
  const s = a.snapshot ?? {};
  const corpo = s.body?.text?.trim() || s.cards?.find((c) => c.body?.trim())?.body?.trim() || "";
  const titulo = s.title?.trim() || s.cards?.find((c) => c.title?.trim())?.title?.trim() || "";
  return [titulo && `Título: ${titulo}`, corpo].filter(Boolean).join("\n");
}

export async function executarColetaMeta(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const { anunciantes } = (execucao.parametros ?? {}) as { anunciantes?: string[] };
  const lista = (anunciantes ?? []).slice(0, COLETA_META.maxAnunciantes);

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  let gasto = 0;
  let salvos = 0;
  let repetidos = 0;
  let videos = 0;

  const salvarCusto = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db.update(execucoes).set({ custoUsd: gasto, ...extra }).where(eq(execucoes.id, execucaoId));

  registrar(
    "inicio",
    `Coleta de anúncios da Meta iniciada: ${lista.length} anunciantes, até ${COLETA_META.anunciosPorAnunciante} anúncios ativos no Brasil cada, teto de ${usd(COLETA_META.tetoUsd)}.`,
  );

  try {
    for (const [i, termo] of lista.entries()) {
      if (controle.signal.aborted) throw new Error("Parada por você.");
      const restante = COLETA_META.tetoUsd - gasto;
      if (restante < COLETA_META.custoEstimadoPorAnuncianteUsd) {
        registrar("aviso", `Parou antes de passar do teto de ${usd(COLETA_META.tetoUsd)}.`);
        break;
      }
      registrar("etapa", `Anunciante ${i + 1} de ${lista.length}: ${termo}`);
      registrar("busca", `Biblioteca de Anúncios, Brasil, ativos: "${termo}"`);

      const run = await rodarAtor(
        COLETA_META.ator,
        {
          searchTerms: [termo],
          searchCountries: ["BR"],
          adActiveStatus: "active",
          searchMode: "keyword_unordered",
          maxItems: COLETA_META.anunciosPorAnunciante,
          transcribeVideos: false,
        },
        {
          maxTotalChargeUsd: Math.min(COLETA_META.tetoPorAnuncianteUsd, restante),
          timeoutSegundos: 600,
          sinal: controle.signal,
        },
      );
      gasto += run.usageTotalUsd ?? 0;
      await salvarCusto();

      if (run.status !== "SUCCEEDED") {
        registrar("aviso", `A busca por "${termo}" terminou com status ${run.status}.`);
        continue;
      }

      const itens = await itensDoDataset<AnuncioApify>(run.defaultDatasetId);
      let novosDoTermo = 0;
      const doAnunciante = itens.filter((a) => paginaDoAnunciante(a.page_name, termo));
      const descartados = itens.length - doAnunciante.length;
      if (doAnunciante.length === 0 && itens.length > 0) {
        registrar(
          "aviso",
          `Nenhum dos ${itens.length} anúncios veio de uma página chamada "${termo}". Tente o nome exato da página no Facebook.`,
        );
      }
      for (const a of doAnunciante) {
        const adId = a.ad_archive_id;
        const texto = textoDoAnuncio(a);
        if (!adId || !texto) continue;
        const ja = await db
          .select({ id: evidencias.id })
          .from(evidencias)
          .where(
            and(eq(evidencias.clienteId, execucao.clienteId), sql`${evidencias.metadados}->>'adId' = ${adId}`),
          )
          .limit(1);
        if (ja.length > 0) {
          repetidos++;
          continue;
        }
        const inicio = a.start_date ? new Date(a.start_date * 1000) : null;
        const diasNoAr = inicio ? Math.max(0, Math.floor((Date.now() - inicio.getTime()) / 86_400_000)) : null;
        const temVideo = Boolean(a.hasVideo || a.videoUrls?.length);
        if (temVideo) videos++;
        const metadados: MetadadosAnuncio = {
          tipo: "anuncio_meta",
          adId,
          anunciante: a.page_name ?? "Anunciante desconhecido",
          termoBuscado: termo,
          inicio: inicio ? inicio.toISOString() : null,
          diasNoAr,
          ativo: a.is_active ?? true,
          formato: temVideo ? "vídeo" : (a.snapshot?.display_format?.toLowerCase() ?? "imagem"),
          temVideo,
          videoUrl: a.videoUrls?.[0] ?? null,
          imagemUrl: a.imageUrls?.[0] ?? null,
          cta: a.snapshot?.cta_text ?? null,
          linkDestino: a.snapshot?.link_url ?? null,
          plataformas: a.publisher_platform ?? [],
        };
        await db.insert(evidencias).values({
          clienteId: execucao.clienteId,
          execucaoId,
          fonte: "anuncio_meta",
          url: a["FB AD Link"] ?? `https://www.facebook.com/ads/library/?id=${adId}`,
          titulo: metadados.anunciante,
          trecho: texto,
          // O texto vem direto da Biblioteca de Anúncios, sem passar pelo Claude.
          verificado: true,
          observacao: [
            metadados.anunciante,
            diasNoAr !== null ? `${diasNoAr} dias no ar` : null,
            metadados.formato,
            metadados.cta ? `botão "${metadados.cta}"` : null,
          ]
            .filter(Boolean)
            .join(" · "),
          metadados,
        });
        salvos++;
        novosDoTermo++;
      }
      registrar(
        "resultado",
        `"${termo}": ${itens.length} anúncios encontrados, ${doAnunciante.length} da página do anunciante, ${descartados} de outras páginas descartados, ${novosDoTermo} novos salvos. Custo da busca: ${usd(run.usageTotalUsd ?? 0)}.`,
      );
    }

    const resumo = `${salvos} anúncios salvos (${videos} em vídeo)${repetidos ? `, ${repetidos} já existiam` : ""}. Custo ${usd(gasto)}.`;
    registrar("fim", `Coleta de anúncios concluída: ${resumo}`);
    await aguardar();
    await salvarCusto({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    if (controle.signal.aborted) {
      registrar("aviso", `Parada por você. ${salvos} anúncios já salvos ficam guardados.`);
      await aguardar();
      await salvarCusto({ status: "interrompida", concluidoEm: new Date(), resumo: `Parada por você. ${salvos} anúncios salvos.` });
    } else {
      const mensagem = mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvarCusto({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}
