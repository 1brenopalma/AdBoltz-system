import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { NIVEIS_CONSCIENCIA } from "@/lib/conceitos";
import { GANCHOS_DO_FORMATO, listarFormatosAnuncio, partesDoFormato } from "@/lib/formato-anuncio";
import { chaveDeNome, formatoDaNota, lerConfiguracao, lerNota, NOTA_FICHA, notasDaPasta, SECAO_ANOTADO, sincronizarObsidian } from "@/lib/obsidian";
import { metodoGlobal, metodoParaEscrita } from "@/lib/metodo";
import { custoUsd } from "@/lib/precos";
import type { FormatoAnuncio } from "@/db/schema";

// Curadoria da base de roteiros (D37). Duas tarefas pagas, feitas pelo Claude sobre as notas do Obsidian:
// 1. Anotar cada roteiro: transformar a transcrição bruta em roteiro com as partes marcadas e propor o que ele
//    tem de bom, o que evitar, o tipo de gancho, o ângulo e o nível de consciência.
// 2. Escrever a ficha de padrões de cada formato com dois roteiros ou mais.
// O resultado é GRAVADO NAS NOTAS (propriedades novas e uma seção no fim), como rascunho para o Breno corrigir
// no Obsidian. Só acrescenta: nada do que já estava na nota é alterado ou removido. Antes de gravar, as notas são
// copiadas para data/copias-obsidian. Na curadoria geral, nota já anotada e ficha já existente são puladas; o
// "Refazer a ficha" de um formato (D73) reescreve a ficha dele, depois de copiar a de antes.

export const CURADORIA = {
  modelo: "claude-sonnet-5-5",
  maxTokensNota: 6000,
  maxTokensFicha: 5000,
  emParalelo: 5,
  // Não começa uma chamada nova se o gasto mais esta reserva passar do teto.
  reservaUsd: 0.04,
  minimoParaFicha: 2,
};

const SaidaNota = z.object({
  roteiroAnotado: z
    .string()
    .describe("O roteiro com as partes marcadas. Cada rótulo numa linha própria, em negrito e entre colchetes (ex.: **[GANCHO]**), e embaixo as falas, uma frase por linha."),
  porque: z.string().describe("O que este roteiro faz bem e vale imitar, sobre a forma. Uma ou duas frases concretas."),
  evitar: z.string().describe("O que nele não deve ser imitado. Vazio se não houver nada relevante."),
  tipoGancho: z.string().describe("Tipo do gancho em poucas palavras (ex.: pergunta do público, afirmação contrária, cena, número, objeção)."),
  angulo: z.string().describe("O ângulo do anúncio em uma frase curta."),
  consciencia: z.string().describe(`Nível de consciência do público: ${NIVEIS_CONSCIENCIA.join(" | ")}`),
});

const SISTEMA_NOTA = `Você é diretor de criação de uma agência brasileira de anúncios para Meta Ads. Você recebe a transcrição bruta de um anúncio que o dono da agência escolheu como referência de bom roteiro, mais o formato de anúncio dele.

1. Roteiro anotado. Reescreva a transcrição como roteiro, sem mudar o conteúdo: as mesmas palavras, na mesma ordem. Você só pode pontuar, quebrar em frases (uma por linha), corrigir erro evidente de transcrição e cortar repetição de fala e muleta ("né", "tipo", palavra repetida sem função). Não invente, não resuma, não melhore o texto. Marque as partes com rótulos em maiúsculas: [GANCHO] para a abertura; depois os rótulos do esqueleto do formato quando o anúncio tiver aquela parte; quando não tiver ou não encaixar, um rótulo descritivo próprio (por exemplo [PROVA], [VIRADA], [OFERTA]); [CTA] no fim, se houver chamada. Em texto de criativo estático, use [TÍTULO], [TEXTO] e [CTA].
2. O que tem de bom: o que este roteiro faz bem e vale imitar. Fale da forma (como abre, ritmo, como vira, como prova, como fecha), de modo concreto, citando o recurso. Nada de elogio genérico.
3. O que evitar: o que nele não deve ser copiado (trecho arrastado, vício de fala, promessa exagerada ou que plataforma de anúncio pode barrar). Vazio se não houver.
4. Tipo de gancho, ângulo e nível de consciência do público.

É um rascunho que o dono vai corrigir: seja direto e honesto, inclusive quando o roteiro for fraco.`;

