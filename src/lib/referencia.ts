import "server-only";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { referencias, type Referencia } from "@/db/schema";

// Biblioteca de roteiros de referência (D31): textos que o Breno considera bons. Entram no pedido de cada
// roteiro como exemplo de ritmo, densidade e jeito de falar. Podem ser de outro nicho, por isso o pedido
// diz para imitar a forma e nunca copiar fato, número ou assunto.

export const REFERENCIA = {
  // Quantas entram em cada roteiro: primeiro as do mesmo formato, depois as gerais (sem formato).
  porRoteiro: 3,
  caracteresMaximos: 8000,
  // No pedido, cada uma entra cortada neste tamanho.
  caracteresNoPedido: 3500,
};

export async function listarReferencias(apenasAtivas = false): Promise<Referencia[]> {
  const db = await getDb();
  const lista = await db.select().from(referencias).orderBy(desc(referencias.criadoEm));
  return apenasAtivas ? lista.filter((r) => r.ativa) : lista;
}

// As referências que valem para um roteiro: as do mesmo formato primeiro, depois as gerais.
// Referência de outro formato não entra: ensinaria o esqueleto errado.
export function referenciasDoRoteiro(todas: Referencia[], formatoAnuncioId: string | null): Referencia[] {
  const ativas = todas.filter((r) => r.ativa);
  const doFormato = formatoAnuncioId ? ativas.filter((r) => r.formatoAnuncioId === formatoAnuncioId) : [];
  const gerais = ativas.filter((r) => !r.formatoAnuncioId);
  return [...doFormato, ...gerais].slice(0, REFERENCIA.porRoteiro);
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
        evitarDa(r) ? `O que NÃO imitar nela: ${evitarDa(r)}` : "",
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
