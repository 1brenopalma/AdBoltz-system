import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { analises, clientes, direcoes, evidencias, execucoes, lotes, metodos } from "@/db/schema";
import type { AnaliseGuardada } from "@/lib/analise";
import type { MetadadosAnuncio } from "@/lib/coleta-meta";
import { custoUsd, PRECOS, type Consumo } from "@/lib/precos";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, mensagemDeErro, usd } from "@/lib/execucao-util";
import { blocoCampanha } from "@/lib/campanha";
import { listarEstruturas, type Parte } from "@/lib/estrutura";
import type { Estrutura } from "@/db/schema";

// Direção do lote: o Claude propõe N criativos (o que será escrito) a partir do método,
// das regras do cliente, da última análise e dos anúncios dos concorrentes. O Breno aprova antes da escrita.

export const DIRECAO = {
  modelo: "claude-opus-5-5",
  maxTokensSaida: 12000,
  anunciosDeReferencia: 15,
};

export const FORMATOS = {
  video_falado: "Vídeo falado",
  video_narrado: "Vídeo narrado",
  estatico: "Estático",
  carrossel: "Carrossel",
} as const;
export type Formato = keyof typeof FORMATOS;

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
  formatos: Formato[];
  duracoes: string[];
  // Estruturas de vídeo que valem neste lote (ids). Vazio = todas as ativas.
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

const SaidaDirecao = z.object({
  direcoes: z.array(
    z.object({
      formato: z.enum(["video_falado", "video_narrado", "estatico", "carrossel"]),
      duracao: z.string().describe("Uma das durações pedidas para vídeo; texto vazio para estático e carrossel."),
      publico: z.string().describe("Quem exatamente, em uma frase."),
      consciencia: z.enum(NIVEIS_CONSCIENCIA),
      angulo: z.string().describe("A ideia central do criativo, em uma frase."),
      tipoGancho: z.string().describe("Ex.: filtro + promessa, pergunta do público, número concreto, frase literal de reclamação."),
      inicioGancho: z
        .string()
        .describe("As primeiras palavras do gancho (até 15), já com o produto ou a categoria no começo."),
      promessa: z.string().describe("O que a pessoa ganha, sustentado pelos fatos do cliente."),
      evidencias: z.array(z.string()).describe("Códigos E1, E2... da análise que sustentam o criativo."),
      porque: z.string().describe("Por que este criativo, em uma frase: que dor, desejo ou objeção ataca e como foge da saturação."),
      estrutura: z
        .string()
        .describe("Vídeo: o código da estrutura escolhida entre as permitidas (S1, S2...). Estático e carrossel: texto vazio."),
    }),
  ),
});

const SISTEMA = `Você é diretor de criação de uma agência de criativos de anúncio para Meta Ads no Brasil.
Sua tarefa agora é só a DIREÇÃO de um lote de criativos: decidir o que cada um vai dizer, antes de qualquer texto ser escrito.
Siga o método da agência e as regras do cliente que vêm no pedido. Use só fatos da análise; cite os códigos das evidências.
Entregue exatamente a quantidade pedida, distribuindo entre os formatos e durações pedidos.
Variedade é obrigatória: dois criativos não podem repetir a mesma combinação de nível de consciência, ângulo e tipo de gancho.
Fuja das mensagens marcadas como saturação e do que os anúncios dos concorrentes já repetem.
Se o pedido trouxer uma CAMPANHA, o lote inteiro é dela: cada criativo vende a oferta da campanha, por ângulos diferentes, e segue as regras dela. A base (análise e evidências) continua valendo para público, dores e objeções.
Para cada vídeo, escolha uma das estruturas permitidas, a que melhor serve ao nível de consciência e à promessa. Se houver mais de uma estrutura permitida, use mais de uma no lote.`;

// Estruturas permitidas no lote, com códigos curtos para o Claude escolher (S1, S2...).
export function codigosDasEstruturas(lista: Estrutura[]): { codigo: string; estrutura: Estrutura }[] {
  return lista.map((estrutura, i) => ({ codigo: `S${i + 1}`, estrutura }));
}

