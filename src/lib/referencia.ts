import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { referencias, type Referencia } from "@/db/schema";
import { MECANISMOS, type Mecanismo } from "@/lib/mecanismos";

// Biblioteca de roteiros de referência (D31): textos que o Breno considera bons. Entram no pedido de cada
// roteiro como exemplo de ritmo, densidade e jeito de falar. Podem ser de outro nicho, por isso o pedido
// diz para imitar a forma e nunca copiar fato, número ou assunto.

export const REFERENCIA = {
  // Quantas entram em cada roteiro: primeiro as do mesmo formato, depois as gerais (sem formato).
  porRoteiro: 3,
  caracteresMaximos: 8000,
  // No pedido, cada uma entra cortada neste tamanho.
  caracteresNoPedido: 3500,
  // Pedido "corrido" (D78): só as exemplares do mesmo formato, até este número.
  exemplaresPorRoteiro: 4,
};

export async function listarReferencias(apenasAtivas = false): Promise<Referencia[]> {
  const db = await getDb();
  const lista = await db.select().from(referencias).orderBy(desc(referencias.criadoEm));
  return apenasAtivas ? lista.filter((r) => r.ativa) : lista;
}

// Mecanismo de gancho da referência, classificado uma vez pelo Claude (D61) e guardado em `dados`.
// A sincronização do Obsidian preserva estas chaves enquanto o texto da nota não muda (src/lib/obsidian.ts).
export const CHAVES_DO_SISTEMA = ["mecanismo_sistema", "mecanismo_sistema_base"] as const;
const dadosDe = (r: Referencia) => (r.dados as Record<string, string> | null) ?? {};
// Só vale enquanto o texto for o que foi classificado (a referência pode ter sido editada depois).
export const mecanismoDa = (r: Referencia): string | null =>
  dadosDe(r).mecanismo_sistema && dadosDe(r).mecanismo_sistema_base === baseDoTexto(r.texto) ? dadosDe(r).mecanismo_sistema : null;

// Marca do texto que foi classificado: se o texto mudar, a classificação deixa de valer.
export function baseDoTexto(texto: string): string {
  let h = 5381;
  for (let i = 0; i < texto.length; i++) h = ((h * 33) ^ texto.charCodeAt(i)) >>> 0;
  return `${texto.length}-${h.toString(36)}`;
}

