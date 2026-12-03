import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { analises, clientes, evidencias, execucoes } from "@/db/schema";
import { codigosContraCliente, limparPersonas, Persona, REGRAS_PERSONAS, type AnaliseGuardada } from "@/lib/analise";
import { criarRegistro, mensagemDeErro, usd } from "@/lib/execucao-util";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { gravarPersonas, personasAtuais, personasComApoio } from "@/lib/personas";
import { itensParaPedido } from "@/lib/itens-analise";
import { custoUsd, PRECOS, tokensDe, type Consumo } from "@/lib/precos";
import { montarEntradaConceitos } from "@/lib/conceitos";

// "Refazer personas" (D68, P3, caminho B): uma chamada só de personas, mais barata que a análise inteira. Lê os itens e
// as frases da última análise e as evidências de quem fala ou de quem vende (público, material do cliente, site do
// cliente). Dos anúncios dos concorrentes, que são a maior parte da entrada da análise, vai só um resumo dos 15 há mais
// tempo no ar (os mesmos da criação de conceitos): mostram quem os concorrentes tentam atrair. Usa as regras da P4.

export const REFAZER = {
  modelo: "claude-opus-5-5",
  maxTokensSaida: 12000,
};

// Fontes lidas: fala do público, material do cliente e site do cliente.
const FONTES = ["publico", "material", "site_cliente"];

const SaidaPersonas = z.object({
  personas: z
    .array(Persona)
    .describe("De 3 a 6 grupos diferentes de quem compra, do mais forte para o mais fraco. Menos, se as evidências só mostrarem menos."),
  lacunas: z.array(z.string()).describe("O que faltaria para confirmar as personas (por exemplo, material do cliente sobre quem compra)."),
});

const SISTEMA = `Você é estrategista de pesquisa de uma agência de criativos de anúncio no Brasil.
Você refaz SÓ as personas de um cliente. Recebe a análise já feita (dores, desejos, objeções, reclamações contra o cliente e frases do público, com códigos E1, E2...) e as evidências de quem fala sobre o produto: falas do público (fonte "publico"), material enviado pelo próprio cliente (fonte "material") e o site do cliente (fonte "site_cliente").

Regras:
- Use só o que foi enviado. Não traga conhecimento de fora nem invente números, nomes ou falas.
- Toda persona cita os códigos das evidências que a sustentam.
${REGRAS_PERSONAS}
- Material do cliente é a visão de dentro sobre quem compra (call de onboarding, briefing): dê peso a ele. O site do cliente mostra a oferta e para quem ela é anunciada, não quem compra.
- Reclamações contra o próprio cliente mostram quem já é cliente, mas não viram a motivação da persona.
- O resumo dos anúncios dos concorrentes há mais tempo no ar (sem código) mostra quem eles tentam atrair: é sinal de possível cliente e ajuda a achar motivação e gatilho, mas sozinho não cria persona nem sustenta força alta.
- Lacunas: diga com franqueza o que faltou para confirmar as personas.`;

export type EntradaRefazer = {
  analiseId: string;
  texto: string;
  // Código usado no pedido -> id da evidência: os da análise e, para evidências mais novas, códigos novos.
  codigos: Record<string, string>;
  evidencias: number;
  novas: number;
  // Códigos citados nas reclamações contra o cliente da análise: não contam como fala de compra.
  contraCliente: Set<string>;
};

// Monta o pedido: a análise (sem personas, concorrentes, saturação e anúncios) e as evidências das três fontes.
export async function montarEntradaRefazer(clienteId: string): Promise<EntradaRefazer | null> {
  const db = await getDb();
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, clienteId));
  const [analise] = await db.select().from(analises).where(eq(analises.clienteId, clienteId)).orderBy(desc(analises.criadoEm)).limit(1);
  if (!cliente || !analise) return null;
  const daAnalise = analise.conteudo as AnaliseGuardada;
  // Dores, desejos, objeções e reclamações vêm da tabela itens_analise (D76): o que o Breno editou ou arquivou no
  // Painel vale aqui também, inclusive para separar as falas contra o cliente.
  const conteudo: AnaliseGuardada = { ...daAnalise, ...((await itensParaPedido(clienteId, daAnalise.codigos ?? {})) ?? {}) };
  const lista = await db
    .select()
    .from(evidencias)
    .where(and(eq(evidencias.clienteId, clienteId), inArray(evidencias.fonte, FONTES)))
    .orderBy(asc(evidencias.fonte), asc(evidencias.coletadoEm));
  const codigos: Record<string, string> = { ...(conteudo.codigos ?? {}) };
  const codigoDoId = new Map(Object.entries(codigos).map(([c, id]) => [id, c]));
  let proximo = Math.max(0, ...Object.keys(codigos).map((c) => Number(c.replace(/\D/g, "")) || 0)) + 1;
  let novas = 0;
  for (const e of lista) {
    if (codigoDoId.has(e.id)) continue;
    const c = `E${proximo++}`;
    codigos[c] = e.id;
    codigoDoId.set(e.id, c);
    novas++;
  }
  const doAnalise = {
    resumo: conteudo.resumo,
    dores: conteudo.dores,
    desejos: conteudo.desejos,
    objecoes: conteudo.objecoes,
    reclamacoesContraCliente: conteudo.reclamacoesContraCliente ?? [],
    frases: conteudo.frases.map((f) => ({ frase: f.frase, evidencia: f.evidencia, tema: f.tema })),
  };
  const linhas = [
    `Cliente: ${cliente.nome}`,
    cliente.site ? `Site: ${cliente.site}` : "",
    cliente.descricao ? `O que vende: ${cliente.descricao}` : "",
    "",
    "# ANÁLISE JÁ FEITA (sem as personas)",
    JSON.stringify(doAnalise, null, 1),
    "",
    `# EVIDÊNCIAS (${lista.length}: fala do público, material do cliente e site do cliente)`,
  ];
  for (const e of lista) {
    linhas.push("", `[${codigoDoId.get(e.id)}] fonte: ${e.fonte} | ${e.titulo ?? ""}`, e.observacao ? `nota: ${e.observacao}` : "", `trecho: ${e.trecho}`);
  }
  // Resumo dos anúncios dos concorrentes há mais tempo no ar: anunciante, dias no ar e o começo da fala ou da legenda.
  const { maisAntigos } = await montarEntradaConceitos(clienteId);
  if (maisAntigos.length) {
    linhas.push("", `# ANÚNCIOS DOS CONCORRENTES HÁ MAIS TEMPO NO AR (${maisAntigos.length}, resumo, sem código)`);
    for (const a of maisAntigos) {
      const m = (a.metadados ?? {}) as { anunciante?: string; diasNoAr?: number | null };
      const texto = a.trecho.replace(/\s+/g, " ");
      const i = texto.indexOf("Fala do vídeo:");
      const comeco = (i >= 0 ? texto.slice(i + "Fala do vídeo:".length) : texto).trim().slice(0, 200);
      linhas.push(`- [${[m.anunciante ?? a.titulo, m.diasNoAr != null ? `${m.diasNoAr} dias no ar` : null].filter(Boolean).join(" · ")}] ${comeco}`);
    }
  }
  return {
    analiseId: analise.id,
    texto: linhas.filter((l) => l !== "").join("\n"),
    codigos,
    evidencias: lista.length,
    novas,
    contraCliente: codigosContraCliente(conteudo.reclamacoesContraCliente, conteudo.frases),
  };
}

