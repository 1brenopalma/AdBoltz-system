import "server-only";
import { cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { NIVEIS_CONSCIENCIA } from "@/lib/conceitos";
import { listarFormatosAnuncio, partesDoFormato } from "@/lib/formato-anuncio";
import { chaveDeNome, formatoDaNota, lerConfiguracao, lerNota, NOTA_FICHA, notasDaPasta, SECAO_ANOTADO, sincronizarObsidian } from "@/lib/obsidian";
import { custoUsd } from "@/lib/precos";
import type { FormatoAnuncio } from "@/db/schema";

// Curadoria da base de roteiros (D37). Duas tarefas pagas, feitas pelo Claude sobre as notas do Obsidian:
// 1. Anotar cada roteiro: transformar a transcrição bruta em roteiro com as partes marcadas e propor o que ele
//    tem de bom, o que evitar, o tipo de gancho, o ângulo e o nível de consciência.
// 2. Escrever a ficha de padrões de cada formato com dois roteiros ou mais.
// O resultado é GRAVADO NAS NOTAS (propriedades novas e uma seção no fim), como rascunho para o Breno corrigir
// no Obsidian. Só acrescenta: nada do que já estava na nota é alterado ou removido. Antes de gravar, todas as
// notas são copiadas para data/copias-obsidian. Nota já anotada e ficha já existente são puladas.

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

const SISTEMA_FICHA = `Você é diretor de criação de uma agência brasileira de anúncios para Meta Ads. Você recebe todos os roteiros de referência de UM formato de anúncio, já anotados, com o que cada um tem de bom e o que evitar.

Escreva a ficha de padrões do formato: o que esses roteiros têm em comum na FORMA, para um redator escrever um roteiro novo, de outro cliente e outro assunto, no mesmo nível.

Use exatamente estas seções, em Markdown, com título "## ":
## Como abrem
O padrão dos ganchos e de 2 a 4 moldes com lacunas (ex.: "[pergunta que o público faz], [resposta curta que contraria o esperado]").
## Como se desenvolvem
A ordem das partes e o que cada uma faz.
## Ritmo e frase
Tamanho das frases, jeito de falar, quanto tempo até o produto aparecer.
## Como fecham
O padrão do CTA.
## O que evitar
Os vícios que apareceram.

Regras: só entra o que aparece em pelo menos dois roteiros; quando algo for de um só, não entra. Não cite marca, produto, número nem fato dos exemplos: a ficha vale para qualquer nicho. No máximo 350 palavras. Na primeira linha, antes das seções, diga em uma frase em quantos roteiros a ficha se baseia e, se forem poucos, que ela é provisória.`;

export type ResultadoCuradoria = {
  notasAnotadas: number;
  notasPuladas: number;
  fichas: string[];
  falhas: string[];
  custoUsd: number;
  parouNoTeto: boolean;
  copia: string | null;
};

type Nota = { inteiro: string; relativo: string; bruto: string; propriedades: Record<string, string>; corpo: string; formato: FormatoAnuncio | null };

const umaLinha = (t: string) => t.replace(/\s+/g, " ").replace(/"/g, "'").trim();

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

// Quanto deve custar, no pior caso razoável, anotar as notas que faltam e escrever as fichas que faltam.
export async function estimarCuradoria(): Promise<{ notas: number; fichas: number; custoUsd: number } | null> {
  const { pastaRoteiros } = await lerConfiguracao();
  if (!pastaRoteiros) return null;
  const formatos = await listarFormatosAnuncio();
  const notas = await carregarNotas(pastaRoteiros, formatos);
  const faltam = notas.filter((n) => !jaAnotada(n) && n.corpo.length >= 80);
  const grupos = await gruposParaFicha(pastaRoteiros, notas);
  const tokens = (caracteres: number) => Math.ceil(caracteres / 3.5);
  let custo = 0;
  for (const n of faltam) custo += custoUsd(CURADORIA.modelo, { entrada: 900 + tokens(n.corpo.length), saida: 500 + tokens(n.corpo.length) * 1.3, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 });
  for (const g of grupos) {
    const entrada = g.notas.reduce((t, n) => t + tokens(n.corpo.length) * 1.3 + 150, 700);
    custo += custoUsd(CURADORIA.modelo, { entrada, saida: 1800, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 });
  }
  return { notas: faltam.length, fichas: grupos.length, custoUsd: custo };
}

// Formatos com roteiros de vídeo suficientes e ainda sem ficha. A ficha fica na pasta do primeiro roteiro do formato.
async function gruposParaFicha(raiz: string, notas: Nota[]) {
  const porFormato = new Map<string, Nota[]>();
  for (const n of notas) {
    if (!n.formato || chaveDeNome(n.propriedades.tipo ?? "") === "imagem" || chaveDeNome(n.propriedades.usar ?? "sim") === "nao") continue;
    porFormato.set(n.formato.id, [...(porFormato.get(n.formato.id) ?? []), n]);
  }
  const grupos: { formato: FormatoAnuncio; notas: Nota[]; arquivo: string }[] = [];
  for (const lista of porFormato.values()) {
    if (lista.length < CURADORIA.minimoParaFicha) continue;
    const arquivo = path.join(raiz, path.dirname(lista[0].relativo), NOTA_FICHA);
    if (await stat(arquivo).catch(() => null)) continue;
    grupos.push({ formato: lista[0].formato as FormatoAnuncio, notas: lista, arquivo });
  }
  return grupos;
}

export async function executarCuradoria(tetoUsd: number): Promise<ResultadoCuradoria> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  const { pastaRoteiros } = await lerConfiguracao();
  if (!pastaRoteiros) throw new Error("Sincronize a pasta do Obsidian antes.");
  const raiz = pastaRoteiros;
  const formatos = await listarFormatosAnuncio();
  const anthropic = new Anthropic();
  const r: ResultadoCuradoria = { notasAnotadas: 0, notasPuladas: 0, fichas: [], falhas: [], custoUsd: 0, parouNoTeto: false, copia: null };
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

  // Cópia de segurança de todas as notas, antes de qualquer gravação.
  let notas = await carregarNotas(raiz, formatos);
  const destino = path.join(process.cwd(), "data", "copias-obsidian", new Date().toISOString().replace(/[:.]/g, "-"));
  for (const n of notas) {
    const alvo = path.join(destino, n.relativo);
    await mkdir(path.dirname(alvo), { recursive: true });
    await cp(n.inteiro, alvo);
  }
  r.copia = destino;

  // 1. Anotar as notas que faltam, algumas por vez.
  const fila = notas.filter((n) => !jaAnotada(n) && n.corpo.length >= 80);
  r.notasPuladas = notas.length - fila.length;
  const anotar = async (n: Nota) => {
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
    const resposta = await anthropic.messages.create({
      model: CURADORIA.modelo,
      max_tokens: CURADORIA.maxTokensNota,
      system: SISTEMA_NOTA,
      output_config: { effort: "low", format: zodOutputFormat(SaidaNota) },
      messages: [{ role: "user", content: pedido }],
    });
    somar(resposta.usage);
    if (resposta.stop_reason !== "end_turn") throw new Error(`resposta incompleta (${resposta.stop_reason})`);
    const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
    const saida = SaidaNota.parse(JSON.parse(texto));
    if (saida.roteiroAnotado.trim().length < 60) throw new Error("roteiro anotado veio vazio");
    await writeFile(n.inteiro, notaComAnotacao(n.bruto, saida), "utf-8");
    r.notasAnotadas++;
  };
  let proxima = 0;
  await Promise.all(
    Array.from({ length: CURADORIA.emParalelo }, async () => {
      while (proxima < fila.length) {
        if (!cabe()) {
          r.parouNoTeto = true;
          return;
        }
        const n = fila[proxima++];
        await anotar(n).catch((erro) => r.falhas.push(`${n.relativo}: ${erro instanceof Error ? erro.message : String(erro)}`));
      }
    }),
  );

  // 2. Fichas de padrões, já com as notas anotadas.
  notas = await carregarNotas(raiz, formatos);
  for (const g of await gruposParaFicha(raiz, notas)) {
    if (!cabe()) {
      r.parouNoTeto = true;
      break;
    }
    try {
      const partes = partesDoFormato(g.formato);
      const pedido = [
        `Formato: ${g.formato.nome}`,
        `Como executar: ${g.formato.comoExecutar}`,
        partes ? `Esqueleto do formato: ${partes.map((p) => p.rotulo).join(", ")}` : "",
        "",
        ...g.notas.map((n, i) =>
          [`--- Roteiro ${i + 1}`, n.propriedades.porque ? `O que tem de bom: ${n.propriedades.porque}` : "", n.propriedades.evitar ? `O que evitar: ${n.propriedades.evitar}` : "", n.corpo]
            .filter(Boolean)
            .join("\n"),
        ),
      ]
        .filter((l) => l !== "")
        .join("\n");
      const resposta = await anthropic.messages.create({
        model: CURADORIA.modelo,
        max_tokens: CURADORIA.maxTokensFicha,
        system: SISTEMA_FICHA,
        output_config: { effort: "medium" },
        messages: [{ role: "user", content: pedido }],
      });
      somar(resposta.usage);
      if (resposta.stop_reason !== "end_turn") throw new Error(`resposta incompleta (${resposta.stop_reason})`);
      const ficha = (resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "").trim();
      if (ficha.length < 200) throw new Error("ficha veio vazia");
      const cabecalho = `---\nformato: "${g.formato.nome}"\nbaseada_em: ${g.notas.length}\nescrita_por: "Claude (rascunho, revise)"\n---\n\n`;
      await writeFile(g.arquivo, `${cabecalho}${ficha}\n`, "utf-8");
      r.fichas.push(`${g.formato.nome} (${g.notas.length} roteiros)`);
    } catch (erro) {
      r.falhas.push(`Ficha de ${g.formato.nome}: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
  }

  // 3. Leva tudo para o sistema.
  await sincronizarObsidian();
  return r;
}
