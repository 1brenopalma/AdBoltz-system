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
// por isso roda uma execução por anunciante. A coleta por anunciante pede a transcrição dos vídeos (D51): o
// coletor devolve a fala do vídeo e os 3 primeiros segundos falados, cobrados como "dado adicional" por anúncio.
// A descoberta por tema não transcreve.

export const COLETA_META = {
  ator: "memo23/facebook-ads-library-scraper-ppe",
  anunciosPorAnunciante: 30,
  // Teto do Breno: no máximo US$ 1 por coleta. Cada execução da Apify também tem teto próprio.
  tetoUsd: 1.0,
  tetoPorAnuncianteUsd: 0.1,
  // Preço do ator no plano grátis, conferido em 2026-11-09 e de novo em 2026-11-28: US$ 0,005 por início,
  // US$ 0,0005 por anúncio e US$ 0,001 por "dado adicional" (a transcrição do vídeo, D51).
  custoEstimadoPorAnuncianteUsd: 0.005 + 30 * 0.0005 + 30 * 0.001,
  // A fala do vídeo entra no trecho da evidência até este tamanho (o gancho e o começo do roteiro).
  caracteresDaFala: 1500,
  maxAnunciantes: 8,
};

// Descoberta de anunciantes (D22, D23), em duas etapas numa execução só:
// 1. Descobrir: busca por tema (frase exata), com os anúncios mais vistos primeiro, e junta por página.
// 2. Medir: para os candidatos, pega o total de anúncios ativos da página no Brasil (só a contagem, sem baixar).
// Não grava evidência: o resultado é o ranking, e você marca quem entra na coleta por anunciante.
export const DESCOBERTA_META = {
  anunciosPorTermo: 30,
  tetoUsd: 0.5,
  tetoPorTermoUsd: 0.1,
  custoEstimadoPorTermoUsd: COLETA_META.custoEstimadoPorAnuncianteUsd,
  maxTermos: 5,
  // Medição: uma execução para todos os candidatos (US$ 0,005 de início + US$ 0,0005 por página).
  candidatosParaMedir: 15,
  custoEstimadoMedicaoUsd: 0.005 + 15 * 0.0005,
  tetoMedicaoUsd: 0.05,
};

export type AnuncianteDescoberto = {
  pagina: string;
  paginaId: string | null;
  anuncios: number; // entre os encontrados na busca por tema
  termos: string[];
  maiorTempoNoAr: number | null; // dias
  videos: number;
  exemplo: string | null;
  // Total de anúncios ativos da página no Brasil (etapa Medir). Nulo: não medido.
  totalAtivos?: number | null;
  totalExato?: boolean;
};

export type ResultadoDescoberta = {
  termos: string[];
  totalAnuncios: number;
  medido?: boolean;
  ranking: AnuncianteDescoberto[];
};

// Anunciante a coletar: pelo nome (busca por palavra, filtrada pelo nome da página), pelo código da página
// (vindo da descoberta) ou pelo endereço da página no Facebook (vindo do preparo das fontes, D49).
export type AlvoColeta = string | { nome: string; paginaId: string } | { nome: string; paginaUrl: string };

// Item devolvido pelo ator com onlyTotal (conferido em 2026-11-24).
type TotalApify = { pageId?: string; totalCount?: number; isTotalCountExact?: boolean };

