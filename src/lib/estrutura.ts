import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { estruturas, type Estrutura } from "@/db/schema";
import { listarFormatosAnuncio } from "@/lib/formato-anuncio";

// Estruturas narrativas (D63, supera em parte a D32). Um conceito tem UMA estrutura, escolhida pelo Claude na criação
// de conceitos (o Breno pode trocar). Nos formatos que são só um jeito de gravar (formatos_anuncio.usa_estrutura),
// as partes do roteiro vêm da estrutura do conceito. Nos formatos com forma própria (Storytelling, Erro Comum...),
// vale o esqueleto do formato; cada estrutura guarda os formatos de forma própria equivalentes a ela.
// As estruturas antigas da D32 ("Clássica" e "Promessa e CTA antecipado") ficam inativas, para os conceitos antigos
// que apontam para elas continuarem abrindo. Editáveis na tela Formatos.

// `opcional` (D74): o redator escreve a parte só se o conceito pedir; ausente, a checagem não cobra.
export type Parte = { rotulo: string; instrucao: string; opcional?: boolean };

// Mesma parte CTA dos esqueletos (src/lib/esqueletos-iniciais.ts).
const CTA: Parte = {
  rotulo: "CTA",
  instrucao:
    "Fecha no mesmo tom do resto, sem virar locutor. Usa a forma de CTA do conceito; se o conceito não trouxer, a que nasce do que acabou de ser dito. Diz o próximo passo concreto: o que a pessoa encontra depois do clique. Filtro de público e nome do botão só quando ajudam.",
};