const SISTEMA_FICHA = `Você é diretor de criação de uma agência brasileira de anúncios para Meta Ads. Você recebe todos os roteiros de referência de UM formato de anúncio, já anotados, com o que cada um tem de bom e o que evitar, mais a descrição do formato (como executar, esqueleto e como são os ganchos).

Escreva a ficha de padrões do formato: o que esses roteiros têm em comum na FORMA, para um redator escrever um roteiro novo, de outro cliente e outro assunto, no mesmo nível.

Os roteiros de referência foram escolhidos pelo dono e valem acima da descrição do formato. Quando a descrição (como executar, esqueleto, ganchos) disser uma coisa e os roteiros fizerem outra, a ficha segue os roteiros e aponta cada diferença na seção "Diferenças da descrição".

Preencha cada campo da resposta (Markdown simples, sem títulos "##", que o sistema põe):
- resumo: uma frase, em quantos roteiros a ficha se baseia e, se forem poucos, que é provisória.
- comoAbrem: o padrão dos ganchos e de 2 a 4 moldes com lacunas (ex.: "[pergunta que o público faz], [resposta curta que contraria o esperado]").
- comoSeDesenvolvem: a ordem das partes e o que cada uma faz.
- ritmoEFrase: tamanho das frases, jeito de falar, quanto tempo até o produto aparecer.
- comoFecham: o padrão do CTA.
- diferencasDaDescricao: cada ponto em que a descrição do formato e os roteiros discordam (o que a descrição diz, o que os roteiros fazem, que a ficha seguiu os roteiros); "Nenhuma." se não houver.
- evitar: candidatos ao "O que evitar", um por item. Para cada um, diga honestamente quais roteiros fazem aquilo (os números, Roteiro 1, 2...; vazio se nenhum), se o ponto vem de um "O que evitar" marcado pelo dono e se o esqueleto ou o método da agência já exigem o contrário (por exemplo, ter CTA). O sistema tira sozinho o que dois ou mais roteiros fazem, salvo o marcado pelo dono, e o que o esqueleto ou o método já exigem. O "O que evitar" de cada roteiro marcado "rascunho do Claude" é só sugestão.

Regras: só entra nas seções o que aparece em pelo menos dois roteiros. Não cite marca, produto, número nem fato dos exemplos: a ficha vale para qualquer nicho. No máximo 400 palavras somando tudo.`;

// Ficha em campos (D74): o "O que evitar" vem em lista, cada ponto com os roteiros que o fazem, e o código filtra.
const SaidaFicha = z.object({
  resumo: z.string(),
  comoAbrem: z.string(),
  comoSeDesenvolvem: z.string(),
  ritmoEFrase: z.string(),
  comoFecham: z.string(),
  diferencasDaDescricao: z.string(),
  evitar: z.array(
    z.object({
      ponto: z.string(),
      roteirosQueFazem: z.array(z.number()).describe("Números dos roteiros (1, 2...) que fazem o que o ponto condena; vazio se nenhum."),
      marcadoPeloDono: z.boolean().describe("true só se o ponto vem de um 'O que evitar' marcado pelo dono."),
      jaExigido: z.boolean().describe("true se o esqueleto ou o método já exigem o contrário (por exemplo, ter CTA)."),
    }),
  ),
});

// Fica no "O que evitar" só o ponto que menos de dois roteiros fazem, ou que o Breno marcou, e que o esqueleto ou o
// método não exigem já (D74). "Marcado pelo dono" só vale se alguma nota tem evitar escrito pelo Breno.
function evitarFiltrado(evitar: z.infer<typeof SaidaFicha>["evitar"], haMarcaDoDono: boolean) {
  const fica: string[] = [];
  const sai: string[] = [];
  for (const e of evitar) {
    const marcado = haMarcaDoDono && e.marcadoPeloDono;
    const feitoPorVarios = new Set(e.roteirosQueFazem).size >= 2;
    if (e.jaExigido || (feitoPorVarios && !marcado)) sai.push(e.ponto);
    else fica.push(e.ponto);
  }
  return { fica, sai };
}

export type ResultadoCuradoria = {
  notasAnotadas: number;
  notasPuladas: number;
  fichas: string[];
  falhas: string[];
  custoUsd: number;
  parouNoTeto: boolean;
  copia: string | null;
  // Pontos tirados do "O que evitar" pelo código (D74), para o resumo.
  evitarTirados: string[];
};

