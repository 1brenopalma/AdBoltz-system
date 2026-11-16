import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { analises, clientes, evidencias, execucoes, type Cliente, type Evidencia } from "@/db/schema";
import { custoUsd, PRECOS, type Consumo } from "@/lib/precos";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, mensagemDeErro, normalizar, usd } from "@/lib/execucao-util";

// Análise da pesquisa: uma chamada ao Claude lê as evidências guardadas (com códigos E1, E2...)
// e devolve a análise estruturada. O código confere as frases do público contra os trechos citados.

export const ANALISE = {
  modelo: "claude-opus-5-5",
  maxTokensSaida: 16000,
};

// Pior caso de custo: toda a entrada mais o máximo de saída. Como é uma chamada só, o teto é natural.
export function custoMaximoAnalise(tokensEntrada: number): number {
  const p = PRECOS[ANALISE.modelo];
  return (p.entrada * tokensEntrada + p.saida * ANALISE.maxTokensSaida) / 1_000_000;
}

// Estimativa de tokens de entrada: cerca de 4 caracteres por token, mais as instruções.
export function tokensEstimados(itens: Pick<Evidencia, "trecho" | "titulo" | "observacao" | "url">[]): number {
  const chars = itens.reduce(
    (s, e) => s + e.trecho.length + (e.titulo?.length ?? 0) + (e.observacao?.length ?? 0) + e.url.length + 40,
    0,
  );
  return Math.ceil(chars / 4) + 2500;
}

const Item = z.object({
  titulo: z.string().describe("Nome curto e concreto, nas palavras do público quando possível."),
  explicacao: z.string().describe("Uma ou duas frases com o detalhe concreto que as evidências trazem."),
  forca: z.enum(["alta", "media", "baixa"]),
  evidencias: z.array(z.string()).describe("Códigos das evidências que sustentam (ex.: E3)."),
});

const SaidaAnalise = z.object({
  resumo: z.string().describe("De 3 a 5 frases: quem compra, o que move a compra, o que trava."),
  cliente: z.object({
    promessaPrincipal: z.string(),
    oferta: z.string(),
    provas: z.array(z.string()),
    evidencias: z.array(z.string()),
  }),
  dores: z.array(Item).describe("Dores de quem precisa desse tipo de produto ou serviço, não reclamações contra o cliente."),
  desejos: z.array(Item),
  objecoes: z.array(Item),
  reclamacoesContraCliente: z
    .array(
      Item.extend({
        comoResponder: z
          .string()
          .describe("Como a oferta ou o anúncio pode responder, usando só fatos do próprio cliente; ou 'Sem fato do cliente para responder'."),
      }),
    )
    .describe("Reclamações públicas contra o próprio cliente (ex.: Reclame Aqui da marca)."),
  concorrentes: z.array(
    z.object({
      nome: z.string(),
      promessa: z.string(),
      oferta: z.string(),
      preco: z.string(),
      diferencial: z.string(),
      evidencias: z.array(z.string()),
    }),
  ),
  saturacao: z.array(
    z.object({
      mensagem: z.string().describe("O que vários do nicho dizem de forma parecida."),
      quemDiz: z.array(z.string()),
      evidencias: z.array(z.string()),
    }),
  ),
  frases: z.array(
    z.object({
      frase: z.string().describe("Copiada exatamente de um trecho, sem mudar nenhuma palavra."),
      evidencia: z.string().describe("Código da evidência de onde a frase foi copiada."),
      tema: z.string().describe("Dor, desejo, objeção ou dúvida a que a frase se liga, em poucas palavras."),
      contraCliente: z.boolean().describe("true se a frase é uma reclamação contra o próprio cliente."),
    }),
  ),
  lacunas: z.array(z.string()).describe("O que faltou na pesquisa e faria diferença para criar anúncios."),
});

type Saida = z.infer<typeof SaidaAnalise>;

