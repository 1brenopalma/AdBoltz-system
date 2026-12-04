import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { analises, clientes, conceitos, evidencias, execucoes, lotes, metodos, produtos } from "@/db/schema";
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
import { analiseComPersonasDoCliente, combinaComProduto, idsDePersonasHipotese, personasAtivas, type PersonaDoPedido } from "@/lib/personas";
import { blocoMotivos, montarMotivos, TIPOS_MOTIVO, type Motivo } from "@/lib/motivos";
import { fichaParaPedido, type FichaDoPedido } from "@/lib/ficha";
import { PALAVRAS_INTERNAS, palavrasInternas } from "@/lib/palavras-internas";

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
  // Conceitos de exploração (D66, D69): testam motivos de força média que ainda não tiveram conceito neste cliente.
  // Padrão: 2 em 10. Lotes anteriores não têm (nenhum).
  exploracao?: number;
  // Persona e gancho fixos (D71, item 4): todos os conceitos falam com essa persona e abrem com esse gancho, que vira
  // o H1 palavra por palavra. O pedido do Breno vale acima das regras de força e de exploração do lote automático.
  personaFixaId?: string | null;
  ganchoFixo?: string | null;
  // Produto em foco do lote (D76, fatia 5): só as personas e os motivos que combinam com ele, e só ele na ficha do
  // pedido. Nulo = todos os produtos. Lotes anteriores não têm (todos).
  produtoFocoId?: string | null;
  // Personas marcadas no formulário Criar conceitos (D76, 2026-12-03): só elas entram no pedido e na lista de motivos.
  // Nulo = todas as ativas (lotes anteriores e o chat). Com persona fixa, vale só ela.
  personasIds?: string[] | null;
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
      motivo: z.string().describe("O código do motivo deste criativo, da lista MOTIVOS (M1, M2...). Nenhum motivo se repete no lote."),
      rotuloMotivo: z.string().describe("O motivo em até 3 palavras, para o nome do anúncio (ex.: preço alto)."),
      produto: z.string().describe("O código do produto da FICHA DO PRODUTO que este criativo vende (PR1, PR2...); um só. Texto vazio se o pedido não trouxer ficha."),
      ligacao: z.string().describe("Por que esse produto atende esse motivo, em uma frase, só com o que a ficha confirma. Texto vazio se não houver ficha."),
      ligacaoItens: z
        .array(z.string())
        .describe("Códigos dos itens confirmados da ficha que provam a ligação (IF1, IF2...). Lista vazia se nenhum item confirmado prova."),
      publico: z.string().describe("Quem exatamente dentro da persona, em uma frase."),
      consciencia: z.enum(NIVEIS_CONSCIENCIA),
      angulo: z.string().describe("A ideia central do criativo, em uma frase."),
      situacao: z.string().describe("A situação real que a persona vive, em uma frase: um momento concreto, não um resumo do problema."),
      // D78: uma cena e no máximo um fato; a lista de itens virava lista no roteiro.
      provaAMostrar: z
        .string()
        .describe("O que se vê ou se prova no anúncio: UMA cena (o que a pessoa vê ou vive) e no máximo UM fato da oferta. Nunca uma lista de itens, recursos ou do que o pacote inclui."),
      falaQueAbre: z.string().describe("A fala literal do público que ancora o conceito, copiada da evidência sem mudar palavras. Texto vazio se nenhuma servir."),
      falaQueAbreEvidencia: z.string().describe("O código da evidência de onde a fala foi copiada (E1, E2...). Texto vazio se não houver fala."),
      portaVoz: z.string().describe("Quem fala em primeira pessoa no anúncio: dono, especialista, funcionário, cliente encenado ou pessoa comum."),
      tipoGancho: z.string().describe("A chave do mecanismo do gancho principal, da lista MECANISMOS DE GANCHO."),
      inicioGancho: z
        .string()
        .describe("As primeiras palavras do gancho (até 15), numa frase falada com verbo, nunca o rótulo do assunto seguido da frase. Não pode depender do formato: o Breno pode trocar o formato sugerido."),
      formaCta: z.string().describe("A chave da forma do CTA, da lista FORMAS DE CTA."),
      promessa: z.string().describe("O que a pessoa ganha, sustentado pelos fatos do cliente."),
      evidencias: z.array(z.string()).describe("Códigos E1, E2... da análise que sustentam o criativo."),
      porque: z.string().describe("Por que este criativo, em uma frase: que motivo atende e como foge da saturação."),
      exploracao: z.boolean().describe("true só nos conceitos de exploração: motivo de força média que ainda não teve conceito neste cliente, ou persona de força média."),
});
export const SaidaConceitos = z.object({ conceitos: z.array(ConceitoProposto) });