type Nota = { inteiro: string; relativo: string; bruto: string; propriedades: Record<string, string>; corpo: string; formato: FormatoAnuncio | null };

const umaLinha = (t: string) => t.replace(/\s+/g, " ").replace(/"/g, "'").trim();
const tokens = (caracteres: number) => Math.ceil(caracteres / 3.5);

// Acrescenta propriedades antes do fecho do topo e a seção no fim, mantendo o resto da nota byte a byte.
function notaComAnotacao(bruto: string, s: z.infer<typeof SaidaNota>): string {
  const quebra = bruto.includes("\r\n") ? "\r\n" : "\n";
  const novas = [
    `porque: "${umaLinha(s.porque)}"`,
    `evitar: "${umaLinha(s.evitar)}"`,
    `gancho_tipo: "${umaLinha(s.tipoGancho)}"`,
    `angulo: "${umaLinha(s.angulo)}"`,
    `consciencia: "${umaLinha(s.consciencia)}"`,
    `anotado_por: "Claude (rascunho, revise)"`,
  ].join(quebra);
  const topo = bruto.match(/^(﻿?---\r?\n[\s\S]*?\r?\n)(---[ \t]*(?:\r?\n|$))/);
  const comProps = topo ? bruto.slice(0, topo[1].length) + novas + quebra + bruto.slice(topo[1].length) : `---${quebra}${novas}${quebra}---${quebra}${quebra}${bruto}`;
  const roteiro = s.roteiroAnotado.trim().replace(/\r?\n/g, quebra);
  return `${comProps.replace(/\s+$/, "")}${quebra}${quebra}## ${SECAO_ANOTADO}${quebra}${quebra}${roteiro}${quebra}`;
}

async function carregarNotas(raiz: string, formatos: FormatoAnuncio[]): Promise<Nota[]> {
  const notas: Nota[] = [];
  for (const inteiro of await notasDaPasta(raiz)) {
    const relativo = path.relative(raiz, inteiro).split(path.sep).join("/");
    const bruto = await readFile(inteiro, "utf-8");
    const { propriedades, corpo } = lerNota(bruto);
    const id = formatoDaNota(relativo, propriedades, formatos);
    notas.push({ inteiro, relativo, bruto, propriedades, corpo, formato: id ? formatos.find((f) => f.id === id) ?? null : null });
  }
  return notas;
}

const jaAnotada = (n: Nota) => new RegExp(`^##\\s+${SECAO_ANOTADO}\\s*$`, "im").test(n.bruto) || Boolean(n.propriedades.anotado_por);
const precisaAnotar = (n: Nota) => !jaAnotada(n) && n.corpo.length >= 80;

// Notas de roteiro de vídeo do formato, marcadas para usar: as que entram na ficha.
function notasDaFicha(notas: Nota[], formatoId: string): Nota[] {
  return notas.filter(
    (n) => n.formato?.id === formatoId && chaveDeNome(n.propriedades.tipo ?? "") !== "imagem" && chaveDeNome(n.propriedades.usar ?? "sim") !== "nao",
  );
}

// A ficha fica na pasta do primeiro roteiro do formato.
const arquivoDaFicha = (raiz: string, lista: Nota[]) => path.join(raiz, path.dirname(lista[0].relativo), NOTA_FICHA);

const custoDeAnotar = (n: Nota) =>
  custoUsd(CURADORIA.modelo, { entrada: 900 + tokens(n.corpo.length), saida: 500 + tokens(n.corpo.length) * 1.3, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 });
const custoDaFicha = (lista: Nota[]) =>
  custoUsd(CURADORIA.modelo, {
    // 3.500 tokens: o método da agência, que vai no pedido (D74).
    entrada: lista.reduce((t, n) => t + tokens(n.corpo.length) * 1.3 + 150, 800 + 3500),
    saida: 2000,
    cacheEscrita: 0,
    cacheLeitura: 0,
    buscas: 0,
  });

// Quanto deve custar, no pior caso razoável, anotar as notas que faltam e escrever as fichas que faltam.
export async function estimarCuradoria(): Promise<{ notas: number; fichas: number; custoUsd: number } | null> {
  const { pastaRoteiros } = await lerConfiguracao();
  if (!pastaRoteiros) return null;
  const formatos = await listarFormatosAnuncio();
  const notas = await carregarNotas(pastaRoteiros, formatos);
  const faltam = notas.filter(precisaAnotar);
  const grupos = await gruposParaFicha(pastaRoteiros, notas);
  const custo = faltam.reduce((t, n) => t + custoDeAnotar(n), 0) + grupos.reduce((t, g) => t + custoDaFicha(g.notas), 0);
  return { notas: faltam.length, fichas: grupos.length, custoUsd: custo };
}

// Formatos com roteiros de vídeo suficientes e ainda sem ficha.
async function gruposParaFicha(raiz: string, notas: Nota[]) {
  const ids = [...new Set(notas.map((n) => n.formato?.id).filter((x): x is string => Boolean(x)))];
  const grupos: { formato: FormatoAnuncio; notas: Nota[]; arquivo: string }[] = [];
  for (const id of ids) {
    const lista = notasDaFicha(notas, id);
    if (lista.length < CURADORIA.minimoParaFicha) continue;
    const arquivo = arquivoDaFicha(raiz, lista);
    if (await stat(arquivo).catch(() => null)) continue;
    grupos.push({ formato: lista[0].formato as FormatoAnuncio, notas: lista, arquivo });
  }
  return grupos;
}

// Peças comuns às duas curadorias: o cliente da API, o somatório do custo e o teto.
function novaRodada(tetoUsd: number) {
  const anthropic = new Anthropic();
  const r: ResultadoCuradoria = { notasAnotadas: 0, notasPuladas: 0, fichas: [], falhas: [], custoUsd: 0, parouNoTeto: false, copia: null, evitarTirados: [] };
  const cabe = () => r.custoUsd + CURADORIA.reservaUsd <= tetoUsd;
  const somar = (u: Anthropic.Usage) => {
    r.custoUsd += custoUsd(CURADORIA.modelo, {
      entrada: u.input_tokens,
      saida: u.output_tokens,
      cacheEscrita: u.cache_creation_input_tokens ?? 0,
      cacheLeitura: u.cache_read_input_tokens ?? 0,
      buscas: 0,
    });
  };
  return { anthropic, r, cabe, somar };
}

type Rodada = ReturnType<typeof novaRodada>;

async function copiar(arquivos: { inteiro: string; relativo: string }[], sufixo = ""): Promise<string> {
  const destino = path.join(process.cwd(), "data", "copias-obsidian", new Date().toISOString().replace(/[:.]/g, "-") + sufixo);
  for (const a of arquivos) {
    const alvo = path.join(destino, a.relativo);
    await mkdir(path.dirname(alvo), { recursive: true });
    await cp(a.inteiro, alvo);
  }
  return destino;
}

async function anotarNota(rodada: Rodada, n: Nota) {
  const partes = partesDoFormato(n.formato);
  const pedido = [
    `Formato do anúncio: ${n.formato?.nome ?? "sem formato definido"}`,
    n.formato ? `Como executar: ${n.formato.comoExecutar}` : "",
    partes ? `Esqueleto do formato (as partes depois do gancho): ${partes.map((p) => p.rotulo).join(", ")}` : "",
    `Tipo: ${n.propriedades.tipo ?? "video"}${n.propriedades.duracao_s && n.propriedades.duracao_s !== "null" ? `, ${n.propriedades.duracao_s} s` : ""}`,
    "",
    "TRANSCRIÇÃO:",
    n.corpo,
  ]
    .filter((l) => l !== "")
    .join("\n");
  const resposta = await rodada.anthropic.messages.create({
    model: CURADORIA.modelo,
    max_tokens: CURADORIA.maxTokensNota,
    system: SISTEMA_NOTA,
    output_config: { effort: "low", format: zodOutputFormat(SaidaNota) },
    messages: [{ role: "user", content: pedido }],
  });
  rodada.somar(resposta.usage);
  if (resposta.stop_reason !== "end_turn") throw new Error(`resposta incompleta (${resposta.stop_reason})`);
  const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
  const saida = SaidaNota.parse(JSON.parse(texto));
  if (saida.roteiroAnotado.trim().length < 60) throw new Error("roteiro anotado veio vazio");
  await writeFile(n.inteiro, notaComAnotacao(n.bruto, saida), "utf-8");
  rodada.r.notasAnotadas++;
}

// Anota as notas da fila, algumas por vez, parando no teto.
async function anotarFila(rodada: Rodada, fila: Nota[]) {
  let proxima = 0;
  await Promise.all(
    Array.from({ length: CURADORIA.emParalelo }, async () => {
      while (proxima < fila.length) {
        if (!rodada.cabe()) {
          rodada.r.parouNoTeto = true;
          return;
        }
        const n = fila[proxima++];
        await anotarNota(rodada, n).catch((erro) => rodada.r.falhas.push(`${n.relativo}: ${erro instanceof Error ? erro.message : String(erro)}`));
      }
    }),
  );
}

async function escreverFicha(rodada: Rodada, g: { formato: FormatoAnuncio; notas: Nota[]; arquivo: string }) {
  const partes = partesDoFormato(g.formato);
  const metodo = metodoParaEscrita(await metodoGlobal());
  const pedido = [
    "MÉTODO DA AGÊNCIA (o que ele já exige não entra no O que evitar):",
    metodo,
    "",
    `Formato: ${g.formato.nome}`,
    `Como executar: ${g.formato.comoExecutar}`,
    partes ? `Esqueleto do formato: ${partes.map((p) => `${p.rotulo} (${p.instrucao})`).join("; ")}` : "",
    `Como são os 3 ganchos: ${GANCHOS_DO_FORMATO[g.formato.ganchos as keyof typeof GANCHOS_DO_FORMATO] ?? g.formato.ganchos}`,
    "",
    ...g.notas.map((n, i) =>
      [
        `--- Roteiro ${i + 1}`,
        n.propriedades.porque ? `O que tem de bom: ${n.propriedades.porque}` : "",
        // Nota anotada pela curadoria: o "evitar" é rascunho do Claude; sem anotado_por, foi o Breno que escreveu (D74).
        n.propriedades.evitar ? `O que evitar (${n.propriedades.anotado_por ? "rascunho do Claude" : "marcado pelo dono"}): ${n.propriedades.evitar}` : "",
        n.corpo,
      ]
        .filter(Boolean)
        .join("\n"),
    ),
  ]
    .filter((l) => l !== "")
    .join("\n");
  const resposta = await rodada.anthropic.messages.create({
    model: CURADORIA.modelo,
    max_tokens: CURADORIA.maxTokensFicha,
    system: SISTEMA_FICHA,
    output_config: { effort: "medium", format: zodOutputFormat(SaidaFicha) },
    messages: [{ role: "user", content: pedido }],
  });
  rodada.somar(resposta.usage);
  if (resposta.stop_reason !== "end_turn") throw new Error(`resposta incompleta (${resposta.stop_reason})`);
  const s = SaidaFicha.parse(JSON.parse(resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? ""));
  const haMarcaDoDono = g.notas.some((n) => n.propriedades.evitar && !n.propriedades.anotado_por);
  const { fica, sai } = evitarFiltrado(s.evitar, haMarcaDoDono);
  rodada.r.evitarTirados.push(...sai.map((p) => `${g.formato.nome}: ${p}`));
  const ficha = [
    s.resumo.trim(),
    `## Como abrem\n${s.comoAbrem.trim()}`,
    `## Como se desenvolvem\n${s.comoSeDesenvolvem.trim()}`,
    `## Ritmo e frase\n${s.ritmoEFrase.trim()}`,
    `## Como fecham\n${s.comoFecham.trim()}`,
    `## O que evitar\n${fica.length ? fica.map((p) => `- ${p.trim()}`).join("\n") : "Nada além do método e do esqueleto."}`,
    `## Diferenças da descrição\n${s.diferencasDaDescricao.trim()}`,
  ].join("\n\n");
  if (ficha.length < 200) throw new Error("ficha veio vazia");
  const cabecalho = `---\nformato: "${g.formato.nome}"\nbaseada_em: ${g.notas.length}\nescrita_por: "Claude (rascunho, revise)"\n---\n\n`;
  await writeFile(g.arquivo, `${cabecalho}${ficha}\n`, "utf-8");
  rodada.r.fichas.push(`${g.formato.nome} (${g.notas.length} roteiros)`);
}

export async function executarCuradoria(tetoUsd: number): Promise<ResultadoCuradoria> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const { pastaRoteiros } = await lerConfiguracao();
  if (!pastaRoteiros) throw new Error("Sincronize a pasta do Obsidian antes.");
  const raiz = pastaRoteiros;
  const formatos = await listarFormatosAnuncio();
  const rodada = novaRodada(tetoUsd);
  const { r } = rodada;

  // Cópia de segurança de todas as notas, antes de qualquer gravação.
  let notas = await carregarNotas(raiz, formatos);
  r.copia = await copiar(notas);

  // 1. Anotar as notas que faltam.
  const fila = notas.filter(precisaAnotar);
  r.notasPuladas = notas.length - fila.length;
  await anotarFila(rodada, fila);

  // 2. Fichas de padrões, já com as notas anotadas.
  notas = await carregarNotas(raiz, formatos);
  for (const g of await gruposParaFicha(raiz, notas)) {
    if (!rodada.cabe()) {
      r.parouNoTeto = true;
      break;
    }
    await escreverFicha(rodada, g).catch((erro) => r.falhas.push(`Ficha de ${g.formato.nome}: ${erro instanceof Error ? erro.message : String(erro)}`));
  }

  // 3. Leva tudo para o sistema.
  await sincronizarObsidian();
  return r;
}