// Formato guardado no banco: a saída do Claude com os códigos ligados às evidências
// e cada frase marcada como literal (encontrada no trecho) ou não.
// Análises antigas não têm reclamacoesContraCliente nem contraCliente: por isso são opcionais aqui.
export type AnaliseGuardada = Omit<Saida, "frases" | "reclamacoesContraCliente"> & {
  reclamacoesContraCliente?: Saida["reclamacoesContraCliente"];
  frases: (Omit<Saida["frases"][number], "contraCliente"> & { contraCliente?: boolean; literal: boolean })[];
  codigos: Record<string, string>; // E1 -> id da evidência
  totalEvidencias: number;
};

const SISTEMA = `Você é estrategista de pesquisa de uma agência de criativos de anúncio no Brasil.
Você recebe evidências já coletadas sobre um cliente: trechos literais de páginas, cada um com um código (E1, E2...) e a fonte.
Organize essas evidências numa análise que vai orientar a criação de anúncios.

Regras:
- Use só as evidências recebidas. Não traga conhecimento de fora nem invente números, nomes ou falas.
- Todo item cita os códigos das evidências que o sustentam.
- Força: alta quando aparece em várias evidências ou fontes diferentes, ou quando a evidência mostra dor intensa; baixa quando é uma menção isolada.
- Ordene dores, desejos e objeções da mais forte para a mais fraca.
- Seja concreto: prefira o detalhe que as evidências trazem (valor, prazo, situação) a categorias genéricas como "qualidade" ou "bom atendimento".
- Separe o mercado do cliente. Dores, desejos e objeções descrevem quem precisa desse tipo de produto ou serviço em geral, porque é isso que o anúncio usa. Reclamações públicas contra o próprio cliente (por exemplo, o Reclame Aqui da marca) NÃO são dores para explorar: vão em reclamacoesContraCliente, com como responder usando só fatos do cliente. Se uma reclamação contra o cliente também mostra um medo geral do mercado (ex.: medo de não conseguir cancelar), registre o medo geral como objeção e a reclamação específica em reclamacoesContraCliente.
- Evidências com fonte "anuncio_meta" são anúncios ativos de concorrentes na Meta (a nota traz anunciante, dias no ar, formato e botão). Use para concorrentes e saturação; anúncio há muitos dias no ar costuma ser o que dá resultado.
- Evidências com fonte "material" vêm de material enviado pelo próprio cliente (call de onboarding, briefing). A nota começa pelo tema (oferta, quem compra, objeção que o comercial ouve, o que já testaram, o que não pode dizer...). Valem como fato do cliente e como visão de dentro sobre o público; dê peso a elas. O que a marca diz que não pode dizer entra nas lacunas ou no resumo, para os criativos respeitarem.
- Saturação: mensagens que dois ou mais do nicho repetem de forma parecida, para o criativo fugir delas.
- Frases do público: copie exatamente de trechos com fonte "publico" (ou de reviews dentro de outros trechos), sem mudar nenhuma palavra. Se houver poucas, entregue poucas.
- Lacunas: diga com franqueza o que faltou (por exemplo, poucas falas reais do público).`;

function textoDasEvidencias(cliente: Cliente, lista: Evidencia[], codigos: Map<string, string>): string {
  const linhas = [
    `Cliente: ${cliente.nome}`,
    cliente.site ? `Site: ${cliente.site}` : null,
    cliente.descricao ? `O que vende: ${cliente.descricao}` : null,
    cliente.publico ? `Público imaginado: ${cliente.publico}` : null,
    "",
    `Evidências (${lista.length}):`,
  ];
  for (const e of lista) {
    linhas.push(
      "",
      `[${codigos.get(e.id)}] fonte: ${e.fonte} | ${e.titulo ?? ""} | ${e.url}`,
      e.observacao ? `nota: ${e.observacao}` : null,
      `trecho: ${e.trecho}`,
    );
  }
  return linhas.filter((l) => l !== null).join("\n");
}

export async function carregarEvidenciasParaAnalise(clienteId: string) {
  const db = await getDb();
  return db
    .select()
    .from(evidencias)
    .where(eq(evidencias.clienteId, clienteId))
    .orderBy(asc(evidencias.fonte), asc(evidencias.coletadoEm));
}

