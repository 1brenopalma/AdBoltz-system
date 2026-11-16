import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { estruturas, type Estrutura } from "@/db/schema";

// Biblioteca de estruturas de anúncio de vídeo. Todo vídeo tem 3 ganchos; a estrutura define
// as partes que vêm depois, em ordem, e como escrever cada uma. O Breno edita na tela "Método".

export type Parte = { rotulo: string; instrucao: string };

// Estruturas iniciais. A "Clássica" é a que os primeiros roteiros usaram (e vale para direções sem estrutura).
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

// Partes que o roteiro deve ter, conforme o formato e a estrutura escolhida.
export function partesDoRoteiro(formato: string, estrutura: Estrutura | null): Parte[] {
  if (formato === "estatico") return PARTES_ESTATICO;
  if (formato === "carrossel") return PARTES_CARROSSEL;
  return (estrutura?.partes as Parte[] | undefined) ?? ESTRUTURAS_INICIAIS[0].partes;
}

export async function buscarEstrutura(id: string | null): Promise<Estrutura | null> {
  if (!id) return null;
  const db = await getDb();
  const [e] = await db.select().from(estruturas).where(eq(estruturas.id, id));
  return e ?? null;
}

// Limpa e valida o que vem da tela.
export function validarEstrutura(dados: { nome: string; descricao: string; partes: Parte[] }) {
  const nome = dados.nome.trim().slice(0, 120);
  if (!nome) throw new Error("Dê um nome para a estrutura.");
  const partes = dados.partes
    .map((p) => ({ rotulo: p.rotulo.trim().toUpperCase().slice(0, 40), instrucao: p.instrucao.trim().slice(0, 1500) }))
    .filter((p) => p.rotulo);
  if (partes.length === 0) throw new Error("A estrutura precisa de pelo menos uma parte depois dos ganchos.");
  const rotulos = partes.map((p) => p.rotulo);
  if (new Set(rotulos).size !== rotulos.length) throw new Error("Duas partes com o mesmo nome. Use nomes diferentes.");
  if (rotulos.some((r) => /^HOOK/.test(r))) throw new Error("Os 3 ganchos já vêm antes de toda estrutura; não inclua HOOK nas partes.");
  return { nome, descricao: dados.descricao.trim().slice(0, 600), partes };
}
