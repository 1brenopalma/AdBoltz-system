import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { clientes, execucoes } from "@/db/schema";
import { COLETA_YOUTUBE, FONTES_PUBLICO } from "@/lib/coleta-publico";
import { criarRegistro, encurtar, mensagemDeErro, usd } from "@/lib/execucao-util";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import type { AlvosFonte, FontesColeta, PaginaMeta } from "@/lib/fontes-coleta";
import { custoUsd, type Consumo } from "@/lib/precos";

// Preparo das fontes (D46): o Breno não digita termo nem endereço. O Claude lê os dados do cliente, busca na web
// e devolve os termos do YouTube, as páginas do Reclame Aqui (do cliente e dos concorrentes) e, quando o negócio
// tem endereço físico, os links do Google Maps, e a página do Facebook de cada um (para a coleta dos anúncios da Meta). O resultado vai para clientes.fontes_coleta e fica visível e
// editável no cartão "Coletar pesquisa": o Breno confere antes de pagar a coleta.
// Endereço só é aceito se apareceu num resultado de busca desta execução; o que o modelo inventar é descartado.

export const PREPARO_FONTES = {
  modelo: "claude-sonnet-5-5",
  // 0,40 até 2026-11-28; subiu com a busca das páginas do Facebook (mais uma busca por empresa).
  tetoUsd: 0.6,
  // Antes de cada chamada: se o gasto mais esta reserva passar do teto, para.
  reservaUsd: 0.12,
  maxBuscas: 12,
  maxChamadas: 4,
  maxTermos: COLETA_YOUTUBE.maxTermos,
};

const Saida = z.object({
  termosYoutube: z.array(z.string()),
  concorrentes: z.array(z.string()),
  reclameAqui: z.array(z.object({ url: z.string(), empresa: z.string(), doCliente: z.boolean() })),
  google: z.array(z.object({ url: z.string(), lugar: z.string(), doCliente: z.boolean() })),
  facebook: z.array(z.object({ url: z.string(), empresa: z.string(), doCliente: z.boolean() })),
  resumo: z.string(),
});

const alvo = (descricaoUrl: string, descricaoNome: string) => ({
  type: "array" as const,
  items: {
    type: "object" as const,
    additionalProperties: false,
    properties: {
      url: { type: "string" as const, description: descricaoUrl },
      [descricaoNome]: { type: "string" as const, description: "Nome como aparece na página." },
      doCliente: { type: "boolean" as const, description: "true = é do próprio cliente; false = é de um concorrente." },
    },
    required: ["url", descricaoNome, "doCliente"],
  },
});

const FERRAMENTA_SALVAR: Anthropic.Tool = {
  name: "salvar_fontes",
  description: "Entrega os termos e endereços encontrados. Chame uma vez, no final.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      termosYoutube: { type: "array", items: { type: "string" }, description: "De 3 a 5 termos de busca do YouTube, como o público digita." },
      concorrentes: { type: "array", items: { type: "string" }, description: "Nomes dos concorrentes diretos considerados (os informados e os que você encontrou)." },
      reclameAqui: alvo("Qualquer endereço da empresa no Reclame Aqui que apareceu num resultado de busca: a página dela ou uma reclamação contra ela.", "empresa"),
      google: alvo("Link do lugar no Google Maps, exatamente como apareceu num resultado de busca.", "lugar"),
      facebook: alvo("Endereço da página oficial da empresa no Facebook (https://www.facebook.com/nome), como apareceu num resultado de busca.", "empresa"),
      resumo: { type: "string", description: "Duas ou três frases: o que encontrou, o que ficou de fora e onde teve dúvida." },
    },
    required: ["termosYoutube", "concorrentes", "reclameAqui", "google", "facebook", "resumo"],
  },
};

