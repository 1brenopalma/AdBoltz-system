import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { execucoes, materiais } from "@/db/schema";
import { custoDaExecucao, itensDoDataset, lerExecucao, rodarAtor } from "@/lib/apify";
import { criarRegistro, mensagemDeErro, normalizar, usd } from "@/lib/execucao-util";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { MATERIAL } from "@/lib/material";
import { buscarVideos, comentariosDoVideo, detalhesDosVideos, idDoVideo, type VideoYoutube } from "@/lib/youtube";

// Coleta da fala do público nas plataformas (D27). Cada coleta vira um material do tipo "Falas do público"
// (materiais.natureza = "publico"), com o texto bruto dos comentários, que fica guardado e pode ser aberto e
// conferido. A mineração é a extração de evidências do material, que roda sozinha logo depois da coleta (D45);
// por isso a tela mostra o custo máximo da extração junto com o da coleta, antes de rodar.

export const COLETA_YOUTUBE = {
  maxTermos: 5,
  videosPorTermo: 6, // os mais comentados entre os 15 mais relevantes da busca
  candidatosPorTermo: 15,
  maxLinks: 20,
  comentariosPorVideo: 100, // uma chamada por vídeo
  // Comentário curto quase nunca traz dor, objeção ou motivo de compra.
  caracteresMinimos: 40,
  caracteresMaximosPorComentario: 1200,
};

// Cota gasta por coleta: 100 por termo (busca) + 1 por termo (detalhes) + 1 por vídeo (comentários).
export function cotaEstimada(termos: number, links: number): number {
  return termos * (101 + COLETA_YOUTUBE.videosPorTermo) + (links ? 1 + links : 0);
}

export type ResultadoColetaYoutube = { materialId: string; videos: number; comentarios: number; semComentarios: number };

function limparComentario(texto: string): string {
  return texto.replace(/\s+/g, " ").trim().slice(0, COLETA_YOUTUBE.caracteresMaximosPorComentario);
}

export async function coletarYoutube(
  clienteId: string,
  pedido: { termos: string[]; links: string[] },
): Promise<ResultadoColetaYoutube> {
  const termos = [...new Set(pedido.termos.map((t) => t.trim()).filter(Boolean))].slice(0, COLETA_YOUTUBE.maxTermos);
  const idsDosLinks = [...new Set(pedido.links.map(idDoVideo).filter((id): id is string => Boolean(id)))].slice(
    0,
    COLETA_YOUTUBE.maxLinks,
  );
  if (termos.length === 0 && idsDosLinks.length === 0) {
    throw new Error("Informe pelo menos um termo de busca ou o link de um vídeo.");
  }

  // Escolhe os vídeos: os links colados e, de cada termo, os mais comentados entre os mais relevantes.
  const escolhidos = new Map<string, VideoYoutube>();
  for (const v of await detalhesDosVideos(idsDosLinks)) escolhidos.set(v.id, v);
  for (const termo of termos) {
    const candidatos = await detalhesDosVideos(await buscarVideos(termo, COLETA_YOUTUBE.candidatosPorTermo));
    candidatos
      .filter((v) => v.comentarios > 0 && !escolhidos.has(v.id))
      .sort((a, b) => b.comentarios - a.comentarios)
      .slice(0, COLETA_YOUTUBE.videosPorTermo)
      .forEach((v) => escolhidos.set(v.id, v));
  }
  if (escolhidos.size === 0) throw new Error("Nenhum vídeo com comentários foi encontrado para esses termos.");

  // Lê os comentários, tira os curtos e os repetidos, e monta o texto do material.
  const vistos = new Set<string>();
  const blocos: string[] = [];
  let total = 0;
  let semComentarios = 0;
  for (const video of escolhidos.values()) {
    const comentarios = (await comentariosDoVideo(video.id, COLETA_YOUTUBE.comentariosPorVideo))
      .map((c) => ({ ...c, texto: limparComentario(c.texto) }))
      .filter((c) => c.texto.length >= COLETA_YOUTUBE.caracteresMinimos)
      // Comentário com link quase sempre é divulgação (do próprio canal ou de terceiros), não fala do público.
      .filter((c) => !/https?:\/\/|www\./i.test(c.texto))
      .filter((c) => {
        const chave = normalizar(c.texto);
        if (vistos.has(chave)) return false;
        vistos.add(chave);
        return true;
      })
      .sort((a, b) => b.curtidas - a.curtidas);
    if (comentarios.length === 0) {
      semComentarios++;
      continue;
    }
    total += comentarios.length;
    blocos.push(
      [
        `## Vídeo: ${video.titulo} | Canal: ${video.canal} | https://www.youtube.com/watch?v=${video.id}`,
        ...comentarios.map((c) => `- ${c.texto}`),
      ].join("\n"),
    );
  }
  if (total === 0) throw new Error("Os vídeos encontrados não têm comentários úteis (todos curtos ou desligados).");

  // Respeita o limite de tamanho do material: corta os últimos blocos se passar.
  let texto = "";
  let usados = 0;
  for (const bloco of blocos) {
    if (texto.length + bloco.length + 2 > MATERIAL.caracteresMaximos) break;
    texto += (texto ? "\n\n" : "") + bloco;
    usados++;
  }

  const origem = [termos.length ? termos.join(", ") : null, idsDosLinks.length ? `${idsDosLinks.length} links` : null]
    .filter(Boolean)
    .join(" + ");
  const db = await getDb();
  const [material] = await db
    .insert(materiais)
    .values({
      clienteId,
      nome: "Comentários do YouTube",
      descricao: `YouTube: ${origem} (${total} comentários de ${usados} vídeos)`.slice(0, 300),
      tipo: "texto",
      natureza: "publico",
      texto,
    })
    .returning({ id: materiais.id });
  return { materialId: material.id, videos: usados, comentarios: total, semComentarios };
}

