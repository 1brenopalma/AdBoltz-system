import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { and, eq, ne, notLike } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { clientes, evidencias, execucoes, type Cliente } from "@/db/schema";
import { custoUsd, type Consumo } from "@/lib/precos";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, encurtar, mensagemDeErro, normalizar, usd } from "@/lib/execucao-util";
import { lerPagina } from "@/lib/leitor-site";

// Coleta de sites e notícias, em etapas (uma por categoria).
// Em cada etapa o Claude busca e lê páginas e, no fim, entrega os trechos literais com link.
// A busca é a ferramenta de servidor do Claude; a leitura de página é do próprio sistema (`ler_pagina`, feita por
// src/lib/leitor-site.ts, D50): lê qualquer endereço público, inclusive os que a ferramenta do Claude recusa.
// Não analisa nada; a análise é uma etapa separada que lê as evidências guardadas.
// Cada busca, leitura e trecho vira um evento mostrado na tela em tempo real.

export const COLETA_WEB = {
  modelo: "claude-opus-5-5",
  // Limite do Breno (2026-11-09): nunca mais de US$ 1 por coleta.
  tetoUsd: 1.0,
  // Cada parte marcada (D48) soma este valor ao teto da coleta, até o limite acima.
  tetoPorParteUsd: 0.3,
  // Antes de cada chamada, reserva este valor (ou o maior custo de chamada já visto, se maior).
  // Se gasto + reserva passar do teto, a coleta para antes de chamar. Com teto pequeno (uma parte), a reserva é a metade.
  reservaMinimaUsd: 0.2,
  buscasPorCategoria: 5,
  leiturasPorCategoria: 4,
  // Tamanho máximo de cada página lida, em tokens. Corta o custo de páginas enormes.
  tokensPorPagina: 6000,
  estimativaMinUsd: 0.4,
  estimativaMaxUsd: 1.0,
  // Cada leitura de página é uma volta a mais na conversa (busca, 4 leituras, entrega e folga).
  chamadasPorCategoria: 8,
};

// As partes da coleta pela navegação (D48). Cada uma é uma linha marcável no cartão "Coletar pesquisa":
// site do cliente e sites dos concorrentes (o que o mercado promete), notícias e mercado (contexto).
// A antiga etapa "Falas do público" saiu: repetia, com meia dúzia de trechos, o que YouTube, Reclame Aqui e Google
// trazem às dezenas. A ordem importa: se o teto cortar a coleta, o que fica de fora são as últimas.
export function tetoDaColetaWeb(partes: number): number {
  return Math.min(COLETA_WEB.tetoUsd, Math.max(1, partes) * COLETA_WEB.tetoPorParteUsd);
}

export const CATEGORIAS = [
  {
    fonte: "site_cliente",
    nome: "Site do cliente",
    pedido:
      "Leia o site do cliente: página inicial, planos ou preços, garantias, sobre e a página de depoimentos ou avaliações, se houver. Extraia promessa principal, oferta, preços, garantias, provas (números) e a quem fala. Depoimentos e avaliações de clientes publicados no site: copie a fala literal de cada pessoa, um trecho por pessoa, e diga na observação que é fala de cliente. Só busque se não chegar às páginas pelo link.",
  },
  {
    fonte: "concorrente",
    nome: "Sites dos concorrentes",
    pedido:
      "Leia os sites dos concorrentes informados no cadastro do cliente (são esses, não outros) e extraia, das páginas deles, promessa, oferta, preço, garantia e diferencial de cada um. Só se nenhum concorrente foi informado, identifique por busca de 3 a 5 concorrentes diretos no Brasil.",
  },
  {
    fonte: "noticia",
    nome: "Notícias",
    pedido:
      "Encontre notícias dos últimos 12 meses no nicho que mexam com o bolso, o problema ou o desejo de quem compra.",
  },
  {
    fonte: "mercado",
    nome: "Mercado e tendências",
    pedido:
      "Encontre dados e tendências do setor no Brasil: tamanho, crescimento, comportamento de compra, mudanças recentes.",
  },
] as const;

const SalvarEvidencias = z.object({
  itens: z.array(
    z.object({
      url: z.string(),
      titulo: z.string(),
      trecho: z.string(),
      observacao: z.string(),
    }),
  ),
  resumo: z.string(),
});

