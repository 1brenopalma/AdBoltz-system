import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { clientes, execucoes } from "@/db/schema";
import { COLETA_YOUTUBE, FONTES_PUBLICO } from "@/lib/coleta-publico";
import { criarRegistro, encurtar, mensagemDeErro, usd } from "@/lib/execucao-util";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import type { AlvosFonte, ChavePublico, FontesColeta, PaginaMeta } from "@/lib/fontes-coleta";
import { lerPagina } from "@/lib/leitor-site";
import { custoUsd, type Consumo } from "@/lib/precos";

// Preparo das fontes (D46): o Breno não digita termo nem endereço. O Claude parte dos dados do cliente e devolve
// os termos do YouTube e, para o cliente e cada concorrente, a página do Reclame Aqui, a página do Facebook (por
// onde a coleta da Meta lê os anúncios) e, em negócio com endereço físico, o link do Google
// Maps. O resultado vai para clientes.fontes_coleta e fica visível e editável no cartão "Coletar pesquisa": o
// Breno confere antes de pagar a coleta.
//
// Em duas etapas (D53). Até 2026-11-28 era uma conversa só com todas as buscas, e o modelo repetia buscas até
// estourar o limite antes de chegar às redes sociais. Agora:
// 1. Plano: os termos do YouTube e a lista de concorrentes (com busca só se o cadastro tiver menos de três).
// 2. Uma conversa curta por empresa, com poucas buscas e a leitura do site oficial, de onde saem os links das
//    redes (o rodapé do site é a fonte mais confiável do perfil oficial).
// Endereço só é aceito se apareceu num resultado de busca ou num link de página lida nesta execução; o que o
// modelo montar ou adivinhar é descartado.

export const PREPARO_FONTES = {
  modelo: "claude-sonnet-5-5",
  // 0,40 no começo; subiu com a busca da página do Facebook de cada empresa.
  tetoUsd: 0.75,
  // Antes de cada chamada: se o gasto mais esta reserva passar do teto, para e guarda o que já achou.
  reservaUsd: 0.06,
  maxConcorrentes: 4,
  buscasDoPlano: 3,
  buscasPorEmpresa: 3,
  leiturasPorEmpresa: 2,
  chamadasPorEmpresa: 7,
  maxTermos: COLETA_YOUTUBE.maxTermos,
};

// ---------- Etapa 1: plano ----------

const Plano = z.object({
  termosYoutube: z.array(z.string()),
  concorrentes: z.array(z.string()),
  temEnderecoFisico: z.boolean(),
});

const FERRAMENTA_PLANO: Anthropic.Tool = {
  name: "salvar_plano",
  description: "Entrega os termos do YouTube e a lista de concorrentes. Chame uma vez.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      termosYoutube: { type: "array", items: { type: "string" }, description: "De 3 a 5 termos de busca do YouTube, como o público digita." },
      concorrentes: { type: "array", items: { type: "string" }, description: "Nomes dos concorrentes diretos no Brasil, os informados primeiro. No máximo 4." },
      temEnderecoFisico: { type: "boolean", description: "true só se o negócio atende o público num endereço físico (loja, clínica, restaurante)." },
    },
    required: ["termosYoutube", "concorrentes", "temEnderecoFisico"],
  },
};

const SISTEMA_PLANO = `Você prepara a pesquisa de público de uma agência de criativos de anúncio no Brasil.
Você recebe os dados de um cliente da agência. Entregue, chamando salvar_plano uma única vez:

1. Termos do YouTube (de 3 a ${PREPARO_FONTES.maxTermos}). Escreva como o público pesquisa antes de comprar: a dúvida, o problema, a comparação entre opções, "vale a pena", "como escolher". Use as palavras do público, não as do marketing da empresa. Inclua um termo com o nome do cliente ou de um concorrente forte quando fizer sentido.

2. Concorrentes diretos no Brasil, no máximo ${PREPARO_FONTES.maxConcorrentes}. Use os que a agência informou, com o nome escrito como ela escreveu. Só se houver menos de três, complete com os que você encontrar por busca. Não invente: se não achar, entregue menos.

3. Se o negócio atende o público num endereço físico.`;

// ---------- Etapa 2: uma empresa por vez ----------

const Empresa = z.object({
  reclameAqui: z.string(),
  facebook: z.string(),
  googleMaps: z.string(),
  observacao: z.string(),
});

