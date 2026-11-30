import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { analises, clientes, conceitos, evidencias, execucoes, lotes, metodos } from "@/db/schema";
import type { AnaliseGuardada } from "@/lib/analise";
import type { MetadadosAnuncio } from "@/lib/coleta-meta";
import { custoUsd, PRECOS, type Consumo, tokensDe } from "@/lib/precos";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, mensagemDeErro, usd } from "@/lib/execucao-util";
import { blocoCampanha } from "@/lib/campanha";
import { blocoAprendizado, escolhasDeFormato } from "@/lib/aprendizado-formato";
import { leitorDeItens } from "@/lib/json-parcial";
import { codigosDosFormatos, formatosDoPedido, MIDIAS_DO_FORMATO, partesDoFormato, serveParaMidia } from "@/lib/formato-anuncio";
import type { Estrutura, FormatoAnuncio } from "@/db/schema";
import { listarEstruturas, type Parte } from "@/lib/estrutura";
import { metodoParaConceitos } from "@/lib/metodo";
import { aberturaComRotulo, listaParaPedido, normalizarMecanismo, PALAVRAS_MAX_ROTULO } from "@/lib/mecanismos";
import { CHAVES_FORMA_CTA, FORMAS_CTA, normalizarFormaCta } from "@/lib/formas-cta";
import { analiseComPersonasDoCliente, personasAtivas } from "@/lib/personas";

// Criação de conceitos do lote: o Claude propõe N conceitos de criativo (o que será escrito) a partir do método,
// das regras do cliente, da última análise e dos anúncios dos concorrentes. O Breno aprova antes da escrita.

export const CONCEITOS = {
  modelo: "claude-opus-5-5",
  // 28 mil (D65): o lote de validação usou 18,5 mil dos 20 mil da D63 (93%); o raciocínio também conta neste limite.
  // Paga-se só o que for usado; sobe o custo máximo mostrado na tela.
  maxTokensSaida: 28000,
  anunciosDeReferencia: 15,
};

// Mídia do criativo (conceitos.midia e pedido.midias). "Formato", no vocabulário da AdBoltz, é o formato de
// anúncio (src/lib/formato-anuncio.ts). As mídias que se pode pedir (D43): estático, carrossel e vídeo. Se o vídeo é falado ou narrado, quem diz é o
// formato de anúncio escolhido, não a mídia.
export const MIDIAS = {
  estatico: "Estático",
  carrossel: "Carrossel",
  video: "Vídeo",
} as const;
export type Midia = keyof typeof MIDIAS;

// Nome de qualquer mídia guardada. As antigas (vídeo falado e narrado, D27) viraram "video" na migração da D60.
export const NOME_MIDIA: Record<string, string> = { ...MIDIAS };

export const DURACOES = ["20 a 30 s", "45 a 60 s"] as const;

export const NIVEIS_CONSCIENCIA = [
  "inconsciente do problema",
  "consciente do problema",
  "consciente da solução",
  "consciente do produto",
  "pronto para comprar",
] as const;

export type PedidoLote = {
  quantidade: number;
  // As mídias permitidas (o nome do campo é antigo).
  midias: Midia[];
  // Formatos de anúncio que valem neste lote (ids). Vazio = todos os ativos.
  formatosAnuncio?: string[];
  duracoes: string[];
  // Só em lotes antigos (D32): as estruturas de vídeo foram absorvidas pelo esqueleto do formato.
  estruturas?: string[];
  // Campanha do lote (Black Friday...). Vazio = criativos da base.
  campanhaId?: string | null;
  // Conceitos de exploração (D66): testam dores, desejos ou objeções de força média que ainda não tiveram conceito
  // neste cliente. Padrão: 2 em 10. Lotes anteriores não têm (nenhum).
  exploracao?: number;
  observacao: string;
};

// Pior caso: entrada estimada mais a saída máxima.
export function custoMaximoConceitos(tokensEntrada: number): number {
  const p = PRECOS[CONCEITOS.modelo];
  return (p.entrada * tokensEntrada + p.saida * CONCEITOS.maxTokensSaida) / 1_000_000;
}