// Formato do item devolvido pelo ator (só os campos usados).
type AnuncioApify = {
  ad_archive_id?: string;
  page_id?: string;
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
  // Só quando a coleta pede transcrição: a fala do vídeo e os 3 primeiros segundos falados.
  transcript?: string | null;
  hookSpoken?: string | null;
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

// Anúncio de catálogo traz modelos como "{{product.name}}" no lugar do texto: não serve.
function textoReal(t: string | null | undefined): string {
  const limpo = t?.trim() ?? "";
  return limpo.includes("{{") ? "" : limpo;
}

const falaDoVideo = (a: AnuncioApify) => (a.transcript ?? "").replace(/\s+/g, " ").trim();

// O que o anúncio diz: o título e a legenda e, quando há vídeo transcrito, a fala (é nela que está o gancho).
function textoDoAnuncio(a: AnuncioApify): string {
  const s = a.snapshot ?? {};
  const corpo = textoReal(s.body?.text) || textoReal(s.cards?.find((c) => textoReal(c.body))?.body);
  const titulo = textoReal(s.title) || textoReal(s.cards?.find((c) => textoReal(c.title))?.title);
  const fala = falaDoVideo(a);
  return [
    titulo && `Título: ${titulo}`,
    corpo && (fala ? `Legenda: ${corpo}` : corpo),
    fala && `Fala do vídeo: ${fala.slice(0, COLETA_META.caracteresDaFala)}${fala.length > COLETA_META.caracteresDaFala ? " [...]" : ""}`,
  ]
    .filter(Boolean)
    .join("\n");
}

// Uma execução do ator na Biblioteca de Anúncios (Brasil, só ativos), com teto de custo próprio.
// "sorting: total_impressions" traz os anúncios mais vistos primeiro.
function rodarBiblioteca(entrada: Record<string, unknown>, tetoUsd: number, sinal: AbortSignal) {
  return rodarAtor(
    COLETA_META.ator,
    {
      searchCountries: ["BR"],
      activeStatus: "active",
      adActiveStatus: "active",
      sorting: "total_impressions",
      transcribeVideos: false,
      ...entrada,
    },
    { maxTotalChargeUsd: tetoUsd, timeoutSegundos: 600, sinal },
  );
}

// Ordem antes da medição: quem aparece em mais termos é mais provável que seja do nicho.
function ordemDescoberta(x: AnuncianteDescoberto, y: AnuncianteDescoberto): number {
  return y.termos.length - x.termos.length || y.anuncios - x.anuncios || (y.maiorTempoNoAr ?? 0) - (x.maiorTempoNoAr ?? 0);
}

// Ordem final: medidos primeiro, pelo total de anúncios ativos; depois os não medidos.
function ordemFinal(x: AnuncianteDescoberto, y: AnuncianteDescoberto): number {
  const tx = x.totalAtivos ?? -1;
  const ty = y.totalAtivos ?? -1;
  return ty - tx || ordemDescoberta(x, y);
}

function diasNoArDe(a: AnuncioApify): number | null {
  if (!a.start_date) return null;
  return Math.max(0, Math.floor((Date.now() - a.start_date * 1000) / 86_400_000));
}

// Junta os anúncios de todos os termos por página e ordena por em quantos termos a página apareceu,
// depois por número de anúncios encontrados e pelo anúncio mais antigo no ar.
export function montarRanking(porTermo: { termo: string; itens: AnuncioApify[] }[]): AnuncianteDescoberto[] {
  const paginas = new Map<string, AnuncianteDescoberto & { ids: Set<string> }>();
  for (const { termo, itens } of porTermo) {
    for (const a of itens) {
      const nome = a.page_name?.trim();
      if (!nome) continue;
      const chave = a.page_id || simplificar(nome);
      const p =
        paginas.get(chave) ??
        { pagina: nome, paginaId: a.page_id ?? null, anuncios: 0, termos: [], maiorTempoNoAr: null, videos: 0, exemplo: null, ids: new Set<string>() };
      paginas.set(chave, p);
      if (!p.termos.includes(termo)) p.termos.push(termo);
      // O mesmo anúncio pode voltar em dois termos: conta uma vez só.
      const id = a.ad_archive_id ?? `${termo}-${p.ids.size}`;
      if (p.ids.has(id)) continue;
      p.ids.add(id);
      p.anuncios++;
      if (a.hasVideo || a.videoUrls?.length) p.videos++;
      const dias = diasNoArDe(a);
      if (dias !== null && (p.maiorTempoNoAr === null || dias > p.maiorTempoNoAr)) p.maiorTempoNoAr = dias;
      if (!p.exemplo) p.exemplo = textoDoAnuncio(a).slice(0, 280) || null;
    }
  }
  return [...paginas.values()]
    .map((p): AnuncianteDescoberto => ({
      pagina: p.pagina,
      paginaId: p.paginaId,
      anuncios: p.anuncios,
      termos: p.termos,
      maiorTempoNoAr: p.maiorTempoNoAr,
      videos: p.videos,
      exemplo: p.exemplo,
    }))
    .sort(ordemDescoberta);
}

export async function executarDescobertaMeta(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const { termos } = (execucao.parametros ?? {}) as { termos?: string[] };
  const lista = (termos ?? []).slice(0, DESCOBERTA_META.maxTermos);

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  let gasto = 0;
  const porTermo: { termo: string; itens: AnuncioApify[] }[] = [];
  // Totais da etapa Medir, por código da página.
  const totais = new Map<string, { total: number; exato: boolean }>();

  const salvarCusto = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db.update(execucoes).set({ custoUsd: gasto, ...extra }).where(eq(execucoes.id, execucaoId));
  const resultado = (): ResultadoDescoberta => {
    const ranking = montarRanking(porTermo).map((p) => {
      const t = p.paginaId ? totais.get(p.paginaId) : undefined;
      return t ? { ...p, totalAtivos: t.total, totalExato: t.exato } : p;
    });
    return {
      termos: porTermo.map((t) => t.termo),
      totalAnuncios: porTermo.reduce((s, t) => s + t.itens.length, 0),
      medido: totais.size > 0,
      ranking: totais.size > 0 ? ranking.sort(ordemFinal) : ranking,
    };
  };

  registrar(
    "inicio",
    `Descoberta de anunciantes iniciada: ${lista.length} termos (frase exata, mais vistos primeiro), até ${DESCOBERTA_META.anunciosPorTermo} anúncios ativos no Brasil cada; depois mede o total de anúncios dos ${DESCOBERTA_META.candidatosParaMedir} primeiros. Teto de ${usd(DESCOBERTA_META.tetoUsd)}.`,
  );

  try {
    for (const [i, termo] of lista.entries()) {
      if (controle.signal.aborted) throw new Error("Parada por você.");
      const restante = DESCOBERTA_META.tetoUsd - gasto;
      if (restante < DESCOBERTA_META.custoEstimadoPorTermoUsd) {
        registrar("aviso", `Parou antes de passar do teto de ${usd(DESCOBERTA_META.tetoUsd)}.`);
        break;
      }
      registrar("etapa", `Termo ${i + 1} de ${lista.length}: ${termo}`);
      registrar("busca", `Biblioteca de Anúncios, Brasil, ativos: "${termo}"`);
      const run = await rodarBiblioteca(
        { searchTerms: [termo], searchMode: "keyword_exact_phrase", maxItems: DESCOBERTA_META.anunciosPorTermo },
        Math.min(DESCOBERTA_META.tetoPorTermoUsd, restante),
        controle.signal,
      );
      gasto += run.usageTotalUsd ?? 0;
      await salvarCusto();
      if (run.status !== "SUCCEEDED") {
        registrar("aviso", `A busca por "${termo}" terminou com status ${run.status}.`);
        continue;
      }
      const itens = await itensDoDataset<AnuncioApify>(run.defaultDatasetId);
      porTermo.push({ termo, itens });
      const paginasDoTermo = new Set(itens.map((a) => a.page_name).filter(Boolean));
      registrar(
        "resultado",
        `"${termo}": ${itens.length} anúncios de ${paginasDoTermo.size} páginas. Custo da busca: ${usd(run.usageTotalUsd ?? 0)}.`,
      );
      await salvarCusto({ resultado: resultado() });
    }

    // Etapa Medir: total de anúncios ativos de cada candidato, numa execução só.
    const candidatos = resultado()
      .ranking.filter((p) => p.paginaId)
      .slice(0, DESCOBERTA_META.candidatosParaMedir);
    const restante = DESCOBERTA_META.tetoUsd - gasto;
    if (controle.signal.aborted) throw new Error("Parada por você.");
    if (candidatos.length > 0 && restante >= DESCOBERTA_META.custoEstimadoMedicaoUsd) {
      registrar("etapa", `Medir: total de anúncios ativos de ${candidatos.length} páginas`);
      const run = await rodarBiblioteca(
        { advertisers: candidatos.map((p) => p.paginaId), onlyTotal: true },
        Math.min(DESCOBERTA_META.tetoMedicaoUsd, restante),
        controle.signal,
      );
      gasto += run.usageTotalUsd ?? 0;
      await salvarCusto();
      if (run.status === "SUCCEEDED") {
        for (const t of await itensDoDataset<TotalApify>(run.defaultDatasetId)) {
          if (t.pageId && typeof t.totalCount === "number") {
            totais.set(t.pageId, { total: t.totalCount, exato: t.isTotalCountExact !== false });
          }
        }
        registrar(
          "resultado",
          `${totais.size} de ${candidatos.length} páginas medidas. Custo da medição: ${usd(run.usageTotalUsd ?? 0)}.`,
        );
      } else {
        registrar("aviso", `A medição terminou com status ${run.status}. O ranking fica pela busca por tema.`);
      }
    } else if (candidatos.length > 0) {
      registrar("aviso", `Sem saldo no teto de ${usd(DESCOBERTA_META.tetoUsd)} para medir. O ranking fica pela busca por tema.`);
    }

    const final = resultado();
    const top = final.ranking
      .slice(0, 5)
      .map((p) => `${p.pagina} (${p.totalAtivos ?? p.anuncios})`)
      .join(", ");
    const resumo = `${final.ranking.length} anunciantes em ${final.totalAnuncios} anúncios${top ? `. ${final.medido ? "Maiores (anúncios ativos)" : "Mais ativos"}: ${top}` : ""}. Custo ${usd(gasto)}.`;
    registrar("fim", `Descoberta concluída: ${resumo}`);
    await aguardar();
    await salvarCusto({ status: "concluida", concluidoEm: new Date(), resumo, resultado: final });
  } catch (erro) {
    if (controle.signal.aborted) {
      registrar("aviso", "Parada por você. O ranking dos termos já buscados fica guardado.");
      await aguardar();
      await salvarCusto({ status: "interrompida", concluidoEm: new Date(), resumo: "Parada por você.", resultado: resultado() });
    } else {
      const mensagem = mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvarCusto({ status: "erro", concluidoEm: new Date(), erro: mensagem, resultado: resultado() });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}

export async function executarColetaMeta(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const { anunciantes } = (execucao.parametros ?? {}) as { anunciantes?: AlvoColeta[] };
  const lista = (anunciantes ?? []).slice(0, COLETA_META.maxAnunciantes);

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  let gasto = 0;
  let salvos = 0;
  let repetidos = 0;
  let videos = 0;
  let transcritos = 0;

  const salvarCusto = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db.update(execucoes).set({ custoUsd: gasto, ...extra }).where(eq(execucoes.id, execucaoId));

  registrar(
    "inicio",
    `Coleta de anúncios da Meta iniciada: ${lista.length} anunciantes, até ${COLETA_META.anunciosPorAnunciante} anúncios ativos no Brasil cada, teto de ${usd(COLETA_META.tetoUsd)}.`,
  );

  try {
    for (const [i, alvo] of lista.entries()) {
      if (controle.signal.aborted) throw new Error("Parada por você.");
      const restante = COLETA_META.tetoUsd - gasto;
      if (restante < COLETA_META.custoEstimadoPorAnuncianteUsd) {
        registrar("aviso", `Parou antes de passar do teto de ${usd(COLETA_META.tetoUsd)}.`);
        break;
      }
      // Com o código da página, vêm só os anúncios dela; pelo nome, a busca é por palavra e precisa de filtro.
      const termo = typeof alvo === "string" ? alvo : alvo.nome;
      const paginaId = typeof alvo !== "string" && "paginaId" in alvo ? alvo.paginaId : null;
      const paginaUrl = typeof alvo !== "string" && "paginaUrl" in alvo ? alvo.paginaUrl : null;
      // Com a página (código ou endereço), tudo o que volta é dela e não precisa de filtro.
      const pelaPagina = Boolean(paginaId || paginaUrl);
      registrar("etapa", `Anunciante ${i + 1} de ${lista.length}: ${termo}`);
      registrar(
        "busca",
        pelaPagina
          ? `Biblioteca de Anúncios, Brasil, ativos, página ${termo} (mais vistos primeiro)`
          : `Biblioteca de Anúncios, Brasil, ativos: "${termo}" (mais vistos primeiro)`,
        paginaUrl ?? undefined,
      );

      const run = await rodarBiblioteca(
        {
          transcribeVideos: true,
          ...(paginaId
            ? { advertisers: [paginaId], maxItems: COLETA_META.anunciosPorAnunciante }
            : paginaUrl
              ? { startUrls: [{ url: paginaUrl }], resultsLimit: COLETA_META.anunciosPorAnunciante, maxItems: COLETA_META.anunciosPorAnunciante }
              : { searchTerms: [termo], searchMode: "keyword_unordered", maxItems: COLETA_META.anunciosPorAnunciante }),
        },
        Math.min(COLETA_META.tetoPorAnuncianteUsd, restante),
        controle.signal,
      );
      gasto += run.usageTotalUsd ?? 0;
      await salvarCusto();

      if (run.status !== "SUCCEEDED") {
        registrar("aviso", `A busca por "${termo}" terminou com status ${run.status}.`);
        continue;
      }

      const itens = await itensDoDataset<AnuncioApify>(run.defaultDatasetId);
      let novosDoTermo = 0;
      const doAnunciante = pelaPagina ? itens : itens.filter((a) => paginaDoAnunciante(a.page_name, termo));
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
        const fala = falaDoVideo(a);
        const gancho = (a.hookSpoken ?? "").replace(/\s+/g, " ").trim();
        const ja = await db
          .select({ id: evidencias.id, metadados: evidencias.metadados })
          .from(evidencias)
          .where(
            and(eq(evidencias.clienteId, execucao.clienteId), sql`${evidencias.metadados}->>'adId' = ${adId}`),
          )
          .limit(1);
        if (ja.length > 0) {
          // Anúncio guardado antes da transcrição: ganha a fala do vídeo agora, sem virar evidência nova.
          const antigo = (ja[0].metadados ?? {}) as MetadadosAnuncio;
          if (fala && !antigo.transcricao) {
            await db
              .update(evidencias)
              .set({
                trecho: texto,
                metadados: { ...antigo, transcricao: fala, ...(gancho ? { ganchoFalado: gancho } : {}) },
                ...(gancho ? { observacao: sql`${evidencias.observacao} || ${` · começa falando: "${gancho.slice(0, 160)}"`}` } : {}),
              })
              .where(eq(evidencias.id, ja[0].id));
            transcritos++;
          }
          repetidos++;
          continue;
        }
        const inicio = a.start_date ? new Date(a.start_date * 1000) : null;
        const diasNoAr = diasNoArDe(a);
        const temVideo = Boolean(a.hasVideo || a.videoUrls?.length);
        if (temVideo) videos++;
        const metadados: MetadadosAnuncio = {
          tipo: "anuncio_meta",
          adId,
          anunciante: a.page_name || termo,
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
          ...(fala ? { transcricao: fala } : {}),
          ...(gancho ? { ganchoFalado: gancho } : {}),
        };
        if (fala) transcritos++;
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
            gancho ? `começa falando: "${gancho.slice(0, 160)}"` : null,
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

    const resumo = `${salvos} anúncios salvos (${videos} em vídeo)${repetidos ? `, ${repetidos} já existiam` : ""}; ${transcritos} com a fala do vídeo transcrita. Custo ${usd(gasto)}.`;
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