const FERRAMENTA_EMPRESA: Anthropic.Tool = {
  name: "salvar_empresa",
  description: "Entrega os endereços encontrados desta empresa. Chame uma vez, no final. Campo sem achado vai vazio.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      reclameAqui: { type: "string", description: "Qualquer endereço da empresa no Reclame Aqui visto numa busca: a página dela ou uma reclamação contra ela. Vazio se não achou." },
      facebook: { type: "string", description: "Endereço da página oficial no Facebook (https://www.facebook.com/nome), visto no site oficial ou numa busca. Vazio se não achou." },
      googleMaps: { type: "string", description: "Link do lugar no Google Maps, visto numa busca. Vazio se não foi pedido ou não achou." },
      observacao: { type: "string", description: "Uma frase: o que ficou de fora e onde houve dúvida. Vazio se achou tudo sem dúvida." },
    },
    required: ["reclameAqui", "facebook", "googleMaps", "observacao"],
  },
};

const FERRAMENTA_LER: Anthropic.Tool = {
  name: "ler_pagina",
  description:
    "Abre o site de uma empresa e devolve o título, o começo do texto e os links de redes sociais que a página traz (a página do Facebook, por exemplo). Use no site oficial da empresa: o rodapé costuma ter os perfis oficiais.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: { url: { type: "string", description: "Endereço completo do site, com https://." } },
    required: ["url"],
  },
};

const SISTEMA_EMPRESA = `Você prepara a pesquisa de público de uma agência de criativos de anúncio no Brasil.
Você recebe UMA empresa (o cliente da agência ou um concorrente dele) e precisa achar os endereços oficiais dela. Você não coleta nada: só encontra os endereços e chama salvar_empresa uma única vez no fim.

O que achar:
- Reclame Aqui: busque "reclame aqui" mais o nome da empresa. Vale a página da empresa (https://www.reclameaqui.com.br/empresa/nome/) ou o link de qualquer reclamação contra ela: o sistema tira o nome do endereço e monta a página certa.
- Página oficial no Facebook: o caminho mais confiável é abrir o site oficial da empresa com ler_pagina, que devolve os links de redes sociais da página. Se o pedido não traz o site, ache-o numa busca. Se o site não trouxer o link, faça uma busca com o nome da empresa mais "facebook".
- Google Maps: só quando o pedido disser que o negócio tem endereço físico.

Regras:
- Antes de cada passo, diga em uma frase curta o que vai fazer.
- Você tem no máximo ${PREPARO_FONTES.buscasPorEmpresa} buscas e ${PREPARO_FONTES.leiturasPorEmpresa} leituras de página. Nunca repita uma busca: leia os resultados uma vez e siga em frente.
- Só entregue endereço que apareceu num resultado de busca ou nos links de uma página lida. Nunca monte nem adivinhe um endereço: o sistema confere e descarta.
- Prefira o perfil e a página do Brasil. Cuidado com empresa de nome parecido, página de fã, de revendedor ou de outro país: confira pelo ramo. Na dúvida, deixe o campo vazio e explique na observação.`;

// ---------- Leitura dos endereços ----------

const PADRAO_SLUG = /reclameaqui\.com\.br\/(?:empresa\/)?([\w-]+)/i;
const NAO_SAO_EMPRESA = new Set(["empresa", "busca", "ranking", "categoria", "segmentos", "institucional", "blog", "detector-site-confiavel", "descontos", "compare"]);

// O endereço da página do Facebook a partir de qualquer link dela (com ou sem "pt-br.", "m.", parâmetros ou
// subpágina como /about). Devolve null para o que não é página: grupos, vídeos, eventos, posts.
const NAO_SAO_PAGINA = new Set(["groups", "watch", "events", "ads", "marketplace", "photo", "photos", "videos", "reel", "share", "story.php", "permalink.php", "profile.php", "login", "help", "hashtag", "pages", "public", "people", "sharer", "sharer.php", "tr", "plugins", "dialog", "business", "policies", "privacy"]);
function paginaFacebook(url: string): string | null {
  const m = url.match(/^https?:\/\/(?:[\w-]+\.)?facebook\.com\/(p\/[\w.%-]+|[\w.%-]+)/i);
  if (!m) return null;
  const caminho = m[1];
  if (NAO_SAO_PAGINA.has(caminho.toLowerCase())) return null;
  return `https://www.facebook.com/${caminho}/`;
}

