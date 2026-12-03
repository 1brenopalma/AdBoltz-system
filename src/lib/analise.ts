import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { analises, clientes, evidencias, execucoes, type Cliente, type Evidencia } from "@/db/schema";
import { custoUsd, PRECOS, type Consumo, tokensDe } from "@/lib/precos";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, mensagemDeErro, normalizar, usd } from "@/lib/execucao-util";
import { aoGuardarAnalise } from "@/lib/personas";
import { aoGuardarAnaliseItens } from "@/lib/itens-analise";
import { SINAIS_COMPRA, TIPOS_MOTIVACAO, type SinalCompra, type TipoMotivacao } from "@/lib/apoio-persona";

// Análise da pesquisa: uma chamada ao Claude lê as evidências guardadas (com códigos E1, E2...)
// e devolve a análise estruturada. O código confere as frases do público contra os trechos citados.

export const ANALISE = {
  modelo: "claude-opus-5-5",
  maxTokensSaida: 20000,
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
  return tokensDe(chars) + 2500;
}

const Item = z.object({
  titulo: z.string().describe("Nome curto e concreto, nas palavras do público quando possível."),
  explicacao: z.string().describe("Uma ou duas frases com o detalhe concreto que as evidências trazem."),
  // Texto, e não enum, para o esquema caber no tamanho que a API aceita; o código normaliza depois.
  forca: z.string().describe("Exatamente um destes: alta; media; baixa."),
  evidencias: z.array(z.string()).describe("Códigos das evidências que sustentam (ex.: E3)."),
});

export const NIVEIS = [
  "inconsciente do problema",
  "consciente do problema",
  "consciente da solução",
  "consciente do produto",
  "pronto para comprar",
] as const;

// Tipos de motivação central e de sinal de compra (D68, P4): em src/lib/apoio-persona.ts. Texto no esquema, normalizado pelo código.

export const Persona = z.object({
  nome: z.string().describe("Rótulo curto e concreto, pela situação da pessoa (ex.: 'Dono de loja que perdeu venda com o site fora do ar'). Sem nome próprio inventado."),
  quem: z.string().describe("Quem é e em que situação está, em uma ou duas frases, com o detalhe que as evidências trazem."),
  motivacao: z.string().describe("A motivação central: o que move essa pessoa a comprar, em uma frase."),
  tipoMotivacao: z.string().describe(`Exatamente um destes: ${Object.values(TIPOS_MOTIVACAO).join("; ")}.`),
  gatilho: z.string().describe("O gatilho de compra: o que faz a pessoa comprar agora, com o detalhe das evidências. Texto vazio se as evidências não mostrarem."),
  sinalCompra: z.string().describe(`Exatamente um destes: ${Object.values(SINAIS_COMPRA).join("; ")}.`),
  evidenciasCompra: z.array(z.string()).describe("Códigos só das falas de quem comprou, usa ou diz com todas as letras que vai comprar. Vazio se não houver."),
  quer: z.string().describe("O que essa pessoa quer conseguir."),
  trava: z.string().describe("O que a impede de comprar ou a faz desconfiar."),
  // Texto livre, e não enum: com mais enums o esquema passou do tamanho que a API aceita
  // ("compiled grammar is too large", 2026-11-27). O código normaliza depois.
  consciencia: z.string().describe(`O nível de consciência mais comum dessa persona. Exatamente um destes: ${NIVEIS.join("; ")}.`),
  forca: z.string().describe("Exatamente um destes: alta; media; baixa."),
  evidencias: z.array(z.string()).describe("Códigos das evidências que mostram essa persona (ex.: E3)."),
});

