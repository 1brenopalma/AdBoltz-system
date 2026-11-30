import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { analises, clientes, direcoes, evidencias, execucoes, lotes, metodos } from "@/db/schema";
import type { AnaliseGuardada } from "@/lib/analise";
import type { MetadadosAnuncio } from "@/lib/coleta-meta";
import { custoUsd, PRECOS, type Consumo } from "@/lib/precos";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, mensagemDeErro, usd } from "@/lib/execucao-util";
import { blocoCampanha } from "@/lib/campanha";
import { blocoAprendizado, escolhasDeFormato } from "@/lib/aprendizado-formato";
import { leitorDeItens } from "@/lib/json-parcial";
import { codigosDosFormatos, formatosDoPedido, MIDIAS_DO_FORMATO, partesDoFormato, serveParaMidia } from "@/lib/formato-anuncio";
import type { FormatoAnuncio } from "@/db/schema";

// Direção do lote: o Claude propõe N criativos (o que será escrito) a partir do método,
// das regras do cliente, da última análise e dos anúncios dos concorrentes. O Breno aprova antes da escrita.

export const DIRECAO = {
  modelo: "claude-opus-5-5",
  maxTokensSaida: 12000,
  anunciosDeReferencia: 15,
};

// Mídia do criativo. No banco e no pedido guardado o campo ainda se chama "formato"/"formatos" (nome antigo);
// "formato", no vocabulário da AdBoltz, é o formato de anúncio (src/lib/formato-anuncio.ts).
// As mídias que se pode pedir (D43): estático, carrossel e vídeo. Se o vídeo é falado ou narrado, quem diz é o
// formato de anúncio escolhido, não a mídia.
export const MIDIAS = {
  estatico: "Estático",
  carrossel: "Carrossel",
  video: "Vídeo",
} as const;
export type Midia = keyof typeof MIDIAS;

// Nome de qualquer mídia guardada, inclusive as duas antigas (D27), que continuam em pautas e pedidos já feitos.
export const NOME_MIDIA: Record<string, string> = { ...MIDIAS, video_falado: "Vídeo falado", video_narrado: "Vídeo narrado" };

export const DURACOES = ["20 a 30 s", "45 a 60 s"] as const;

export const NIVEIS_CONSCIENCIA = [
  "inconsciente do problema",
  "consciente do problema",
  "consciente da solução",
  "consciente do produto",
  "pronto para comprar",
] as const;

export type PedidoLote = {
  quantidade: number;
  // As mídias permitidas (o nome do campo é antigo).
  formatos: Midia[];
  // Formatos de anúncio que valem neste lote (ids). Vazio = todos os ativos.
  formatosAnuncio?: string[];
  duracoes: string[];
  // Só em lotes antigos (D32): as estruturas de vídeo foram absorvidas pelo esqueleto do formato.
  estruturas?: string[];
  // Campanha do lote (Black Friday...). Vazio = criativos da base.
  campanhaId?: string | null;
  observacao: string;
};

// Pior caso: entrada estimada mais a saída máxima.
export function custoMaximoDirecao(tokensEntrada: number): number {
  const p = PRECOS[DIRECAO.modelo];
  return (p.entrada * tokensEntrada + p.saida * DIRECAO.maxTokensSaida) / 1_000_000;
}

