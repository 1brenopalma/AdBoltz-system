import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { estruturas, type Estrutura } from "@/db/schema";

// LEGADO (D32). As estruturas de vídeo do método foram absorvidas pelo esqueleto de cada formato de anúncio
// (formatos_anuncio.partes, tela "Formatos"). Este arquivo fica só para os conceitos antigos, que apontam para
// uma estrutura e não têm formato, e para as partes fixas de estático e carrossel. Nada novo usa estrutura.

export type Parte = { rotulo: string; instrucao: string };

// Estruturas iniciais. A "Clássica" é a que os primeiros roteiros usaram (e vale para conceitos sem estrutura).
export const ESTRUTURAS_INICIAIS: { nome: string; descricao: string; partes: Parte[] }[] = [
  {
    nome: "Clássica: desenvolvimento e CTA",
    descricao: "Gancho, uma explicação concreta e o CTA. Boa para públicos que já conhecem o problema.",
    partes: [
      {
        rotulo: "DESENVOLVIMENTO",
        instrucao:
          "Explica uma coisa concreta em linguagem simples, com o detalhe que dói e a prova quando houver. No máximo uma objeção, respondida em uma frase.",
      },
      { rotulo: "CTA", instrucao: "Para quem é, o que a pessoa ganha ao clicar e qual botão tocar." },
    ],
  },
  {
    nome: "Promessa e CTA antecipado",
    descricao:
      "Gancho, promessa tangível, um convite leve para clicar logo no começo, contexto curto e o CTA final. Boa para gerar clique barato e deixar a qualificação para a página.",
    partes: [
      {
        rotulo: "PROMESSA",
        instrucao:
          "Uma frase logo depois do gancho com o ganho concreto da pessoa: específico (número, prazo, situação) e crível, nem realidade crua nem mágica. Só o que as evidências sustentam.",
      },
      {
        rotulo: "CTA ANTECIPADO",
        instrucao:
          "Uma frase leve convidando a tocar no botão e dizendo o que ela vê ao clicar. Depois disso o anúncio segue como se nada tivesse acontecido.",
      },
      {
        rotulo: "CONTEXTO",
        instrucao:
          "Curto: como a promessa se cumpre, o que a pessoa encontra depois do clique, uma prova das evidências e um detalhe importante (prazo, condição). Não tente quebrar todas as objeções: isso é trabalho da página.",
      },
      {
        rotulo: "CTA",
        instrucao: "Diz o que a pessoa vai encontrar na próxima página, o que fazer lá e qual botão tocar.",
      },
    ],
  },
];

// Partes fixas dos formatos que não usam estrutura.
export const PARTES_ESTATICO: Parte[] = [
  { rotulo: "TEXTO NA IMAGEM", instrucao: "Textos de apoio curtos que vão na imagem, um por item." },
  { rotulo: "CTA", instrucao: "O chamado para clicar, uma frase por item." },
];
export const PARTES_CARROSSEL: Parte[] = [
  { rotulo: "CARTÕES SEGUINTES", instrucao: "Um item por cartão depois do primeiro, cada um com uma ideia (de 2 a 5 cartões)." },
  { rotulo: "CTA", instrucao: "O chamado para clicar no último cartão, uma frase por item." },
];

// Lista as estruturas; cria as iniciais na primeira vez.
export async function listarEstruturas(apenasAtivas = false): Promise<Estrutura[]> {
  const db = await getDb();
  let lista = await db.select().from(estruturas).orderBy(asc(estruturas.criadoEm));
  if (lista.length === 0) {
    const agora = Date.now();
    lista = await db
      .insert(estruturas)
      .values(ESTRUTURAS_INICIAIS.map((e, i) => ({ ...e, criadoEm: new Date(agora + i) })))
      .returning();
  }
  return apenasAtivas ? lista.filter((e) => e.ativa) : lista;
}

export async function estruturaPadrao(): Promise<Estrutura> {
  const lista = await listarEstruturas();
  return lista[0];
}

// Partes que o roteiro deve ter. Estático e carrossel têm partes fixas. Em vídeo valem as partes do formato
// de anúncio escolhido (D31, D32). A estrutura só entra em conceito antigo, sem formato.
export function partesDoRoteiro(midia: string, estrutura: Estrutura | null, partesDoFormato: Parte[] | null = null): Parte[] {
  if (midia === "estatico") return PARTES_ESTATICO;
  if (midia === "carrossel") return PARTES_CARROSSEL;
  if (partesDoFormato?.length) return partesDoFormato;
  return (estrutura?.partes as Parte[] | undefined) ?? ESTRUTURAS_INICIAIS[0].partes;
}

export async function buscarEstrutura(id: string | null): Promise<Estrutura | null> {
  if (!id) return null;
  const db = await getDb();
  const [e] = await db.select().from(estruturas).where(eq(estruturas.id, id));
  return e ?? null;
}
