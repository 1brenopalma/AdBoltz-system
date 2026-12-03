import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import fs from "node:fs/promises";
import path from "node:path";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, conceitos, execucoes, lotes, roteiros } from "@/db/schema";
import { codigoDoRoteiro, nomesDosAnuncios } from "@/lib/codigo-anuncio";
import { listarEstruturas } from "@/lib/estrutura";
import { fichaDoCliente } from "@/lib/ficha";
import { hojeLocal } from "@/lib/ficha-tipos";
import { usd } from "@/lib/execucao-util";
import { listarFormatosAnuncio } from "@/lib/formato-anuncio";
import { FORMAS_CTA, type FormaCta } from "@/lib/formas-cta";
import { MECANISMOS, type Mecanismo } from "@/lib/mecanismos";
import { TIPOS_MOTIVO, type TipoMotivo } from "@/lib/motivos";
import type { ConteudoRoteiro, ItemChecagem } from "@/lib/roteiro";
import type { PedidoLote } from "@/lib/conceitos";

// Leituras de lote para o chat (D71, item 7): código e nomes de anúncio de um roteiro, comparação de dois lotes e
// exportação dos roteiros para "Claude outputs/". Sem custo.

async function nomes() {
  const formatos = new Map((await listarFormatosAnuncio()).map((f) => [f.id, f.nome]));
  const estruturas = new Map((await listarEstruturas()).map((e) => [e.id, e.nome]));
  return { formatos, estruturas };
}

async function loteCompleto(loteId: string) {
  const db = await getDb();
  const [lote] = await db.select().from(lotes).where(eq(lotes.id, loteId));
  if (!lote) throw new Error("Lote não encontrado.");
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, lote.clienteId));
  const lista = await db.select().from(conceitos).where(eq(conceitos.loteId, loteId)).orderBy(asc(conceitos.ordem));
  const rots = lista.length
    ? await db.select().from(roteiros).where(inArray(roteiros.conceitoId, lista.map((d) => d.id))).orderBy(desc(roteiros.versao))
    : [];
  const ultimo = (conceitoId: string) => rots.find((r) => r.conceitoId === conceitoId) ?? null;
  return { lote, cliente, lista, rots, ultimo };
}

// Código e nomes sugeridos dos anúncios do roteiro mais recente de um conceito (ou de uma versão).
export async function nomesDeAnuncio(conceitoId: string, versao?: number) {
  const db = await getDb();
  const [d] = await db.select().from(conceitos).where(eq(conceitos.id, conceitoId));
  if (!d) throw new Error("Conceito não encontrado.");
  const { lote, cliente, rots } = await loteCompleto(d.loteId);
  const r = rots.find((x) => x.conceitoId === conceitoId && (versao === undefined || x.versao === versao));
  if (!r) throw new Error(versao ? `O conceito não tem a versão ${versao}.` : "Este conceito ainda não tem roteiro.");
  if (!cliente?.sigla) return { aviso: "O cliente ainda não tem sigla (página do cliente, aba Dados): sem ela não há código." };
  if (!lote.numero) return { aviso: "Lote sem número: anterior ao código de anúncio." };
  const { formatos, estruturas } = await nomes();
  const codigo = codigoDoRoteiro({ sigla: cliente.sigla, lote: lote.numero, ordem: d.ordem, versao: r.versao });
  return {
    codigo,
    versao: r.versao,
    nomes: nomesDosAnuncios(
      codigo,
      {
        estrutura: d.estruturaId ? estruturas.get(d.estruturaId) : null,
        rotuloPersona: d.rotuloPersona,
        rotuloMotivo: d.rotuloMotivo,
        forcaMotivo: d.forcaMotivo,
        exploracao: d.exploracao,
        formato: d.formatoAnuncioId ? formatos.get(d.formatoAnuncioId) : null,
        formaCta: d.formaCta,
      },
      (r.conteudo as Partial<ConteudoRoteiro>).mecanismosGanchos ?? [],
    ),
  };
}

const contar = (valores: (string | null | undefined)[]) => {
  const m: Record<string, number> = {};
  for (const v of valores) if (v) m[v] = (m[v] ?? 0) + 1;
  return m;
};