const PautaProposta = z.object({
      midia: z.enum(["video", "estatico", "carrossel"]),
      formatoSugerido: z
        .string()
        .describe("O código do formato de anúncio que você sugere para esta pauta, entre os permitidos para a mídia (F1, F2...). Texto vazio se nenhum servir à mídia."),
      formatosAlternativos: z
        .array(z.string())
        .describe("Até dois outros códigos de formato que também serviriam bem a esta pauta, diferentes do sugerido. Lista vazia se não houver."),
      duracao: z.string().describe("Uma das durações pedidas para vídeo; texto vazio para estático e carrossel."),
      persona: z
        .string()
        .describe("O nome de uma persona da análise, copiado exatamente. Texto vazio se a análise não trouxer personas."),
      dor: z
        .string()
        .describe("A dor, o desejo ou a objeção da análise que este criativo ataca, em uma frase, com as palavras do público quando houver."),
      forcaDaDor: z.string().describe("A força desse item na análise, copiada dela: alta, media ou baixa."),
      publico: z.string().describe("Quem exatamente dentro da persona, em uma frase."),
      consciencia: z.enum(NIVEIS_CONSCIENCIA),
      angulo: z.string().describe("A ideia central do criativo, em uma frase."),
      tipoGancho: z.string().describe("Ex.: filtro + promessa, pergunta do público, número concreto, frase literal de reclamação."),
      inicioGancho: z
        .string()
        .describe("As primeiras palavras do gancho (até 15), já com o produto ou a categoria no começo. Não pode depender do formato: o Breno pode trocar o formato sugerido."),
      promessa: z.string().describe("O que a pessoa ganha, sustentado pelos fatos do cliente."),
      evidencias: z.array(z.string()).describe("Códigos E1, E2... da análise que sustentam o criativo."),
      porque: z.string().describe("Por que este criativo, em uma frase: que dor, desejo ou objeção ataca e como foge da saturação."),
});
const SaidaDirecao = z.object({ direcoes: z.array(PautaProposta) });

const SISTEMA = `Você é diretor de criação de uma agência de criativos de anúncio para Meta Ads no Brasil.
Sua tarefa agora é só a DIREÇÃO de um lote de criativos: decidir o que cada um vai dizer, antes de qualquer texto ser escrito.
Siga o método da agência e as regras do cliente que vêm no pedido. Fatos da oferta (preço, taxa, parcela, prazo, garantia, condição, resultado prometido) só da análise; cite os códigos das evidências. Quem fala no anúncio e a situação encenada são livres e não precisam de evidência.
Entregue exatamente a quantidade pedida, distribuindo entre as mídias e durações pedidas.
Você propõe a PAUTA de cada criativo (persona, ângulo, gancho, promessa) e SUGERE o formato de anúncio. Quem escolhe o formato é o Breno, na revisão: por isso a pauta e o começo do gancho têm que funcionar sem depender do formato sugerido (nada de "esse comentário", "olha essa conta", "nesse quadro").
A dor vem antes da variedade. Cada criativo parte de UMA dor, desejo ou objeção da análise, e a força dela decide se a pauta existe:
- Comece pelas dores, desejos e objeções de força alta e pelas personas de força alta. Elas recebem a maior parte do lote.
- Item de força média só entra depois que os de força alta já têm criativo, e no máximo em um quarto do lote (arredondado para baixo; num lote de até 3, nenhum).
- Item de força baixa não vira criativo. Persona de força baixa também não.
- Prefira o item sustentado por fala do público (evidências de fonte "publico") ao sustentado só por notícia, mercado ou site.
- É melhor repetir uma persona forte com outra dor, outro ângulo e outro gancho do que trocar para uma persona fraca só para variar. Nunca troque uma dor forte por uma fraca em nome da diversidade.
- Em cada criativo, diga qual é o item (campo dor) e a força dele na análise (campo forcaDaDor), sem inflar.
Dentro disso, a diversidade é obrigatória, em três eixos: persona, mensagem e formato de anúncio.
- Persona: espalhe o lote entre as personas de força alta; as de força média entram dentro do limite acima. Sem personas na análise, varie pelo público.
- Mensagem: dois criativos não podem repetir a mesma combinação de persona, ângulo e tipo de gancho, nem a mesma combinação de nível de consciência, ângulo e tipo de gancho.
- Formato de anúncio: sugira para cada criativo o formato que melhor entrega aquela mensagem para aquela persona, entre os permitidos para a mídia, e dê até duas alternativas. Não repita o formato sugerido no lote enquanto houver outro permitido que sirva bem. A mídia tem que combinar com o formato sugerido: formato sem ninguém falando para a câmera pede vídeo narrado; formato com alguém falando pede vídeo falado.
- Se o pedido trouxer os formatos que o Breno escolheu em pautas anteriores, aprenda com eles: para pautas parecidas (mesma persona, nível de consciência ou tipo de gancho), sugira o que ele costuma escolher e evite o que ele costuma trocar. As escolhas deste cliente pesam mais que as de outros clientes. Mesmo assim, não repita formato no lote, e pelo menos uma sugestão do lote deve ser um formato que ele ainda não escolheu, para o lote não ficar sempre igual.
Dê preferência ao que o público diz com as próprias palavras (frases e evidências de fala do público) para escolher ângulo e gancho.
Fuja das mensagens marcadas como saturação e do que os anúncios dos concorrentes já repetem.
Se o pedido trouxer uma CAMPANHA, o lote inteiro é dela: cada criativo vende a oferta da campanha, por ângulos diferentes, e segue as regras dela. A base (análise e evidências) continua valendo para público, dores e objeções.`;