export async function executarAnalise(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, execucao.clienteId));
  if (!cliente) return;

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  let streamAtual: ReturnType<Anthropic["messages"]["stream"]> | null = null;

  const salvarConsumo = async (extra: Partial<typeof execucoes.$inferInsert> = {}) => {
    await db
      .update(execucoes)
      .set({
        custoUsd: custoUsd(ANALISE.modelo, consumo),
        tokensEntrada: consumo.entrada,
        tokensSaida: consumo.saida,
        tokensCacheEscrita: consumo.cacheEscrita,
        tokensCacheLeitura: consumo.cacheLeitura,
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));
  };
  const somarUso = (u: Anthropic.Usage) => {
    consumo.entrada += u.input_tokens;
    consumo.saida += u.output_tokens;
    consumo.cacheEscrita += u.cache_creation_input_tokens ?? 0;
    consumo.cacheLeitura += u.cache_read_input_tokens ?? 0;
  };

  try {
    const lista = await carregarEvidenciasParaAnalise(cliente.id);
    if (lista.length === 0) throw new Error("Não há evidências coletadas para analisar.");
    const codigos = new Map(lista.map((e, i) => [e.id, `E${i + 1}`]));
    const porCodigo = new Map(lista.map((e, i) => [`E${i + 1}`, e]));

    registrar("inicio", `Análise de ${cliente.nome} iniciada com ${lista.length} evidências.`);
    registrar("nota", "O Claude está lendo as evidências e montando a análise. Leva de 1 a 3 minutos.");

    const anthropic = new Anthropic();
    const stream = anthropic.messages.stream(
      {
        model: ANALISE.modelo,
        max_tokens: ANALISE.maxTokensSaida,
        system: SISTEMA,
        output_config: { effort: "medium", format: zodOutputFormat(SaidaAnalise) },
        messages: [{ role: "user", content: textoDasEvidencias(cliente, lista, codigos) }],
      },
      { signal: controle.signal },
    );
    streamAtual = stream;

    // Sinal de vida: conta quanto da análise já foi escrito, no máximo um evento a cada 5 s.
    let ultimoAviso = Date.now();
    stream.on("text", (_delta, snapshot) => {
      if (Date.now() - ultimoAviso < 5000) return;
      ultimoAviso = Date.now();
      registrar("nota", `Escrevendo a análise (${Math.round(snapshot.length / 1000)} mil caracteres até agora).`);
    });

    const resposta = await stream.finalMessage();
    streamAtual = null;
    somarUso(resposta.usage);
    await salvarConsumo();

    if (resposta.stop_reason === "max_tokens") {
      throw new Error("A análise ficou maior que o limite de saída e veio cortada. Nada foi salvo.");
    }
    const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
    const saida = SaidaAnalise.safeParse(JSON.parse(texto));
    if (!saida.success) throw new Error("A análise veio num formato inesperado. Nada foi salvo.");

    // Liga códigos às evidências e confere se cada frase existe no trecho citado.
    const frases = saida.data.frases.map((f) => {
      const ev = porCodigo.get(f.evidencia.trim());
      return { ...f, literal: Boolean(ev && normalizar(ev.trecho).includes(normalizar(f.frase))) };
    });
    const conteudo: AnaliseGuardada = {
      ...saida.data,
      frases,
      codigos: Object.fromEntries([...porCodigo].map(([codigo, ev]) => [codigo, ev.id])),
      totalEvidencias: lista.length,
    };
    await db.insert(analises).values({ clienteId: cliente.id, execucaoId, conteudo });

    const literais = frases.filter((f) => f.literal).length;
    const resumoFinal = `${saida.data.dores.length} dores, ${saida.data.desejos.length} desejos, ${saida.data.objecoes.length} objeções, ${saida.data.reclamacoesContraCliente.length} reclamações contra o cliente, ${saida.data.concorrentes.length} concorrentes, ${frases.length} frases do público (${literais} conferidas no trecho).`;
    registrar("fim", `Análise pronta: ${resumoFinal} Custo ${usd(custoUsd(ANALISE.modelo, consumo))}.`);
    await aguardar();
    await salvarConsumo({ status: "concluida", concluidoEm: new Date(), resumo: resumoFinal });
  } catch (erro) {
    if (controle.signal.aborted) {
      const parcial = streamAtual?.currentMessage?.usage;
      if (parcial) somarUso(parcial);
      registrar("aviso", "Parada por você. Nenhuma análise foi salva.");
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