const ConceitoProposto = z.object({
      midia: z.enum(["video", "estatico", "carrossel"]),
      formatoSugerido: z
        .string()
        .describe("O código do formato de anúncio que você sugere para este conceito, entre os permitidos para a mídia (F1, F2...). Texto vazio se nenhum servir à mídia."),
      formatosAlternativos: z
        .array(z.string())
        .describe("Até dois outros códigos de formato que também serviriam bem a este conceito, diferentes do sugerido. Lista vazia se não houver."),
      estrutura: z
        .string()
        .describe("O código da estrutura narrativa (S1, S2...) que este criativo segue, da lista ESTRUTURAS NARRATIVAS. Texto vazio para estático e carrossel."),
      duracao: z.string().describe("Uma das durações pedidas para vídeo; texto vazio para estático e carrossel."),
      persona: z
        .string()
        .describe("O nome de uma persona da análise, copiado exatamente. Texto vazio se a análise não trouxer personas."),
      rotuloPersona: z.string().describe("A persona em até 3 palavras, para o nome do anúncio (ex.: dono cético)."),
      dor: z
        .string()
        .describe("A dor, o desejo ou a objeção da análise que este criativo ataca, em uma frase, com as palavras do público quando houver."),
      rotuloDor: z.string().describe("A dor em até 3 palavras, para o nome do anúncio (ex.: preço alto)."),
      forcaDaDor: z.string().describe("A força desse item na análise, copiada dela: alta, media ou baixa."),
      publico: z.string().describe("Quem exatamente dentro da persona, em uma frase."),
      consciencia: z.enum(NIVEIS_CONSCIENCIA),
      angulo: z.string().describe("A ideia central do criativo, em uma frase."),
      situacao: z.string().describe("A situação real que a persona vive, em uma frase: um momento concreto, não um resumo do problema."),
      provaAMostrar: z.string().describe("O que se vê ou se prova no anúncio: uma demonstração, um número das evidências ou um caso."),
      falaQueAbre: z.string().describe("A fala literal do público que ancora o conceito, copiada da evidência sem mudar palavras. Texto vazio se nenhuma servir."),
      falaQueAbreEvidencia: z.string().describe("O código da evidência de onde a fala foi copiada (E1, E2...). Texto vazio se não houver fala."),
      portaVoz: z.string().describe("Quem fala em primeira pessoa no anúncio: dono, especialista, funcionário, cliente encenado ou pessoa comum."),
      tipoGancho: z.string().describe("A chave do mecanismo do gancho principal, da lista MECANISMOS DE GANCHO."),
      inicioGancho: z
        .string()
        .describe("As primeiras palavras do gancho (até 15), já com o produto ou a categoria no começo, numa frase falada com verbo, nunca o rótulo do assunto seguido da frase. Não pode depender do formato: o Breno pode trocar o formato sugerido."),
      formaCta: z.string().describe("A chave da forma do CTA, da lista FORMAS DE CTA."),
      promessa: z.string().describe("O que a pessoa ganha, sustentado pelos fatos do cliente."),
      evidencias: z.array(z.string()).describe("Códigos E1, E2... da análise que sustentam o criativo."),
      porque: z.string().describe("Por que este criativo, em uma frase: que dor, desejo ou objeção ataca e como foge da saturação."),
      exploracao: z.boolean().describe("true só nos conceitos de exploração: dor de força média que ainda não teve conceito neste cliente, ou persona de força média."),
});
const SaidaConceitos = z.object({ conceitos: z.array(ConceitoProposto) });

const SISTEMA = `Você é diretor de criação de uma agência de criativos de anúncio para Meta Ads no Brasil.
Sua tarefa agora é só a CRIAÇÃO DE CONCEITOS de um lote de criativos: decidir o que cada um vai dizer, antes de qualquer texto ser escrito.
Siga o método da agência e as regras do cliente que vêm no pedido. Fatos da oferta (preço, taxa, parcela, prazo, garantia, condição, resultado prometido) só da análise; cite os códigos das evidências. Quem fala no anúncio e a situação encenada são livres e não precisam de evidência.
Entregue exatamente a quantidade pedida, distribuindo entre as mídias e durações pedidas.
Você propõe o CONCEITO de cada criativo (persona, ângulo, gancho, promessa) e SUGERE o formato de anúncio. Quem escolhe o formato é o Breno, na revisão: por isso o conceito e o começo do gancho têm que funcionar sem depender do formato sugerido (nada de "esse comentário", "olha essa conta", "nesse quadro").
A dor vem antes da variedade. Cada criativo parte de UMA dor, desejo ou objeção da análise, e a força dela decide se o conceito existe:
- Comece pelas dores, desejos e objeções de força alta e pelas personas de força alta. Elas recebem a maior parte do lote.
- Fora os conceitos de exploração, item de força média só entra depois que os de força alta já têm criativo, e no máximo em um quarto do lote (arredondado para baixo; num lote de até 3, nenhum).
- Conceitos de exploração: o pedido diz quantos. Cada um parte de uma dor, desejo ou objeção de força MÉDIA que ainda não teve conceito neste cliente (o pedido lista as que já tiveram), ou fala com uma persona de força MÉDIA, e vai com exploracao = true. Servem para o resultado na Meta dizer se a dor média, ou a persona média, também vende. Todos os outros vão com exploracao = false.
- Item de força baixa não vira criativo, nem como exploração. Persona de força baixa também não.
- Prefira o item sustentado por fala do público (evidências de fonte "publico") ao sustentado só por notícia, mercado ou site.
- É melhor repetir uma persona forte com outra dor, outro ângulo e outro gancho do que trocar para uma persona fraca só para variar. Nunca troque uma dor forte por uma fraca em nome da diversidade.
- Em cada criativo, diga qual é o item (campo dor) e a força dele na análise (campo forcaDaDor), sem inflar.
Dentro disso, a diversidade é obrigatória, em três eixos: persona, mensagem e formato de anúncio.
- Persona: espalhe o lote entre as personas de força alta; as de força média entram dentro do limite acima e nos conceitos de exploração. Sem personas na análise, varie pelo público. Quando a persona traz motivação central e gatilho de compra, a situação do conceito nasce deles.
- Mensagem: dois criativos não podem repetir a mesma combinação de persona, ângulo e tipo de gancho, nem a mesma combinação de nível de consciência, ângulo e tipo de gancho.
- Estrutura narrativa (só vídeo): escolha para cada criativo a estrutura da lista ESTRUTURAS NARRATIVAS que melhor entrega aquela mensagem (campo estrutura). A estrutura é a forma do conceito: o que acontece no vídeo depois do gancho. Escolha pelo "quando usar" de cada uma.
- Conceitos diferentes de verdade: a Meta trata como um anúncio só os criativos que só mudam o gancho. Respeite os limites de variedade da seção PEDIDO (estruturas, forma do CTA e mecanismo do gancho principal). Dois criativos com a mesma dor precisam de estrutura e situação diferentes.
- Cada conceito diz quem fala (portaVoz, em primeira pessoa), que situação real a persona vive (situacao), o que se vê ou se prova (provaAMostrar) e, quando houver, a fala literal do público que o ancora (falaQueAbre, copiada da evidência sem mudar palavras, com o código dela). Esses campos não dependem do formato.
- Formato de anúncio: sugira para cada criativo o formato que melhor entrega aquela mensagem para aquela persona, entre os permitidos para a mídia, e dê até duas alternativas. Em vídeo, sugira só formatos compatíveis com a estrutura escolhida: os que usam a estrutura do conceito, ou os de forma própria que combinam com ela (a lista de formatos diz). Não repita o formato sugerido no lote enquanto houver outro permitido que sirva bem. O formato sugerido tem que servir à mídia do criativo (a lista diz, entre parênteses, a mídia de cada formato). Se o vídeo é falado ou narrado, quem decide é o formato, não a mídia.
- Se o pedido trouxer os formatos que o Breno escolheu em conceitos anteriores, aprenda com eles: para conceitos parecidos (mesma persona, nível de consciência ou tipo de gancho), sugira o que ele costuma escolher e evite o que ele costuma trocar. As escolhas deste cliente pesam mais que as de outros clientes. Mesmo assim, não repita formato no lote, e pelo menos uma sugestão do lote deve ser um formato que ele ainda não escolheu, para o lote não ficar sempre igual.
Dê preferência ao que o público diz com as próprias palavras (frases e evidências de fala do público) para escolher ângulo e gancho.
O gancho começa com uma frase falada, com verbo, como alguém fala. Nunca comece pelo rótulo do assunto seguido da frase, seja com dois-pontos, vírgula ou travessão ("[Categoria]: me cobraram...", "[Categoria], R$ X por mês..."): não é como alguém fala. O assunto continua no começo, dentro da frase falada ("Me cobraram caro pela [categoria]..."). Abertura falada como "Olha só" pode vir com vírgula. Não use dois-pontos nas primeiras ${PALAVRAS_MAX_ROTULO} palavras do gancho.
Fuja das mensagens marcadas como saturação e do que os anúncios dos concorrentes já repetem.
Se o pedido trouxer uma CAMPANHA, o lote inteiro é dela: cada criativo vende a oferta da campanha, por ângulos diferentes, e segue as regras dela. A base (análise e evidências) continua valendo para público, dores e objeções.`;