function blocoFormatos(lista: { codigo: string; formato: FormatoAnuncio }[]): string {
  if (lista.length === 0) return "Nenhum (deixe o formato de anúncio vazio).";
  return lista
    .map(
      ({ codigo, formato: f }) =>
        `[${codigo}] ${f.nome} (${MIDIAS_DO_FORMATO[f.midia as keyof typeof MIDIAS_DO_FORMATO] ?? f.midia}): ${f.comoExecutar}${partesDoFormato(f) ? ` Partes do vídeo: ${partesDoFormato(f)!.map((x) => x.rotulo).join(", ")}.` : ""}`,
    )
    .join("\n");
}

function blocoAnuncios(lista: { titulo: string | null; trecho: string; metadados: unknown }[]): string {
  if (lista.length === 0) return "Nenhum anúncio de concorrente coletado.";
  return lista
    .map((a) => {
      const m = a.metadados as MetadadosAnuncio | null;
      const cabeca = [m?.anunciante ?? a.titulo, m?.diasNoAr != null ? `${m.diasNoAr} dias no ar` : null, m?.formato]
        .filter(Boolean)
        .join(" · ");
      return `- [${cabeca}] ${a.trecho.replace(/\s+/g, " ").slice(0, 300)}`;
    })
    .join("\n");
}

export async function montarEntradaDirecao(clienteId: string) {
  const db = await getDb();
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, clienteId));
  const [analise] = await db
    .select()
    .from(analises)
    .where(eq(analises.clienteId, clienteId))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  const anuncios = await db
    .select({ titulo: evidencias.titulo, trecho: evidencias.trecho, metadados: evidencias.metadados })
    .from(evidencias)
    .where(and(eq(evidencias.clienteId, clienteId), eq(evidencias.fonte, "anuncio_meta")));
  const maisAntigos = anuncios
    .filter((a) => (a.metadados as MetadadosAnuncio | null)?.anunciante?.toLowerCase() !== cliente?.nome.toLowerCase())
    .sort(
      (a, b) =>
        ((b.metadados as MetadadosAnuncio | null)?.diasNoAr ?? -1) -
        ((a.metadados as MetadadosAnuncio | null)?.diasNoAr ?? -1),
    )
    .slice(0, DIRECAO.anunciosDeReferencia);
  return { cliente, analise, maisAntigos };
}