const SaidaAnalise = z.object({
  resumo: z.string().describe("De 3 a 5 frases: quem compra, o que move a compra, o que trava."),
  personas: z
    .array(Persona)
    .describe("De 3 a 6 grupos diferentes de quem compra, do mais forte para o mais fraco. Menos, se as evidências só mostrarem menos."),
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

// O que é pedido à API. É o mesmo conteúdo de SaidaAnalise com dores, desejos, objeções e reclamações numa lista
// só ("itens", cada um com o tipo). Motivo: a API compila o esquema numa gramática com limite de tamanho, e cada
// lista de objetos a mais pesa. Com as personas, o esquema com quatro listas separadas passou do limite
// ("The compiled grammar is too large", 2026-11-27; a documentação recomenda achatar estruturas aninhadas).
// O código separa os itens por tipo depois, e o formato guardado no banco não muda.
const TIPOS_DE_ITEM = ["dor", "desejo", "objecao", "reclamacao_contra_cliente"] as const;
const SaidaApi = SaidaAnalise.omit({ dores: true, desejos: true, objecoes: true, reclamacoesContraCliente: true }).extend({
  itens: z
    .array(
      Item.extend({
        tipo: z.string().describe(`Exatamente um destes: ${TIPOS_DE_ITEM.join("; ")}.`),
        comoResponder: z
          .string()
          .describe(
            "Só para reclamacao_contra_cliente: como a oferta ou o anúncio pode responder, usando só fatos do próprio cliente; ou 'Sem fato do cliente para responder'. Texto vazio nos outros tipos.",
          ),
      }),
    )
    .describe(
      "Dores, desejos e objeções de quem precisa desse tipo de produto ou serviço, e as reclamações públicas contra o próprio cliente. Dentro de cada tipo, do mais forte para o mais fraco.",
    ),
});

// Formato guardado no banco: a saída do Claude com os códigos ligados às evidências
// e cada frase marcada como literal (encontrada no trecho) ou não.
// Análises antigas não têm personas, reclamacoesContraCliente nem contraCliente: por isso são opcionais aqui.
// Persona guardada: os campos da P4 (D68) faltam nas análises anteriores a ela.
type CamposP4 = "motivacao" | "tipoMotivacao" | "gatilho" | "sinalCompra" | "evidenciasCompra";
export type PersonaGuardada = Omit<z.infer<typeof Persona>, CamposP4> & Partial<Pick<z.infer<typeof Persona>, CamposP4>>;

export type AnaliseGuardada = Omit<Saida, "frases" | "reclamacoesContraCliente" | "personas"> & {
  personas?: PersonaGuardada[];
  reclamacoesContraCliente?: Saida["reclamacoesContraCliente"];
  frases: (Omit<Saida["frases"][number], "contraCliente"> & { contraCliente?: boolean; literal: boolean })[];
  codigos: Record<string, string>; // E1 -> id da evidência
  totalEvidencias: number;
};

// Regras das personas (D68, P4), as mesmas na análise e no "Refazer personas".
export const REGRAS_PERSONAS = `- Personas: grupos de quem compra que se diferenciam pela situação e pela motivação central, não por idade ou gênero inventados. Cada uma precisa aparecer nas evidências (de preferência em falas de quem compra ou no que o cliente contou sobre quem compra). Não invente persona para completar a quantidade.
- Motivação central: o que move a pessoa a comprar. Pode ser uma dor, um desejo, um momento de vida (abrir um negócio, conseguir o primeiro cliente, trocar de fornecedor, uma mudança no trabalho) ou status. Diga o tipo. Duas personas não podem ter a mesma motivação central, e as personas não podem ter todas o mesmo tipo de motivação quando as evidências mostrarem mais de um.
- Sinal de compra: separe as falas de quem comprou ou usa ("contratei", "migrei", "uso há dois anos", "pagava X por mês") das falas de quem só tem dúvida ou reclama. Comentário embaixo de tutorial e reclamação mostram quem comenta, não necessariamente quem compra. Em evidenciasCompra vão só as falas de compra, uso ou intenção explícita de comprar ("vou contratar", "estou vendo de contratar").
- Fala de compra mostra pagamento ou uso pago desta categoria de produto. Quem fez sozinho ou de graça (ferramenta gratuita, seguindo um tutorial) é "só dúvida ou reclamação", não compra.
- Fala de quem deixou o próprio cliente, e qualquer evidência citada numa reclamação contra o cliente, não é fala de compra: fica fora de evidenciasCompra.
- Força da persona: alta exige sinal de compra (comprou ou usa) ou intenção explícita. Persona sustentada só por dúvida ou reclamação não passa de média, por mais falas que tenha.
- Gatilho de compra: o acontecimento que faz a pessoa comprar agora, como as evidências mostram.
- Toda persona é uma hipótese até o resultado dos anúncios confirmar. Não esconda a fraqueza: se a persona só aparece em comentário, diga isso no "quem".`;

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// Força como texto: fora da lista, cai no valor do meio.
export function forcaLimpa(f: string): "alta" | "media" | "baixa" {
  const v = semAcento(f);
  return v === "alta" || v === "baixa" ? v : "media";
}

export function tipoMotivacaoLimpo(t: string | null | undefined): TipoMotivacao | null {
  const v = semAcento(t ?? "");
  if (!v) return null;
  if (v.startsWith("dor")) return "dor";
  if (v.startsWith("desej")) return "desejo";
  if (v.startsWith("moment")) return "momento";
  if (v.startsWith("status")) return "status";
  return null;
}

export function sinalCompraLimpo(t: string | null | undefined): SinalCompra | null {
  const v = semAcento(t ?? "");
  if (!v) return null;
  if (v.startsWith("compr") || v.includes("usa")) return "compra";
  if (v.startsWith("inten")) return "intencao";
  return "duvida";
}

// Normaliza as personas que o Claude devolveu (D68, P4) e aplica por código as regras que dá para conferir:
// sinal de compra sem fala de compra válida vira "só dúvida"; força alta sem sinal de compra cai para média.
// Devolve também os avisos para os eventos. existe(codigo) diz se o código é de uma evidência enviada.
// contraCliente: códigos citados em reclamações contra o próprio cliente (itens e frases); saem das falas de compra.
export function limparPersonas(lista: z.infer<typeof Persona>[], existe: (codigo: string) => boolean, contraCliente: Set<string> = new Set()) {
  const avisos: string[] = [];
  const personas = lista.map((p) => {
    const consciencia = p.consciencia.trim().toLowerCase();
    const validas = [...new Set(p.evidenciasCompra.map((c) => c.trim().toUpperCase()).filter(existe))];
    const evidenciasCompra = validas.filter((c) => !contraCliente.has(c));
    if (evidenciasCompra.length < validas.length) {
      avisos.push(`"${p.nome}": ${validas.length - evidenciasCompra.length} fala(s) de compra saíram por estarem numa reclamação contra o cliente.`);
    }
    const declarado = sinalCompraLimpo(p.sinalCompra) ?? "duvida";
    const sinalCompra: SinalCompra = declarado !== "duvida" && evidenciasCompra.length === 0 ? "duvida" : declarado;
    let forca = forcaLimpa(p.forca);
    if (forca === "alta" && sinalCompra === "duvida") {
      forca = "media";
      avisos.push(`"${p.nome}" veio com força alta sem fala de compra ou intenção explícita: ficou média.`);
    }
    return {
      ...p,
      forca,
      consciencia: (NIVEIS as readonly string[]).includes(consciencia) ? consciencia : NIVEIS[1],
      tipoMotivacao: tipoMotivacaoLimpo(p.tipoMotivacao) ?? "dor",
      sinalCompra,
      evidenciasCompra,
      gatilho: p.gatilho.trim(),
      motivacao: p.motivacao.trim(),
    };
  });
  const tipos = new Set(personas.map((p) => p.tipoMotivacao));
  if (personas.length > 1 && tipos.size === 1) avisos.push(`Todas as personas vieram com o mesmo tipo de motivação (${TIPOS_MOTIVACAO[[...tipos][0]]}).`);
  return { personas, avisos };
}

// Códigos citados em reclamações contra o próprio cliente: os itens dessa lista e as frases marcadas contraCliente.
export function codigosContraCliente(
  reclamacoes: { evidencias: string[] }[] | undefined,
  frases: { evidencia: string; contraCliente?: boolean }[],
): Set<string> {
  const norm = (c: string) => c.trim().toUpperCase();
  return new Set([
    ...(reclamacoes ?? []).flatMap((r) => r.evidencias.map(norm)),
    ...frases.filter((f) => f.contraCliente).map((f) => norm(f.evidencia)),
  ]);
}

const SISTEMA = `Você é estrategista de pesquisa de uma agência de criativos de anúncio no Brasil.
Você recebe evidências já coletadas sobre um cliente: trechos literais de páginas, cada um com um código (E1, E2...) e a fonte.
Organize essas evidências numa análise que vai orientar a criação de anúncios.

Regras:
- Use só as evidências recebidas. Não traga conhecimento de fora nem invente números, nomes ou falas.
- Todo item cita os códigos das evidências que o sustentam.
- O que mais pesa é a fala do próprio público: evidências com fonte "publico" (reviews, depoimentos, comentários, fóruns, reclamações) e falas de cliente final dentro de outros trechos. Dores, desejos, objeções e personas saem primeiro delas. Notícias ("noticia") e dados de mercado ("mercado") são contexto: ajudam a explicar, mas sozinhos não sustentam força alta nem criam uma persona.
- Força: alta quando aparece em várias falas do público ou em fontes diferentes, ou quando a fala mostra dor intensa; baixa quando é uma menção isolada ou quando só notícia ou dado de mercado sustenta.
${REGRAS_PERSONAS}
- Ordene dores, desejos e objeções da mais forte para a mais fraca.
- Seja concreto: prefira o detalhe que as evidências trazem (valor, prazo, situação) a categorias genéricas como "qualidade" ou "bom atendimento".
- Separe o mercado do cliente. Dores, desejos e objeções descrevem quem precisa desse tipo de produto ou serviço em geral, porque é isso que o anúncio usa. Reclamações públicas contra o próprio cliente (por exemplo, o Reclame Aqui da marca) NÃO são dores para explorar: vão como item do tipo reclamacao_contra_cliente, com como responder usando só fatos do cliente. Se uma reclamação contra o cliente também mostra um medo geral do mercado (ex.: medo de não conseguir cancelar), registre o medo geral como item do tipo objecao e a reclamação específica como reclamacao_contra_cliente.
- Dores, desejos, objeções e reclamações contra o cliente vão todos na lista "itens", cada um com o seu tipo. Traga os quatro tipos sempre que as evidências mostrarem.
- Evidências com fonte "anuncio_meta" são anúncios ativos de concorrentes na Meta (a nota traz anunciante, dias no ar, formato e botão). Use para concorrentes e saturação; anúncio há muitos dias no ar costuma ser o que dá resultado. Quando o trecho traz "Fala do vídeo", é a transcrição do que o anúncio diz em voz alta: o começo dela é o gancho. Para dizer o que o mercado já satura, olhe os ganchos e as promessas falados, não só a legenda.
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
        output_config: { effort: "medium", format: zodOutputFormat(SaidaApi) },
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
    const bruta = SaidaApi.safeParse(JSON.parse(texto));
    if (!bruta.success) throw new Error("A análise veio num formato inesperado. Nada foi salvo.");
    // Separa a lista única nos quatro grupos do formato guardado (tipo desconhecido cai em objeção).
    const { itens, ...resto } = bruta.data;
    const doTipo = (tipo: (typeof TIPOS_DE_ITEM)[number]) =>
      itens
        .filter((i) => {
          const t = i.tipo.trim().toLowerCase().replace("ç", "c").replace("ã", "a");
          return ((TIPOS_DE_ITEM as readonly string[]).includes(t) ? t : "objecao") === tipo;
        })
        .map(({ tipo: _tipo, ...i }) => (void _tipo, i));
    const saida = {
      data: {
        ...resto,
        dores: doTipo("dor").map(({ comoResponder: _c, ...i }) => (void _c, i)),
        desejos: doTipo("desejo").map(({ comoResponder: _c, ...i }) => (void _c, i)),
        objecoes: doTipo("objecao").map(({ comoResponder: _c, ...i }) => (void _c, i)),
        reclamacoesContraCliente: doTipo("reclamacao_contra_cliente"),
      } satisfies Saida,
    };

    // Liga códigos às evidências e confere se cada frase existe no trecho citado.
    const frases = saida.data.frases.map((f) => {
      const ev = porCodigo.get(f.evidencia.trim());
      return { ...f, literal: Boolean(ev && normalizar(ev.trecho).includes(normalizar(f.frase))) };
    });
    // Força e consciência vêm como texto; fora da lista, caem no valor do meio.
    const comForca = <T extends { forca: string }>(lista: T[]) => lista.map((i) => ({ ...i, forca: forcaLimpa(i.forca) }));
    const { personas, avisos: avisosPersonas } = limparPersonas(
      saida.data.personas,
      (c) => porCodigo.has(c),
      codigosContraCliente(saida.data.reclamacoesContraCliente, saida.data.frases),
    );
    for (const a of avisosPersonas) registrar("aviso", a);
    const conteudo: AnaliseGuardada = {
      ...saida.data,
      personas,
      dores: comForca(saida.data.dores),
      desejos: comForca(saida.data.desejos),
      objecoes: comForca(saida.data.objecoes),
      reclamacoesContraCliente: comForca(saida.data.reclamacoesContraCliente),
      frases,
      codigos: Object.fromEntries([...porCodigo].map(([codigo, ev]) => [codigo, ev.id])),
      totalEvidencias: lista.length,
    };
    const [guardada] = await db.insert(analises).values({ clienteId: cliente.id, execucaoId, conteudo }).returning({ id: analises.id });
    // Personas da análise vão para a tabela personas (D68), a não ser que o Breno tenha editado alguma das atuais.
    const troca = await aoGuardarAnalise(cliente.id, guardada.id);
    if (!troca.trocou) {
      registrar(
        "aviso",
        `As personas não foram trocadas: você editou ${troca.editadas} das atuais. As ${personas.length} personas novas esperam na seção Personas da Análise, com o botão "Substituir".`,
      );
    }
    // Dores, desejos, objeções e reclamações vão para a tabela itens_analise (D76), com a mesma regra.
    const trocaItens = await aoGuardarAnaliseItens(cliente.id, guardada.id);
    if (!trocaItens.trocou) {
      registrar(
        "aviso",
        `Dores, desejos, objeções e reclamações não foram trocados: você editou ou criou ${trocaItens.editados} dos atuais. Os novos esperam no Painel, com o botão "Substituir pelos novos".`,
      );
    }

    const literais = frases.filter((f) => f.literal).length;
    const resumoFinal = `${saida.data.personas.length} personas, ${saida.data.dores.length} dores, ${saida.data.desejos.length} desejos, ${saida.data.objecoes.length} objeções, ${saida.data.reclamacoesContraCliente.length} reclamações contra o cliente, ${saida.data.concorrentes.length} concorrentes, ${frases.length} frases do público (${literais} conferidas no trecho).`;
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
      // A chamada pode ter falhado depois de gastar (ex.: resposta cortada no limite de saída): registra o gasto.
      const parcial = streamAtual?.currentMessage;
      if (parcial?.usage) somarUso(parcial.usage);
      const cortada = parcial?.stop_reason === "max_tokens";
      const mensagem = cortada
        ? "A resposta passou do limite de saída e veio cortada. Nada foi salvo, mas a chamada foi cobrada."
        : mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvarConsumo({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/analise.ts");