// Estruturas narrativas com códigos curtos para o Claude (S1, S2...), na ordem da biblioteca (D63).
export function codigosDasEstruturas(lista: Estrutura[]): { codigo: string; estrutura: Estrutura }[] {
  return lista.map((estrutura, i) => ({ codigo: `S${i + 1}`, estrutura }));
}

// Em vídeo, o formato combina com a estrutura quando usa a estrutura do conceito ou é de forma própria equivalente.
function combina(f: FormatoAnuncio, e: Estrutura): boolean {
  return f.usaEstrutura || ((e.formatosEquivalentes as string[] | null) ?? []).includes(f.id);
}

function blocoEstruturas(lista: { codigo: string; estrutura: Estrutura }[]): string {
  if (lista.length === 0) return "Nenhuma (deixe a estrutura vazia).";
  return lista
    .map(({ codigo, estrutura: e }) => `[${codigo}] ${e.nome}: ${e.descricao} Partes: ${(e.partes as Parte[]).map((p) => p.rotulo).join(", ")}.`)
    .join("\n");
}

function blocoFormatos(lista: { codigo: string; formato: FormatoAnuncio }[], estruturas: { codigo: string; estrutura: Estrutura }[]): string {
  if (lista.length === 0) return "Nenhum (deixe o formato de anúncio vazio).";
  return lista
    .map(({ codigo, formato: f }) => {
      const midia = MIDIAS_DO_FORMATO[f.midia as keyof typeof MIDIAS_DO_FORMATO] ?? f.midia;
      const forma =
        f.midia === "estatico"
          ? ""
          : f.usaEstrutura
            ? " Usa a estrutura do conceito (combina com qualquer estrutura)."
            : ` Forma própria (partes: ${(partesDoFormato(f) ?? []).map((x) => x.rotulo).join(", ")}); combina com: ${estruturas.filter((s) => combina(f, s.estrutura)).map((s) => s.codigo).join(", ") || "nenhuma estrutura"}.`;
      return `[${codigo}] ${f.nome} (${midia}): ${f.comoExecutar}${forma}`;
    })
    .join("\n");
}

function blocoAnuncios(lista: { titulo: string | null; trecho: string; metadados: unknown }[]): string {
  if (lista.length === 0) return "Nenhum anúncio de concorrente coletado.";
  return lista
    .map((a) => {
      const m = a.metadados as MetadadosAnuncio | null;
      const cabeca = [m?.anunciante ?? a.titulo, m?.diasNoAr != null ? `${m.diasNoAr} dias no ar` : null, m?.formato]
        .filter(Boolean)
        .join(" · ");
      return `- [${cabeca}] ${a.trecho.replace(/\s+/g, " ").slice(0, 300)}`;
    })
    .join("\n");
}