// Resumo de um lote para comparar: pedido, variedade dos conceitos, roteiros e custos.
async function resumoDoLote(loteId: string) {
  const db = await getDb();
  const { lote, lista, ultimo } = await loteCompleto(loteId);
  const { formatos, estruturas } = await nomes();
  const ficha = await fichaDoCliente(lote.clienteId);
  const produto = new Map(ficha.produtos.map((p) => [p.id, p.nome]));
  const vivos = lista.filter((d) => d.status !== "descartado");
  const comRoteiro = vivos.map((d) => ultimo(d.id)).filter((r): r is NonNullable<typeof r> => Boolean(r));
  const execs = await db
    .select({ id: execucoes.id, tipo: execucoes.tipo, custo: execucoes.custoUsd })
    .from(execucoes)
    .where(eq(execucoes.id, lote.execucaoId ?? "00000000-0000-0000-0000-000000000000"));
  const pedido = lote.pedido as PedidoLote;
  return {
    lote: lote.numero ? `L${lote.numero}` : lote.id,
    criadoEm: lote.criadoEm,
    pedido: {
      quantidade: pedido.quantidade,
      midias: pedido.midias,
      exploracao: pedido.exploracao ?? 0,
      personaFixa: Boolean(pedido.personaFixaId),
      produtoEmFoco: pedido.produtoFocoId ? (produto.get(pedido.produtoFocoId) ?? "produto fora da ficha") : "todos",
      ganchoFixo: pedido.ganchoFixo ?? null,
      observacao: pedido.observacao || null,
    },
    conceitos: { total: lista.length, ...contar(lista.map((d) => d.status)) },
    variedadeDosConceitosValidos: {
      motivos: new Set(vivos.map((d) => d.motivo).filter(Boolean)).size,
      tiposDeMotivo: contar(vivos.map((d) => (d.tipoMotivo ? (TIPOS_MOTIVO[d.tipoMotivo as TipoMotivo] ?? d.tipoMotivo) : null))),
      forcaDoMotivo: contar(vivos.map((d) => d.forcaMotivo)),
      personas: contar(vivos.map((d) => d.persona)),
      estruturas: contar(vivos.map((d) => (d.estruturaId ? estruturas.get(d.estruturaId) : null))),
      formatosEscolhidos: contar(vivos.map((d) => (d.formatoAnuncioId ? formatos.get(d.formatoAnuncioId) : null))),
      mecanismos: contar(vivos.map((d) => MECANISMOS[d.tipoGancho as Mecanismo]?.nome ?? d.tipoGancho)),
      formasDeCta: contar(vivos.map((d) => (d.formaCta ? (FORMAS_CTA[d.formaCta as FormaCta]?.nome ?? d.formaCta) : null))),
      produtos: contar(vivos.map((d) => (d.produtoId ? produto.get(d.produtoId) : null))),
      semLigacao: vivos.filter((d) => !d.produtoId || ((d.ligacaoItens as string[]) ?? []).length === 0).length,
      exploracao: vivos.filter((d) => d.exploracao).length,
      falasQueAbremEncontradas: vivos.filter((d) => d.falaVerificada === true).length,
    },
    roteiros: {
      total: comRoteiro.length,
      status: contar(comRoteiro.map((r) => r.status)),
      comRegraAConferir: comRoteiro.filter((r) => (r.checagem as ItemChecagem[]).some((c) => !c.ok)).length,
      regrasQueFalharam: contar(comRoteiro.flatMap((r) => (r.checagem as ItemChecagem[]).filter((c) => !c.ok).map((c) => c.regra))),
      motivosDeReprovacao: comRoteiro.filter((r) => r.status === "reprovado" && r.motivo).map((r) => r.motivo),
      custoDosRoteirosAtuais: usd(comRoteiro.reduce((s, r) => s + r.custoUsd, 0)),
    },
    custoDaCriacaoDosConceitos: execs[0] ? usd(execs[0].custo) : null,
  };
}

export async function compararLotes(loteA: string, loteB: string) {
  const [a, b] = [await resumoDoLote(loteA), await resumoDoLote(loteB)];
  return { a, b };
}