export function custoMaximoRefazer(entrada: Pick<EntradaRefazer, "texto">): number {
  const p = PRECOS[REFAZER.modelo];
  return (p.entrada * (tokensDe(entrada.texto.length + SISTEMA.length) + 500) + p.saida * REFAZER.maxTokensSaida) / 1_000_000;
}

export async function executarRefazerPersonas(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const clienteId = execucao.clienteId;
  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  let streamAtual: ReturnType<Anthropic["messages"]["stream"]> | null = null;
  const salvarConsumo = async (extra: Partial<typeof execucoes.$inferInsert> = {}) => {
    await db
      .update(execucoes)
      .set({
        custoUsd: custoUsd(REFAZER.modelo, consumo),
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
    const entrada = await montarEntradaRefazer(clienteId);
    if (!entrada) throw new Error("Este cliente ainda não tem análise: rode a análise antes de refazer as personas.");
    registrar(
      "inicio",
      `Refazendo as personas com ${entrada.evidencias} evidências de público, material e site do cliente${entrada.novas ? ` (${entrada.novas} mais novas que a análise)` : ""}, mais os itens da análise.`,
    );
    registrar("nota", "O Claude está lendo e montando as personas. Leva cerca de 1 minuto.");

    const anthropic = new Anthropic();
    const stream = anthropic.messages.stream(
      {
        model: REFAZER.modelo,
        max_tokens: REFAZER.maxTokensSaida,
        system: SISTEMA,
        output_config: { effort: "medium", format: zodOutputFormat(SaidaPersonas) },
        messages: [{ role: "user", content: entrada.texto }],
      },
      { signal: controle.signal },
    );
    streamAtual = stream;
    const resposta = await stream.finalMessage();
    streamAtual = null;
    somarUso(resposta.usage);
    await salvarConsumo();
    if (resposta.stop_reason === "max_tokens") throw new Error("A resposta passou do limite de saída e veio cortada. Nada foi trocado.");
    const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
    const lida = SaidaPersonas.safeParse(JSON.parse(texto));
    if (!lida.success) throw new Error("As personas vieram num formato inesperado. Nada foi trocado.");
    if (lida.data.personas.length === 0) throw new Error("O Claude não devolveu nenhuma persona. Nada foi trocado.");

    const { personas, avisos } = limparPersonas(lida.data.personas, (c) => c in entrada.codigos, entrada.contraCliente);
    for (const a of avisos) registrar("aviso", a);
    const editadas = (await personasAtuais(clienteId)).filter((p) => p.editada).length;
    await gravarPersonas(clienteId, entrada.analiseId, personas, entrada.codigos);
    if (editadas) registrar("nota", `${editadas} persona(s) editada(s) por você foram para Arquivadas, junto das outras atuais; dá para reativar.`);
    for (const l of lida.data.lacunas) registrar("nota", `Lacuna: ${l}`);

    const novas = await personasComApoio(clienteId);
    const comCompra = personas.filter((p) => p.sinalCompra !== "duvida").length;
    const resumo = `${personas.length} personas: ${comCompra} com fala de compra ou intenção, ${novas.filter((p) => p.hipotese).length} marcadas como hipótese.`;
    registrar("fim", `${resumo} Custo ${usd(custoUsd(REFAZER.modelo, consumo))}.`);
    await aguardar();
    await salvarConsumo({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    const parcial = streamAtual?.currentMessage;
    if (parcial?.usage) somarUso(parcial.usage);
    const parada = controle.signal.aborted;
    const mensagem = parada ? "Parada por você. Nada foi trocado." : mensagemDeErro(erro);
    registrar(parada ? "aviso" : "erro", mensagem);
    await aguardar();
    await salvarConsumo(parada ? { status: "interrompida", concluidoEm: new Date(), resumo: mensagem } : { status: "erro", concluidoEm: new Date(), erro: mensagem });
  } finally {
    liberarExecucao(execucaoId);
  }
}