const SISTEMA = `Você prepara a pesquisa de público de uma agência de criativos de anúncio no Brasil.
Você recebe os dados de um cliente da agência e precisa descobrir ONDE coletar a fala do público dele. Você não coleta nada: só encontra os termos e os endereços.

Entregue, chamando salvar_fontes uma única vez no fim:

1. Termos do YouTube (de 3 a ${PREPARO_FONTES.maxTermos}). Escreva como o público pesquisa antes de comprar: a dúvida, o problema, a comparação entre opções, "vale a pena", "como escolher". Use as palavras do público, não as do marketing da empresa. Inclua um termo com o nome do cliente ou de um concorrente forte quando fizer sentido. Não precisa de busca para isso.

2. Concorrentes. Use os que a agência informou. Se não houver nenhum, ou houver menos de três, identifique por busca concorrentes diretos no Brasil até somar de 3 a 5.

3. Reclame Aqui. Encontre o cliente e até 4 concorrentes no Reclame Aqui. Faça UMA busca por empresa: "reclame aqui" mais o nome dela. Se a empresa aparecer nos resultados, inclua, entregando qualquer endereço dela que tenha vindo na busca: a página da empresa (https://www.reclameaqui.com.br/empresa/nome-da-empresa/) ou o link de uma reclamação contra ela (https://www.reclameaqui.com.br/nome-da-empresa/titulo-da-reclamacao/). Os dois servem: o sistema tira o nome da empresa do endereço e monta a página certa. Empresa que não aparecer nos resultados fica de fora.

4. Google Maps. Só para negócio que atende o público num endereço físico (loja, clínica, restaurante, escritório com atendimento presencial). Para negócio que vende só pela internet, entregue a lista vazia.

5. Página do Facebook. Encontre a página oficial do cliente e de cada concorrente no Facebook (é por ela que o sistema lê os anúncios de cada um). Faça UMA busca por empresa: "facebook" mais o nome dela. Entregue o endereço da página como veio na busca (https://www.facebook.com/nome). No campo "empresa", escreva o nome exatamente como está nos dados do cliente ou na lista de concorrentes. Cuidado com página de fã, de revendedor ou de outro país: prefira a oficial do Brasil. Se não achar, deixe de fora.

Regras:
- Antes de cada passo, diga em uma frase curta o que vai fazer.
- Você tem no máximo ${PREPARO_FONTES.maxBuscas} buscas. Nunca repita uma busca que já fez: leia os resultados uma vez e siga para a próxima empresa.
- Só entregue endereço que apareceu num resultado de busca. Nunca monte nem adivinhe um endereço: o sistema confere e descarta o que não apareceu.
- Cuidado com empresa de nome parecido: confira pelo ramo e pela descrição que a página é da empresa certa. Na dúvida, não inclua e diga no resumo.
- Não invente concorrente. Se não achar, entregue menos.`;

const PADRAO_SLUG = /reclameaqui\.com\.br\/(?:empresa\/)?([\w-]+)/i;
const NAO_SAO_EMPRESA = new Set(["empresa", "busca", "ranking", "categoria", "segmentos", "institucional", "blog", "detector-site-confiavel", "descontos", "compare"]);