const SISTEMA = `Você é pesquisador de mercado de uma agência de criativos de anúncio no Brasil.
Sua tarefa é só COLETAR evidências brutas sobre uma categoria por vez. Não analise e não escreva conclusões.

Regras:
- Antes de cada passo, diga em uma frase curta o que vai fazer agora (ex.: "Agora vou ler a página de preços da Hostinger.").
- Você tem poucas buscas e poucas leituras de página por categoria. Use bem: prefira abrir as páginas mais promissoras.
- Para abrir uma página use ler_pagina. Ela lê qualquer endereço público, inclusive o site do cliente e os dos concorrentes, e devolve o texto da página e a lista de links dela. Para ir mais fundo num site (preços, planos, sobre, depoimentos), use os links devolvidos.
- Abra endereços que já apareceram: no pedido, nos resultados de busca ou na lista de links de uma página lida. Não monte nem adivinhe endereço (ex.: site.com.br/planos), porque a leitura falha e gasta uma das suas tentativas.
- Quando o pedido traz o site do cliente, comece lendo esse endereço: não troque o site do cliente por sites de terceiros que falam dele.
- Se uma página não abrir, a ferramenta diz o motivo. Não tente de novo o mesmo endereço: siga para outro.
- Ao terminar a categoria, chame salvar_evidencias UMA única vez, com todos os trechos.
- Cada trecho é copiado exatamente como está na página: mesmas palavras, sem parafrasear, sem traduzir, sem corrigir. Até uns 600 caracteres. Tire os trechos de páginas que você abriu com ler_pagina, porque o sistema confere se o trecho existe no texto lido.
- Meta: de 5 a 8 trechos úteis e variados na categoria. Não invente nada: se não encontrar, entregue menos.`;

const FERRAMENTA_SALVAR: Anthropic.Tool = {
  name: "salvar_evidencias",
  description: "Entrega os trechos coletados nesta categoria, cada um com o link de origem. Chame uma vez, no final.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      itens: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            url: { type: "string", description: "Link exato da página de onde o trecho saiu." },
            titulo: { type: "string", description: "Título da página ou nome do site." },
            trecho: { type: "string", description: "Texto copiado exatamente como está na página." },
            observacao: {
              type: "string",
              description: "Em uma frase: de quem é e por que importa (ex.: 'Concorrente X, preço do plano básico').",
            },
          },
          required: ["url", "titulo", "trecho", "observacao"],
        },
      },
      resumo: { type: "string", description: "Uma ou duas frases: o que cobriu e o que ficou faltando." },
    },
    required: ["itens", "resumo"],
  },
};

const FERRAMENTA_LER: Anthropic.Tool = {
  name: "ler_pagina",
  description:
    "Abre uma página da web e devolve o título, o texto e os links dela. Lê qualquer endereço público. Use para ler o site do cliente, os sites dos concorrentes e as páginas achadas na busca.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: { url: { type: "string", description: "Endereço completo da página, com https://." } },
    required: ["url"],
  },
};

const ERROS_BUSCA: Record<string, string> = {
  max_uses_exceeded: "limite de buscas da etapa atingido",
  too_many_requests: "muitas buscas seguidas, a API pediu para esperar",
  unavailable: "busca indisponível no momento",
  query_too_long: "busca longa demais",
  invalid_tool_input: "busca mal formada",
  request_too_large: "pedido grande demais",
};

function dadosDoCliente(c: Cliente): string {
  const linhas = [
    `Cliente: ${c.nome}`,
    c.site ? `Site: ${c.site}` : "Site: não informado (encontre pela busca)",
    c.descricao ? `O que vende: ${c.descricao}` : null,
    c.concorrentes ? `Concorrentes que o cliente já conhece:\n${c.concorrentes}` : null,
    c.publico ? `Público imaginado: ${c.publico}` : null,
  ];
  return linhas.filter((l) => l !== null).join("\n");
}


function trechoVerificado(url: string, trecho: string, paginas: Map<string, string>): boolean {
  const alvo = normalizar(trecho);
  if (alvo.length < 15) return false;
  if (paginas.get(url)?.includes(alvo)) return true;
  for (const texto of paginas.values()) if (texto.includes(alvo)) return true;
  return false;
}




class TetoAtingido extends Error {}