// ---------- Refazer a ficha de um formato (D73) ----------

export type PreviaFicha = {
  formato: string;
  roteiros: number;
  anotar: number;
  existe: boolean;
  custoUsd: number;
  tetoUsd: number;
};

async function notasParaRefazer(formatoId: string) {
  const { pastaRoteiros } = await lerConfiguracao();
  if (!pastaRoteiros) throw new Error("Sincronize a pasta do Obsidian antes.");
  const formatos = await listarFormatosAnuncio();
  const formato = formatos.find((f) => f.id === formatoId);
  if (!formato) throw new Error("Formato não encontrado.");
  const lista = notasDaFicha(await carregarNotas(pastaRoteiros, formatos), formatoId);
  if (lista.length < CURADORIA.minimoParaFicha) {
    throw new Error(`O formato ${formato.nome} tem ${lista.length} roteiro(s) de vídeo no Obsidian; a ficha precisa de ${CURADORIA.minimoParaFicha} ou mais.`);
  }
  return { raiz: pastaRoteiros, formatos, formato, lista, arquivo: arquivoDaFicha(pastaRoteiros, lista) };
}

// Prévia sem custo: quantos roteiros entram, quantos ainda precisam de anotação e o custo máximo.
export async function estimarFichaDoFormato(formatoId: string): Promise<PreviaFicha> {
  const { formato, lista, arquivo } = await notasParaRefazer(formatoId);
  const anotar = lista.filter(precisaAnotar);
  const custo = anotar.reduce((t, n) => t + custoDeAnotar(n), 0) + custoDaFicha(lista);
  return {
    formato: formato.nome,
    roteiros: lista.length,
    anotar: anotar.length,
    existe: Boolean(await stat(arquivo).catch(() => null)),
    custoUsd: custo,
    // Teto: a estimativa com folga e a reserva que a trava usa antes de cada chamada.
    tetoUsd: Math.ceil((custo * 1.3 + CURADORIA.reservaUsd) * 100) / 100,
  };
}