// Lista inicial (aprovada pelo Breno na D63). `equivalentes`: números dos formatos de forma própria equivalentes
// (lista da AdBoltz, src/lib/formatos-iniciais.ts); no banco ficam os ids.
export const ESTRUTURAS_INICIAIS: { nome: string; descricao: string; partes: Parte[]; equivalentes: number[] }[] = [
  {
    nome: "História",
    descricao: "Quando o conceito parte de uma situação vivida: alguém que passou pelo problema e saiu dele.",
    partes: [
      { rotulo: "SITUAÇÃO", instrucao: "Onde a pessoa estava e o que queria, numa cena concreta: lugar, hora ou um detalhe que se vê. Duas ou três frases, em primeira pessoa quando o formato tem alguém falando." },
      { rotulo: "CONFLITO", instrucao: "O que deu errado e o que isso custou. A tentativa que falhou e o momento em que pesou, com as palavras que o público usa." },
      { rotulo: "VIRADA", instrucao: "O que mudou. O produto entra aqui como o que resolveu, com um fato do cliente dito de forma direta." },
      { rotulo: "DEPOIS", instrucao: "Como ficou, numa imagem concreta. Uma ou duas frases, sem moral da história." },
      CTA,
    ],
    // Storytelling, POV, Encenação, Fofoca
    equivalentes: [2, 13, 33, 41],
  },
  {
    nome: "Demonstração",
    descricao: "Quando dá para mostrar o produto resolvendo: uma tela, um uso, uma conta.",
    partes: [
      { rotulo: "O PROBLEMA", instrucao: "O problema em uma frase, do jeito que o público diz." },
      { rotulo: "MOSTRANDO", instrucao: "O produto em uso, passo a passo, cada fala acompanhando o que aparece. Concreto: o que se clica, o que se vê, quanto tempo leva." },
      { rotulo: "O RESULTADO", instrucao: "O que se vê no fim, como prova. Número só se estiver nas evidências." },
      CTA,
    ],
    // Antes ou Depois, Passo a passo, Papel e Caneta, Estudo Fictício, A + B + C, Revelação (este na D74)
    equivalentes: [8, 55, 4, 42, 44, 37],
  },
  {
    nome: "Depoimento",
    descricao: "Quando a força está na experiência de quem usou. Pode ser encenado; o compliance do cliente vale acima.",
    partes: [
      { rotulo: "COMO ERA", instrucao: "Quem conta, em primeira pessoa, como era antes, com um detalhe concreto do dia a dia. As falas do público dão o jeito de falar. Quem conta pode ter nome, empresa e tempo de uso; resultado prometido só dos fatos do produto." },
      { rotulo: "O QUE FEZ DECIDIR", instrucao: "O momento ou o motivo da decisão, na fala de quem conta." },
      { rotulo: "O QUE MUDOU", instrucao: "A mudança, com o detalhe concreto. Resultado com número, prazo ou valor só se estiver nas evidências." },
      CTA,
    ],
    // Depoimento, Estudo de Caso
    equivalentes: [54, 14],
  },
  {
    nome: "Pergunta do público",
    descricao: "Quando uma dúvida se repete no público.",
    partes: [
      { rotulo: "A PERGUNTA", instrucao: "A pergunta como o público faz, de preferência a frase literal da evidência." },
      { rotulo: "A RESPOSTA", instrucao: "A resposta direta já na primeira frase; depois o porquê, em linguagem simples." },
      { rotulo: "A PROVA", instrucao: "Um fato do cliente, uma demonstração ou um caso que sustenta a resposta." },
      CTA,
    ],
    // Caixinha de perguntas, Respondendo comentários, Entrevista de rua, Tweet na Tela, Conversa por Chamada, Clone
    equivalentes: [39, 5, 7, 20, 15, 61],
  },
  {
    nome: "Comparação",
    descricao: "Quando a pessoa está entre duas opções (o produto e a alternativa, ou dois jeitos de resolver).",
    partes: [
      { rotulo: "AS DUAS OPÇÕES", instrucao: "As duas opções, nomeadas como o público nomeia, em uma ou duas frases." },
      { rotulo: "OS CRITÉRIOS", instrucao: "Um critério por fala: como fica em uma opção e na outra. De dois a quatro critérios, com fatos das evidências; em vídeo de 20 a 30 s, dois." },
      { rotulo: "PARA QUEM É CADA UMA", instrucao: "Para quem cada opção serve, sem desmerecer a outra." },
      CTA,
    ],
    // Comparativo, Péssimo, Bom ou Excelente
    equivalentes: [24, 58],
  },
  {
    nome: "Erro comum",
    descricao: "Quando muita gente faz algo do jeito errado sem saber.",
    partes: [
      { rotulo: "O ERRO", instrucao: "O erro, dito como a pessoa faz, sem acusar quem assiste." },
      { rotulo: "O QUE ELE CUSTA", instrucao: "O que esse erro custa, em tempo, dinheiro ou dor de cabeça, com um detalhe concreto." },
      { rotulo: "O JEITO CERTO", instrucao: "O que fazer no lugar, com o produto entrando como o caminho mais fácil." },
      CTA,
    ],
    // Erro Comum
    equivalentes: [50],
  },
  {
    nome: "Objeção respondida",
    descricao: "Quando uma objeção trava a compra (preço, confiança, dificuldade).",
    partes: [
      { rotulo: "A OBJEÇÃO", instrucao: "A objeção dita com descrença, como o público diz." },
      { rotulo: "O QUE HÁ DE VERDADE", instrucao: "Reconhece em uma frase o que a objeção tem de certo." },
      { rotulo: "O FATO QUE RESPONDE", instrucao: "O fato do cliente que responde, dito de forma direta, sem ressalva de contrato." },
      CTA,
    ],
    // Mito x Verdade, Respondendo comentários, Conversa por Chamada, Clone
    equivalentes: [18, 5, 15, 61],
  },
  {
    // Era "Revelação" (D63); renomeada na D74 para não se confundir com o formato Revelação (mostrar o produto ao vivo).
    nome: "O que ninguém conta",
    descricao: "Quando há algo que quase ninguém conta: um bastidor, um dado, um funcionamento.",
    partes: [
      { rotulo: "O QUE QUASE NINGUÉM CONTA", instrucao: "Anuncia que vai contar algo pouco dito, já com o assunto no começo. Uma ou duas frases, sem enrolar." },
      { rotulo: "A REVELAÇÃO", instrucao: "O que é, dito com clareza e um detalhe concreto." },
      { rotulo: "O QUE ISSO MUDA", instrucao: "O que isso muda para a pessoa, com o produto entrando como a forma de aproveitar." },
      CTA,
    ],
    // Fofoca, Reunião (o formato Revelação, 37, saiu na D74: mostra o produto ao vivo, não conta um bastidor)
    equivalentes: [41, 49],
  },
  {
    nome: "Lista",
    descricao: "Quando o conceito são vários itens curtos: dicas, sinais, motivos.",
    partes: [
      { rotulo: "ITENS", instrucao: "De três a cinco itens, um por fala, cada um com uma frase de explicação; em vídeo de 20 a 30 s, três." },
      // Era "A LIGAÇÃO" (termo nosso), renomeada na D74.
      { rotulo: "O PRODUTO", instrucao: "O que liga os itens ao produto, em uma ou duas frases." },
      CTA,
    ],
    // Lista, Checklist, Ranking, Framework
    equivalentes: [12, 32, 34, 22],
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

// Partes de conceito antigo sem formato e sem estrutura (antes da D32): desenvolvimento e CTA.
const PARTES_LEGADO: Parte[] = [
  {
    rotulo: "DESENVOLVIMENTO",
    instrucao: "Explica uma coisa concreta em linguagem simples, com a prova quando houver. No máximo uma objeção, respondida em uma frase.",
  },
  CTA,
];

// Lista as estruturas; num banco novo (tabela vazia), cria as iniciais, ligando os equivalentes pelo número do formato.
export async function listarEstruturas(apenasAtivas = false): Promise<Estrutura[]> {
  const db = await getDb();
  let lista = await db.select().from(estruturas).orderBy(asc(estruturas.criadoEm));
  if (lista.length === 0) {
    const formatos = await listarFormatosAnuncio();
    const agora = Date.now();
    lista = await db
      .insert(estruturas)
      .values(
        ESTRUTURAS_INICIAIS.map((e, i) => ({
          nome: e.nome,
          descricao: e.descricao,
          partes: e.partes,
          formatosEquivalentes: formatos.filter((f) => f.numero != null && e.equivalentes.includes(f.numero)).map((f) => f.id),
          criadoEm: new Date(agora + i),
        })),
      )
      .returning();
  }
  return apenasAtivas ? lista.filter((e) => e.ativa) : lista;
}

// O formato tem forma própria diferente da estrutura do conceito? Aí vale o esqueleto do formato e a tela avisa.
export function formaPropriaDiferente(
  formato: { id: string; usaEstrutura: boolean } | null,
  estrutura: { formatosEquivalentes: unknown } | null,
): boolean {
  if (!formato || !estrutura || formato.usaEstrutura) return false;
  return !((estrutura.formatosEquivalentes as string[] | null) ?? []).includes(formato.id);
}

// De onde vêm as partes do roteiro (D63):
// - estático e carrossel: partes fixas;
// - formato que usa a estrutura do conceito, com estrutura escolhida: as partes da estrutura;
// - formato com esqueleto (forma própria, ou que usa estrutura mas o conceito é anterior à D63): o esqueleto do formato;
// - conceito antigo sem formato: a estrutura dele (legado da D32) ou desenvolvimento e CTA.
export function partesDoRoteiro(
  midia: string,
  estrutura: Pick<Estrutura, "partes"> | null,
  formato: { partes: Parte[] | null; usaEstrutura: boolean } | null,
): Parte[] {
  if (midia === "estatico") return PARTES_ESTATICO;
  if (midia === "carrossel") return PARTES_CARROSSEL;
  const daEstrutura = (estrutura?.partes as Parte[] | undefined)?.length ? (estrutura!.partes as Parte[]) : null;
  if (formato?.usaEstrutura && daEstrutura) return daEstrutura;
  if (formato?.partes?.length) return formato.partes;
  return daEstrutura ?? PARTES_LEGADO;
}

export async function buscarEstrutura(id: string | null): Promise<Estrutura | null> {
  if (!id) return null;
  const db = await getDb();
  const [e] = await db.select().from(estruturas).where(eq(estruturas.id, id));
  return e ?? null;
}

// Limpa e valida o que vem da tela Formatos.
export function validarEstrutura(dados: { nome: string; descricao: string; partes: Parte[]; formatosEquivalentes: string[] }) {
  const nome = dados.nome.trim().slice(0, 60);
  if (!nome) throw new Error("Dê um nome para a estrutura.");
  const partes = dados.partes
    .map((p) => ({ rotulo: p.rotulo.trim().toUpperCase().slice(0, 40), instrucao: p.instrucao.trim().slice(0, 1500) }))
    .filter((p) => p.rotulo);
  if (partes.length === 0) throw new Error("A estrutura precisa de pelo menos uma parte.");
  const rotulos = partes.map((p) => p.rotulo);
  if (new Set(rotulos).size !== rotulos.length) throw new Error("Duas partes com o mesmo nome. Use nomes diferentes.");
  if (rotulos.some((r) => /^HOOK/.test(r))) throw new Error("Os 3 ganchos já vêm antes; não inclua HOOK nas partes.");
  if (rotulos[rotulos.length - 1] !== "CTA") throw new Error("Toda estrutura termina em CTA.");
  return { nome, descricao: dados.descricao.trim().slice(0, 400), partes, formatosEquivalentes: [...new Set(dados.formatosEquivalentes)] };
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/estrutura.ts");