// "UOL Host" vira "uol-host": o jeito como o Reclame Aqui escreve o nome da empresa no endereço.
function comoEndereco(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// O que foi visto na conversa de uma empresa (buscas e páginas lidas): só isso vale como endereço dela.
type Vistos = { empresas: Set<string>; paginas: Set<string>; links: Set<string> };
function anotar(v: Vistos, url: string) {
  v.links.add(url);
  const slug = url.match(PADRAO_SLUG)?.[1]?.toLowerCase();
  if (slug && !NAO_SAO_EMPRESA.has(slug)) v.empresas.add(slug);
  const pagina = paginaFacebook(url);
  if (pagina) v.paginas.add(pagina.toLowerCase());
}

class TetoAtingido extends Error {}

export async function executarPreparoFontes(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, execucao.clienteId));
  if (!cliente) return;

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const anthropic = new Anthropic();
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  let streamAtual: ReturnType<typeof anthropic.messages.stream> | null = null;
  let leituras = 0;

  const gasto = () => custoUsd(PREPARO_FONTES.modelo, consumo);
  const somarUso = (u: Anthropic.Usage) => {
    consumo.entrada += u.input_tokens;
    consumo.saida += u.output_tokens;
    consumo.cacheEscrita += u.cache_creation_input_tokens ?? 0;
    consumo.cacheLeitura += u.cache_read_input_tokens ?? 0;
    consumo.buscas += u.server_tool_use?.web_search_requests ?? 0;
  };
  const salvarConsumo = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db
      .update(execucoes)
      .set({
        custoUsd: gasto(),
        tokensEntrada: consumo.entrada,
        tokensSaida: consumo.saida,
        tokensCacheEscrita: consumo.cacheEscrita,
        tokensCacheLeitura: consumo.cacheLeitura,
        buscas: consumo.buscas,
        leituras,
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));

  // Uma chamada à API, com a trava do teto antes. `vistos` recebe os endereços dos resultados de busca.
  const chamar = async (params: Anthropic.MessageCreateParamsNonStreaming, vistos: Vistos | null) => {
    if (gasto() + PREPARO_FONTES.reservaUsd > PREPARO_FONTES.tetoUsd) throw new TetoAtingido();
    const stream = anthropic.messages.stream(params, { signal: controle.signal });
    streamAtual = stream;
    stream.on("contentBlock", (bloco) => {
      if (bloco.type === "text" && bloco.text.trim()) registrar("nota", encurtar(bloco.text, 300));
      if (bloco.type === "server_tool_use" && bloco.name === "web_search") {
        const consulta = (bloco.input as { query?: string } | null)?.query;
        if (consulta) registrar("busca", consulta);
      }
      if (bloco.type === "web_search_tool_result") {
        if (!Array.isArray(bloco.content)) {
          registrar("aviso", `Busca não feita (${bloco.content.error_code}).`);
          return;
        }
        if (vistos) for (const r of bloco.content) anotar(vistos, r.url);
        registrar("resultado", `${bloco.content.length} resultados${bloco.content.length ? `: ${bloco.content.slice(0, 3).map((r) => r.title).join(" | ")}` : ""}`);
      }
    });
    const resposta = await stream.finalMessage();
    streamAtual = null;
    somarUso(resposta.usage);
    await salvarConsumo();
    return resposta;
  };

  // O que já foi achado; guardado no fim, mesmo se o teto cortar no meio.
  const reclame = { doCliente: [] as string[], concorrentes: [] as string[] };
  const google = { doCliente: [] as string[], concorrentes: [] as string[] };
  const paginasMeta: PaginaMeta[] = [];
  const observacoes: string[] = [];
  let termos: string[] = [];
  let nomes: string[] = [];
  let cortado = false;

  const guardar = async () => {
    // O que foi encontrado substitui o que havia no campo; campo sem achado fica como estava.
    const antes = (cliente.fontesColeta ?? {}) as FontesColeta;
    const juntar = (k: ChavePublico, achado: { doCliente: string[]; concorrentes: string[] }): AlvosFonte => ({
      doCliente: achado.doCliente.length ? achado.doCliente : (antes[k]?.doCliente ?? []),
      concorrentes: achado.concorrentes.length ? achado.concorrentes.slice(0, FONTES_PUBLICO[k].maxAlvos - 1) : (antes[k]?.concorrentes ?? []),
      quantidade: antes[k]?.quantidade || FONTES_PUBLICO[k].padrao,
    });
    // Páginas do Facebook: as novas, mais as antigas de empresas que desta vez ficaram sem achado.
    const paginas = [...paginasMeta, ...(antes.meta?.paginas ?? []).filter((a) => !paginasMeta.some((n) => n.nome.toLowerCase() === a.nome.toLowerCase()))];
    const fontes: FontesColeta = {
      youtube: { termos: termos.length ? termos : (antes.youtube?.termos ?? []), links: antes.youtube?.links ?? [] },
      reclame_aqui: juntar("reclame_aqui", reclame),
      google: juntar("google", google),
      meta: { paginas },
    };
    // Cadastro sem concorrentes: os encontrados entram lá, porque as outras coletas também usam esse campo.
    const preencherConcorrentes = !cliente.concorrentes?.trim() && nomes.length > 0;
    await db
      .update(clientes)
      .set({ fontesColeta: fontes, ...(preencherConcorrentes ? { concorrentes: nomes.join("\n") } : {}) })
      .where(eq(clientes.id, cliente.id));
    if (preencherConcorrentes) registrar("nota", `O cadastro não tinha concorrentes; preenchi com os encontrados: ${nomes.join(", ")}.`);
  };

  const contagem = () => {
    const n = (a: { doCliente: string[]; concorrentes: string[] }) => a.doCliente.length + a.concorrentes.length;
    return `${termos.length} termos do YouTube, ${n(reclame)} do Reclame Aqui, ${paginasMeta.length} do Facebook, ${n(google)} do Google`;
  };

  try {
    registrar("inicio", `Preparo das fontes de ${cliente.nome}: o Claude busca os termos e os endereços para a coleta, uma empresa por vez. Teto de ${usd(PREPARO_FONTES.tetoUsd)}.`);

    // ---------- Etapa 1: termos e concorrentes ----------
    const informados = (cliente.concorrentes ?? "").split("\n").map((c) => c.trim()).filter(Boolean);
    registrar("etapa", "Termos do YouTube e concorrentes");
    const dados = [
      `Cliente: ${cliente.nome}`,
      cliente.site ? `Site: ${cliente.site}` : null,
      cliente.descricao ? `O que vende: ${cliente.descricao}` : null,
      informados.length ? `Concorrentes informados pela agência:\n${informados.join("\n")}` : "Concorrentes informados pela agência: nenhum",
      cliente.publico ? `Público imaginado: ${cliente.publico}` : null,
    ]
      .filter((l) => l !== null)
      .join("\n");
    const mensagensPlano: Anthropic.MessageParam[] = [{ role: "user", content: dados }];
    let plano: z.infer<typeof Plano> | null = null;
    for (let i = 0; i < 4 && !plano; i++) {
      const resposta = await chamar(
        {
          model: PREPARO_FONTES.modelo,
          max_tokens: 2000,
          system: SISTEMA_PLANO,
          output_config: { effort: "low" },
          tools: [
            // Com três concorrentes ou mais no cadastro, não há o que buscar nesta etapa.
            ...(informados.length < 3 ? [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: PREPARO_FONTES.buscasDoPlano }] : []),
            FERRAMENTA_PLANO,
          ],
          messages: mensagensPlano,
        },
        null,
      );
      const entrega = resposta.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === "salvar_plano");
      if (entrega) {
        const lido = Plano.safeParse(entrega.input);
        if (!lido.success) throw new Error("O plano veio num formato inesperado. Nada foi preenchido.");
        plano = lido.data;
        break;
      }
      mensagensPlano.push({ role: "assistant", content: resposta.content });
      if (resposta.stop_reason !== "pause_turn") mensagensPlano.push({ role: "user", content: "Agora chame salvar_plano." });
    }
    if (!plano) throw new Error("O Claude não entregou o plano. Nada foi preenchido.");
    termos = [...new Set(plano.termosYoutube.map((t) => t.trim()).filter(Boolean))].slice(0, PREPARO_FONTES.maxTermos);
    for (const t of termos) registrar("resultado", `Termo do YouTube: ${t}`);
    // Os informados primeiro, com o nome como a agência escreveu; depois os que o Claude trouxe.
    for (const n of [...informados, ...plano.concorrentes.map((c) => c.trim()).filter(Boolean)]) {
      if (!nomes.some((x) => x.toLowerCase() === n.toLowerCase()) && n.toLowerCase() !== cliente.nome.toLowerCase()) nomes.push(n);
    }
    nomes = nomes.slice(0, PREPARO_FONTES.maxConcorrentes);

    // ---------- Etapa 2: os endereços de cada empresa ----------
    const empresas = [{ nome: cliente.nome, doCliente: true, site: cliente.site }, ...nomes.map((nome) => ({ nome, doCliente: false, site: null as string | null }))];
    for (const [indice, empresa] of empresas.entries()) {
      registrar("etapa", `Empresa ${indice + 1} de ${empresas.length}: ${empresa.nome}${empresa.doCliente ? " (o cliente)" : ""}`);
      const vistos: Vistos = { empresas: new Set(), paginas: new Set(), links: new Set() };
      const messages: Anthropic.MessageParam[] = [
        {
          role: "user",
          content: [
            `Empresa: ${empresa.nome}`,
            empresa.doCliente ? "É o cliente da agência." : `É concorrente de ${cliente.nome}.`,
            cliente.descricao ? `Ramo (o que o cliente vende): ${cliente.descricao}` : null,
            empresa.site ? `Site oficial: ${empresa.site}` : "Site oficial: não informado.",
            plano.temEnderecoFisico ? "O negócio tem endereço físico: ache também o Google Maps." : "O negócio vende pela internet: não procure o Google Maps.",
          ]
            .filter((l) => l !== null)
            .join("\n"),
        },
      ];
      let buscasRestantes = PREPARO_FONTES.buscasPorEmpresa;
      let leiturasRestantes = PREPARO_FONTES.leiturasPorEmpresa;
      let achado: z.infer<typeof Empresa> | null = null;

      try {
        for (let i = 0; i < PREPARO_FONTES.chamadasPorEmpresa && !achado; i++) {
          const resposta = await chamar(
            {
              model: PREPARO_FONTES.modelo,
              max_tokens: 2000,
              system: SISTEMA_EMPRESA,
              output_config: { effort: "low" },
              tools: [
                ...(buscasRestantes > 0 ? [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: buscasRestantes }] : []),
                ...(leiturasRestantes > 0 ? [FERRAMENTA_LER] : []),
                FERRAMENTA_EMPRESA,
              ],
              messages,
            },
            vistos,
          );
          buscasRestantes -= resposta.usage.server_tool_use?.web_search_requests ?? 0;
          const entrega = resposta.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === "salvar_empresa");
          if (entrega) {
            const lido = Empresa.safeParse(entrega.input);
            if (lido.success) achado = lido.data;
            break;
          }
          messages.push({ role: "assistant", content: resposta.content });
          const pedidos = resposta.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === "ler_pagina");
          if (pedidos.length > 0) {
            const resultados: Anthropic.ToolResultBlockParam[] = [];
            for (const pedido of pedidos) {
              const endereco = String((pedido.input as { url?: unknown } | null)?.url ?? "");
              if (leiturasRestantes <= 0) {
                resultados.push({ type: "tool_result", tool_use_id: pedido.id, is_error: true, content: "Limite de leituras atingido. Siga com o que já tem." });
                continue;
              }
              leiturasRestantes--;
              leituras++;
              registrar("leitura", endereco, endereco);
              try {
                // Só a leitura direta: aqui a página serve de apoio, não vale pagar o navegador por ela.
                const pagina = await lerPagina(endereco, controle.signal, { soDireta: true });
                const sociais = pagina.links.filter((l) => /facebook\.com/i.test(l.url));
                for (const l of sociais) anotar(vistos, l.url);
                registrar("pagina", `Site lido: ${pagina.titulo} (${sociais.length} links de redes sociais)`, pagina.url);
                resultados.push({
                  type: "tool_result",
                  tool_use_id: pedido.id,
                  content: [
                    `Endereço: ${pagina.url}`,
                    `Título: ${pagina.titulo}`,
                    `Começo do texto: ${pagina.texto.slice(0, 600)}`,
                    "",
                    "Links de redes sociais na página:",
                    ...(sociais.length ? sociais.map((l) => `- ${l.url}`) : ["(nenhum)"]),
                  ].join("\n"),
                });
              } catch (erro) {
                if (controle.signal.aborted) throw erro;
                const mensagem = erro instanceof Error ? erro.message : String(erro);
                registrar("aviso", mensagem, endereco);
                resultados.push({ type: "tool_result", tool_use_id: pedido.id, is_error: true, content: `${mensagem} Não tente este endereço de novo.` });
              }
            }
            messages.push({ role: "user", content: resultados });
            continue;
          }
          if (resposta.stop_reason !== "pause_turn") messages.push({ role: "user", content: "Agora chame salvar_empresa com o que encontrou (campo sem achado vai vazio)." });
        }
      } catch (erro) {
        if (!(erro instanceof TetoAtingido)) throw erro;
        cortado = true;
        registrar("aviso", `Parou antes de passar do teto de ${usd(PREPARO_FONTES.tetoUsd)}; ${empresas.length - indice} ${empresas.length - indice === 1 ? "empresa ficou" : "empresas ficaram"} sem busca.`);
        break;
      }
      if (!achado) {
        registrar("aviso", `${empresa.nome}: o Claude não entregou os endereços.`);
        continue;
      }

      // Confere cada endereço contra o que foi visto na conversa desta empresa.
      const descartados: string[] = [];
      const papel = empresa.doCliente ? "o próprio cliente" : "concorrente";
      if (achado.reclameAqui.trim()) {
        const doEndereco = achado.reclameAqui.match(PADRAO_SLUG)?.[1]?.toLowerCase();
        const slug = doEndereco && vistos.empresas.has(doEndereco) ? doEndereco : comoEndereco(empresa.nome);
        if (slug && !NAO_SAO_EMPRESA.has(slug) && vistos.empresas.has(slug)) {
          const url = `https://www.reclameaqui.com.br/empresa/${slug}/`;
          (empresa.doCliente ? reclame.doCliente : reclame.concorrentes).push(url);
          registrar("resultado", `Reclame Aqui (${papel}): ${empresa.nome}`, url);
        } else descartados.push("Reclame Aqui");
      }
      if (achado.facebook.trim()) {
        const url = paginaFacebook(achado.facebook.trim());
        if (url && vistos.paginas.has(url.toLowerCase())) {
          paginasMeta.push({ nome: empresa.nome, url });
          registrar("resultado", `Página do Facebook (${papel}): ${empresa.nome}`, url);
        } else descartados.push("Facebook");
      }
      if (achado.googleMaps.trim()) {
        const url = achado.googleMaps.trim();
        if (FONTES_PUBLICO.google.padraoUrl.test(url) && vistos.links.has(url)) {
          (empresa.doCliente ? google.doCliente : google.concorrentes).push(url);
          registrar("resultado", `Google Maps (${papel}): ${empresa.nome}`, url);
        } else descartados.push("Google Maps");
      }
      if (descartados.length) registrar("aviso", `${empresa.nome}: descartado por não ter aparecido em busca nem em página lida: ${descartados.join(", ")}.`);
      if (achado.observacao.trim()) observacoes.push(`${empresa.nome}: ${achado.observacao.trim()}`);
    }

    await guardar();
    const resumo = `${contagem()}.${cortado ? ` Parou antes de passar do teto de ${usd(PREPARO_FONTES.tetoUsd)}.` : ""}${observacoes.length ? ` ${observacoes.join(" ")}` : ""}`;
    registrar("fim", `${resumo} Custo ${usd(gasto())}. Confira os campos em "Coletar pesquisa" antes de coletar.`);
    await aguardar();
    await salvarConsumo({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    const parcial = (streamAtual as ReturnType<typeof anthropic.messages.stream> | null)?.currentMessage?.usage;
    if (parcial) somarUso(parcial);
    if (controle.signal.aborted) {
      registrar("aviso", "Parada por você. Nada foi preenchido.");
      await aguardar();
      await salvarConsumo({ status: "interrompida", concluidoEm: new Date(), resumo: "Parada por você." });
    } else {
      const mensagem = erro instanceof TetoAtingido ? `Parou antes de passar do teto de ${usd(PREPARO_FONTES.tetoUsd)}, ainda no plano. Nada foi preenchido.` : mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvarConsumo({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}