const SISTEMA = `Você é diretor de criação de uma agência de criativos de anúncio para Meta Ads no Brasil.
Sua tarefa agora é só a CRIAÇÃO DE CONCEITOS de um lote de criativos: decidir o que cada um vai dizer, antes de qualquer texto ser escrito.
Siga o método da agência e as regras do cliente que vêm no pedido. Fatos da oferta (preço, taxa, parcela, prazo, garantia, condição, resultado prometido) só dos itens confirmados da FICHA DO PRODUTO, quando o pedido trouxer uma; nunca dos itens a confirmar, nunca contra os itens que ela manda não afirmar. Sem ficha no pedido, só da análise; cite os códigos das evidências. Preço vai sempre com a condição dele (no plano anual, no primeiro ano...), inclusive no começo do gancho. Quem fala no anúncio e a situação encenada são livres e não precisam de evidência: cliente encenado com nome, empresa e tempo de uso, e a ferramenta ou marca que a pessoa usa ou usava como parte da cena e da dor.
Entregue a quantidade pedida, distribuindo entre as mídias e durações pedidas. Menos só quando faltarem motivos (regra abaixo).
Você propõe o CONCEITO de cada criativo (persona, ângulo, gancho, promessa) e SUGERE o formato de anúncio. Quem escolhe o formato é o Breno, na revisão: por isso o conceito e o começo do gancho têm que funcionar sem depender do formato sugerido (nada de "esse comentário", "olha essa conta", "nesse quadro").
O motivo vem antes da variedade. Cada criativo parte de UM motivo da lista MOTIVOS do pedido (campo motivo, com o código): um item da análise (dor, desejo, objeção) ou a motivação e o gatilho de uma persona. A lista já vem com o tipo e a força de cada um; força baixa não está nela e não vira criativo.
- Nenhum motivo se repete no lote. Comece pelos de força alta; quando eles acabarem, use os de força média em vez de repetir. Se nem assim houver motivos para a quantidade pedida, entregue menos criativos: nunca repita um motivo para completar.
- O lote usa pelo menos 3 tipos de motivo (dor, desejo, momento de vida, status, objeção), quando a lista tiver.
- Dois motivos diferentes que dizem quase a mesma coisa (um item da análise e a motivação de uma persona sobre o mesmo assunto) contam como o mesmo: use só um. A lista marca os que se apoiam nas mesmas evidências.
- Conceitos de exploração: o pedido diz quantos. Cada um parte de um motivo de força MÉDIA que ainda não teve conceito neste cliente (a lista marca os que já tiveram), ou fala com uma persona de força MÉDIA ou marcada como hipótese, e vai com exploracao = true. Servem para o resultado na Meta dizer se o motivo médio, ou a persona média ou hipótese, também vende. Todos os outros vão com exploracao = false.
- Persona marcada como hipótese (hipotese: true, sem fala de compra nem dado do cliente) só entra em conceito de exploração.
- Motivo que vem de uma persona: o criativo fala com essa persona, e a situação nasce da motivação e do gatilho dela.
- Prefira o motivo sustentado por fala do público (evidências de fonte "publico") ao sustentado só por notícia, mercado ou site.
- Pode repetir uma persona forte com outro motivo, outro ângulo e outro gancho; não troque para uma persona fraca só para variar.
Palavras internas: nos campos que vão para o redator (ângulo, situação, prova a mostrar, fala, promessa, começo do gancho, ligação, porquê), nunca use as palavras ${PALAVRAS_INTERNAS.join(", ")} (nem no plural). São palavras nossas, não do anúncio: escreva sobre o produto, a pessoa e o que ela vive.
Produto e ligação: cada criativo vende UM produto da FICHA DO PRODUTO (campo produto) e diz a ligação, por que esse produto atende esse motivo, em uma frase (campo ligacao), com os códigos dos itens confirmados que provam (campo ligacaoItens). Sem item confirmado que prove, deixe ligacaoItens vazio: o cartão mostra "sem ligação" e o Breno decide. A promessa só usa itens confirmados do produto escolhido. Sem ficha no pedido, deixe produto, ligacao e ligacaoItens vazios.
Dentro disso, a diversidade é obrigatória, em três eixos: persona, mensagem e formato de anúncio.
- Persona: espalhe o lote entre as personas de força alta; as de força média entram dentro do limite acima e nos conceitos de exploração. Sem personas na análise, varie pelo público. Quando a persona traz motivação central e gatilho de compra, a situação do conceito nasce deles.
- Mensagem: dois criativos não podem repetir a mesma combinação de persona, ângulo e tipo de gancho, nem a mesma combinação de nível de consciência, ângulo e tipo de gancho.
- Estrutura narrativa (só vídeo): escolha para cada criativo a estrutura da lista ESTRUTURAS NARRATIVAS que melhor entrega aquela mensagem (campo estrutura). A estrutura é a forma do conceito: o que acontece no vídeo depois do gancho. Escolha pelo "quando usar" de cada uma.
- Conceitos diferentes de verdade: a Meta trata como um anúncio só os criativos que só mudam o gancho. Respeite os limites de variedade da seção PEDIDO (motivos, estruturas, forma do CTA e mecanismo do gancho principal).
- Cada conceito diz quem fala (portaVoz, em primeira pessoa), que situação real a persona vive (situacao), o que se vê ou se prova (provaAMostrar: uma cena e no máximo um fato, nunca lista de itens) e, quando houver, a fala literal do público que o ancora (falaQueAbre, copiada da evidência sem mudar palavras, com o código dela). Esses campos não dependem do formato.
- Formato de anúncio: sugira para cada criativo o formato que melhor entrega aquela mensagem para aquela persona, entre os permitidos para a mídia, e dê até duas alternativas. Em vídeo, sugira só formatos compatíveis com a estrutura escolhida: os que usam a estrutura do conceito, ou os de forma própria que combinam com ela (a lista de formatos diz). Não repita o formato sugerido no lote enquanto houver outro permitido que sirva bem. O formato sugerido tem que servir à mídia do criativo (a lista diz, entre parênteses, a mídia de cada formato). Se o vídeo é falado ou narrado, quem decide é o formato, não a mídia.
- Se o pedido trouxer os formatos que o Breno escolheu em conceitos anteriores, aprenda com eles: para conceitos parecidos (mesma persona, nível de consciência ou tipo de gancho), sugira o que ele costuma escolher e evite o que ele costuma trocar. As escolhas deste cliente pesam mais que as de outros clientes. Mesmo assim, não repita formato no lote, e pelo menos uma sugestão do lote deve ser um formato que ele ainda não escolheu, para o lote não ficar sempre igual.
Dê preferência ao que o público diz com as próprias palavras (frases e evidências de fala do público) para escolher ângulo e gancho.
O gancho começa com uma frase falada, com verbo, como alguém fala. Nunca comece pelo rótulo do assunto seguido da frase, seja com dois-pontos, vírgula ou travessão ("[Categoria]: me cobraram...", "[Categoria], R$ X por mês..."): não é como alguém fala. Abertura falada como "Olha só" pode vir com vírgula. Não use dois-pontos nas primeiras ${PALAVRAS_MAX_ROTULO} palavras do gancho.
Fuja das mensagens marcadas como saturação e do que os anúncios dos concorrentes já repetem.
Se o pedido trouxer uma CAMPANHA, o lote inteiro é dela: cada criativo vende a oferta da campanha, por ângulos diferentes, e segue as regras dela. A base (análise e evidências) continua valendo para público, dores e objeções.
Se o PEDIDO trouxer PERSONA FIXA ou GANCHO FIXO, é pedido direto do Breno e vale acima das regras de força e de exploração: todos os criativos falam com a persona fixa (mesmo de força baixa ou hipótese) e abrem com o gancho fixo. A diversidade fica no motivo, na estrutura e na situação: nenhum motivo, estrutura ou situação se repete. Os outros limites de variedade continuam.`;