// Fila das referências de um formato em giro: uma de cada mecanismo por volta, para que referências vizinhas
// tenham mecanismos diferentes. Dentro de um mecanismo, varia o nível de consciência. Sem classificação, a
// referência entra sozinha no giro, como um mecanismo à parte. A ordem é estável (não depende de quando a nota
// foi sincronizada): o mesmo conjunto de referências dá sempre a mesma fila.
function filaEmGiro(lista: Referencia[]): Referencia[] {
  const grupos = new Map<string, Referencia[]>();
  for (const r of [...lista].sort((a, b) => a.id.localeCompare(b.id))) {
    const chave = mecanismoDa(r) ?? `sem:${r.id}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), r]);
  }
  const consciencia = (r: Referencia) => String(dadosDe(r).consciencia ?? "");
  const ordenados = [...grupos.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, g]) => g.sort((a, b) => consciencia(a).localeCompare(consciencia(b)) || a.id.localeCompare(b.id)));
  const fila: Referencia[] = [];
  for (let volta = 0; fila.length < lista.length; volta++) for (const g of ordenados) if (g[volta]) fila.push(g[volta]);
  return fila;
}

// Escolha em giro pela ordem do conceito no lote (o mesmo conceito recebe sempre as mesmas; conceitos vizinhos
// recebem outras), com mecanismos de gancho diferentes entre si.
function escolherEmGiro(lista: Referencia[], quantas: number, ordem: number): Referencia[] {
  const fila = filaEmGiro(lista);
  if (fila.length <= quantas) return fila;
  const inicio = ((Math.max(ordem, 1) - 1) * quantas) % fila.length;
  const aPartir = Array.from({ length: fila.length }, (_, i) => fila[(inicio + i) % fila.length]);
  // Primeiro uma de cada mecanismo; só repete mecanismo se não houver outro para completar.
  const escolhidas: Referencia[] = [];
  const vistos = new Set<string>();
  for (const r of aPartir) {
    const m = mecanismoDa(r) ?? `sem:${r.id}`;
    if (escolhidas.length < quantas && !vistos.has(m)) {
      escolhidas.push(r);
      vistos.add(m);
    }
  }
  for (const r of aPartir) if (escolhidas.length < quantas && !escolhidas.includes(r)) escolhidas.push(r);
  return escolhidas;
}

// As referências que valem para um roteiro (D61): até 3 do mesmo formato, escolhidas em giro. As gerais completam
// quando faltar do formato. Referência de outro formato não entra: ensinaria o esqueleto errado.
export function referenciasDoRoteiro(todas: Referencia[], formatoAnuncioId: string | null, ordem = 1): Referencia[] {
  const ativas = todas.filter((r) => r.ativa);
  const escolher = (lista: Referencia[], quantas: number) => escolherEmGiro(lista, quantas, ordem);
  const doFormato = formatoAnuncioId ? escolher(ativas.filter((r) => r.formatoAnuncioId === formatoAnuncioId), REFERENCIA.porRoteiro) : [];
  const faltam = REFERENCIA.porRoteiro - doFormato.length;
  const gerais = faltam > 0 ? escolher(ativas.filter((r) => !r.formatoAnuncioId), faltam) : [];
  return [...doFormato, ...gerais];
}

// Pedido "corrido" (D78): só as exemplares ativas do mesmo formato, até 4, em giro. Sem exemplar, nenhuma (nem geral):
// referência fraca ou de outro nicho ensinava o jeito errado.
export function exemplaresDoRoteiro(todas: Referencia[], formatoAnuncioId: string | null, ordem = 1): Referencia[] {
  if (!formatoAnuncioId) return [];
  const lista = todas.filter((r) => r.ativa && r.exemplar && r.formatoAnuncioId === formatoAnuncioId);
  return escolherEmGiro(lista, REFERENCIA.exemplaresPorRoteiro, ordem);
}

// Bloco das exemplares no pedido "corrido" (D78): o jeito de falar a imitar. Do "O que NÃO imitar" fica só o que o
// Breno escreveu (sem `anotado_por`).
export function blocoExemplares(lista: Referencia[]): string {
  if (lista.length === 0) return "";
  const doBreno = (r: Referencia) => ((r.dados as Record<string, unknown> | null)?.anotado_por ? "" : evitarDa(r));
  return [
    "ROTEIROS EXEMPLARES (o dono da agência marcou como modelo). Imite o ritmo, o tamanho das frases e o jeito de falar. Não copie frase, fato, número nem assunto: podem ser de outro cliente e de outro nicho. Se vierem com rótulos de partes, ignore os rótulos.",
    ...lista.map((r, i) =>
      [
        `--- Exemplar ${i + 1}: ${r.titulo}`,
        r.porque.trim() ? `O que ele tem de bom: ${r.porque.trim()}` : "",
        doBreno(r) ? `O que NÃO imitar nele: ${doBreno(r)}` : "",
        r.texto.slice(0, REFERENCIA.caracteresNoPedido),
      ]
        .filter(Boolean)
        .join("\n"),
    ),
    "--- Fim dos exemplares",
  ].join("\n");
}

// "evitar" vem das propriedades da nota do Obsidian (D37).
const evitarDa = (r: Referencia) => String((r.dados as Record<string, string> | null)?.evitar ?? "").trim();

export function blocoReferencias(lista: Referencia[], nomeDoFormato: (id: string | null) => string | null): string {
  if (lista.length === 0) return "";
  return [
    "",
    "ROTEIROS DE REFERÊNCIA (o Breno considera bons). Imite o ritmo, o tamanho das frases, o jeito de falar e a densidade. Não copie frases, fatos, números nem o assunto: eles podem ser de outro cliente e de outro nicho.",
    ...lista.map((r, i) =>
      [
        `--- Referência ${i + 1}: ${r.titulo}${nomeDoFormato(r.formatoAnuncioId) ? ` (formato ${nomeDoFormato(r.formatoAnuncioId)})` : ""}`,
        r.porque.trim() ? `O que ela tem de bom: ${r.porque.trim()}` : "",
        mecanismoDa(r) && MECANISMOS[mecanismoDa(r) as Mecanismo] ? `Mecanismo do gancho: ${MECANISMOS[mecanismoDa(r) as Mecanismo].nome}` : "",
        evitarDa(r) ? `O que NÃO imitar nela: ${evitarDa(r)}` : "",
        r.texto.slice(0, REFERENCIA.caracteresNoPedido),
      ]
        .filter(Boolean)
        .join("\n"),
    ),
    "--- Fim das referências",
  ].join("\n");
}

// Pedido enxuto (D74, item 10): as referências são o guia principal do redator. Do "O que NÃO imitar" fica só o que o
// Breno escreveu na nota (sem `anotado_por`); o rascunho da curadoria sai.
export function blocoReferenciasEnxuto(lista: Referencia[], nomeDoFormato: (id: string | null) => string | null): string {
  if (lista.length === 0) return "";
  const doBreno = (r: Referencia) => ((r.dados as Record<string, unknown> | null)?.anotado_por ? "" : evitarDa(r));
  return [
    "ROTEIROS DE REFERÊNCIA: o guia principal deste anúncio. Imite a forma, o ritmo, o tamanho das frases, o jeito de falar e a densidade. Não copie frase, fato, número nem assunto: eles podem ser de outro cliente e de outro nicho.",
    ...lista.map((r, i) =>
      [
        `--- Referência ${i + 1}: ${r.titulo}${nomeDoFormato(r.formatoAnuncioId) ? ` (formato ${nomeDoFormato(r.formatoAnuncioId)})` : ""}`,
        r.porque.trim() ? `O que ela tem de bom: ${r.porque.trim()}` : "",
        mecanismoDa(r) && MECANISMOS[mecanismoDa(r) as Mecanismo] ? `Mecanismo do gancho: ${MECANISMOS[mecanismoDa(r) as Mecanismo].nome}` : "",
        doBreno(r) ? `O que NÃO imitar nela: ${doBreno(r)}` : "",
        r.texto.slice(0, REFERENCIA.caracteresNoPedido),
      ]
        .filter(Boolean)
        .join("\n"),
    ),
    "--- Fim das referências",
  ].join("\n");
}

// Um texto pode trazer vários roteiros, cada um começando por uma linha "ROTEIRO:" e, antes dela,
// linhas opcionais "FORMATO: nome" e "POR QUE É BOM: motivo". Sem nenhuma dessas marcas, é um roteiro só.
export function separarRoteiros(texto: string): { formato: string | null; porque: string; texto: string }[] {
  const marca = /^\s*(FORMATO|POR\s*QU[EÊ]\s*[EÉ]\s*BOM|ROTEIRO)\s*:\s*(.*)$/i;
  const linhas = texto.split("\n");
  if (!linhas.some((l) => /^\s*ROTEIRO\s*:/i.test(l))) return [{ formato: null, porque: "", texto }];
  const blocos: { formato: string | null; porque: string; corpo: string[]; aberto: boolean }[] = [];
  let atual: (typeof blocos)[number] | null = null;
  for (const l of linhas) {
    const m = l.match(marca);
    const chave = m?.[1].toUpperCase().replace(/\s+/g, " ");
    if (m && chave !== "ROTEIRO") {
      // Uma marca de cabeçalho depois do corpo começa um roteiro novo.
      if (!atual || atual.aberto) {
        atual = { formato: null, porque: "", corpo: [], aberto: false };
        blocos.push(atual);
      }
      if (chave === "FORMATO") atual.formato = m[2].trim() || null;
      else atual.porque = m[2].trim();
    } else if (m) {
      if (!atual || atual.aberto) {
        atual = { formato: null, porque: "", corpo: [], aberto: false };
        blocos.push(atual);
      }
      atual.aberto = true;
      if (m[2].trim()) atual.corpo.push(m[2]);
    } else if (atual?.aberto) {
      atual.corpo.push(l);
    }
  }
  return blocos.map((b) => ({ formato: b.formato, porque: b.porque, texto: b.corpo.join("\n").trim() })).filter((b) => b.texto);
}

// Limpa e valida o que vem da tela.
export function validarReferencia(dados: { titulo: string; formatoAnuncioId: string | null; texto: string; porque: string }) {
  const texto = dados.texto.replace(/\r\n/g, "\n").trim();
  if (texto.length < 80) throw new Error("Cole o roteiro inteiro (pelo menos algumas frases).");
  if (texto.length > REFERENCIA.caracteresMaximos) {
    throw new Error(`O roteiro tem ${texto.length} caracteres; o limite é ${REFERENCIA.caracteresMaximos}. Corte o que não for o texto que vai ao ar.`);
  }
  const titulo = dados.titulo.trim().slice(0, 120) || texto.split("\n")[0].slice(0, 60);
  return { titulo, formatoAnuncioId: dados.formatoAnuncioId || null, texto, porque: dados.porque.trim().slice(0, 600) };
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/referencia.ts");
