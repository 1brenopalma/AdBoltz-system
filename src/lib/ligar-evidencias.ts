import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { evidencias, execucoes, itensAnalise, personas } from "@/db/schema";
import { forcaDoItemPelasEvidencias } from "@/lib/apoio-persona";
import { criarRegistro, mensagemDeErro, usd } from "@/lib/execucao-util";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { apoioCalculado } from "@/lib/persona-chat";
import { custoUsd, PRECOS, tokensDe, type Consumo } from "@/lib/precos";

// Ligação automática de evidências (D76): para uma persona, dor, desejo ou objeção, o Claude procura entre as
// evidências do cliente as que mostram a mesma situação e devolve os códigos; o código confere que existem, liga pelo
// id e recalcula a força pela regra de sempre (personas: forcaPelasEvidencias, com o sinal de compra; itens:
// forcaDoItemPelasEvidencias). É o mesmo passo do "Sugerir personas". O bloco de evidências vai em cache: os itens
// ligados logo depois, no mesmo cliente, pagam só a leitura do cache.

export const LIGACAO = {
  modelo: "claude-sonnet-5-5",
  // Saída por alvo: os códigos e uma frase de porquê.
  saidaPorAlvo: 350,
  // Notícia e mercado são contexto (não sustentam força): ficam fora, e o pedido fica menor.
  fontes: ["publico", "material", "site_cliente", "anuncio_meta", "concorrente"],
  caracteresPorTrecho: 700,
  maximoPorAlvo: 12,
};

export type AlvoLigacao = { chave: string; tipo: "persona" | "dor" | "desejo" | "objecao"; texto: string };

const NOME_TIPO = { persona: "persona (grupo de quem compra)", dor: "dor", desejo: "desejo", objecao: "objeção" } as const;

const SISTEMA = `Você liga evidências já coletadas sobre um cliente a itens de pesquisa de público (personas, dores, desejos, objeções).
Cada evidência é um trecho literal com um código (E1, E2...) e a fonte. Para cada item pedido, devolva os códigos das evidências que mostram aquele item de verdade: a mesma situação, a mesma motivação, a mesma dor, o mesmo desejo ou a mesma objeção. Tema parecido não basta.

Regras:
- Prefira a fala do público (fonte "publico") e o material do cliente ("material"). Site do cliente, anúncios e concorrentes só quando o trecho mostra o item.
- No máximo ${LIGACAO.maximoPorAlvo} evidências por item, as mais claras primeiro. Lista vazia quando nenhuma mostra o item: é melhor nenhuma do que uma forçada.
- Só para persona: em "compra" vão os códigos das falas de quem comprou, usa ou diz com todas as letras que vai comprar este tipo de produto ou serviço. Dúvida, reclamação e quem fez sozinho ou de graça não são compra. Fora disso, "compra" fica vazia.
- Use só os códigos da lista. Não invente códigos.`;

const Saida = z.object({
  ligacoes: z.array(
    z.object({
      chave: z.string().describe("A chave do item, como veio no pedido"),
      porque: z.string().describe("Em uma frase, o que as evidências escolhidas mostram (ou por que nenhuma serve)"),
      evidencias: z.array(z.string()).describe("Códigos E1, E2... das evidências que mostram o item"),
      compra: z.array(z.string()).describe("Só persona: códigos das falas de compra, uso ou intenção explícita; senão, vazia"),
    }),
  ),
});

export type EntradaLigacao = { bloco: string; codigos: Record<string, string>; quantas: number };

// As evidências que entram na ligação, com códigos novos (L1...: não são os da análise, para não confundir).
export async function entradaDaLigacao(clienteId: string): Promise<EntradaLigacao> {
  const db = await getDb();
  const lista = await db
    .select({ id: evidencias.id, fonte: evidencias.fonte, titulo: evidencias.titulo, trecho: evidencias.trecho, observacao: evidencias.observacao })
    .from(evidencias)
    .where(and(eq(evidencias.clienteId, clienteId), inArray(evidencias.fonte, LIGACAO.fontes)))
    .orderBy(asc(evidencias.fonte), asc(evidencias.coletadoEm));
  const codigos: Record<string, string> = {};
  const linhas = lista.map((e, n) => {
    const codigo = `E${n + 1}`;
    codigos[codigo] = e.id;
    const trecho = e.trecho.replace(/\s+/g, " ").slice(0, LIGACAO.caracteresPorTrecho);
    return `[${codigo}] fonte: ${e.fonte}${e.titulo ? ` | ${e.titulo.slice(0, 120)}` : ""}${e.observacao ? ` | nota: ${e.observacao.slice(0, 160)}` : ""}\n${trecho}`;
  });
  return { bloco: `EVIDÊNCIAS DO CLIENTE (${lista.length})\n\n${linhas.join("\n\n")}`, codigos, quantas: lista.length };
}