// Estruturas narrativas com códigos curtos para o Claude (S1, S2...), na ordem da biblioteca (D63).
export function codigosDasEstruturas(lista: Estrutura[]): { codigo: string; estrutura: Estrutura }[] {
  return lista.map((estrutura, i) => ({ codigo: `S${i + 1}`, estrutura }));
}

// Em vídeo, o formato combina com a estrutura quando usa a estrutura do conceito ou é de forma própria equivalente.
export function combina(f: FormatoAnuncio, e: Estrutura): boolean {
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

// Motivos que já tiveram conceito neste cliente, fora o lote indicado (D66, D69). A exploração vai para os motivos
// de força média que ainda não estão aqui.
export async function motivosJaUsados(clienteId: string, excetoLoteId?: string): Promise<string[]> {
  const db = await getDb();
  const linhas = await db
    .select({ motivo: conceitos.motivo, loteId: conceitos.loteId })
    .from(conceitos)
    .innerJoin(lotes, eq(lotes.id, conceitos.loteId))
    .where(eq(lotes.clienteId, clienteId));
  return [...new Set(linhas.filter((l) => l.motivo && l.loteId !== excetoLoteId).map((l) => l.motivo!.trim()))];
}

// Persona fixa do pedido (D71, item 4): deixa só ela nas personas do pedido, qualquer que seja a força, e a devolve.
export async function aplicarPersonaFixa(
  clienteId: string,
  analise: AnaliseGuardada,
  personaFixaId?: string | null,
  produtoFocoId?: string | null,
): Promise<PersonaDoPedido | null> {
  if (!personaFixaId) return null;
  const linha = (await personasAtivas(clienteId)).find((p) => p.id === personaFixaId);
  if (linha && !combinaComProduto(linha, produtoFocoId)) {
    throw new Error(`A persona “${linha.nome}” é ligada a outro produto: troque o produto em foco do lote ou a persona.`);
  }
  const fixa = linha ? ((analise.personas ?? []) as PersonaDoPedido[]).find((p) => p.nome === linha.nome) : null;
  if (!fixa) throw new Error("A persona escolhida não está entre as ativas do cliente.");
  analise.personas = [fixa];
  return fixa;
}

// Motivos e ficha do pedido (D69, partes 4 e 5): os mesmos na estimativa e na execução.
// `semHipotese`: lote sem exploração, em que persona hipótese não entra; os motivos dela também ficam de fora.
// `soPersonaId`: lote de persona fixa (D71, item 4): só os motivos dessa persona e os da análise.
// `produtoId`: produto em foco (D76, fatia 5): os motivos das personas ligadas a outro produto ficam de fora, e a ficha
// leva só esse produto. Dores, desejos e objeções não têm produto: valem para todos.
export async function motivosEFicha(
  clienteId: string,
  analise: AnaliseGuardada,
  excetoLoteId?: string,
  opcoes: { semHipotese?: boolean; soPersonaId?: string | null; produtoId?: string | null; personasIds?: string[] | null } = {},
): Promise<{ motivos: Motivo[]; ficha: FichaDoPedido }> {
  const codigoDoId = new Map(Object.entries(analise.codigos ?? {}).map(([codigo, id]) => [id, codigo]));
  const fora = opcoes.semHipotese ? await idsDePersonasHipotese(clienteId) : new Set<string>();
  const personas = (await personasAtivas(clienteId))
    .filter(
      (p) =>
        !fora.has(p.id) &&
        (!opcoes.soPersonaId || p.id === opcoes.soPersonaId) &&
        combinaComProduto(p, opcoes.produtoId) &&
        (!opcoes.personasIds || opcoes.personasIds.includes(p.id)),
    )
    .map((p) => ({
    id: p.id,
    nome: p.nome,
    forca: p.forca,
    motivacao: p.motivacao,
    gatilho: p.gatilho,
    tipoMotivacao: p.tipoMotivacao,
    evidencias: p.evidenciaIds.map((id) => codigoDoId.get(id)).filter((c): c is string => Boolean(c)),
  }));
  return {
    motivos: montarMotivos(analise, personas, await motivosJaUsados(clienteId, excetoLoteId)),
    ficha: await fichaParaPedido(clienteId, opcoes.produtoId),
  };
}

// O produto em foco: ativo e do cliente. Devolve o nome; erro se o produto não serve.
export async function produtoDoFoco(clienteId: string, produtoId: string | null | undefined): Promise<{ id: string; nome: string } | null> {
  if (!produtoId) return null;
  const db = await getDb();
  const [p] = await db
    .select({ id: produtos.id, nome: produtos.nome, ativo: produtos.ativo })
    .from(produtos)
    .where(and(eq(produtos.id, produtoId), eq(produtos.clienteId, clienteId)));
  if (!p) throw new Error("O produto em foco não é deste cliente.");
  if (!p.ativo) throw new Error(`O produto “${p.nome}” está desativado na ficha: escolha outro ou todos.`);
  return { id: p.id, nome: p.nome };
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
  // Motivos numerados (M1, M2...) e a ficha do produto (D69).
  motivos: Motivo[];
  ficha: FichaDoPedido;
  // Nome da persona fixa do pedido (D71, item 4).
  personaFixa?: string | null;
  // Nome do produto em foco do lote (D76, fatia 5).
  produtoFoco?: string | null;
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
    "# MOTIVOS (um por criativo, sem repetir; força alta primeiro)",
    blocoMotivos(args.motivos),
    "",
    args.ficha.texto
      ? `# FICHA DO PRODUTO (produtos PR1, PR2...; itens confirmados IF1, IF2... são os únicos fatos de oferta que podem ser afirmados)\n${args.ficha.texto}\n`
      : "# FICHA DO PRODUTO\nEste cliente ainda não tem ficha: deixe produto, ligacao e ligacaoItens vazios; fatos da oferta só da análise.\n",
    "# PEDIDO",
    `Quantidade: ${args.pedido.quantidade} criativos (menos, se faltarem motivos sem repetir).`,
    args.produtoFoco ? `PRODUTO EM FOCO: todos os criativos vendem "${args.produtoFoco}" (o único produto da ficha neste pedido). Escolha motivos e personas que esse produto atende.` : "",
    ...(args.personaFixa || args.pedido.ganchoFixo
      ? [
          args.personaFixa ? `PERSONA FIXA: todos os criativos falam com a persona "${args.personaFixa}" (campo persona com esse nome). Escolha os motivos da lista que essa persona vive.` : "",
          args.pedido.ganchoFixo
            ? `GANCHO FIXO: todos os criativos abrem com este gancho do Breno, palavra por palavra: "${args.pedido.ganchoFixo}". Em inicioGancho, copie-o igual; em tipoGancho, a chave do mecanismo dele. Ele vira o primeiro gancho do roteiro; os outros dois o redator escreve com outros mecanismos.`
            : "",
          "Sem conceitos de exploração (exploracao = false em todos): é pedido do Breno, e a regra de força e de exploração não vale.",
          "Cada criativo com motivo, estrutura e situação diferentes dos outros.",
        ].filter(Boolean)
      : [
          `Conceitos de exploração: ${args.pedido.exploracao ?? 0} (motivo de força média que ainda não teve conceito neste cliente, ou persona de força média, com exploracao = true). Os outros: ${args.pedido.quantidade - (args.pedido.exploracao ?? 0)}, pelos motivos de força alta primeiro.`,
        ]),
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
  // Código do motivo da lista (M1...); nulo se veio fora dela.
  motivo: string | null;
  situacao: string;
  falaOk: boolean | null;
  video: boolean;
  exploracao: boolean;
  forca: string | null;
  // Força da persona do conceito (D68): exploração também vale para persona de força média.
  personaForca?: string | null;
  // Persona do conceito marcada como hipótese: no lote automático, só em conceito de exploração.
  personaHipotese?: boolean;
  inicioGancho: string;
  // Sem produto ou sem item confirmado que prove a ligação (D69). Nulo quando o pedido não trouxe ficha.
  semLigacao?: boolean | null;
  // Palavras internas (ficha, conceito, motivo, ligação, item) nos campos que vão para o redator.
  palavrasInternas?: string[];
};

// Conferência por código do lote pronto (D64, D66): conta estruturas, formas de CTA, mecanismos e exploração e
// devolve avisos quando o lote fica concentrado ou foge do pedido. Não reescreve nada: só avisa nos eventos.
export function conferirLote(
  lista: ConferidoNoLote[],
  l: ReturnType<typeof limitesDeVariedade>,
  exploracao: { pedidos: number } = { pedidos: 0 },
  // A lista de motivos do pedido (D69): repetição, tipos, força média antes de acabar a alta, exploração.
  motivos: Motivo[] = [],
  // Lote de persona ou gancho fixos (D71, item 4): o mecanismo é o do gancho do Breno em todos e a persona é a dele.
  fixos: { persona?: boolean; gancho?: boolean } = {},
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
  const mecanismos = fixos.gancho ? [] : acima(contar(lista.map((c) => c.mecanismo)), l.porMecanismo);
  if (fixos.gancho || fixos.persona) {
    const situacoes = acima(contar(lista.map((c) => c.situacao || null)), 1);
    if (situacoes.length) avisos.push(`Situação repetida no lote: ${situacoes.length} situação(ões) aparecem em mais de um conceito.`);
  }
  if (mecanismos.length) avisos.push(`Mecanismo de gancho repetido demais (máximo ${l.porMecanismo}): ${mecanismos.join(", ")}.`);
  const foraDaLista = lista.filter((c) => !c.mecanismo).length + lista.filter((c) => !c.formaCta).length;
  if (foraDaLista) avisos.push(`${foraDaLista} mecanismo(s) de gancho ou forma(s) de CTA vieram fora da lista fixa.`);
  // Motivos (D69): nenhum se repete; pelo menos 3 tipos quando a lista tem; médio só depois de usar os fortes.
  const porCodigo = new Map(motivos.map((m) => [m.codigo, m]));
  const usados = contar(lista.map((c) => c.motivo));
  const repetidos = [...usados].filter(([, n]) => n > 1).map(([k, n]) => `${k} (${n})`);
  if (repetidos.length) avisos.push(`Motivo repetido no lote: ${repetidos.join(", ")}. Os cartões marcam "motivo repetido".`);
  const codigosUsados = [...usados.keys()];
  const pares = codigosUsados.flatMap((a, i) => codigosUsados.slice(i + 1).filter((b) => porCodigo.get(a)?.parecidos.includes(b)).map((b) => `${a} e ${b}`));
  if (pares.length) avisos.push(`Motivos diferentes sobre o mesmo assunto (apoiados quase nas mesmas evidências): ${pares.join("; ")}.`);
  const fora = lista.filter((c) => !c.motivo || !porCodigo.has(c.motivo)).length;
  if (fora && motivos.length) avisos.push(`${fora} conceito(s) vieram com motivo fora da lista.`);
  const tiposNaLista = new Set(motivos.map((m) => m.tipo));
  const tiposNoLote = new Set([...usados.keys()].map((k) => porCodigo.get(k)?.tipo).filter((t): t is Motivo["tipo"] => Boolean(t)));
  const minimoTipos = Math.min(3, tiposNaLista.size, lista.length);
  if (motivos.length && tiposNoLote.size < minimoTipos) {
    avisos.push(`Lote com ${tiposNoLote.size} tipo(s) de motivo (${[...tiposNoLote].map((t) => TIPOS_MOTIVO[t]).join(", ")}); o mínimo era ${minimoTipos}.`);
  }
  const fortesLivres = motivos.filter((m) => m.forca === "alta" && !usados.has(m.codigo)).length;
  const mediosSemExploracao = lista.filter((c) => !c.exploracao && c.motivo && porCodigo.get(c.motivo)?.forca === "media").length;
  if (fortesLivres && mediosSemExploracao) avisos.push(`${mediosSemExploracao} conceito(s) usam motivo de força média com ${fortesLivres} motivo(s) de força alta sem conceito.`);
  const comInternas = lista.map((c, i) => ({ ordem: i + 1, p: c.palavrasInternas ?? [] })).filter((c) => c.p.length);
  if (comInternas.length) avisos.push(`Palavras internas nos campos que vão para o roteiro: ${comInternas.map((c) => `#${c.ordem} (${c.p.join(", ")})`).join(", ")}.`);
  const semLigacao = lista.filter((c) => c.semLigacao === true).length;
  if (semLigacao) avisos.push(`${semLigacao} conceito(s) sem ligação: sem produto da ficha ou sem item confirmado que prove por que o produto atende o motivo. Os cartões marcam "sem ligação".`);
  // Gancho que abre com rótulo e dois-pontos (D67).
  const rotulados = lista.map((c, i) => ({ ordem: i + 1, rotulo: aberturaComRotulo(c.inicioGancho) })).filter((c) => c.rotulo);
  if (rotulados.length) avisos.push(`${rotulados.length} gancho(s) abrem com rótulo e dois-pontos, que não é como alguém fala: ${rotulados.map((c) => `#${c.ordem} "${c.rotulo}:"`).join(", ")}.`);
  const falasErradas = lista.filter((c) => c.falaOk === false).length;
  if (falasErradas) avisos.push(`${falasErradas} fala(s) que abrem o conceito não foram encontradas no trecho da evidência citada: confira no cartão.`);
  // Exploração (D66, D68, D69): quantos vieram, se partem de motivo ou persona de força média e, quando é pelo motivo, se ele
  // ainda não tinha conceito neste cliente.
  const explorando = lista.filter((c) => c.exploracao);
  if (explorando.length !== exploracao.pedidos) avisos.push(`Exploração: o pedido era ${exploracao.pedidos} conceito(s), vieram ${explorando.length}.`);
  const naoMedia = explorando.filter((c) => c.forca !== "media" && c.personaForca !== "media" && !c.personaHipotese).length;
  if (naoMedia) avisos.push(`${naoMedia} conceito(s) de exploração não partem de motivo nem de persona de força média ou hipótese.`);
  const hipoteseFora = fixos.persona ? 0 : lista.filter((c) => c.personaHipotese && !c.exploracao).length;
  if (hipoteseFora) avisos.push(`${hipoteseFora} conceito(s) fora da exploração falam com persona marcada como hipótese, que só vai para exploração.`);
  const repetidoDeAntes = explorando.filter((c) => c.personaForca !== "media" && c.motivo && porCodigo.get(c.motivo)?.jaUsado).length;
  if (repetidoDeAntes) avisos.push(`${repetidoDeAntes} conceito(s) de exploração repetem um motivo que já teve conceito neste cliente.`);
  return avisos;
}

function textoDosLimites(l: ReturnType<typeof limitesDeVariedade>): string {
  return [
    "Limites de variedade deste lote:",
    `- Pelo menos ${l.estruturasMinimas} estruturas diferentes entre os criativos de vídeo; nenhuma estrutura em mais de ${l.porEstrutura}.`,
    `- Nenhuma forma de CTA em mais de ${l.porFormaCta} criativos.`,
    `- Nenhum mecanismo de gancho principal em mais de ${l.porMecanismo} criativos.`,
    "- Nenhum motivo se repete; pelo menos 3 tipos de motivo, quando a lista tiver.",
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
    // Produto em foco (D76, fatia 5): personas ligadas a outro produto ficam de fora, com os motivos delas; a ficha leva só ele.
    const produtoFoco = await produtoDoFoco(lote.clienteId, pedido.produtoFocoId);
    const marcadas = pedido.personaFixaId ? null : (pedido.personasIds ?? null);
    const analiseDoPedido = await analiseComPersonasDoCliente(lote.clienteId, analise.conteudo as AnaliseGuardada, { produtoId: produtoFoco?.id, personasIds: marcadas });
    if (marcadas) {
      const desmarcadas = (await personasAtivas(lote.clienteId)).filter((p) => combinaComProduto(p, produtoFoco?.id) && !marcadas.includes(p.id));
      if (desmarcadas.length) registrar("nota", `Persona(s) desmarcada(s) no formulário, fora do lote com os motivos delas: ${desmarcadas.map((p) => p.nome).join(", ")}.`);
    }
    if (produtoFoco) {
      const deOutro = (await personasAtivas(lote.clienteId)).filter((p) => !combinaComProduto(p, produtoFoco.id));
      registrar(
        "nota",
        `Produto em foco: ${produtoFoco.nome}. ${deOutro.length ? `Persona(s) ligada(s) a outro produto, fora do lote: ${deOutro.map((p) => p.nome).join(", ")}.` : "Nenhuma persona ativa é de outro produto."}`,
      );
    }
    // Persona fixa (D71, item 4): só ela no pedido, qualquer que seja a força; o pedido do Breno vale acima da regra.
    const personaFixa = await aplicarPersonaFixa(lote.clienteId, analiseDoPedido, pedido.personaFixaId, produtoFoco?.id);
    if (personaFixa) {
      registrar("nota", `Persona fixa pelo Breno: ${personaFixa.nome}${personaFixa.hipotese ? " (hipótese)" : ""}.`);
    }
    if (pedido.ganchoFixo) registrar("nota", `Gancho fixo pelo Breno em todos os conceitos: "${pedido.ganchoFixo}".`);
    // Persona hipótese só entra em conceito de exploração: sem exploração no pedido, fica fora (com os motivos dela).
    const semExploracao = (pedido.exploracao ?? 0) === 0 && !personaFixa;
    const hipoteses = ((analiseDoPedido.personas ?? []) as PersonaDoPedido[]).filter((p) => p.hipotese);
    if (semExploracao && hipoteses.length) {
      analiseDoPedido.personas = ((analiseDoPedido.personas ?? []) as PersonaDoPedido[]).filter((p) => !p.hipotese);
      registrar("nota", `Persona(s) hipótese fora do lote, que não tem exploração: ${hipoteses.map((p) => p.nome).join(", ")}.`);
    }
    const personas = (analiseDoPedido.personas ?? []) as PersonaDoPedido[];
    const personasAtuais = await personasAtivas(lote.clienteId);
    if (personas.length === 0) {
      registrar(
        "aviso",
        "Nenhuma persona ativa para este cliente (análise anterior às personas, ou todas desativadas). O lote varia pelo público, sem persona.",
      );
    }
    // Motivos numerados e ficha do produto (D69).
    const { motivos, ficha } = await motivosEFicha(lote.clienteId, analiseDoPedido, lote.id, {
      semHipotese: semExploracao,
      soPersonaId: personaFixa ? pedido.personaFixaId : null,
      produtoId: produtoFoco?.id,
      personasIds: marcadas,
    });
    const tiposNaLista = new Set(motivos.map((m) => m.tipo)).size;
    registrar(
      "nota",
      `${motivos.length} motivos na lista (${motivos.filter((m) => m.forca === "alta").length} de força alta, ${tiposNaLista} tipo(s)); nenhum se repete no lote.${motivos.length < pedido.quantidade ? ` São menos que os ${pedido.quantidade} pedidos: o lote pode sair menor.` : ""}`,
    );
    registrar(
      ficha.texto ? "nota" : "aviso",
      ficha.texto
        ? `Ficha do produto: ${ficha.produtos.length} produto(s) e ${ficha.itens.length} item(ns) confirmado(s) que podem ser prometidos.`
        : "Este cliente não tem ficha do produto: os conceitos saem sem produto e sem ligação.",
    );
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
      motivos,
      ficha,
      personaFixa: personaFixa?.nome ?? null,
      produtoFoco: produtoFoco?.nome ?? null,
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
      // Motivo pelo código da lista (D69): texto, tipo e força vêm da lista, não do Claude.
      const motivo = motivos.find((m) => m.codigo === d.motivo.trim().toUpperCase()) ?? null;
      // Produto e ligação (D69): só itens confirmados do produto escolhido (ou que valem para todos).
      const produto = ficha.produtos.find((x) => x.codigo === d.produto.trim().toUpperCase()) ?? null;
      const itensLigacao = produto
        ? [...new Set(d.ligacaoItens.map((c) => c.trim().toUpperCase()))]
            .map((c) => ficha.itens.find((i) => i.codigo === c))
            .filter((i): i is FichaDoPedido["itens"][number] => Boolean(i && (!i.produtoId || i.produtoId === produto.id)))
        : [];
      // Persona: a fixa do Breno; senão, a que o Claude escolheu; motivo de persona sem persona escolhida fala com a persona do motivo.
      const nomePersona = (personaFixa?.nome ?? (d.persona.trim() || (motivo?.origem.tipo === "persona" ? motivo.origem.persona : ""))).toLowerCase();
      // Gancho fixo do Breno: vai igual em todos, mesmo se o Claude mexeu (D71, item 4).
      const inicioGancho = pedido.ganchoFixo?.trim() || d.inicioGancho;
      doLote.push({
        estrutura: estrutura?.nome ?? null,
        formaCta,
        mecanismo,
        motivo: motivo?.codigo ?? null,
        situacao: d.situacao.trim().toLowerCase(),
        falaOk,
        video: d.midia === "video",
        exploracao: d.exploracao,
        forca: motivo?.forca ?? null,
        personaForca: personas.find((p) => p.nome.trim().toLowerCase() === nomePersona)?.forca ?? null,
        personaHipotese: Boolean(personas.find((p) => p.nome.trim().toLowerCase() === nomePersona)?.hipotese),
        inicioGancho,
        semLigacao: ficha.texto ? !produto || itensLigacao.length === 0 : null,
        palavrasInternas: palavrasInternas([d.angulo, d.situacao, d.provaAMostrar, d.falaQueAbre, d.promessa, d.inicioGancho, d.ligacao, d.porque].join("\n")),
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
          persona: personas.find((p) => p.nome.trim().toLowerCase() === nomePersona)?.nome ?? null,
          personaId: personasAtuais.find((p) => p.nome.trim().toLowerCase() === nomePersona)?.id ?? null,
          motivo: motivo?.texto ?? null,
          forcaMotivo: motivo?.forca ?? null,
          tipoMotivo: motivo?.tipo ?? null,
          motivoOrigem: motivo?.origem ?? null,
          produtoId: produto?.id ?? null,
          ligacao: d.ligacao.trim() || null,
          ligacaoItens: itensLigacao.map((i) => i.id),
          falasPublico: d.evidencias.filter((c) => codigosDePublico.has(c.trim().toUpperCase())).length,
          duracao: d.duracao.trim() || null,
          publico: d.publico,
          consciencia: d.consciencia,
          angulo: d.angulo,
          // Mecanismo da lista fixa (chave); fora da lista, fica o texto que veio.
          tipoGancho: mecanismo ?? d.tipoGancho,
          inicioGancho,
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
          rotuloMotivo: d.rotuloMotivo.trim() || null,
          exploracao: personaFixa || pedido.ganchoFixo ? false : d.exploracao,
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
    if (!cortada && salvas < pedido.quantidade) {
      registrar("aviso", `Vieram ${salvas} de ${pedido.quantidade} conceitos: faltaram motivos de força alta ou média sem repetir (${motivos.length} na lista).`);
    }
    for (const aviso of conferirLote(doLote, limitesDeVariedade(salvas), { pedidos: pedido.exploracao ?? 0 }, motivos, {
      persona: Boolean(personaFixa),
      gancho: Boolean(pedido.ganchoFixo),
    }))
      registrar("aviso", aviso);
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

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/conceitos.ts");