export function textoDoPedido(args: {
  metodoGlobal: string;
  metodoCliente: string | null;
  cliente: { nome: string; site: string | null; descricao: string | null; publico: string | null; compliance: string | null };
  analise: AnaliseGuardada;
  anuncios: string;
  pedido: PedidoLote;
  formatosAnuncio: { codigo: string; formato: FormatoAnuncio }[];
  // Bloco com as escolhas de formato do Breno em pautas anteriores (vazio se não houver).
  aprendizado: string;
  campanha: string | null;
}): string {
  const { codigos: _codigos, ...analiseSemCodigos } = args.analise;
  void _codigos;
  const midias = args.pedido.formatos.map((f) => MIDIAS[f]).join(", ");
  return [
    "# MÉTODO DA AGÊNCIA",
    args.metodoGlobal,
    "",
    "# REGRAS DESTE CLIENTE",
    args.metodoCliente?.trim() || "Nenhuma regra específica cadastrada.",
    "",
    args.cliente.compliance?.trim()
      ? `# COMPLIANCE DESTE CLIENTE (obrigatório, vale acima do método)\n${args.cliente.compliance.trim()}\n`
      : "",
    "# CLIENTE",
    `Nome: ${args.cliente.nome}`,
    args.cliente.site ? `Site: ${args.cliente.site}` : "",
    args.cliente.descricao ? `O que vende: ${args.cliente.descricao}` : "",
    args.cliente.publico ? `Público imaginado: ${args.cliente.publico}` : "",
    "",
    "# ANÁLISE DA PESQUISA (códigos E1, E2... apontam para as evidências)",
    JSON.stringify(analiseSemCodigos, null, 1),
    "",
    "# ANÚNCIOS ATIVOS DOS CONCORRENTES (mais tempo no ar primeiro)",
    args.anuncios,
    "",
    "# FORMATOS DE ANÚNCIO PERMITIDOS (entre parênteses, a mídia em que cada um serve)",
    blocoFormatos(args.formatosAnuncio),
    "",
    args.aprendizado,
    args.campanha ?? "",
    "# PEDIDO",
    `Quantidade: ${args.pedido.quantidade} criativos.`,
    `Mídias permitidas: ${midias}.`,
    `Durações de vídeo permitidas: ${args.pedido.duracoes.join(", ") || "qualquer"}.`,
    args.pedido.observacao ? `Observação do Breno: ${args.pedido.observacao}` : "",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

export function tokensDoTexto(texto: string): number {
  return Math.ceil(texto.length / 4) + 500;
}

export async function executarDirecao(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const { loteId } = (execucao.parametros ?? {}) as { loteId?: string };
  const [lote] = loteId ? await db.select().from(lotes).where(eq(lotes.id, loteId)) : [];
  if (!lote) return;

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  let streamAtual: ReturnType<Anthropic["messages"]["stream"]> | null = null;
  // Pautas já guardadas neste lote: o que foi salvo fica, mesmo se a execução parar ou falhar no meio.
  let salvas = 0;
  const salvarConsumo = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db
      .update(execucoes)
      .set({
        custoUsd: custoUsd(DIRECAO.modelo, consumo),
        tokensEntrada: consumo.entrada,
        tokensSaida: consumo.saida,
        tokensCacheEscrita: consumo.cacheEscrita,
        tokensCacheLeitura: consumo.cacheLeitura,
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));
  const somarUso = (u: Anthropic.Usage) => {
    consumo.entrada += u.input_tokens;
    consumo.saida += u.output_tokens;
    consumo.cacheEscrita += u.cache_creation_input_tokens ?? 0;
    consumo.cacheLeitura += u.cache_read_input_tokens ?? 0;
  };

  try {
    const pedido = lote.pedido as PedidoLote;
    const { cliente, analise, maisAntigos } = await montarEntradaDirecao(lote.clienteId);
    if (!cliente) throw new Error("Cliente não encontrado.");
    if (!analise) throw new Error("Rode a análise da pesquisa antes de propor direções.");
    const [mGlobal] = lote.metodoGlobalId
      ? await db.select().from(metodos).where(eq(metodos.id, lote.metodoGlobalId))
      : [];
    const [mCliente] = lote.metodoClienteId
      ? await db.select().from(metodos).where(eq(metodos.id, lote.metodoClienteId))
      : [];
    if (!mGlobal) throw new Error("Método global não encontrado.");

    registrar(
      "inicio",
      `Direção de ${pedido.quantidade} criativos para ${cliente.nome}, com o método v${mGlobal.versao}${mCliente ? ` e as regras do cliente v${mCliente.versao}` : ""}.`,
    );
    registrar("nota", `O Claude está lendo a análise e ${maisAntigos.length} anúncios de concorrentes. Leva de 1 a 3 minutos.`);

    const formatosPermitidos = codigosDosFormatos(await formatosDoPedido(pedido));
    const escolhas = await escolhasDeFormato(lote.clienteId);
    if (escolhas.length) {
      registrar(
        "nota",
        `As sugestões de formato levam em conta ${escolhas.filter((e) => e.doCliente).length} escolhas suas neste cliente e ${escolhas.filter((e) => !e.doCliente).length} em outros.`,
      );
    }
    // Só vale o formato que existe na lista permitida e serve à mídia escolhida.
    const formatoDoCodigo = (codigo: string, midia: string) =>
      formatosPermitidos.find((f) => f.codigo === codigo.trim().toUpperCase() && serveParaMidia(f.formato, midia))?.formato.id ?? null;
    const personas = (analise.conteudo as AnaliseGuardada).personas ?? [];
    if (personas.length === 0) {
      registrar(
        "aviso",
        "A análise deste cliente não tem personas (é anterior a elas). Refaça a análise no Estudo para o lote se espalhar entre personas.",
      );
    }
    const entrada = textoDoPedido({
      metodoGlobal: mGlobal.texto,
      metodoCliente: mCliente?.texto ?? null,
      cliente,
      analise: analise.conteudo as AnaliseGuardada,
      anuncios: blocoAnuncios(maisAntigos),
      pedido,
      formatosAnuncio: formatosPermitidos,
      aprendizado: blocoAprendizado(escolhas),
      campanha: await blocoCampanha(lote.campanhaId),
    });

    // Quais códigos de evidência da análise são fala do público, para contar em cada pauta (D38).
    const codigosDaAnalise = (analise.conteudo as AnaliseGuardada).codigos ?? {};
    const idsDasEvidencias = Object.values(codigosDaAnalise);
    const doPublico = new Set(
      idsDasEvidencias.length
        ? (await db.select({ id: evidencias.id, fonte: evidencias.fonte }).from(evidencias).where(inArray(evidencias.id, idsDasEvidencias)))
            .filter((e) => e.fonte === "publico")
            .map((e) => e.id)
        : [],
    );
    const codigosDePublico = new Set(Object.entries(codigosDaAnalise).filter(([, id]) => doPublico.has(id)).map(([codigo]) => codigo.toUpperCase()));
    const forcaLimpa = (t: string) => {
      const f = t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
      return f.startsWith("alt") ? "alta" : f.startsWith("med") ? "media" : f.startsWith("baix") ? "baixa" : null;
    };

    // Cada pauta é guardada assim que o Claude termina de escrevê-la (D57): a pasta Pautas enche aos poucos,
    // em vez de receber o lote inteiro no fim. As gravações vão em fila, na ordem em que as pautas chegam.
    let gravacoes: Promise<unknown> = Promise.resolve();
    let ilegiveis = 0;
    const guardar = (item: unknown) => {
      const lida = PautaProposta.safeParse(item);
      if (!lida.success) {
        ilegiveis++;
        return;
      }
      const d = lida.data;
      const ordem = ++salvas;
      const sugerido = formatoDoCodigo(d.formatoSugerido, d.midia);
      gravacoes = gravacoes.then(async () => {
        await db.insert(direcoes).values({
          loteId: lote.id,
          ordem,
          formato: d.midia,
          // O formato fica em aberto até o Breno escolher; o Claude só sugere (D30).
          formatoAnuncioId: null,
          formatoSugeridoId: sugerido,
          formatosAlternativos: [
            ...new Set(d.formatosAlternativos.map((c) => formatoDoCodigo(c, d.midia)).filter((id): id is string => Boolean(id) && id !== sugerido)),
          ].slice(0, 2),
          // Só vale a persona que existe na análise (comparação sem diferença de maiúsculas e espaços).
          persona: personas.find((p) => p.nome.trim().toLowerCase() === d.persona.trim().toLowerCase())?.nome ?? null,
          dor: d.dor.trim() || null,
          forcaDor: forcaLimpa(d.forcaDaDor),
          falasPublico: d.evidencias.filter((c) => codigosDePublico.has(c.trim().toUpperCase())).length,
          duracao: d.duracao.trim() || null,
          publico: d.publico,
          consciencia: d.consciencia,
          angulo: d.angulo,
          tipoGancho: d.tipoGancho,
          inicioGancho: d.inicioGancho,
          promessa: d.promessa,
          evidencias: d.evidencias,
          porque: d.porque,
          // Sem estrutura: as partes do vídeo vêm do formato que o Breno escolher (D32).
          estruturaId: null,
        });
        // O evento "pauta" faz a tela reler a pasta (painel-execucao.tsx e aviso-execucao.tsx).
        registrar("pauta", `Pauta ${ordem} de ${pedido.quantidade} pronta: ${d.angulo}`);
      });
    };
    const ler = leitorDeItens(guardar);

    const anthropic = new Anthropic();
    const stream = anthropic.messages.stream(
      {
        model: DIRECAO.modelo,
        max_tokens: DIRECAO.maxTokensSaida,
        system: SISTEMA,
        output_config: { effort: "high", format: zodOutputFormat(SaidaDirecao) },
        messages: [{ role: "user", content: entrada }],
      },
      { signal: controle.signal },
    );
    streamAtual = stream;
    stream.on("text", (pedaco) => ler(pedaco));
    const resposta = await stream.finalMessage();
    streamAtual = null;
    somarUso(resposta.usage);
    await gravacoes;
    await salvarConsumo();

    const cortada = resposta.stop_reason === "max_tokens";
    if (salvas === 0) {
      throw new Error(cortada ? "A resposta veio cortada antes da primeira pauta. Nada foi salvo." : "As direções vieram num formato inesperado. Nada foi salvo.");
    }
    if (cortada) registrar("aviso", `A resposta passou do limite de saída e veio cortada: ficaram ${salvas} de ${pedido.quantidade} pautas.`);
    if (ilegiveis) registrar("aviso", `${ilegiveis} pauta(s) vieram num formato inesperado e não foram guardadas.`);
    const resumo = `${salvas} pautas propostas. Escolha o formato de cada uma e aprove.`;
    registrar("fim", `${resumo} Custo ${usd(custoUsd(DIRECAO.modelo, consumo))}.`);
    await aguardar();
    await salvarConsumo({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    if (controle.signal.aborted) {
      const parcial = streamAtual?.currentMessage?.usage;
      if (parcial) somarUso(parcial);
      registrar("aviso", salvas ? `Parada por você. As ${salvas} pautas já prontas ficam guardadas.` : "Parada por você. Nenhuma pauta foi salva.");
      await aguardar();
      await salvarConsumo({ status: "interrompida", concluidoEm: new Date(), resumo: "Parada por você." });
    } else {
      // A chamada pode ter falhado depois de gastar (ex.: resposta cortada no limite de saída): registra o gasto.
      const parcial = streamAtual?.currentMessage;
      if (parcial?.usage) somarUso(parcial.usage);
      const cortada = parcial?.stop_reason === "max_tokens";
      const mensagem = cortada
        ? "A resposta passou do limite de saída e veio cortada. Nada foi salvo, mas a chamada foi cobrada."
        : mensagemDeErro(erro) + (salvas ? ` As ${salvas} pautas já prontas ficam guardadas.` : "");
      registrar("erro", mensagem);
      await aguardar();
      await salvarConsumo({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}