// Custo máximo de uma ligação com `alvos` itens: o bloco escrito no cache (o pior caso, sem cache aproveitado) e a saída.
export function custoMaximoLigacao(entrada: Pick<EntradaLigacao, "bloco">, alvos: number): number {
  const p = PRECOS[LIGACAO.modelo];
  const entradaTokens = tokensDe(entrada.bloco.length) + tokensDe(SISTEMA.length) + 200 * alvos + 300;
  return (p.cacheEscrita5m * entradaTokens + p.saida * (LIGACAO.saidaPorAlvo * alvos + 200)) / 1_000_000;
}

// A chamada. Devolve, por chave, os ids ligados e os de compra (só os que existem na lista), e o uso da API.
export async function chamarLigacao(
  entrada: EntradaLigacao,
  alvos: AlvoLigacao[],
  signal?: AbortSignal,
): Promise<{ resultado: Map<string, { ids: string[]; compra: string[]; porque: string }>; uso: Anthropic.Usage; descartados: number }> {
  const anthropic = new Anthropic();
  const pedido = alvos.map((a) => `[${a.chave}] ${NOME_TIPO[a.tipo]}\n${a.texto}`).join("\n\n");
  const resposta = await anthropic.messages
    .stream(
      {
        model: LIGACAO.modelo,
        max_tokens: LIGACAO.saidaPorAlvo * alvos.length + 1500,
        system: [
          { type: "text", text: SISTEMA },
          { type: "text", text: entrada.bloco, cache_control: { type: "ephemeral" } },
        ],
        output_config: { format: zodOutputFormat(Saida) },
        messages: [{ role: "user", content: `ITENS PARA LIGAR (${alvos.length})\n\n${pedido}` }],
      },
      { signal },
    )
    .finalMessage();
  if (resposta.stop_reason === "max_tokens") throw new Error("A resposta passou do limite de saída e veio cortada. Nada foi ligado.");
  const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
  const lida = Saida.safeParse(JSON.parse(texto));
  if (!lida.success) throw new Error("A ligação veio num formato inesperado. Nada foi ligado.");
  let descartados = 0;
  const ids = (codigos: string[]) => {
    const achados = codigos.map((c) => entrada.codigos[c.trim().toUpperCase()]);
    descartados += achados.filter((x) => !x).length;
    return [...new Set(achados.filter((x): x is string => Boolean(x)))];
  };
  const resultado = new Map<string, { ids: string[]; compra: string[]; porque: string }>();
  for (const l of lida.data.ligacoes) {
    if (!alvos.some((a) => a.chave === l.chave)) continue;
    resultado.set(l.chave, { ids: ids(l.evidencias).slice(0, LIGACAO.maximoPorAlvo), compra: ids(l.compra), porque: l.porque });
  }
  return { resultado, uso: resposta.usage, descartados };
}

// Texto que vai no pedido para cada alvo.
export function textoDaPersona(p: { nome: string; quem: string; motivacao: string | null; gatilho: string | null; quer: string; trava: string }) {
  return [`Nome: ${p.nome}`, `Quem é: ${p.quem}`, p.motivacao && `Motivação: ${p.motivacao}`, p.gatilho && `Gatilho de compra: ${p.gatilho}`, p.quer && `Quer: ${p.quer}`, p.trava && `O que trava: ${p.trava}`]
    .filter(Boolean)
    .join("\n");
}
export function textoDoItem(i: { titulo: string; explicacao: string }) {
  return [i.titulo, i.explicacao].filter(Boolean).join("\n");
}

// Grava a ligação de uma persona: evidências, falas de compra, sinal, força recalculada e a força de antes.
export async function gravarLigacaoPersona(personaId: string, ids: string[], compra: string[]) {
  const db = await getDb();
  const [p] = await db.select().from(personas).where(eq(personas.id, personaId));
  if (!p) throw new Error("Persona não encontrada.");
  const sinalAtual = p.sinalCompra === "compra" || p.sinalCompra === "intencao" ? p.sinalCompra : null;
  const calc = await apoioCalculado(p.clienteId, ids, compra, compra.length ? (sinalAtual ?? "compra") : null);
  await db
    .update(personas)
    .set({
      evidenciaIds: calc.evidenciaIds,
      compraEvidenciaIds: calc.compraEvidenciaIds,
      sinalCompra: calc.sinalCompra,
      forca: calc.forca,
      forcaAnterior: p.forca,
      editada: true,
      atualizadoEm: new Date(),
    })
    .where(eq(personas.id, personaId));
  return { antes: p.forca, depois: calc.forca, porque: calc.porque, avisos: calc.avisos, hipotese: calc.hipotese };
}

// Grava a ligação de um item: evidências, força recalculada e a força de antes.
export async function gravarLigacaoItem(itemId: string, ids: string[]) {
  const db = await getDb();
  const [i] = await db.select().from(itensAnalise).where(eq(itensAnalise.id, itemId));
  if (!i) throw new Error("Item não encontrado.");
  const doCliente = ids.length
    ? await db.select({ id: evidencias.id, fonte: evidencias.fonte }).from(evidencias).where(and(eq(evidencias.clienteId, i.clienteId), inArray(evidencias.id, ids)))
    : [];
  const fonte = new Map(doCliente.map((e) => [e.id, e.fonte]));
  const validos = ids.filter((x) => fonte.has(x));
  const { forca, porque } = forcaDoItemPelasEvidencias(validos.map((x) => fonte.get(x)));
  await db
    .update(itensAnalise)
    // Com evidência ligada, o item deixa de ser hipótese (D79).
    .set({ evidenciaIds: validos, forca, forcaAnterior: i.forca, editado: true, ...(validos.length ? { hipotese: false } : {}), atualizadoEm: new Date() })
    .where(eq(itensAnalise.id, itemId));
  return { antes: i.forca, depois: forca, porque };
}