export async function executarColetaWeb(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, execucao.clienteId));
  if (!cliente) return;

  // As partes pedidas (D48). Sem a lista (coleta iniciada pelo chat ou execução antiga), roda todas.
  const pedido = (execucao.parametros ?? {}) as { categorias?: string[]; tetoUsd?: number };
  const categorias = CATEGORIAS.filter((c) => !pedido.categorias?.length || pedido.categorias.includes(c.fonte));
  const teto = pedido.tetoUsd ?? COLETA_WEB.tetoUsd;
  const reservaMinima = Math.min(COLETA_WEB.reservaMinimaUsd, teto / 2);

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const anthropic = new Anthropic();
  const paginas = new Map<string, string>();
  const urlPorLeitura = new Map<string, string>();
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  let leituras = 0;
  let salvas = 0;
  let verificadas = 0;
  let maiorChamadaUsd = 0;
  const resumos: string[] = [];
  let streamAtual: ReturnType<typeof anthropic.messages.stream> | null = null;

  // Leituras pelo navegador pago (quando a leitura direta não serve) entram no gasto e no teto.
  let gastoLeituras = 0;
  const gasto = () => custoUsd(COLETA_WEB.modelo, consumo) + gastoLeituras;

  // Lê uma página pedida pelo Claude, registra o passo e devolve o que vai para ele como resultado.
  const lerParaOClaude = async (endereco: string): Promise<{ texto: string; erro: boolean }> => {
    registrar("leitura", endereco, endereco);
    try {
      const pagina = await lerPagina(endereco, controle.signal);
      gastoLeituras += pagina.custoUsd;
      leituras++;
      // O texto inteiro fica guardado para conferir os trechos, pelo endereço pedido e pelo endereço final.
      const inteiro = normalizar(pagina.texto);
      paginas.set(endereco, inteiro);
      paginas.set(pagina.url, inteiro);
      const mil = Math.max(1, Math.round(pagina.texto.length / 1000));
      registrar(
        "pagina",
        pagina.via === "direta"
          ? `Página lida: ${pagina.titulo} (${mil} mil caracteres)`
          : `Página lida pelo navegador: ${pagina.titulo} (${mil} mil caracteres; a leitura direta falhou: ${pagina.motivoNavegador}; custo ${usd(pagina.custoUsd)})`,
        pagina.url,
      );
      const limite = COLETA_WEB.tokensPorPagina * 4;
      return {
        erro: false,
        texto: [
          `Endereço: ${pagina.url}`,
          `Título: ${pagina.titulo}`,
          "",
          "# TEXTO DA PÁGINA",
          pagina.texto.length > limite ? `${pagina.texto.slice(0, limite)}\n[texto cortado aqui]` : pagina.texto,
          "",
          "# LINKS DA PÁGINA",
          ...pagina.links.map((l) => `- ${l.texto}: ${l.url}`),
        ].join("\n"),
      };
    } catch (erro) {
      if (controle.signal.aborted) throw erro;
      gastoLeituras += (erro as { custoUsd?: number }).custoUsd ?? 0;
      leituras++;
      const mensagem = erro instanceof Error ? erro.message : String(erro);
      registrar("aviso", mensagem, endereco);
      return { erro: true, texto: `${mensagem} Não tente este endereço de novo.` };
    }
  };

  const somarUso = (u: Anthropic.Usage) => {
    consumo.entrada += u.input_tokens;
    consumo.saida += u.output_tokens;
    consumo.cacheEscrita += u.cache_creation_input_tokens ?? 0;
    consumo.cacheLeitura += u.cache_read_input_tokens ?? 0;
    consumo.buscas += u.server_tool_use?.web_search_requests ?? 0;
  };

  const salvarConsumo = async (extra: Partial<typeof execucoes.$inferInsert> = {}) => {
    await db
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
  };

  // Traduz cada bloco que termina no streaming em um evento legível.
  const aoTerminarBloco = (bloco: Anthropic.ContentBlock) => {
    switch (bloco.type) {
      case "text": {
        if (bloco.text.trim()) registrar("nota", encurtar(bloco.text, 500));
        break;
      }
      case "server_tool_use": {
        const entrada = (bloco.input ?? {}) as { query?: string; url?: string };
        if (bloco.name === "web_search" && entrada.query) {
          registrar("busca", entrada.query);
        } else if (bloco.name === "web_fetch" && entrada.url) {
          urlPorLeitura.set(bloco.id, entrada.url);
          registrar("leitura", entrada.url, entrada.url);
        }
        break;
      }
      case "web_search_tool_result": {
        if (Array.isArray(bloco.content)) {
          const titulos = bloco.content.slice(0, 3).map((r) => r.title).join(" | ");
          registrar("resultado", `${bloco.content.length} resultados${titulos ? `: ${titulos}` : ""}`);
        } else {
          const motivo = ERROS_BUSCA[bloco.content.error_code] ?? bloco.content.error_code;
          registrar("aviso", `Busca não feita: ${motivo}`);
        }
        break;
      }
      case "web_fetch_tool_result": {
        if (bloco.content.type === "web_fetch_result") {
          const fonte = bloco.content.content.source;
          const titulo = bloco.content.content.title ?? bloco.content.url;
          if (fonte.type === "text") {
            paginas.set(bloco.content.url, normalizar(fonte.data));
            const mil = Math.max(1, Math.round(fonte.data.length / 1000));
            registrar("pagina", `Página lida: ${titulo} (${mil} mil caracteres)`, bloco.content.url);
          } else {
            registrar("pagina", `PDF lido: ${titulo} (trechos dele não podem ser verificados)`, bloco.content.url);
          }
        } else {
          const url = urlPorLeitura.get(bloco.tool_use_id);
          registrar("aviso", `Não consegui ler a página (${bloco.content.error_code})`, url);
        }
        break;
      }
    }
  };

  const salvarItens = async (fonte: string, itens: z.infer<typeof SalvarEvidencias>["itens"]) => {
    for (const item of itens) {
      const verificado = trechoVerificado(item.url, item.trecho, paginas);
      await db.insert(evidencias).values({
        clienteId: cliente.id,
        execucaoId,
        fonte,
        url: item.url,
        titulo: item.titulo,
        trecho: item.trecho,
        observacao: item.observacao,
        verificado,
      });
      salvas++;
      if (verificado) verificadas++;
      registrar(
        "evidencia",
        `${verificado ? "Trecho salvo e verificado" : "Trecho salvo, sem verificação"}: ${item.observacao}`,
        item.url,
      );
    }
  };

  // Uma chamada à API, com trava de custo antes e registro de consumo depois.
  const chamar = async (params: Anthropic.MessageCreateParamsNonStreaming) => {
    const reserva = Math.max(reservaMinima, maiorChamadaUsd);
    if (gasto() + reserva > teto) throw new TetoAtingido();
    const antes = gasto();
    const stream = anthropic.messages.stream(params, { signal: controle.signal });
    streamAtual = stream;
    stream.on("contentBlock", aoTerminarBloco);
    const resposta = await stream.finalMessage();
    streamAtual = null;
    somarUso(resposta.usage);
    maiorChamadaUsd = Math.max(maiorChamadaUsd, gasto() - antes);
    await salvarConsumo();
    return resposta;
  };

  const dados = dadosDoCliente(cliente);
  registrar(
    "inicio",
    `Coleta de ${cliente.nome} iniciada: ${categorias.length} ${categorias.length === 1 ? "etapa" : "etapas"} (${categorias.map((c) => c.nome).join(", ")}), até ${COLETA_WEB.buscasPorCategoria} buscas e ${COLETA_WEB.leiturasPorCategoria} páginas por etapa, teto de ${usd(teto)}.`,
  );

  try {
    for (const [indice, categoria] of categorias.entries()) {
      registrar("etapa", `Etapa ${indice + 1} de ${categorias.length}: ${categoria.nome}`);
      let buscasRestantes: number = COLETA_WEB.buscasPorCategoria;
      let leiturasRestantes: number = COLETA_WEB.leiturasPorCategoria;
      const messages: Anthropic.MessageParam[] = [
        { role: "user", content: `${dados}\n\nCategoria desta etapa: ${categoria.nome}.\n${categoria.pedido}` },
      ];

      for (let chamada = 0; chamada < COLETA_WEB.chamadasPorCategoria; chamada++) {
        const ferramentas: Anthropic.MessageCreateParams["tools"] = [
          ...(buscasRestantes > 0
            ? [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: buscasRestantes }]
            : []),
          ...(leiturasRestantes > 0 ? [FERRAMENTA_LER] : []),
          FERRAMENTA_SALVAR,
        ];
        const resposta = await chamar({
          model: COLETA_WEB.modelo,
          max_tokens: 8000,
          system: SISTEMA,
          output_config: { effort: "low" },
          cache_control: { type: "ephemeral" },
          tools: ferramentas,
          messages,
        });
        buscasRestantes -= resposta.usage.server_tool_use?.web_search_requests ?? 0;

        const entrega = resposta.content.find(
          (b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === "salvar_evidencias",
        );
        if (entrega) {
          const entrada = SalvarEvidencias.safeParse(entrega.input);
          if (entrada.success) {
            // Coletar de novo substitui (D48): os trechos antigos desta parte saem quando os novos chegam.
            // Trechos de arquivo (falas enviadas ou coletadas) têm outro endereço e ficam.
            if (entrada.data.itens.length > 0) {
              await db
                .delete(evidencias)
                .where(
                  and(
                    eq(evidencias.clienteId, cliente.id),
                    eq(evidencias.fonte, categoria.fonte),
                    ne(evidencias.execucaoId, execucaoId),
                    notLike(evidencias.url, "/api/clientes/%"),
                  ),
                );
            }
            await salvarItens(categoria.fonte, entrada.data.itens);
            if (entrada.data.resumo.trim()) resumos.push(`${categoria.nome}: ${entrada.data.resumo.trim()}`);
          } else {
            registrar("aviso", `A entrega da etapa ${categoria.nome} veio em formato inválido e foi descartada.`);
          }
          break;
        }

        messages.push({ role: "assistant", content: resposta.content });
        // Páginas pedidas pelo Claude: o sistema lê e devolve o texto. Passou do limite da etapa, devolve o aviso.
        const pedidos = resposta.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === "ler_pagina");
        if (pedidos.length > 0) {
          const resultados: Anthropic.ToolResultBlockParam[] = [];
          for (const pedidoDeLeitura of pedidos) {
            const endereco = String((pedidoDeLeitura.input as { url?: unknown } | null)?.url ?? "");
            if (leiturasRestantes <= 0) {
              resultados.push({
                type: "tool_result",
                tool_use_id: pedidoDeLeitura.id,
                is_error: true,
                content: "Limite de páginas desta etapa atingido. Chame salvar_evidencias com o que já tem.",
              });
              continue;
            }
            leiturasRestantes--;
            const lida = await lerParaOClaude(endereco);
            resultados.push({ type: "tool_result", tool_use_id: pedidoDeLeitura.id, is_error: lida.erro, content: lida.texto });
          }
          await salvarConsumo();
          messages.push({ role: "user", content: resultados });
          continue;
        }
        if (resposta.stop_reason === "pause_turn") continue;
        if (resposta.stop_reason === "end_turn") {
          messages.push({
            role: "user",
            content: "Agora chame salvar_evidencias com os trechos que encontrou nesta categoria (pode ser lista vazia).",
          });
          continue;
        }
        break;
      }
      await salvarConsumo();
    }

    registrar("fim", `Coleta concluída: ${salvas} trechos salvos, ${verificadas} verificados, custo ${usd(gasto())}.`);
    await aguardar();
    await salvarConsumo({
      status: "concluida",
      concluidoEm: new Date(),
      resumo: [`${salvas} evidências salvas, ${verificadas} verificadas.`, ...resumos].join("\n"),
    });
  } catch (erro) {
    // Parada pelo botão: guarda o consumo parcial da chamada cortada (estimado pelo que já chegou).
    if (controle.signal.aborted) {
      const parcial = streamAtual?.currentMessage?.usage;
      if (parcial) somarUso(parcial);
      registrar("aviso", `Parada por você. ${salvas} trechos já salvos ficam guardados.`);
      await aguardar();
      await salvarConsumo({
        status: "interrompida",
        concluidoEm: new Date(),
        resumo: [`Parada por você. ${salvas} evidências salvas, ${verificadas} verificadas.`, ...resumos].join("\n"),
      });
    } else if (erro instanceof TetoAtingido) {
      registrar("aviso", `Parou antes de passar do teto de ${usd(teto)}. Gasto: ${usd(gasto())}.`);
      await aguardar();
      await salvarConsumo({
        status: "concluida",
        concluidoEm: new Date(),
        resumo: [
          `Parou antes de passar do teto de ${usd(teto)}. ${salvas} evidências salvas, ${verificadas} verificadas.`,
          ...resumos,
        ].join("\n"),
      });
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