// ---------- Coletas pagas pela Apify: Reclame Aqui e avaliações do Google ----------

// Preços do plano grátis da Apify, conferidos em 2026-11-27 (D28). Teste real no mesmo dia:
// Reclame Aqui devolveu 1 empresa + 9 reclamações com texto completo; Google devolveu 20 avaliações.
export const FONTES_PUBLICO = {
  reclame_aqui: {
    nome: "Reclame Aqui",
    ator: "gio21/reclame-aqui-scraper",
    item: "reclamações",
    // US$ 0,015 pelo perfil da empresa e US$ 0,015 por reclamação.
    precoPorItemUsd: 0.015,
    precoPorAlvoUsd: 0.015,
    // Nos dois testes de 2026-11-27 (pedindo 10 e 30) vieram só as 9 mais recentes: o coletor parece ler
    // apenas a primeira página da empresa. O padrão fica em 10 até isso mudar.
    padrao: 10,
    maximo: 100,
    maxAlvos: 5,
    exemplo: "https://www.reclameaqui.com.br/empresa/nome-da-empresa/",
    // Corte por item ao montar o texto do material (entra na conta do custo máximo da extração).
    caracteresPorItem: 3000,
    padraoUrl: /^https:\/\/www\.reclameaqui\.com\.br\/empresa\/[\w-]+\/?$/,
    erroUrl: "Use o endereço da página da empresa no Reclame Aqui, no formato https://www.reclameaqui.com.br/empresa/nome-da-empresa/",
  },
  google: {
    nome: "Avaliações do Google",
    ator: "compass/Google-Maps-Reviews-Scraper",
    item: "avaliações",
    precoPorItemUsd: 0.0006,
    precoPorAlvoUsd: 0,
    padrao: 100,
    maximo: 300,
    maxAlvos: 5,
    exemplo: "https://www.google.com/maps/place/...",
    caracteresPorItem: 2000,
    padraoUrl: /^https:\/\/(www\.)?(google\.[a-z.]+\/maps\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)/,
    erroUrl: "Use o link do lugar no Google Maps (abra o lugar no Maps e copie o endereço ou o link de Compartilhar).",
  },
} as const;
export type FontePublico = keyof typeof FONTES_PUBLICO;

export type AlvoPublico = { url: string; doCliente: boolean };

// Custo máximo da coleta: todos os alvos devolvendo a quantidade cheia, mais 10% de folga e o início do ator.
export function custoMaximoColetaPublico(fonte: FontePublico, alvos: number, quantidade: number): number {
  const f = FONTES_PUBLICO[fonte];
  return (alvos * (f.precoPorAlvoUsd + quantidade * f.precoPorItemUsd)) * 1.1 + 0.01;
}

