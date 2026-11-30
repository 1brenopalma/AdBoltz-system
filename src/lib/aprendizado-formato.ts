import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { conceitos, lotes } from "@/db/schema";
import { listarFormatosAnuncio } from "@/lib/formato-anuncio";

// Aprendizado de formatos (D30). O modelo não é treinado: o sistema guarda que formato o Breno escolheu para
// cada conceito aprovado (e o que o Claude tinha sugerido) e mostra as escolhas recentes no pedido do lote
// seguinte, como exemplo. É preferência do Breno, não desempenho: quando os números da Meta estiverem
// ligados aos roteiros, o resultado dos anúncios deve pesar mais do que isto.

export const APRENDIZADO = {
  // Quantas escolhas recentes entram no pedido: as do próprio cliente e as dos outros clientes.
  doCliente: 30,
  deOutros: 20,
};

export type EscolhaDeFormato = {
  doCliente: boolean;
  persona: string | null;
  consciencia: string;
  angulo: string;
  tipoGancho: string;
  midia: string;
  escolhido: string; // nome do formato
  sugerido: string | null; // nome do formato sugerido pelo Claude
};

// Escolhas que contam: conceito aprovado, com formato escolhido pelo Breno, em lote da D30 em diante
// (tem sugestão gravada) e que não foi tirada do aprendizado. Mais recentes primeiro.
export async function escolhasDeFormato(clienteId: string): Promise<EscolhaDeFormato[]> {
  const db = await getDb();
  const nomes = new Map((await listarFormatosAnuncio()).map((f) => [f.id, f.nome]));
  const linhas = await db
    .select({
      clienteId: lotes.clienteId,
      persona: conceitos.persona,
      consciencia: conceitos.consciencia,
      angulo: conceitos.angulo,
      tipoGancho: conceitos.tipoGancho,
      midia: conceitos.midia,
      escolhidoId: conceitos.formatoAnuncioId,
      sugeridoId: conceitos.formatoSugeridoId,
    })
    .from(conceitos)
    .innerJoin(lotes, eq(conceitos.loteId, lotes.id))
    .where(
      and(
        eq(conceitos.status, "aprovado"),
        eq(conceitos.foraDoAprendizado, false),
        isNotNull(conceitos.formatoAnuncioId),
        isNotNull(conceitos.formatoSugeridoId),
      ),
    )
    .orderBy(desc(conceitos.atualizadoEm))
    .limit(400);
  const todas = linhas
    .map((l) => ({
      doCliente: l.clienteId === clienteId,
      persona: l.persona,
      consciencia: l.consciencia,
      angulo: l.angulo,
      tipoGancho: l.tipoGancho,
      midia: l.midia,
      escolhido: nomes.get(l.escolhidoId ?? "") ?? "",
      sugerido: nomes.get(l.sugeridoId ?? "") ?? null,
    }))
    .filter((e) => e.escolhido);
  return [
    ...todas.filter((e) => e.doCliente).slice(0, APRENDIZADO.doCliente),
    ...todas.filter((e) => !e.doCliente).slice(0, APRENDIZADO.deOutros),
  ];
}

function linha(e: EscolhaDeFormato): string {
  const troca = e.sugerido && e.sugerido !== e.escolhido ? ` (o sugerido era ${e.sugerido}, e foi trocado)` : " (aceitou a sugestão)";
  return `- ${e.persona ?? "sem persona"} | ${e.consciencia} | gancho: ${e.tipoGancho} | ângulo: ${e.angulo.slice(0, 160)} => ${e.escolhido}${troca}`;
}

// Bloco que entra no pedido da criação de conceitos. Vazio enquanto não houver escolhas.
export function blocoAprendizado(escolhas: EscolhaDeFormato[]): string {
  if (escolhas.length === 0) return "";
  const doCliente = escolhas.filter((e) => e.doCliente);
  const deOutros = escolhas.filter((e) => !e.doCliente);
  return [
    "# FORMATOS QUE O BRENO ESCOLHEU EM CONCEITOS ANTERIORES (mais recentes primeiro)",
    doCliente.length ? `Neste cliente:\n${doCliente.map(linha).join("\n")}` : "",
    deOutros.length ? `Em outros clientes (vale como tendência geral, com menos peso):\n${deOutros.map(linha).join("\n")}` : "",
    "",
  ]
    .filter((l, i, a) => l !== "" || i === a.length - 1)
    .join("\n");
}

export type ResumoAprendizado = {
  total: number; // escolhas deste cliente que contam
  aceitas: number; // quantas vezes a sugestão foi aceita
  formatos: { nome: string; vezes: number }[]; // mais escolhidos primeiro
  trocas: { de: string; para: string; vezes: number }[]; // sugestões trocadas, mais frequentes primeiro
};

// O que a tela mostra em "o que ele aprendeu", só com as escolhas do cliente.
export function resumirAprendizado(escolhas: EscolhaDeFormato[]): ResumoAprendizado {
  const doCliente = escolhas.filter((e) => e.doCliente);
  const conta = new Map<string, number>();
  const trocas = new Map<string, number>();
  let aceitas = 0;
  for (const e of doCliente) {
    conta.set(e.escolhido, (conta.get(e.escolhido) ?? 0) + 1);
    if (!e.sugerido || e.sugerido === e.escolhido) aceitas++;
    else trocas.set(`${e.sugerido}\u0000${e.escolhido}`, (trocas.get(`${e.sugerido}\u0000${e.escolhido}`) ?? 0) + 1);
  }
  return {
    total: doCliente.length,
    aceitas,
    formatos: [...conta].map(([nome, vezes]) => ({ nome, vezes })).sort((a, b) => b.vezes - a.vezes),
    trocas: [...trocas]
      .map(([k, vezes]) => ({ de: k.split("\u0000")[0], para: k.split("\u0000")[1], vezes }))
      .sort((a, b) => b.vezes - a.vezes),
  };
}