function blocoEstruturas(lista: { codigo: string; estrutura: Estrutura }[]): string {
  if (lista.length === 0) return "Nenhuma (o lote não tem vídeo).";
  return lista
    .map(({ codigo, estrutura: e }) => {
      const partes = (e.partes as Parte[]).map((p) => p.rotulo).join(", ");
      return `[${codigo}] ${e.nome}: ${e.descricao} Depois dos 3 ganchos: ${partes}.`;
    })
    .join("\n");
}

// Estruturas que valem para o pedido: as marcadas e ainda ativas; nenhuma marcada = todas as ativas.
export async function estruturasDoPedido(pedido: PedidoLote): Promise<Estrutura[]> {
  if (!pedido.formatos.some((f) => f.startsWith("video"))) return [];
  const ativas = await listarEstruturas(true);
  const marcadas = ativas.filter((e) => pedido.estruturas?.includes(e.id));
  return marcadas.length ? marcadas : ativas;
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
  estruturas: { codigo: string; estrutura: Estrutura }[];
  campanha: string | null;
}): string {
  const { codigos: _codigos, ...analiseSemCodigos } = args.analise;
  void _codigos;
  const formatos = args.pedido.formatos.map((f) => FORMATOS[f]).join(", ");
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
    "# ESTRUTURAS DE VÍDEO PERMITIDAS",
    blocoEstruturas(args.estruturas),
    "",
    args.campanha ?? "",
    "# PEDIDO",
    `Quantidade: ${args.pedido.quantidade} criativos.`,
    `Formatos permitidos: ${formatos}.`,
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

    const permitidas = codigosDasEstruturas(await estruturasDoPedido(pedido));
    const entrada = textoDoPedido({
      metodoGlobal: mGlobal.texto,
      metodoCliente: mCliente?.texto ?? null,
      cliente,
      analise: analise.conteudo as AnaliseGuardada,
      anuncios: blocoAnuncios(maisAntigos),
      pedido,
      estruturas: permitidas,
      campanha: await blocoCampanha(lote.campanhaId),
    });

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
    let ultimoAviso = Date.now();
    stream.on("text", (_d, snapshot) => {
      if (Date.now() - ultimoAviso < 5000) return;
      ultimoAviso = Date.now();
      const feitos = (snapshot.match(/"formato"/g) ?? []).length;
      registrar("nota", `Escrevendo as direções (${feitos} de ${pedido.quantidade} até agora).`);
    });
    const resposta = await stream.finalMessage();
    streamAtual = null;
    somarUso(resposta.usage);
    await salvarConsumo();

    if (resposta.stop_reason === "max_tokens") throw new Error("A resposta veio cortada. Nada foi salvo.");
    const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
    const saida = SaidaDirecao.safeParse(JSON.parse(texto));
    if (!saida.success) throw new Error("As direções vieram num formato inesperado. Nada foi salvo.");

    await db.insert(direcoes).values(
      saida.data.direcoes.map((d, i) => ({
        loteId: lote.id,
        ordem: i + 1,
        formato: d.formato,
        duracao: d.duracao.trim() || null,
        publico: d.publico,
        consciencia: d.consciencia,
        angulo: d.angulo,
        tipoGancho: d.tipoGancho,
        inicioGancho: d.inicioGancho,
        promessa: d.promessa,
        evidencias: d.evidencias,
        porque: d.porque,
        estruturaId: d.formato.startsWith("video")
          ? (permitidas.find((p) => p.codigo === d.estrutura.trim().toUpperCase()) ?? permitidas[0])?.estrutura.id ?? null
          : null,
      })),
    );
    const resumo = `${saida.data.direcoes.length} direções propostas, aguardando sua aprovação.`;
    registrar("fim", `${resumo} Custo ${usd(custoUsd(DIRECAO.modelo, consumo))}.`);
    await aguardar();
    await salvarConsumo({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    if (controle.signal.aborted) {
      const parcial = streamAtual?.currentMessage?.usage;
      if (parcial) somarUso(parcial);
      registrar("aviso", "Parada por você. Nenhuma direção foi salva.");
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