// Maior texto que uma coleta pode gerar (cada item no corte, mais os cabeçalhos), até o limite de um material.
export function caracteresMaximosColetaPublico(fonte: FontePublico, alvos: number, quantidade: number): number {
  return Math.min(MATERIAL.caracteresMaximos, alvos * (quantidade * (FONTES_PUBLICO[fonte].caracteresPorItem + 200) + 300));
}
// O mesmo para o YouTube: cada vídeo traz até 100 comentários, cada um no corte.
export function caracteresMaximosYoutube(termos: number, links: number): number {
  const videos = termos * COLETA_YOUTUBE.videosPorTermo + links;
  return Math.min(
    MATERIAL.caracteresMaximos,
    videos * (COLETA_YOUTUBE.comentariosPorVideo * (COLETA_YOUTUBE.caracteresMaximosPorComentario + 2) + 300),
  );
}

export function validarPedidoPublico(fonte: FontePublico, alvos: AlvoPublico[], quantidade: number) {
  const f = FONTES_PUBLICO[fonte];
  if (!f) throw new Error("Fonte desconhecida.");
  const vistos = new Set<string>();
  const limpos = alvos
    .map((a) => ({ url: a.url.trim(), doCliente: Boolean(a.doCliente) }))
    .filter((a) => a.url && !vistos.has(a.url) && vistos.add(a.url));
  if (limpos.length === 0) throw new Error("Informe pelo menos um endereço.");
  if (limpos.length > f.maxAlvos) throw new Error(`No máximo ${f.maxAlvos} endereços por coleta.`);
  for (const a of limpos) if (!f.padraoUrl.test(a.url)) throw new Error(`${f.erroUrl} Endereço recusado: ${a.url}`);
  const q = Math.round(Number(quantidade));
  if (!(q >= 5 && q <= f.maximo)) throw new Error(`Escolha de 5 a ${f.maximo} ${f.item} por endereço.`);
  return { alvos: limpos, quantidade: q };
}