// Anota os roteiros do formato que ainda não têm anotação e reescreve a ficha dele. Antes, copia a ficha de hoje e
// as notas que vão ser anotadas para data/copias-obsidian.
export async function refazerFichaDoFormato(formatoId: string, tetoUsd: number): Promise<ResultadoCuradoria> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const { raiz, formatos, formato, lista, arquivo } = await notasParaRefazer(formatoId);
  const rodada = novaRodada(tetoUsd);
  const { r } = rodada;
  const fila = lista.filter(precisaAnotar);
  const fichaDeHoje = (await stat(arquivo).catch(() => null)) ? [{ inteiro: arquivo, relativo: path.relative(raiz, arquivo) }] : [];
  r.copia = await copiar([...fichaDeHoje, ...fila], `-ficha-${chaveDeNome(formato.nome).replace(/[^a-z0-9]+/g, "-")}`);
  r.notasPuladas = lista.length - fila.length;

  await anotarFila(rodada, fila);
  const notas = notasDaFicha(await carregarNotas(raiz, formatos), formatoId);
  if (!rodada.cabe()) r.parouNoTeto = true;
  else await escreverFicha(rodada, { formato, notas, arquivo }).catch((erro) => r.falhas.push(`Ficha de ${formato.nome}: ${erro instanceof Error ? erro.message : String(erro)}`));

  await sincronizarObsidian();
  return r;
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/curadoria.ts");