export async function montarEntradaConceitos(clienteId: string) {
  const db = await getDb();
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, clienteId));
  const [analise] = await db
    .select()
    .from(analises)
    .where(eq(analises.clienteId, clienteId))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  const anuncios = await db
    .select({ titulo: evidencias.titulo, trecho: evidencias.trecho, metadados: evidencias.metadados })
    .from(evidencias)
    .where(and(eq(evidencias.clienteId, clienteId), eq(evidencias.fonte, "anuncio_meta")));
  const maisAntigos = anuncios
    .filter((a) => (a.metadados as MetadadosAnuncio | null)?.anunciante?.toLowerCase() !== cliente?.nome.toLowerCase())
    .sort(
      (a, b) =>
        ((b.metadados as MetadadosAnuncio | null)?.diasNoAr ?? -1) -
        ((a.metadados as MetadadosAnuncio | null)?.diasNoAr ?? -1),
    )
    .slice(0, CONCEITOS.anunciosDeReferencia);
  return { cliente, analise, maisAntigos };
}

// Dores, desejos e objeções que já tiveram conceito neste cliente, fora o lote indicado (D66). A exploração vai
// para os itens de força média que ainda não estão aqui.
export async function doresJaUsadas(clienteId: string, excetoLoteId?: string): Promise<string[]> {
  const db = await getDb();
  const linhas = await db
    .select({ dor: conceitos.motivo, loteId: conceitos.loteId })
    .from(conceitos)
    .innerJoin(lotes, eq(lotes.id, conceitos.loteId))
    .where(eq(lotes.clienteId, clienteId));
  return [...new Set(linhas.filter((l) => l.dor && l.loteId !== excetoLoteId).map((l) => l.dor!.trim()))];
}