export type AlvoGuardado = { tipo: "persona" | "item"; id: string };

// Os alvos guardados como vão para o pedido.
export async function alvosDoPedido(lista: AlvoGuardado[]): Promise<{ alvos: AlvoLigacao[]; nomes: Map<string, string> }> {
  const db = await getDb();
  const idsPersona = lista.filter((a) => a.tipo === "persona").map((a) => a.id);
  const idsItem = lista.filter((a) => a.tipo === "item").map((a) => a.id);
  const ps = idsPersona.length ? await db.select().from(personas).where(inArray(personas.id, idsPersona)) : [];
  const is = idsItem.length ? await db.select().from(itensAnalise).where(inArray(itensAnalise.id, idsItem)) : [];
  const nomes = new Map<string, string>();
  const alvos: AlvoLigacao[] = [
    ...ps.map((p) => {
      nomes.set(`P-${p.id}`, `persona "${p.nome}"`);
      return { chave: `P-${p.id}`, tipo: "persona" as const, texto: textoDaPersona(p) };
    }),
    ...is
      .filter((i) => i.tipo !== "reclamacao")
      .map((i) => {
        nomes.set(`I-${i.id}`, `${i.tipo === "objecao" ? "objeção" : i.tipo} "${i.titulo}"`);
        return { chave: `I-${i.id}`, tipo: i.tipo as AlvoLigacao["tipo"], texto: textoDoItem(i) };
      }),
  ];
  return { alvos, nomes };
}

// Execução "ligacao_evidencias": parametros.alvos.
export async function executarLigacao(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  const salvar = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db
      .update(execucoes)
      .set({
        custoUsd: custoUsd(LIGACAO.modelo, consumo),
        tokensEntrada: consumo.entrada,
        tokensSaida: consumo.saida,
        tokensCacheEscrita: consumo.cacheEscrita,
        tokensCacheLeitura: consumo.cacheLeitura,
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));
  try {
    const lista = ((execucao.parametros ?? {}) as { alvos?: AlvoGuardado[] }).alvos ?? [];
    const { alvos, nomes } = await alvosDoPedido(lista);
    if (alvos.length === 0) throw new Error("Nada para ligar: o item não existe mais ou é uma reclamação.");
    const entrada = await entradaDaLigacao(execucao.clienteId);
    registrar("inicio", `Procurando, entre ${entrada.quantas} evidências, as que mostram ${alvos.map((a) => nomes.get(a.chave)).join(", ")}.`);
    const { resultado, uso, descartados } = await chamarLigacao(entrada, alvos, controle.signal);
    consumo.entrada += uso.input_tokens;
    consumo.saida += uso.output_tokens;
    consumo.cacheEscrita += uso.cache_creation_input_tokens ?? 0;
    consumo.cacheLeitura += uso.cache_read_input_tokens ?? 0;
    await salvar();
    if (descartados) registrar("aviso", `${descartados} código(s) que não estão na lista foram ignorados.`);
    const partes: string[] = [];
    for (const a of alvos) {
      const r = resultado.get(a.chave) ?? { ids: [], compra: [], porque: "Sem resposta para este item." };
      const id = a.chave.slice(2);
      const g: { antes: string; depois: string; porque: string; avisos?: string[] } =
        a.tipo === "persona" ? await gravarLigacaoPersona(id, r.ids, r.compra) : await gravarLigacaoItem(id, r.ids);
      const nome = nomes.get(a.chave) ?? a.chave;
      registrar("nota", `${nome}: ${r.ids.length} evidência(s) ligada(s)${r.compra.length ? `, ${r.compra.length} de compra` : ""}. Força ${g.antes} → ${g.depois} (${g.porque}). ${r.porque}`);
      for (const av of g.avisos ?? []) registrar("aviso", av);
      partes.push(`${nome}: ${g.antes} → ${g.depois}`);
    }
    const resumo = `${alvos.length} ligado(s). ${partes.join("; ")}.`;
    registrar("fim", `${resumo} Custo ${usd(custoUsd(LIGACAO.modelo, consumo))}.`);
    await aguardar();
    await salvar({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    const parada = controle.signal.aborted;
    const mensagem = parada ? "Parada por você. Nada foi ligado." : mensagemDeErro(erro);
    registrar(parada ? "aviso" : "erro", mensagem);
    await aguardar();
    await salvar(parada ? { status: "interrompida", concluidoEm: new Date(), resumo: mensagem } : { status: "erro", concluidoEm: new Date(), erro: mensagem });
  } finally {
    liberarExecucao(execucaoId);
  }
}

registrarCarga("src/lib/ligar-evidencias.ts");