// Texto que veio de página: tira marcação e troca os códigos de caractere mais comuns.
function textoLimpo(t: string | null | undefined): string {
  return (t ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const dataCurta = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const papel = (doCliente: boolean) => (doCliente ? "o próprio cliente" : "concorrente");

type ItemReclameAqui = {
  type?: string;
  companyName?: string;
  companySlug?: string;
  slug?: string;
  consumerScore?: number;
  complaintsTotal?: number;
  title?: string;
  text?: string;
  status?: string;
  date?: string;
  url?: string;
};

type ItemGoogle = {
  title?: string;
  totalScore?: number;
  reviewsCount?: number;
  url?: string;
  placeId?: string;
  stars?: number;
  text?: string;
  publishedAtDate?: string;
};

type Bloco = { cabecalho: string; linhas: string[] };

function blocosReclameAqui(itens: ItemReclameAqui[], alvos: AlvoPublico[]): Bloco[] {
  const doCliente = (slug: string) => alvos.find((a) => a.url.includes(`/empresa/${slug}`))?.doCliente ?? false;
  const blocos = new Map<string, Bloco>();
  for (const e of itens.filter((i) => i.type === "company" && i.slug)) {
    blocos.set(e.slug!, {
      cabecalho: `## Reclame Aqui: ${e.companyName ?? e.slug} (${papel(doCliente(e.slug!))})${e.consumerScore != null ? ` | nota do consumidor ${e.consumerScore}` : ""}${e.complaintsTotal != null ? ` | ${e.complaintsTotal} reclamações no total` : ""}`,
      linhas: [],
    });
  }
  for (const r of itens.filter((i) => i.type === "complaint")) {
    const slug = r.companySlug ?? "";
    const texto = textoLimpo(r.text);
    if (texto.length < COLETA_YOUTUBE.caracteresMinimos) continue;
    const bloco =
      blocos.get(slug) ??
      blocos.set(slug, { cabecalho: `## Reclame Aqui: ${r.companyName ?? slug} (${papel(doCliente(slug))})`, linhas: [] }).get(slug)!;
    bloco.linhas.push(`### ${textoLimpo(r.title)} | ${dataCurta(r.date)} | ${r.url ?? ""}\n${texto.slice(0, 3000)}`);
  }
  return [...blocos.values()];
}

function blocosGoogle(itens: ItemGoogle[], alvos: AlvoPublico[]): Bloco[] {
  const blocos = new Map<string, Bloco>();
  // A avaliação não traz o endereço pedido: os lugares saem na ordem dos endereços, um lugar por endereço.
  const ordem: string[] = [];
  for (const a of itens) {
    const chave = a.placeId ?? a.title ?? "";
    if (!ordem.includes(chave)) ordem.push(chave);
    const texto = textoLimpo(a.text);
    if (texto.length < COLETA_YOUTUBE.caracteresMinimos) continue;
    const doCliente = alvos[ordem.indexOf(chave)]?.doCliente ?? false;
    const bloco =
      blocos.get(chave) ??
      blocos
        .set(chave, {
          cabecalho: `## Avaliações do Google: ${a.title ?? "lugar"} (${alvos.length === 1 ? papel(alvos[0].doCliente) : papel(doCliente)})${a.totalScore != null ? ` | nota ${a.totalScore}` : ""}${a.reviewsCount != null ? ` | ${a.reviewsCount} avaliações no total` : ""} | ${a.url ?? ""}`,
          linhas: [],
        })
        .get(chave)!;
    bloco.linhas.push(`- [${a.stars ?? "?"} de 5 estrelas, ${dataCurta(a.publishedAtDate)}] ${texto.slice(0, 2000)}`);
  }
  return [...blocos.values()];
}

// Roda a coleta paga (uma execução do ator para todos os endereços) e guarda o resultado como material.
// Devolve o id do material criado, para quem chamou seguir com a extração; null se nada foi guardado.
export async function executarColetaPublico(execucaoId: string): Promise<string | null> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return null;
  const { fonte, alvos, quantidade, tetoUsd } = (execucao.parametros ?? {}) as {
    fonte: FontePublico;
    alvos: AlvoPublico[];
    quantidade: number;
    tetoUsd: number;
  };
  const f = FONTES_PUBLICO[fonte];

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  let gasto = 0;
  const salvarCusto = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db.update(execucoes).set({ custoUsd: gasto, ...extra }).where(eq(execucoes.id, execucaoId));

  try {
    registrar(
      "inicio",
      `Coleta de ${f.nome} iniciada: ${alvos.length} ${alvos.length === 1 ? "endereço" : "endereços"}, até ${quantidade} ${f.item} cada, teto de ${usd(tetoUsd)}.`,
    );
    for (const a of alvos) registrar("busca", `${f.nome} (${papel(a.doCliente)})`, a.url);

    // Reclame Aqui: uma execução do coletor por endereço. Com vários endereços numa execução só, o coletor lê a
    // primeira empresa e encerra sem erro (visto no log da Apify em 2026-11-28: 4 endereços enviados, só o
    // primeiro processado). Google: uma execução para todos os endereços.
    const pedidos =
      fonte === "reclame_aqui"
        ? alvos.map((a) => ({
            rotulo: a.url,
            teto: tetoUsd / alvos.length,
            entrada: { companies: [a.url], maxComplaints: quantidade, complaintDetails: true, maxItems: quantidade + 1 } as unknown,
          }))
        : [
            {
              rotulo: null as string | null,
              teto: tetoUsd,
              entrada: {
                startUrls: alvos.map((a) => ({ url: a.url })),
                maxReviews: quantidade,
                reviewsSort: "mostRelevant",
                language: "pt-BR",
                reviewsOrigin: "google",
                // Sem nome, foto ou perfil de quem avaliou: só o texto interessa.
                personalData: false,
              } as unknown,
            },
          ];

    const itens: (ItemReclameAqui & ItemGoogle)[] = [];
    const falhas: string[] = [];
    for (const pedido of pedidos) {
      const run = await rodarAtor(f.ator, pedido.entrada, { maxTotalChargeUsd: pedido.teto, timeoutSegundos: 900, sinal: controle.signal });
      const recebidos = run.status === "SUCCEEDED" ? await itensDoDataset<ItemReclameAqui & ItemGoogle>(run.defaultDatasetId) : [];
      // Os números de cobrança chegam alguns segundos depois do fim (em 2026-11-28 a leitura feita 4 s depois
      // veio zerada e a coleta ficou registrada como US$ 0,00). Lê de novo e, se ainda vier menos que o preço
      // dos itens recebidos, vale o preço dos itens: é o que o coletor cobra.
      await new Promise((r) => setTimeout(r, 4000));
      const lido = custoDaExecucao(await lerExecucao(run.id).catch(() => run));
      const empresas = fonte === "reclame_aqui" ? recebidos.filter((i) => i.type === "company").length : 0;
      const peloPreco = empresas * f.precoPorAlvoUsd + (recebidos.length - empresas) * f.precoPorItemUsd;
      gasto += Math.max(lido, peloPreco);
      await salvarCusto();
      if (run.status !== "SUCCEEDED") {
        falhas.push(`${pedido.rotulo ?? f.nome}: terminou com status ${run.status}`);
        continue;
      }
      itens.push(...recebidos);
    }
    for (const falha of falhas) registrar("aviso", `Coleta incompleta. ${falha}.`);
    if (itens.length === 0 && falhas.length > 0) throw new Error(`A coleta falhou em todos os endereços. Nada foi guardado.`);

    const blocos = (fonte === "reclame_aqui" ? blocosReclameAqui(itens, alvos) : blocosGoogle(itens, alvos)).filter(
      (b) => b.linhas.length > 0,
    );
    const total = blocos.reduce((s, b) => s + b.linhas.length, 0);
    if (total === 0) {
      throw new Error(
        `Nenhuma fala útil voltou (${itens.length} itens recebidos, todos sem texto ou curtos). Confira se os endereços estão certos.`,
      );
    }
    for (const b of blocos) registrar("resultado", `${b.cabecalho.replace(/^## /, "").split(" | ")[0]}: ${b.linhas.length} ${f.item} com texto.`);
    if (blocos.length < alvos.length) {
      registrar(
        "aviso",
        `${alvos.length - blocos.length} de ${alvos.length} endereços não devolveram nada. O mais comum é endereço errado: abra a página no navegador e copie o endereço da barra.`,
      );
    }
    if (blocos.some((b) => b.linhas.length < quantidade * 0.5)) {
      registrar("aviso", `Veio bem menos que as ${quantidade} ${f.item} pedidas por endereço. O coletor pode ter um limite próprio por página.`);
    }

    let texto = "";
    for (const b of blocos) {
      const parte = `${b.cabecalho}\n${b.linhas.join(fonte === "reclame_aqui" ? "\n\n" : "\n")}`;
      if (texto.length + parte.length + 2 > MATERIAL.caracteresMaximos) {
        registrar("aviso", "O texto passou do limite de um material; os últimos endereços ficaram de fora.");
        break;
      }
      texto += (texto ? "\n\n" : "") + parte;
    }
    const nomes = blocos.map((b) => b.cabecalho.replace(/^## [^:]+: /, "").split(" (")[0]).join(", ");
    const [material] = await db
      .insert(materiais)
      .values({
        clienteId: execucao.clienteId,
        nome: f.nome,
        descricao: `${f.nome}: ${nomes} (${total} ${f.item})`.slice(0, 300),
        tipo: "texto",
        natureza: "publico",
        texto,
      })
      .returning({ id: materiais.id });

    const resumo = `${total} ${f.item} de ${blocos.length} ${blocos.length === 1 ? "empresa" : "empresas"} guardadas como material de falas do público. Custo ${usd(gasto)}.`;
    registrar("fim", `${resumo} A extração das evidências começa em seguida.`);
    await aguardar();
    await salvarCusto({ status: "concluida", concluidoEm: new Date(), resumo });
    return material.id;
  } catch (erro) {
    if (controle.signal.aborted) {
      registrar("aviso", "Parada por você. Nada foi guardado.");
      await aguardar();
      await salvarCusto({ status: "interrompida", concluidoEm: new Date(), resumo: "Parada por você." });
    } else {
      const mensagem = mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvarCusto({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
    return null;
  } finally {
    liberarExecucao(execucaoId);
  }
}