export function textoDoPedido(args: {
  metodoGlobal: string;
  metodoCliente: string | null;
  cliente: { nome: string; site: string | null; descricao: string | null; publico: string | null; compliance: string | null };
  analise: AnaliseGuardada;
  anuncios: string;
  pedido: PedidoLote;
  formatosAnuncio: { codigo: string; formato: FormatoAnuncio }[];
  // Estruturas narrativas ativas, com os códigos S1, S2... (D63).
  estruturas: { codigo: string; estrutura: Estrutura }[];
  // Bloco com as escolhas de formato do Breno em conceitos anteriores (vazio se não houver).
  aprendizado: string;
  campanha: string | null;
  // Dores, desejos e objeções que já tiveram conceito neste cliente (a exploração vai para as que ainda não tiveram).
  doresUsadas?: string[];
}): string {
  const { codigos: _codigos, ...analiseSemCodigos } = args.analise;
  void _codigos;
  const midias = args.pedido.midias.map((f) => MIDIAS[f]).join(", ");
  return [
    "# MÉTODO DA AGÊNCIA",
    args.metodoGlobal,
    "",
    "# REGRAS DESTE CLIENTE",
    args.metodoCliente?.trim() || "Nenhuma regra específica cadastrada.",
    "",
    args.cliente.compliance?.trim()
      ? `# COMPLIANCE DESTE CLIENTE (obrigatório, vale acima do método)\n${args.cliente.compliance.trim()}\n`
      : "",
    "# CLIENTE",
    `Nome: ${args.cliente.nome}`,
    args.cliente.site ? `Site: ${args.cliente.site}` : "",
    args.cliente.descricao ? `O que vende: ${args.cliente.descricao}` : "",
    args.cliente.publico ? `Público imaginado: ${args.cliente.publico}` : "",
    "",
    "# ANÁLISE DA PESQUISA (códigos E1, E2... apontam para as evidências)",
    JSON.stringify(analiseSemCodigos, null, 1),
    "",
    "# ANÚNCIOS ATIVOS DOS CONCORRENTES (mais tempo no ar primeiro)",
    args.anuncios,
    "",
    "# ESTRUTURAS NARRATIVAS (uma por criativo de vídeo; toda estrutura termina em CTA)",
    blocoEstruturas(args.estruturas),
    "",
    "# FORMATOS DE ANÚNCIO PERMITIDOS (entre parênteses, a mídia em que cada um serve)",
    blocoFormatos(args.formatosAnuncio, args.estruturas),
    "",
    "# MECANISMOS DE GANCHO (campo tipoGancho: use a chave)",
    listaParaPedido(),
    "",
    "# FORMAS DE CTA (campo formaCta: use a chave)",
    CHAVES_FORMA_CTA.map((c) => `- ${c}: ${FORMAS_CTA[c].nome} (${FORMAS_CTA[c].descricao})`).join("\n"),
    "",
    args.aprendizado,
    args.campanha ?? "",
    (args.pedido.exploracao ?? 0) > 0
      ? `# DORES QUE JÁ TIVERAM CONCEITO NESTE CLIENTE (a exploração vai para outras)\n${(args.doresUsadas ?? []).map((d) => `- ${d}`).join("\n") || "Nenhuma ainda."}\n`
      : "",
    "# PEDIDO",
    `Quantidade: ${args.pedido.quantidade} criativos.`,
    `Conceitos de exploração: ${args.pedido.exploracao ?? 0} (dor, desejo ou objeção de força média que ainda não teve conceito neste cliente, ou persona de força média, com exploracao = true). Os outros: ${args.pedido.quantidade - (args.pedido.exploracao ?? 0)}, pelas regras da dor forte.`,
    `Mídias permitidas: ${midias}.`,
    `Durações de vídeo permitidas: ${args.pedido.duracoes.join(", ") || "qualquer"}.`,
    textoDosLimites(limitesDeVariedade(args.pedido.quantidade)),
    args.pedido.observacao ? `Observação do Breno: ${args.pedido.observacao}` : "",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

// Limites de variedade do lote (D64), escalados a partir do lote de 10: pelo menos 4 estruturas, nenhuma em mais
// de 2 criativos; nenhuma forma de CTA em mais de 3; nenhum mecanismo de gancho principal em mais de 2.
export function limitesDeVariedade(quantidade: number) {
  const n = Math.max(quantidade, 1);
  return {
    estruturasMinimas: Math.min(n, Math.max(1, Math.round((4 * n) / 10))),
    porEstrutura: Math.max(1, Math.ceil((2 * n) / 10)),
    porFormaCta: Math.max(1, Math.ceil((3 * n) / 10)),
    porMecanismo: Math.max(1, Math.ceil((2 * n) / 10)),
  };
}

// O que a conferência por código do lote precisa de cada conceito.
export type ConferidoNoLote = {
  estrutura: string | null;
  formaCta: string | null;
  mecanismo: string | null;
  dor: string;
  situacao: string;
  falaOk: boolean | null;
  video: boolean;
  exploracao: boolean;
  forca: string | null;
  // Força da persona do conceito (D68): exploração também vale para persona de força média.
  personaForca?: string | null;
  inicioGancho: string;
};

// Conferência por código do lote pronto (D64, D66): conta estruturas, formas de CTA, mecanismos e exploração e
// devolve avisos quando o lote fica concentrado ou foge do pedido. Não reescreve nada: só avisa nos eventos.
export function conferirLote(
  lista: ConferidoNoLote[],
  l: ReturnType<typeof limitesDeVariedade>,
  exploracao: { pedidos: number; doresUsadas: string[] } = { pedidos: 0, doresUsadas: [] },
): string[] {
  const avisos: string[] = [];
  const contar = (valores: (string | null)[]) => {
    const m = new Map<string, number>();
    for (const v of valores) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    return m;
  };
  const acima = (m: Map<string, number>, teto: number) => [...m].filter(([, n]) => n > teto).map(([k, n]) => `${k} (${n})`);
  const videos = lista.filter((c) => c.video);
  if (videos.length) {
    const estruturas = contar(videos.map((c) => c.estrutura));
    const minimo = Math.min(l.estruturasMinimas, videos.length);
    if (estruturas.size < minimo) avisos.push(`Lote concentrado: ${estruturas.size} estrutura(s) diferente(s) nos vídeos; o mínimo era ${minimo}.`);
    const muitas = acima(estruturas, l.porEstrutura);
    if (muitas.length) avisos.push(`Estrutura repetida demais (máximo ${l.porEstrutura}): ${muitas.join(", ")}.`);
    const semEstrutura = videos.filter((c) => !c.estrutura).length;
    if (semEstrutura) avisos.push(`${semEstrutura} conceito(s) de vídeo vieram sem estrutura válida.`);
  }
  const ctas = acima(contar(lista.map((c) => c.formaCta)), l.porFormaCta);
  if (ctas.length) avisos.push(`Forma de CTA repetida demais (máximo ${l.porFormaCta}): ${ctas.join(", ")}.`);
  const mecanismos = acima(contar(lista.map((c) => c.mecanismo)), l.porMecanismo);
  if (mecanismos.length) avisos.push(`Mecanismo de gancho repetido demais (máximo ${l.porMecanismo}): ${mecanismos.join(", ")}.`);
  const foraDaLista = lista.filter((c) => !c.mecanismo).length + lista.filter((c) => !c.formaCta).length;
  if (foraDaLista) avisos.push(`${foraDaLista} mecanismo(s) de gancho ou forma(s) de CTA vieram fora da lista fixa.`);
  // Mesma dor com a mesma estrutura ou a mesma situação.
  const repetidas = lista.filter((a, i) => lista.some((b, j) => j > i && a.dor && a.dor === b.dor && ((a.estrutura && a.estrutura === b.estrutura) || a.situacao === b.situacao)));
  if (repetidas.length) avisos.push(`${repetidas.length} par(es) de conceitos com a mesma dor e a mesma estrutura ou situação.`);
  // Gancho que abre com rótulo e dois-pontos (D67).
  const rotulados = lista.map((c, i) => ({ ordem: i + 1, rotulo: aberturaComRotulo(c.inicioGancho) })).filter((c) => c.rotulo);
  if (rotulados.length) avisos.push(`${rotulados.length} gancho(s) abrem com rótulo e dois-pontos, que não é como alguém fala: ${rotulados.map((c) => `#${c.ordem} "${c.rotulo}:"`).join(", ")}.`);
  const falasErradas = lista.filter((c) => c.falaOk === false).length;
  if (falasErradas) avisos.push(`${falasErradas} fala(s) que abrem o conceito não foram encontradas no trecho da evidência citada: confira no cartão.`);
  // Exploração (D66, D68): quantos vieram, se partem de dor ou persona de força média e, quando é pela dor, se ela
  // ainda não tinha conceito neste cliente.
  const explorando = lista.filter((c) => c.exploracao);
  if (explorando.length !== exploracao.pedidos) avisos.push(`Exploração: o pedido era ${exploracao.pedidos} conceito(s), vieram ${explorando.length}.`);
  const naoMedia = explorando.filter((c) => c.forca !== "media" && c.personaForca !== "media").length;
  if (naoMedia) avisos.push(`${naoMedia} conceito(s) de exploração não partem de dor nem de persona de força média.`);
  const usadas = new Set(exploracao.doresUsadas.map((d) => d.trim().toLowerCase()));
  const repetidaDeAntes = explorando.filter((c) => c.personaForca !== "media" && usadas.has(c.dor)).length;
  if (repetidaDeAntes) avisos.push(`${repetidaDeAntes} conceito(s) de exploração repetem uma dor que já teve conceito neste cliente.`);
  const fracas = lista.filter((c) => c.forca === "baixa").length;
  if (fracas) avisos.push(`${fracas} conceito(s) partem de dor de força baixa, que não deveria virar conceito.`);
  return avisos;
}

function textoDosLimites(l: ReturnType<typeof limitesDeVariedade>): string {
  return [
    "Limites de variedade deste lote:",
    `- Pelo menos ${l.estruturasMinimas} estruturas diferentes entre os criativos de vídeo; nenhuma estrutura em mais de ${l.porEstrutura}.`,
    `- Nenhuma forma de CTA em mais de ${l.porFormaCta} criativos.`,
    `- Nenhum mecanismo de gancho principal em mais de ${l.porMecanismo} criativos.`,
    "- Dois criativos com a mesma dor têm estrutura e situação diferentes.",
  ].join("\n");
}

export function tokensDoTexto(texto: string): number {
  return tokensDe(texto.length) + 500;
}

export async function executarConceitos(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const { loteId } = (execucao.parametros ?? {}) as { loteId?: string };
  const [lote] = loteId ? await db.select().from(lotes).where(eq(lotes.id, loteId)) : [];
  if (!lote) return;

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  let streamAtual: ReturnType<Anthropic["messages"]["stream"]> | null = null;
  // Conceitos já guardados neste lote: o que foi salvo fica, mesmo se a execução parar ou falhar no meio.
  let salvas = 0;
  const salvarConsumo = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db
      .update(execucoes)
      .set({
        custoUsd: custoUsd(CONCEITOS.modelo, consumo),
        tokensEntrada: consumo.entrada,
        tokensSaida: consumo.saida,
        tokensCacheEscrita: consumo.cacheEscrita,
        tokensCacheLeitura: consumo.cacheLeitura,
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));
  const somarUso = (u: Anthropic.Usage) => {
    consumo.entrada += u.input_tokens;
    consumo.saida += u.output_tokens;
    consumo.cacheEscrita += u.cache_creation_input_tokens ?? 0;
    consumo.cacheLeitura += u.cache_read_input_tokens ?? 0;
  };

  try {
    const pedido = lote.pedido as PedidoLote;
    const { cliente, analise, maisAntigos } = await montarEntradaConceitos(lote.clienteId);
    if (!cliente) throw new Error("Cliente não encontrado.");
    if (!analise) throw new Error("Rode a análise da pesquisa antes de criar conceitos.");
    const [mGlobal] = lote.metodoGlobalId
      ? await db.select().from(metodos).where(eq(metodos.id, lote.metodoGlobalId))
      : [];
    const [mCliente] = lote.metodoClienteId
      ? await db.select().from(metodos).where(eq(metodos.id, lote.metodoClienteId))
      : [];
    if (!mGlobal) throw new Error("Método global não encontrado.");

    registrar(
      "inicio",
      `Criação de ${pedido.quantidade} conceitos para ${cliente.nome}, com o método v${mGlobal.versao}${mCliente ? ` e as regras do cliente v${mCliente.versao}` : ""}.`,
    );
    registrar("nota", `O Claude está lendo a análise e ${maisAntigos.length} anúncios de concorrentes. Leva de 1 a 3 minutos.`);

    const formatosPermitidos = codigosDosFormatos(await formatosDoPedido(pedido));
    const doresUsadas = await doresJaUsadas(lote.clienteId, lote.id);
    if ((pedido.exploracao ?? 0) > 0) registrar("nota", `${pedido.exploracao} conceito(s) de exploração: dores de força média fora das ${doresUsadas.length} que já tiveram conceito neste cliente.`);
    const escolhas = await escolhasDeFormato(lote.clienteId);
    if (escolhas.length) {
      registrar(
        "nota",
        `As sugestões de formato levam em conta ${escolhas.filter((e) => e.doCliente).length} escolhas suas neste cliente e ${escolhas.filter((e) => !e.doCliente).length} em outros.`,
      );
    }
    // Estruturas narrativas ativas (D63). Só vale a estrutura que existe na lista, e só em vídeo.
    const estruturasAtivas = codigosDasEstruturas(await listarEstruturas(true));
    const estruturaDoCodigo = (codigo: string, midia: string) =>
      midia === "video" ? (estruturasAtivas.find((s) => s.codigo === codigo.trim().toUpperCase())?.estrutura ?? null) : null;
    // Só vale o formato que existe na lista permitida, serve à mídia escolhida e, em vídeo com estrutura, combina com ela.
    let descombinados = 0;
    const formatoDoCodigo = (codigo: string, midia: string, estrutura: Estrutura | null) => {
      const f = formatosPermitidos.find((x) => x.codigo === codigo.trim().toUpperCase() && serveParaMidia(x.formato, midia))?.formato;
      if (!f) return null;
      if (estrutura && f.midia !== "estatico" && !combina(f, estrutura)) {
        descombinados++;
        return null;
      }
      return f.id;
    };
    // Personas: as ativas da tabela, na versão editada pelo Breno (D68); sem tabela, as da análise.
    const analiseDoPedido = await analiseComPersonasDoCliente(lote.clienteId, analise.conteudo as AnaliseGuardada);
    const personas = analiseDoPedido.personas ?? [];
    const personasAtuais = await personasAtivas(lote.clienteId);
    if (personas.length === 0) {
      registrar(
        "aviso",
        "Nenhuma persona ativa para este cliente (análise anterior às personas, ou todas desativadas). O lote varia pelo público, sem persona.",
      );
    }
    const entrada = textoDoPedido({
      // Só "Vale para os dois" + "Conceito" (D64).
      metodoGlobal: metodoParaConceitos(mGlobal),
      metodoCliente: mCliente?.texto ?? null,
      cliente,
      analise: analiseDoPedido,
      anuncios: blocoAnuncios(maisAntigos),
      pedido,
      formatosAnuncio: formatosPermitidos,
      estruturas: estruturasAtivas,
      aprendizado: blocoAprendizado(escolhas),
      campanha: await blocoCampanha(lote.campanhaId),
      doresUsadas,
    });

    // Quais códigos de evidência da análise são fala do público, para contar em cada conceito (D38).
    const codigosDaAnalise = (analise.conteudo as AnaliseGuardada).codigos ?? {};
    const idsDasEvidencias = Object.values(codigosDaAnalise);
    const dasEvidencias = idsDasEvidencias.length
      ? await db.select({ id: evidencias.id, fonte: evidencias.fonte, trecho: evidencias.trecho }).from(evidencias).where(inArray(evidencias.id, idsDasEvidencias))
      : [];
    const doPublico = new Set(dasEvidencias.filter((e) => e.fonte === "publico").map((e) => e.id));
    // A fala que abre o conceito tem que estar no trecho da evidência citada (D64), como na regra do "verificado".
    const trechoPorCodigo = new Map(Object.entries(codigosDaAnalise).map(([codigo, id]) => [codigo.toUpperCase(), dasEvidencias.find((e) => e.id === id)?.trecho ?? ""]));
    const limpo = (t: string) =>
      t
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    const falaConferida = (fala: string, codigo: string) => {
      const f = limpo(fala);
      return f.length >= 8 && limpo(trechoPorCodigo.get(codigo.trim().toUpperCase()) ?? "").includes(f);
    };
    // O que a conferência por código do lote precisa de cada conceito (D64).
    const doLote: ConferidoNoLote[] = [];
    const codigosDePublico = new Set(Object.entries(codigosDaAnalise).filter(([, id]) => doPublico.has(id)).map(([codigo]) => codigo.toUpperCase()));
    const forcaLimpa = (t: string) => {
      const f = t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
      return f.startsWith("alt") ? "alta" : f.startsWith("med") ? "media" : f.startsWith("baix") ? "baixa" : null;
    };

    // Cada conceito é guardado assim que o Claude termina de escrevê-lo (D57): a pasta Conceitos enche aos poucos,
    // em vez de receber o lote inteiro no fim. As gravações vão em fila, na ordem em que os conceitos chegam.
    let gravacoes: Promise<unknown> = Promise.resolve();
    let ilegiveis = 0;
    const guardar = (item: unknown) => {
      const lida = ConceitoProposto.safeParse(item);
      if (!lida.success) {
        ilegiveis++;
        return;
      }
      const d = lida.data;
      const ordem = ++salvas;
      const estrutura = estruturaDoCodigo(d.estrutura, d.midia);
      // Sugestão que não combina com a estrutura sai; a primeira alternativa que combina sobe para sugerida.
      const candidatos = [d.formatoSugerido, ...d.formatosAlternativos].map((c) => formatoDoCodigo(c, d.midia, estrutura));
      const validos = [...new Set(candidatos.filter((id): id is string => Boolean(id)))];
      const sugerido = validos[0] ?? null;
      const mecanismo = normalizarMecanismo(d.tipoGancho);
      const formaCta = normalizarFormaCta(d.formaCta);
      const fala = d.falaQueAbre.trim();
      const falaOk = fala ? falaConferida(fala, d.falaQueAbreEvidencia) : null;
      doLote.push({
        estrutura: estrutura?.nome ?? null,
        formaCta,
        mecanismo,
        dor: d.dor.trim().toLowerCase(),
        situacao: d.situacao.trim().toLowerCase(),
        falaOk,
        video: d.midia === "video",
        exploracao: d.exploracao,
        forca: forcaLimpa(d.forcaDaDor),
        personaForca: personas.find((p) => p.nome.trim().toLowerCase() === d.persona.trim().toLowerCase())?.forca ?? null,
        inicioGancho: d.inicioGancho,
      });
      gravacoes = gravacoes.then(async () => {
        await db.insert(conceitos).values({
          loteId: lote.id,
          ordem,
          midia: d.midia,
          // O formato fica em aberto até o Breno escolher; o Claude só sugere (D30).
          formatoAnuncioId: null,
          formatoSugeridoId: sugerido,
          formatosAlternativos: validos.slice(1, 3),
          // Só vale a persona que existe na análise (comparação sem diferença de maiúsculas e espaços).
          persona: personas.find((p) => p.nome.trim().toLowerCase() === d.persona.trim().toLowerCase())?.nome ?? null,
          personaId: personasAtuais.find((p) => p.nome.trim().toLowerCase() === d.persona.trim().toLowerCase())?.id ?? null,
          motivo: d.dor.trim() || null,
          forcaMotivo: forcaLimpa(d.forcaDaDor),
          falasPublico: d.evidencias.filter((c) => codigosDePublico.has(c.trim().toUpperCase())).length,
          duracao: d.duracao.trim() || null,
          publico: d.publico,
          consciencia: d.consciencia,
          angulo: d.angulo,
          // Mecanismo da lista fixa (chave); fora da lista, fica o texto que veio.
          tipoGancho: mecanismo ?? d.tipoGancho,
          inicioGancho: d.inicioGancho,
          promessa: d.promessa,
          evidencias: d.evidencias,
          porque: d.porque,
          situacao: d.situacao.trim() || null,
          provaAMostrar: d.provaAMostrar.trim() || null,
          falaQueAbre: fala || null,
          falaQueAbreEvidencia: d.falaQueAbreEvidencia.trim().toUpperCase() || null,
          falaVerificada: falaOk,
          portaVoz: d.portaVoz.trim() || null,
          formaCta: formaCta ?? (d.formaCta.trim() || null),
          rotuloPersona: d.rotuloPersona.trim() || null,
          rotuloMotivo: d.rotuloDor.trim() || null,
          exploracao: d.exploracao,
          // A estrutura narrativa escolhida pelo Claude (D63); o Breno pode trocar no cartão.
          estruturaId: estrutura?.id ?? null,
        });
        // O evento "conceito" faz a tela reler a pasta (painel-execucao.tsx e aviso-execucao.tsx).
        registrar("conceito", `Conceito ${ordem} de ${pedido.quantidade} pronto: ${d.angulo}`);
      });
    };
    const ler = leitorDeItens(guardar);

    const anthropic = new Anthropic();
    const stream = anthropic.messages.stream(
      {
        model: CONCEITOS.modelo,
        max_tokens: CONCEITOS.maxTokensSaida,
        system: SISTEMA,
        output_config: { effort: "high", format: zodOutputFormat(SaidaConceitos) },
        messages: [{ role: "user", content: entrada }],
      },
      { signal: controle.signal },
    );
    streamAtual = stream;
    stream.on("text", (pedaco) => ler(pedaco));
    const resposta = await stream.finalMessage();
    streamAtual = null;
    somarUso(resposta.usage);
    await gravacoes;
    await salvarConsumo();

    const cortada = resposta.stop_reason === "max_tokens";
    if (salvas === 0) {
      throw new Error(cortada ? "A resposta veio cortada antes do primeiro conceito. Nada foi salvo." : "Os conceitos vieram num formato inesperado. Nada foi salvo.");
    }
    if (cortada) registrar("aviso", `A resposta passou do limite de saída e veio cortada: ficaram ${salvas} de ${pedido.quantidade} conceitos.`);
    if (ilegiveis) registrar("aviso", `${ilegiveis} conceito(s) vieram num formato inesperado e não foram guardados.`);
    if (descombinados) registrar("aviso", `${descombinados} sugestão(ões) de formato não combinavam com a estrutura do conceito e foram tiradas.`);
    for (const aviso of conferirLote(doLote, limitesDeVariedade(salvas), { pedidos: pedido.exploracao ?? 0, doresUsadas })) registrar("aviso", aviso);
    const resumo = `${salvas} conceitos propostos. Escolha o formato de cada um e aprove.`;
    registrar("fim", `${resumo} Custo ${usd(custoUsd(CONCEITOS.modelo, consumo))}.`);
    await aguardar();
    await salvarConsumo({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    if (controle.signal.aborted) {
      const parcial = streamAtual?.currentMessage?.usage;
      if (parcial) somarUso(parcial);
      registrar("aviso", salvas ? `Parada por você. Os ${salvas} conceitos já prontos ficam guardados.` : "Parada por você. Nenhum conceito foi salvo.");
      await aguardar();
      await salvarConsumo({ status: "interrompida", concluidoEm: new Date(), resumo: "Parada por você." });
    } else {
      // A chamada pode ter falhado depois de gastar (ex.: resposta cortada no limite de saída): registra o gasto.
      const parcial = streamAtual?.currentMessage;
      if (parcial?.usage) somarUso(parcial.usage);
      const cortada = parcial?.stop_reason === "max_tokens";
      const mensagem = cortada
        ? "A resposta passou do limite de saída e veio cortada. Nada foi salvo, mas a chamada foi cobrada."
        : mensagemDeErro(erro) + (salvas ? ` Os ${salvas} conceitos já prontos ficam guardados.` : "");
      registrar("erro", mensagem);
      await aguardar();
      await salvarConsumo({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}