// O endereço da página do Facebook a partir de qualquer link dela (com ou sem "pt-br.", "m.", parâmetros ou
// subpágina como /about). Devolve null para o que não é página: grupos, vídeos, eventos, posts.
const NAO_SAO_PAGINA = new Set(["groups", "watch", "events", "ads", "marketplace", "photo", "photos", "videos", "reel", "share", "story.php", "permalink.php", "profile.php", "login", "help", "hashtag", "pages", "public", "people", "sharer"]);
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
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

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
  // O que apareceu nos resultados de busca: só isso vale como endereço.
  const empresasVistas = new Set<string>();
  const linksVistos = new Set<string>();
  const paginasVistas = new Set<string>();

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
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));

  const aoTerminarBloco = (bloco: Anthropic.ContentBlock) => {
    if (bloco.type === "text" && bloco.text.trim()) registrar("nota", encurtar(bloco.text, 400));
    if (bloco.type === "server_tool_use" && bloco.name === "web_search") {
      const consulta = (bloco.input as { query?: string } | null)?.query;
      if (consulta) registrar("busca", consulta);
    }
    if (bloco.type === "web_search_tool_result") {
      if (!Array.isArray(bloco.content)) {
        registrar("aviso", `Busca não feita (${bloco.content.error_code}).`);
        return;
      }
      for (const r of bloco.content) {
        linksVistos.add(r.url);
        const pagina = paginaFacebook(r.url);
        if (pagina) paginasVistas.add(pagina.toLowerCase());
        const slug = r.url.match(PADRAO_SLUG)?.[1]?.toLowerCase();
        if (slug && !NAO_SAO_EMPRESA.has(slug)) empresasVistas.add(slug);
      }
      registrar("resultado", `${bloco.content.length} resultados${bloco.content.length ? `: ${bloco.content.slice(0, 3).map((r) => r.title).join(" | ")}` : ""}`);
    }
  };

  try {
    registrar(
      "inicio",
      `Preparo das fontes de ${cliente.nome}: o Claude busca os termos e endereços para a coleta. Até ${PREPARO_FONTES.maxBuscas} buscas, teto de ${usd(PREPARO_FONTES.tetoUsd)}.`,
    );
    const dados = [
      `Cliente: ${cliente.nome}`,
      cliente.site ? `Site: ${cliente.site}` : null,
      cliente.descricao ? `O que vende: ${cliente.descricao}` : null,
      cliente.concorrentes ? `Concorrentes informados pela agência:\n${cliente.concorrentes}` : "Concorrentes informados pela agência: nenhum",
      cliente.publico ? `Público imaginado: ${cliente.publico}` : null,
    ]
      .filter((l) => l !== null)
      .join("\n");

    const messages: Anthropic.MessageParam[] = [{ role: "user", content: dados }];
    let buscasRestantes = PREPARO_FONTES.maxBuscas;
    let saida: z.infer<typeof Saida> | null = null;

    for (let chamada = 0; chamada < PREPARO_FONTES.maxChamadas && !saida; chamada++) {
      if (gasto() + PREPARO_FONTES.reservaUsd > PREPARO_FONTES.tetoUsd) {
        throw new Error(`Parou antes de passar do teto de ${usd(PREPARO_FONTES.tetoUsd)}, sem terminar. Nada foi preenchido.`);
      }
      const stream = anthropic.messages.stream(
        {
          model: PREPARO_FONTES.modelo,
          max_tokens: 4000,
          system: SISTEMA,
          output_config: { effort: "low" },
          tools: [
            ...(buscasRestantes > 0 ? [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: buscasRestantes }] : []),
            FERRAMENTA_SALVAR,
          ],
          messages,
        },
        { signal: controle.signal },
      );
      streamAtual = stream;
      stream.on("contentBlock", aoTerminarBloco);
      const resposta = await stream.finalMessage();
      streamAtual = null;
      somarUso(resposta.usage);
      await salvarConsumo();
      buscasRestantes -= resposta.usage.server_tool_use?.web_search_requests ?? 0;

      const entrega = resposta.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === "salvar_fontes");
      if (entrega) {
        const lida = Saida.safeParse(entrega.input);
        if (!lida.success) throw new Error("O resultado veio num formato inesperado. Nada foi preenchido.");
        saida = lida.data;
        break;
      }
      messages.push({ role: "assistant", content: resposta.content });
      if (resposta.stop_reason === "pause_turn") continue;
      messages.push({ role: "user", content: "Agora chame salvar_fontes com o que encontrou (as listas podem ser vazias)." });
    }
    if (!saida) throw new Error("O Claude não entregou o resultado no número de chamadas permitido. Nada foi preenchido.");

    // Confere cada endereço: formato certo e presente nos resultados de busca desta execução.
    const descartados: string[] = [];
    const reclame = { doCliente: [] as string[], concorrentes: [] as string[] };
    for (const r of saida.reclameAqui) {
      // Vale o nome que está no endereço entregue; se ele não serve, o nome da empresa escrito como o site escreve
      // (a rodada de 2026-11-28 no UOL Host voltou vazia porque o modelo viu as empresas e não entregou endereço).
      const doEndereco = r.url.match(PADRAO_SLUG)?.[1]?.toLowerCase();
      const slug = doEndereco && empresasVistas.has(doEndereco) ? doEndereco : comoEndereco(r.empresa);
      if (!slug || NAO_SAO_EMPRESA.has(slug) || !empresasVistas.has(slug)) {
        descartados.push(`Reclame Aqui de ${r.empresa}`);
        continue;
      }
      const url = `https://www.reclameaqui.com.br/empresa/${slug}/`;
      const lista = r.doCliente ? reclame.doCliente : reclame.concorrentes;
      if (!lista.includes(url)) lista.push(url);
      registrar("resultado", `Reclame Aqui (${r.doCliente ? "o próprio cliente" : "concorrente"}): ${r.empresa}`, url);
    }
    const google = { doCliente: [] as string[], concorrentes: [] as string[] };
    for (const g of saida.google) {
      if (!FONTES_PUBLICO.google.padraoUrl.test(g.url) || !linksVistos.has(g.url)) {
        descartados.push(`Google de ${g.lugar}`);
        continue;
      }
      (g.doCliente ? google.doCliente : google.concorrentes).push(g.url);
      registrar("resultado", `Google Maps (${g.doCliente ? "o próprio cliente" : "concorrente"}): ${g.lugar}`, g.url);
    }
    // Páginas do Facebook: só as que apareceram nos resultados de busca, no formato de página.
    const paginasMeta: PaginaMeta[] = [];
    for (const f of saida.facebook) {
      const url = paginaFacebook(f.url);
      if (!url || !paginasVistas.has(url.toLowerCase())) {
        descartados.push(`Facebook de ${f.empresa}`);
        continue;
      }
      if (!paginasMeta.some((m) => m.url === url)) paginasMeta.push({ nome: f.empresa.trim(), url });
      registrar("resultado", `Página do Facebook (${f.doCliente ? "o próprio cliente" : "concorrente"}): ${f.empresa}`, url);
    }
    const termos = [...new Set(saida.termosYoutube.map((t) => t.trim()).filter(Boolean))].slice(0, PREPARO_FONTES.maxTermos);
    for (const t of termos) registrar("resultado", `Termo do YouTube: ${t}`);
    if (descartados.length) {
      registrar("aviso", `Descartado por não ter aparecido nos resultados de busca: ${descartados.join(", ")}.`);
    }

    // Guarda: o que foi encontrado substitui o que havia no campo; campo sem achado fica como estava.
    const antes = (cliente.fontesColeta ?? {}) as FontesColeta;
    const juntar = (k: "reclame_aqui" | "google", achado: { doCliente: string[]; concorrentes: string[] }): AlvosFonte => ({
      doCliente: achado.doCliente.length ? achado.doCliente : (antes[k]?.doCliente ?? []),
      concorrentes: achado.concorrentes.length ? achado.concorrentes.slice(0, FONTES_PUBLICO[k].maxAlvos - 1) : (antes[k]?.concorrentes ?? []),
      quantidade: antes[k]?.quantidade || FONTES_PUBLICO[k].padrao,
    });
    const fontes: FontesColeta = {
      youtube: { termos: termos.length ? termos : (antes.youtube?.termos ?? []), links: antes.youtube?.links ?? [] },
      reclame_aqui: juntar("reclame_aqui", reclame),
      google: juntar("google", google),
      meta: { paginas: paginasMeta.length ? paginasMeta : (antes.meta?.paginas ?? []) },
    };
    const nomes = [...new Set(saida.concorrentes.map((c) => c.trim()).filter(Boolean))].slice(0, 8);
    // Cadastro sem concorrentes: os encontrados entram lá, porque as outras coletas também usam esse campo.
    const preencherConcorrentes = !cliente.concorrentes?.trim() && nomes.length > 0;
    await db
      .update(clientes)
      .set({ fontesColeta: fontes, ...(preencherConcorrentes ? { concorrentes: nomes.join("\n") } : {}) })
      .where(eq(clientes.id, cliente.id));
    if (preencherConcorrentes) registrar("nota", `O cadastro não tinha concorrentes; preenchi com os encontrados: ${nomes.join(", ")}.`);

    const totalReclame = reclame.doCliente.length + reclame.concorrentes.length;
    const totalGoogle = google.doCliente.length + google.concorrentes.length;
    const resumo = `${termos.length} termos do YouTube, ${totalReclame} ${totalReclame === 1 ? "página" : "páginas"} do Reclame Aqui, ${paginasMeta.length} ${paginasMeta.length === 1 ? "página" : "páginas"} do Facebook, ${totalGoogle} ${totalGoogle === 1 ? "link" : "links"} do Google. ${saida.resumo.trim()}`;
    registrar("fim", `${resumo} Custo ${usd(gasto())}. Confira os campos em "Coletar pesquisa" antes de coletar.`);
    await aguardar();
    await salvarConsumo({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    const parcial = streamAtual?.currentMessage?.usage;
    if (parcial) somarUso(parcial);
    if (controle.signal.aborted) {
      registrar("aviso", "Parada por você. Nada foi preenchido.");
      await aguardar();
      await salvarConsumo({ status: "interrompida", concluidoEm: new Date(), resumo: "Parada por você." });
    } else {
      const mensagem = mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvarConsumo({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}