// Exporta os roteiros (versão mais recente de cada conceito que tem roteiro) de um ou mais lotes do mesmo cliente para
// um arquivo Markdown em "Claude outputs/". Devolve o caminho. Não muda nada no banco.
export async function exportarRoteiros(loteIds: string[]) {
  if (loteIds.length === 0) throw new Error("Diga pelo menos um lote.");
  const blocos: string[] = [];
  let clienteNome = "";
  let clienteId = "";
  const numeros: string[] = [];
  let total = 0;
  const { formatos, estruturas } = await nomes();
  for (const id of loteIds) {
    const { lote, cliente, lista, ultimo } = await loteCompleto(id);
    if (clienteId && lote.clienteId !== clienteId) throw new Error("Os lotes são de clientes diferentes: exporte um cliente por vez.");
    clienteId = lote.clienteId;
    clienteNome = cliente?.nome ?? "";
    const rotulo = lote.numero ? `L${lote.numero}` : `lote de ${lote.criadoEm.toISOString().slice(0, 10)}`;
    numeros.push(lote.numero ? `L${lote.numero}` : lote.id.slice(0, 8));
    for (const d of lista) {
      const r = ultimo(d.id);
      if (!r) continue;
      total++;
      const checagem = r.checagem as ItemChecagem[];
      const falhas = checagem.filter((c) => !c.ok);
      const avisos = checagem.filter((c) => c.ok && c.aviso);
      const nomesAnuncio = cliente?.sigla && lote.numero ? await nomesDeAnuncio(d.id, r.versao) : null;
      blocos.push(
        [
          `## ${rotulo} · conceito #${d.ordem}${d.estruturaId ? ` · ${estruturas.get(d.estruturaId) ?? ""}` : ""}`,
          "",
          `- Status do roteiro: ${r.status}${r.motivo ? ` (${r.motivo})` : ""} · versão ${r.versao} · ${r.modo} · ${usd(r.custoUsd)}`,
          `- Persona: ${d.persona ?? "—"} · Motivo: ${d.motivo ?? "—"}${d.forcaMotivo ? ` (${d.forcaMotivo})` : ""}`,
          `- Formato: ${d.formatoAnuncioId ? (formatos.get(d.formatoAnuncioId) ?? "—") : "—"} · Mídia: ${d.midia}${d.duracao ? `, ${d.duracao}` : ""}`,
          nomesAnuncio && "nomes" in nomesAnuncio ? `- Código: ${nomesAnuncio.codigo}` : "",
          `- Checagem: ${falhas.length ? `${falhas.length} a conferir (${falhas.map((c) => c.regra).join("; ")})` : "tudo ok"}${avisos.length ? ` · avisos: ${avisos.map((c) => c.regra).join("; ")}` : ""}`,
          "",
          r.texto.trim(),
        ]
          .filter((l) => l !== "")
          .join("\n"),
      );
    }
  }
  const limpo = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const arquivo = `roteiros-${limpo(clienteNome) || "cliente"}-${numeros.join("-")}.md`;
  const pasta = path.join(process.cwd(), "Claude outputs");
  await fs.mkdir(pasta, { recursive: true });
  const md = `# Roteiros de ${clienteNome}: ${numeros.join(", ")}\n\nExportado em ${hojeLocal()}, pelo chat (só leitura do banco). Versão mais recente de cada conceito com roteiro.\n\n${blocos.join("\n\n---\n\n")}\n`;
  await fs.writeFile(path.join(pasta, arquivo), md, "utf8");
  return { arquivo: `Claude outputs/${arquivo}`, roteiros: total };
}

// Formatos de anúncio ativos sem roteiro de referência ativo (a escrita não tem o que imitar neles).
export async function formatosSemReferencia() {
  const { listarReferencias } = await import("@/lib/referencia");
  const refs = await listarReferencias(true);
  const comRef = new Set(refs.map((r) => r.formatoAnuncioId).filter(Boolean));
  return {
    referenciasGerais: refs.filter((r) => !r.formatoAnuncioId).length,
    semReferencia: (await listarFormatosAnuncio(true)).filter((f) => !comRef.has(f.id)).map((f) => ({ id: f.id, nome: f.nome, midia: f.midia })),
  };
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/lotes-chat.ts");
