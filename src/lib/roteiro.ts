import "server-only";
import { TIPOS_MOTIVO, type TipoMotivo } from "@/lib/motivos";
import { fichaDoCliente, type ItemNaTela, type ProdutoNaTela } from "@/lib/ficha";
import { podePrometer, TIPOS_ITEM, type TipoItem } from "@/lib/ficha-tipos";
import { PALAVRAS_QUE_REPROVAM, palavrasInternas } from "@/lib/palavras-internas";
import { conferirContas, lerResultado } from "@/lib/contas";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, desc, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  analises,
  clientes,
  conceitos,
  evidencias,
  execucoes,
  lotes,
  metodos,
  personas,
  roteiros,
  type Conceito,
} from "@/db/schema";
import type { AnaliseGuardada } from "@/lib/analise";
import { NOME_MIDIA } from "@/lib/conceitos";
import { metodoParaEscrita, metodoParaEscritaEnxuta } from "@/lib/metodo";
import { nomeDoMecanismo } from "@/lib/codigo-anuncio";
import { FORMAS_CTA, type FormaCta } from "@/lib/formas-cta";
import { aberturaComRotulo, CHAVES_MECANISMO, MECANISMOS, normalizarMecanismo, PALAVRAS_MAX_ROTULO, type Mecanismo } from "@/lib/mecanismos";
import { listarFormatosAnuncio, mesmaPergunta, partesDoFormato, REFERENCIAS_PARA_FIRMAR } from "@/lib/formato-anuncio";
import { blocoExemplares, blocoReferencias, blocoReferenciasEnxuto, exemplaresDoRoteiro, listarReferencias, REFERENCIA, referenciasDoRoteiro } from "@/lib/referencia";
import { apoioDaPersona, ehHipotese } from "@/lib/apoio-persona";
import { ESQUELETO_PADRAO } from "@/lib/esqueletos-iniciais";
import { itensAtuais, TIPOS_ITEM_ANALISE, type TipoItemAnalise } from "@/lib/itens-analise";
import { ligacoesDoCliente } from "@/lib/itens-personas";
import { blocoCampanha } from "@/lib/campanha";
import { listarEstruturas, partesDoRoteiro, type Parte } from "@/lib/estrutura";
import type { Estrutura, FormatoAnuncio, Referencia } from "@/db/schema";
import { custoUsd, PRECOS, type Consumo, tokensDe } from "@/lib/precos";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, mensagemDeErro, novaExecucao, usd } from "@/lib/execucao-util";
import { registrarCarga } from "@/lib/versao-codigo";

// Commit e conteúdo deste arquivo quando o servidor o carregou (D72).
const CARGA = registrarCarga("src/lib/roteiro.ts");
export const cargaDoRoteiro = () => CARGA;

// Escrita dos roteiros a partir dos conceitos aprovados.
// O Claude devolve as partes do roteiro em saída estruturada; o código monta o texto no formato
// de entrega do Breno (falado limpo no topo, explicações depois de ---) e faz a checagem de regras.

export const ESCRITA = {
  modelo: "claude-opus-5-5",
  maxTokensRoteiro: 8000,
  maxTokensChecagem: 2000,
  tetoUsd: 1.0, // limite do Breno por execução
  reservaMinimaUsd: 0.2,
  palavrasMaxGancho: 20,
  palavrasMaxTituloEstatico: 8,
  // Pedido "corrido" (D78): a etapa 1 escreve só o texto falado; a etapa 2, de edição, é do Sonnet.
  maxTokensCorrido: 4000,
  modeloEdicao: "claude-sonnet-5-5",
  // Versão do pedido do redator nas execuções novas (D74, item 10). "atual" é o pedido de antes, guardado como versão;
  // execução sem `pedido` em parametros (anterior à D74) roda com ele. Fica "atual" até o teste às cegas (item 11)
  // decidir; se o enxuto ganhar, vira "enxuto" (pedido do Breno, 2026-12-02).
  pedidoPadrao: "atual" as VersaoPedido,
};

// "corrido" (D78): alternativa ao "atual" em duas etapas (texto corrido pelo Opus, edição pelo Sonnet); só para vídeo.
// Estático e carrossel pedidos como "corrido" saem pelo "atual".
export type VersaoPedido = "atual" | "enxuto" | "corrido";

export const SaidaRoteiro = z.object({
  ganchos: z
    .array(z.string())
    .describe("Exatamente 3. Vídeo: os 3 ganchos falados (H1, H2, H3). Estático: 3 títulos. Carrossel: 3 opções de primeiro cartão."),
  partes: z
    .array(z.object({ rotulo: z.string(), falas: z.array(z.string()) }))
    .describe("As partes que vêm depois dos ganchos, exatamente na ordem e com os rótulos pedidos. Em falas, uma frase por item."),
  direcaoDeCena: z
    .array(z.object({ fala: z.string(), cena: z.string(), textoNaTela: z.string(), som: z.string() }))
    .describe("Vídeo: uma linha por fala. Estático e carrossel: descrição visual de cada peça em cena; fala vazia."),
  legenda: z.object({ titulo: z.string(), textoPrincipal: z.string() }),
  mecanicaGanchos: z.array(z.string()).describe("Por que cada gancho funciona, um por gancho."),
  mecanismosGanchos: z
    .array(z.string())
    .describe(
      `Exatamente 3, um por gancho, na ordem: a chave do mecanismo do gancho, da lista do método (${CHAVES_MECANISMO.join(", ")}). Os 3 ganchos têm mecanismos diferentes. O contraste "não é X, é Y" conta como contrario.`,
    ),
  fatosUsados: z
    .array(z.object({ fato: z.string(), evidencia: z.string() }))
    .describe("Todo fato da oferta usado (número, preço, taxa, parcela, prazo, garantia, condição, resultado prometido), com o código de onde veio: o item do produto (IF1...) ou, sem produto no pedido, a evidência (E1...)."),
  // Número calculado com os fatos (D70): o código refaz a conta e aceita o resultado como tendo fonte.
  contas: z
    .array(
      z.object({
        resultado: z.string().describe('O número como aparece no texto, ex.: "R$ 4,87".'),
        conta: z.string().describe('A conta só com números dos fatos usados e os sinais + - × ÷ % e parênteses, vírgula como decimal, ex.: "4,47% × 100 + 0,40".'),
      }),
    )
    .describe("Todo número do texto que não está escrito nos fatos e sai de uma conta com eles (soma, taxa sobre um valor, total, diferença). Lista vazia se não houver."),
  duvidas: z.array(z.string()).describe("O que faltou de fato da oferta ou precisa ser confirmado."),
});
// `corrido` (D78): o texto da etapa 1 e as mudanças da edição, guardados junto do roteiro escrito pelo pedido "corrido".
export type ConteudoRoteiro = z.infer<typeof SaidaRoteiro> & {
  corrido?: { ganchos: string[]; texto: string; mudancas: MudancaEdicao[] };
};

// Pedido enxuto (D74, item 10): os mesmos campos, com as regras de forma ditas uma vez aqui (gancho falado, mecanismos,
// gancho visual, dúvidas) em vez de no texto de sistema e no método. Lê-se com o mesmo SaidaRoteiro.
const SaidaRoteiroEnxuta = SaidaRoteiro.extend({
  ganchos: z
    .array(z.string())
    .describe(
      `Exatamente 3. Vídeo: 3 ganchos falados (H1, H2, H3) para o mesmo texto. Cada um começa com uma frase falada, com verbo, como alguém fala; nunca com o nome do assunto seguido da frase (com dois-pontos, vírgula ou travessão), e sem dois-pontos nas primeiras ${PALAVRAS_MAX_ROTULO} palavras. Abertura falada como "Olha só" pode vir com vírgula. Estático: 3 títulos. Carrossel: 3 opções de primeiro cartão.`,
    ),
  partes: z
    .array(z.object({ rotulo: z.string(), falas: z.array(z.string()) }))
    .describe("As partes depois dos ganchos, na ordem e com os rótulos pedidos; parte opcional que a ideia não pede fica fora. Em falas, uma frase por item."),
  direcaoDeCena: z
    .array(z.object({ fala: z.string(), cena: z.string(), textoNaTela: z.string(), som: z.string() }))
    .describe(
      "Vídeo: uma linha por fala; na do primeiro gancho, um gancho visual (cenário, objeto ou ação que prende o olho no primeiro segundo; nada de parede branca). Estático e carrossel: descrição visual de cada peça em cena; fala vazia.",
    ),
  mecanismosGanchos: z
    .array(z.string())
    .describe(
      `Exatamente 3, um por gancho, na ordem: a chave do mecanismo. Lista: ${CHAVES_MECANISMO.map((k) => `${k} (${MECANISMOS[k].nome}: ${MECANISMOS[k].descricao})`).join("; ")}. O contraste "não é X, é Y" conta como contrario. Os 3 são diferentes, salvo quando o pedido disser que são a mesma pergunta.`,
    ),
  fatosUsados: z
    .array(z.object({ fato: z.string(), evidencia: z.string() }))
    .describe("Todo fato da oferta usado (número, preço, taxa, parcela, prazo, garantia, condição, resultado prometido), com o código de onde veio: IF1... ou, sem produto no pedido, E1..."),
  duvidas: z.array(z.string()).describe("Fato da oferta que faltou ou que só valeria com ressalva: fica fora do texto e vem aqui."),
});

// Texto de sistema do pedido enxuto. Os princípios de escrita vêm do método (bloco Escrita, v9).
const SISTEMA_ENXUTO = `Você é redator sênior de uma agência de anúncios para Meta Ads no Brasil. Escreve UM anúncio por vez, a partir de uma ideia já aprovada pelo diretor de criação: pessoa, público, ângulo, promessa e formato vêm dela e não mudam.
O pedido traz, nesta ordem: a ideia; o formato, com as partes e o tamanho; os roteiros de referência, que são o guia principal; os padrões do formato; o que pode e o que não pode ser afirmado; e o que a pesquisa traz desta ideia.`;

// ---------- Pedido "corrido" (D78) ----------
// Duas etapas. Etapa 1 (Opus): o redator escreve o vídeo como vai ser falado, texto corrido, com poucas regras e uma
// entrada enxuta (a pessoa inteira, a ideia curta, a voz do público, os fatos escolhidos e as exemplares). Etapa 2
// (Sonnet): o editor divide o texto nas partes do esqueleto do formato, monta cena, legenda, fatos e dúvidas, e só mexe
// no trecho que quebra uma regra, listando cada mudança. Depois, a checagem de sempre.

const SaidaCorrida = z.object({
  ganchos: z.array(z.string()).describe("Exatamente 3 ganchos falados, cada um com no máximo 20 palavras. Os 3 abrem o mesmo texto."),
  texto: z
    .string()
    .describe(
      "O resto do vídeo, do fim do gancho até o CTA, em texto corrido: só o que a pessoa fala, do jeito que vai gravar. Sem rótulos de partes, sem títulos, sem direção de cena, sem lista. Parágrafos separados por linha em branco quando a fala muda de rumo.",
    ),
});
type TextoCorrido = z.infer<typeof SaidaCorrida>;

const SaidaEdicao = SaidaRoteiroEnxuta.extend({
  ganchos: z
    .array(z.string())
    .describe("Os 3 ganchos do redator, copiados como estão. Só mude o que quebra uma regra (e liste em mudancas)."),
  partes: z
    .array(z.object({ rotulo: z.string(), falas: z.array(z.string()) }))
    .describe(
      "As partes pedidas, na ordem e com os rótulos exatos. Em falas, os trechos do texto do redator copiados como estão, um item por trecho (pode ter várias frases). Cada palavra do texto vai para uma parte: nada se acrescenta, nada se tira. Parte opcional que o texto não tem fica fora.",
    ),
  mudancas: z
    .array(
      z.object({
        antes: z.string().describe("O trecho como o redator escreveu, copiado do texto."),
        depois: z.string().describe("O trecho como ficou."),
        regra: z.string().describe("A regra que o trecho quebrava."),
      }),
    )
    .describe("Cada mudança no texto do redator, com a regra que ela resolve. Lista vazia se nada quebrou regra."),
});

export type MudancaEdicao = { antes: string; depois: string; regra: string };

const SISTEMA_CORRIDO = `Você é redator de anúncios em vídeo para Meta Ads no Brasil. Escreve o que a pessoa vai falar na gravação: texto corrido, em fala, como se já estivesse gravando. Sem rótulos de partes, sem lista, sem direção de cena.
Poucas regras, todas obrigatórias:
- Não invente fato da oferta (preço, taxa, parcela, prazo, o que inclui, garantia, condição, resultado prometido, qualquer número sobre o produto): só os fatos que o pedido traz.
- Não prometa nem sugira o que os fatos não confirmam, nem nada da lista "não afirme".
- Os 3 ganchos abrem o mesmo texto: depois de qualquer um deles, o texto continua bem.
- Soe como gente falando. Imite o ritmo, o tamanho das frases e o jeito de falar dos roteiros exemplares, quando o pedido trouxer.
- Cada gancho tem no máximo 20 palavras.
- Nunca apresente como depoimento real uma fala que não existe.`;

const SISTEMA_EDICAO = `Você é o editor de roteiros de uma agência de anúncios para Meta Ads no Brasil. Recebe um roteiro de vídeo já escrito pelo redator, em texto corrido (3 ganchos e o texto), e o prepara para a gravação. Você não reescreve: o texto é do redator.
O que fazer:
1. Divida o texto nas partes pedidas, na ordem e com os rótulos exatos, copiando as palavras como estão. Cada palavra do texto vai para uma parte; nada se acrescenta, nada se tira. Parte opcional que o texto não tem fica fora. Se o texto não tiver nada para uma parte obrigatória, ponha nela o trecho que mais se aproxima e diga nas dúvidas.
2. Monte a direção de cena (uma linha por trecho falado: cena, texto na tela e som; na do primeiro gancho, um gancho visual), a legenda do anúncio (título e texto principal, escritos por você), a mecânica e o mecanismo de cada gancho, os fatos da oferta usados com o código (IF1...), as contas e as dúvidas.
3. Confira o texto contra as regras fixas abaixo, o método da agência, as regras e o compliance do cliente e os fatos do pedido. Só mude o trecho que quebra uma regra, com a menor mudança que resolve, e liste cada mudança em mudancas (trecho antes, trecho depois, regra). Não reescreva, não "melhore", não corte e não acrescente o que não quebra regra: gosto, ritmo e escolha de palavras são do redator. Na dúvida, não mude e escreva a dúvida.
Regras fixas:
- Fato da oferta só dos fatos do pedido; nada do "não afirme" nem do "a confirmar". Fato que não está nos fatos sai do texto e vai para as dúvidas.
- Preço vai sempre com a condição dele, em qualquer parte, inclusive nos ganchos.
- Cada gancho começa com frase falada, com verbo, nunca com o rótulo do assunto seguido da frase (dois-pontos, vírgula ou travessão), e tem no máximo ${ESCRITA.palavrasMaxGancho} palavras.
- No texto que vai ao ar (ganchos, falas, texto na tela e legenda), nunca as palavras ${PALAVRAS_QUE_REPROVAM.join(" e ")}: são termos internos da agência.
- Valor com centavos não vai na fala; se o texto precisar dele, fica na legenda.
- Pergunta ou objeção cuja resposta depende de algo a confirmar sai do texto.
O método da agência foi escrito para quem escreve: use-o só para achar regra quebrada, nunca como pedido de reescrita.`;


// A regra "produto ou categoria no início do gancho" saiu na D70 (decisão do Breno).
// Em todo item, a explicação vem antes do veredito (D69, pedido do Breno): o modelo escreve na ordem do esquema e,
// com o veredito primeiro, chegou a reprovar com a explicação dizendo o contrário.
export const SaidaChecagem = z.object({
  // Gancho que começa pelo rótulo do assunto, sem verbo, com qualquer pontuação (D67).
  ganchoFalado: z.array(
    z.object({
      gancho: z.number().describe("1, 2 ou 3"),
      explicacao: z.string(),
      ok: z.boolean(),
    }),
  ),
  // Palavras que soam como termo interno do sistema, e não como fala do anúncio (D69).
  termoInterno: z.array(z.object({ trecho: z.string(), explicacao: z.string() })),
  // O corpo continua bem depois de cada gancho (D74): gancho que puxa assunto que o corpo não responde reprova.
  corpoDepoisDoGancho: z.array(
    z.object({
      gancho: z.number().describe("1, 2 ou 3"),
      explicacao: z.string(),
      ok: z.boolean(),
    }),
  ),
  // Fatos do produto usados fora da ligação (D74): mais de um vira falta leve (aviso, sem reprovar).
  fatosForaDaLigacao: z.array(z.object({ codigo: z.string().describe("IF1, IF2..."), trecho: z.string() })),
  // Sem compliance cadastrado, vem ok = true e a regra não aparece na tela.
  compliance: z.object({ explicacao: z.string(), ok: z.boolean() }),
  // Cada trecho apontado diz se é falta (D70): só falta = true reprova.
  promessasSemFato: z.array(
    z.object({
      trecho: z.string(),
      explicacao: z.string(),
      falta: z.boolean().describe("true só se o trecho afirma ou sugere fato da oferta que os fatos não sustentam; false se, conferido, está sustentado ou não é fato da oferta."),
    }),
  ),
});

// `aviso`: item que chama a atenção sem reprovar (vem com ok = true); a tela mostra à parte.
export type ItemChecagem = { regra: string; ok: boolean; detalhe: string; aviso?: boolean };

const SISTEMA_ESCRITA = `Você é redator sênior de uma agência de criativos de anúncio para Meta Ads no Brasil.
Você escreve UM criativo por vez, a partir de um conceito já aprovado pelo diretor de criação.
Siga o método da agência e as regras do cliente. Fatos da oferta (preço, taxa, parcela, prazo, garantia, condição, resultado prometido, qualquer número sobre o produto ou o serviço) saem só dos fatos do produto que o pedido traz (IF1, IF2...; cite os códigos); nunca afirme nem sugira o que o pedido manda não afirmar ou o que ainda está a confirmar. Se o pedido não trouxer produto, os fatos da oferta saem só das evidências do cliente (cite os códigos). Quem fala e o que acontece em cena são livres (veja abaixo).
Preço vai sempre com a condição dele (no plano anual, no primeiro ano, por mês com pagamento anual...), em qualquer parte do texto, inclusive nos ganchos. Preço que não cabe com a condição fica fora.
Os fatos do produto são o que PODE ser dito, não uma lista para usar inteira: use os marcados "da ligação" (os que o conceito escolheu) e no máximo mais um; o resto fica de fora, mesmo que seja verdade e caiba. Roteiro que vira lista de recursos perde a história.
Número calculado (taxa sobre um valor, soma, total, diferença) só com os números desses fatos, e cada um vai em contas: o resultado como aparece no texto e a conta que leva a ele.
No texto que vai ao ar (ganchos, falas, texto na tela e legenda), nunca use as palavras ${PALAVRAS_QUE_REPROVAM.join(" e ")} (nem no plural), nem "motivo", "ligação" ou "item" no sentido de termo da agência: são palavras nossas, não do anúncio. Como fala comum ("por esse motivo", "uma ligação resolve") elas podem aparecer.
Não mude o conceito aprovado: persona, público, ângulo, promessa e formato do anúncio vêm dele.
Quando o conceito traz um formato de anúncio, o roteiro inteiro é escrito para ele: quem fala, como fala e a direção de cena seguem o "como executar" do formato. Se o formato pedir outra forma de fala que a mídia indicada (com ou sem alguém falando para a câmera), vale o formato.
O começo do gancho aprovado é a ideia do gancho: mantenha a ideia, mas ajuste as palavras para o gancho abrir do jeito que o formato pede (o formato foi escolhido depois do conceito).
Cada um dos 3 ganchos começa com uma frase falada, com verbo, como alguém fala. Nunca comece pelo rótulo do assunto seguido da frase, seja com dois-pontos, vírgula ou travessão ("[Categoria]: me cobraram...", "[Categoria], R$ X por mês..."), nem se o começo aprovado vier assim. Abertura falada como "Olha só" pode vir com vírgula. Não use dois-pontos nas primeiras ${PALAVRAS_MAX_ROTULO} palavras de um gancho.
Os 3 ganchos abrem o mesmo texto: o corpo continua bem depois de cada um deles. Nenhum gancho puxa assunto, pergunta ou promessa que o texto não responde, e a primeira frase depois dos ganchos faz sentido logo depois de qualquer um.

Como escrever (vale acima de qualquer regra do método que leve a um texto seco):
- Escreva como gente fala, não como contrato. Nunca se proteja dentro do texto: nada de "o cliente afirma que", "segundo a empresa", "confira o valor na página antes de fechar". A condição de um preço não é ressalva: vai junto dele. Um fato da oferta que está nos fatos do produto (ou, sem produto, nas evidências) é dito de forma direta. Um fato da oferta que não está, ou que só vale com ressalva que estraga a frase, fica de fora do roteiro e vai para as dúvidas.
- Quem fala e o que acontece em cena não dependem dos fatos do produto nem das evidências. O anúncio pode ter um porta-voz que fala em primeira pessoa (dono, especialista, funcionário, cliente, pessoa comum), contar uma situação vivida, dar veredito, reagir e demonstrar o produto. Pode encenar um cliente contando a própria experiência, com nome, empresa e tempo de uso. A ferramenta, o app ou a marca que a pessoa usa ou usava pode aparecer como parte da cena e da dor. Se o formato pressupõe uma situação (caixinha de perguntas, conversa, reação a um comentário), escreva a situação como se tivesse acontecido. O limite é só o fato da oferta: o personagem não afirma preço, taxa, parcela, prazo, garantia ou resultado que os fatos do produto (ou, sem produto, as evidências) não sustentam.
- Comece pelo concreto que o conceito pede: a situação que a persona vive, uma demonstração, um número ou a fala do público. O detalhe que dói entra quando o conceito parte de uma dor. Ficha técnica (lista de características) não é corpo de anúncio.
- Use a voz do público. A análise traz frases literais de quem compra: pelo menos uma entra no roteiro, inteira ou adaptada para a fala, quando servir ao conceito.
- O corpo tem que ter tensão: a pessoa precisa querer ouvir a frase seguinte. Se as partes pedidas forem curtas, cada frase carrega mais; não troque tensão por resumo.
- Pergunta ou objeção cuja resposta depende de um fato a confirmar (ou que não está nos fatos) sai do roteiro: não levante a dúvida para responder de lado, nem com uma resposta vaga.
- Use a forma de CTA do conceito; se o conceito não trouxer, escolha a que nasce do que acabou de ser dito. O CTA fala com a persona do conceito, na voz de quem está falando no anúncio.
- Quando o pedido trouxer roteiros de referência, eles mostram o nível que o Breno espera: imite ritmo, tamanho das frases e jeito de falar. Nunca copie fato, número, frase ou assunto deles.`;

const SISTEMA_CHECAGEM = `Você confere um anúncio contra seis regras, sem opinar sobre gosto. Responda só o que se pede.
1. Compliance do cliente: o texto respeita todas as regras de compliance fornecidas? Aponte cada trecho que fere uma regra. Se nenhuma regra for fornecida, ok = true e explicacao "Sem regras de compliance".
2. Promessas sem fato: liste fatos da oferta (preço, taxa, parcela, prazo, garantia, condição, resultado prometido, afirmação sobre o que o produto faz) que não estão sustentados pelos FATOS DO PRODUTO fornecidos; quando eles não forem fornecidos, pelas evidências. Conte também como falta o que afirma ou sugere algo da lista "não afirme" ou "a confirmar", e o preço dito sem a condição que o acompanha nos fatos (no plano anual, no primeiro ano...), em qualquer parte, inclusive nos ganchos. Não conte como falta: quem fala, a situação encenada, a experiência pessoal do personagem (inclusive um cliente encenado, com nome, empresa e tempo de uso), marca de outra empresa citada como parte da cena ou da dor, reação, veredito e demonstração. O resultado de uma conta da lista CONTAS DO REDATOR está sustentado. Para cada trecho listado, diga se é falta: true só quando o trecho afirma ou sugere um fato da oferta que não está sustentado; se, ao explicar, você concluir que está sustentado ou que não é fato da oferta, falta = false. Lista vazia se todo fato da oferta estiver sustentado.
3. Gancho falado: algum gancho começa pelo rótulo do assunto, sem verbo, seguido da frase, com qualquer pontuação (dois-pontos, vírgula, travessão), como "[Categoria]: ..." ou "[Categoria], ..."? Um item por gancho, com ok = false quando começa assim. Abertura falada como "Olha só, ..." não é rótulo.
4. Termo interno: alguma palavra soa como termo interno do sistema de uma agência (ficha, conceito, motivo, ligação, item, e parecidos), e não como fala do anúncio? Liste cada trecho. "Por esse motivo" ou "uma ligação resolve", ditos como fala comum, não contam. Lista vazia se não houver.
5. Fatos além da ligação: liste cada fato dos FATOS DO PRODUTO que o texto usa e que NÃO está marcado "(da ligação)", com o código (IF1, IF2...) e o trecho do texto. Os marcados "(da ligação)" não entram. Sem FATOS DO PRODUTO, lista vazia.
6. Corpo depois de cada gancho: leia H1 seguido do texto completo, depois H2 e depois H3. O texto continua bem depois de cada um? Um item por gancho, com ok = false quando o gancho puxa um assunto, faz uma pergunta ou promete algo que o texto não responde, ou quando a primeira frase do texto não faz sentido logo depois dele.`;

// ---------- Montagem do texto no formato de entrega ----------

function frasesEmLinhas(t: string): string {
  return t
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.?!])\s+/)
    .join("\n");
}

function contarPalavras(t: string): number {
  return t.trim().split(/\s+/).filter(Boolean).length;
}

// Tudo o que vai ao ar depois dos ganchos.
function falasDepoisDosGanchos(c: ConteudoRoteiro): string[] {
  return c.partes.flatMap((p) => p.falas);
}

export function montarTexto(formato: string, c: ConteudoRoteiro): string {
  const partes: string[] = [];
  const bloco = (rotulo: string, corpo: string) => partes.push(`**[${rotulo}]**\n\n${corpo}`);
  if (formato.startsWith("video")) c.ganchos.forEach((g, i) => bloco(`HOOK ${i + 1}`, frasesEmLinhas(g)));
  else if (formato === "estatico") c.ganchos.forEach((g, i) => bloco(`TÍTULO ${i + 1}`, g.trim()));
  else c.ganchos.forEach((g, i) => bloco(`CARTÃO 1, OPÇÃO ${i + 1}`, g.trim()));
  for (const p of c.partes) {
    const cartoes = formato === "carrossel" && p.rotulo.toUpperCase().startsWith("CART");
    bloco(
      p.rotulo.toUpperCase(),
      p.falas.map((f, i) => (cartoes ? `Cartão ${i + 2}: ${f.trim()}` : f.trim())).join("\n\n"),
    );
  }

  const notas: string[] = ["---"];
  notas.push(
    `**Direção de cena**\n${c.direcaoDeCena
      .map((d) =>
        [d.fala ? `"${d.fala}"` : null, d.cena && `Cena: ${d.cena}`, d.textoNaTela && `Texto na tela: ${d.textoNaTela}`, d.som && `Som: ${d.som}`]
          .filter(Boolean)
          .join(" | "),
      )
      .map((l) => `- ${l}`)
      .join("\n")}`,
  );
  notas.push(`**Legenda do anúncio**\nTítulo: ${c.legenda.titulo}\nTexto principal: ${c.legenda.textoPrincipal}`);
  notas.push(
    `**Mecânica dos ganchos**\n${c.mecanicaGanchos
      .map((m, i) => {
        const mecanismo = nomeDoMecanismo(c.mecanismosGanchos?.[i]);
        return `H${i + 1}${mecanismo ? ` (${mecanismo})` : ""}: ${m}`;
      })
      .join("\n")}`,
  );
  const palavrasCorpo = falasDepoisDosGanchos(c).reduce((s, f) => s + contarPalavras(f), 0);
  notas.push(
    `**Contagem de palavras**\n${c.ganchos.map((g, i) => `H${i + 1}: ${contarPalavras(g)}`).join(" · ")} · Depois dos ganchos: ${palavrasCorpo}`,
  );
  notas.push(
    `**Fatos usados**\n${c.fatosUsados.length ? c.fatosUsados.map((f) => `- ${f.fato} (${f.evidencia})`).join("\n") : "- Nenhum"}`,
  );
  if (c.duvidas.length) notas.push(`**Dúvidas**\n${c.duvidas.map((d) => `- ${d}`).join("\n")}`);
  // Pedido "corrido" (D78): o que a edição mudou e o texto do redator como veio.
  if (c.corrido) {
    notas.push(
      `**Mudanças da edição**\n${
        c.corrido.mudancas.length
          ? c.corrido.mudancas.map((m) => `- "${m.antes}" virou "${m.depois}" (${m.regra})`).join("\n")
          : "- Nenhuma: o texto do redator ficou como veio."
      }`,
    );
    notas.push(`**Texto do redator, antes da edição**\n${c.corrido.ganchos.map((g, i) => `H${i + 1}: ${g}`).join("\n")}\n\n${c.corrido.texto.trim()}`);
  }
  return `${partes.join("\n\n")}\n\n${notas.join("\n\n")}\n`;
}

// ---------- Checagem por código (grátis) ----------

// Palavras por segundo que cabem depois dos ganchos (Breno, 2026-12-01): acima disso, aviso sem reprovar.
const PALAVRAS_POR_SEGUNDO = 2.7;

// O fim da duração do conceito em segundos ("45 a 60 s" dá 60); null se não houver número.
function segundosMaximos(duracao: string | null | undefined): number | null {
  const numeros = (duracao ?? "").match(/\d+/g);
  return numeros ? Number(numeros[numeros.length - 1]) : null;
}

function checarPorCodigo(
  formato: string,
  c: ConteudoRoteiro,
  corpusFatos: string,
  esperadas: Parte[],
  opcoes: { duracao?: string | null; ganchoFixo?: string | null; mesmaPergunta?: boolean } = {},
): ItemChecagem[] {
  const { duracao = null, ganchoFixo = null } = opcoes;
  const itens: ItemChecagem[] = [];
  // Gancho do Breno (D71, item 4): o H1 tem que ser ele, palavra por palavra.
  if (ganchoFixo) {
    const igual = ganchoComparavel(c.ganchos[0] ?? "") === ganchoComparavel(ganchoFixo);
    itens.push({
      regra: "H1 é o gancho do Breno",
      ok: igual,
      detalhe: igual ? `"${ganchoFixo}"` : `O H1 veio "${c.ganchos[0] ?? ""}"; o pedido era "${ganchoFixo}".`,
    });
  }
  const noAr = [...c.ganchos, ...falasDepoisDosGanchos(c), c.legenda.titulo, c.legenda.textoPrincipal].join("\n");

  // As partes vieram na ordem e com os rótulos da estrutura, e nenhuma está vazia?
  const recebidas = c.partes.map((p) => p.rotulo.trim().toUpperCase());
  // Parte opcional (D74) que não veio não conta; se veio, tem que estar no lugar dela.
  const pedidas = esperadas.filter((p) => !p.opcional || recebidas.includes(p.rotulo)).map((p) => p.rotulo);
  const vazias = c.partes.filter((p) => p.falas.every((f) => !f.trim())).map((p) => p.rotulo);
  const estruturaOk = recebidas.join("|") === pedidas.join("|") && vazias.length === 0;
  itens.push({
    regra: "Estrutura completa",
    ok: estruturaOk,
    detalhe: estruturaOk
      ? `${pedidas.join(", ")}.`
      : `Pedido: ${pedidas.join(", ")}. Veio: ${recebidas.join(", ") || "nada"}${vazias.length ? `. Vazias: ${vazias.join(", ")}` : ""}.`,
  });

  // Nada de "meu nome é", "hoje vim falar sobre": corta a atenção logo no começo. Só os ganchos e a primeira
  // fala depois deles contam: com porta-voz em primeira pessoa (D58), "eu sou o..." no meio do texto é fala normal.
  const comeco = [...c.ganchos, c.partes[0]?.falas[0] ?? ""].join("\n");
  const apresentacao = comeco.match(/(meu nome é|eu sou o |eu sou a |hoje (eu )?vim|neste vídeo|nesse vídeo|fala, galera|olá, pessoal)[^.?!\n]*/i);
  // Estilo (D74, item 10): apresentação, travessão e contraste montado só avisam, sem reprovar.
  itens.push({
    regra: "Sem apresentação no começo",
    ok: true,
    ...(apresentacao && { aviso: true }),
    detalhe: apresentacao ? `"${apresentacao[0]}"` : "Nenhuma.",
  });

  const travessoes = (noAr.match(/[—–]/g) ?? []).length;
  itens.push({
    regra: "Sem travessão",
    ok: true,
    ...(travessoes > 0 && { aviso: true }),
    detalhe: travessoes ? `${travessoes} travessão(ões) no texto que vai ao ar.` : "Nenhum.",
  });

  // Contraste montado "não é X, é Y" (D59): mais de um no texto é aviso.
  const contrastes = (noAr.match(/(?<!\p{L})não (?:é|são|foi|era)(?!\p{L})[^.?!\n]{1,80}?(?<!\p{L})(?:é|são|foi|era|e sim)(?!\p{L})/giu) ?? []).length;
  if (contrastes > 1) {
    itens.push({ regra: "No máximo um contraste \"não é X, é Y\"", ok: true, aviso: true, detalhe: `${contrastes} no texto que vai ao ar. Deixe um.` });
  }

  // Os 3 ganchos com mecanismos diferentes (D62), para o teste em campo dizer qual mecanismo prende.
  // Roteiros anteriores não trazem o mecanismo: a regra só aparece quando ele veio. Formato em que os 3 ganchos são a
  // mesma pergunta (D73, Caixinha) não tem essa regra.
  if (c.mecanismosGanchos?.length && !opcoes.mesmaPergunta) {
    const lidos = c.ganchos.map((_, i) => normalizarMecanismo(c.mecanismosGanchos[i]));
    const validos = lidos.filter((m): m is Mecanismo => Boolean(m));
    itens.push({
      regra: "Ganchos com mecanismos diferentes",
      ok: lidos.length === 3 && validos.length === 3 && new Set(validos).size === 3,
      detalhe: lidos.map((m, i) => `H${i + 1}: ${m ? MECANISMOS[m].nome : "fora da lista"}`).join(" · ") + ".",
    });
  }

  // Gancho que abre com rótulo e dois-pontos ("Categoria: ..."), D67: não é como alguém fala.
  const rotulados = c.ganchos.map((g, i) => ({ i: i + 1, rotulo: aberturaComRotulo(g) })).filter((g) => g.rotulo);
  itens.push({
    regra: "Gancho sem rótulo com dois-pontos",
    ok: rotulados.length === 0,
    detalhe: rotulados.length ? rotulados.map((g) => `H${g.i} abre com "${g.rotulo}:"`).join(", ") + "." : "Nenhum.",
  });

  // Palavras internas da agência no que vai ao ar ou na tela (D69).
  const naTela = c.direcaoDeCena.map((d) => d.textoNaTela ?? "").join("\n");
  // Só "ficha" e "conceito" reprovam aqui; "motivo", "ligação" e "item" a checagem pelo Claude julga no contexto.
  const internas = palavrasInternas(`${noAr}\n${naTela}`, true);
  itens.push({
    regra: "Sem palavras internas",
    ok: internas.length === 0,
    detalhe: internas.length ? `No texto: ${internas.join(", ")}. São palavras da agência, não do anúncio.` : "Nenhuma.",
  });

  itens.push({
    regra: "Três ganchos",
    ok: c.ganchos.length === 3,
    detalhe: `${c.ganchos.length} ganchos.`,
  });

  // Vídeo: o texto depois dos ganchos cabe na duração máxima do conceito? Só avisa (Breno, 2026-12-01).
  const segundos = formato.startsWith("video") ? segundosMaximos(duracao) : null;
  if (segundos) {
    const palavras = falasDepoisDosGanchos(c).reduce((s, f) => s + contarPalavras(f), 0);
    const cabem = Math.floor(segundos * PALAVRAS_POR_SEGUNDO);
    itens.push(
      palavras > cabem
        ? {
            regra: "Texto cabe na duração",
            ok: true,
            aviso: true,
            detalhe: `${palavras} palavras depois dos ganchos; em ${segundos} s cabem cerca de ${cabem} (${String(PALAVRAS_POR_SEGUNDO).replace(".", ",")} por segundo). Corte ${palavras - cabem} ou mais.`,
          }
        : { regra: "Texto cabe na duração", ok: true, detalhe: `${palavras} palavras depois dos ganchos; em ${segundos} s cabem cerca de ${cabem}.` },
    );
  }

  const limite = formato === "estatico" ? ESCRITA.palavrasMaxTituloEstatico : ESCRITA.palavrasMaxGancho;
  const longos = c.ganchos.map((g, i) => ({ i: i + 1, n: contarPalavras(g) })).filter((g) => g.n > limite);
  itens.push({
    regra: `Gancho com até ${limite} palavras`,
    ok: longos.length === 0,
    detalhe: longos.length ? longos.map((g) => `H${g.i} tem ${g.n}`).join(", ") : "Todos dentro do limite.",
  });

  // Contas declaradas pelo redator (D70): o código refaz cada uma; os números da conta precisam estar nos fatos ou no
  // próprio texto (aí a regra dos números abaixo julga cada um). Conta certa dá fonte ao resultado.
  const contas = conferirContas(c.contas).map((k) => {
    const foraDoTexto = k.numeros.filter((n) => !corpusFatos.includes(n) && !noAr.includes(n));
    return { ...k, ok: k.certa && foraDoTexto.length === 0, foraDoTexto };
  });
  if (contas.length) {
    itens.push({
      regra: "Contas certas",
      ok: contas.every((k) => k.ok),
      detalhe: contas
        .map((k) => `${k.resultado} = ${k.conta}: ${k.ok ? "certa" : k.certa ? `usa número que não está nos fatos nem no texto (${k.foraDoTexto.join(", ")})` : k.motivo}.`)
        .join(" "),
    });
  }
  const calculados = new Set(contas.filter((k) => k.ok).map((k) => lerResultado(k.resultado)?.escrito).filter(Boolean));

  // Todo número da oferta (preço, porcentagem, prazo) precisa aparecer nas evidências do cliente. O código não
  // separa número da oferta de número da cena encenada (idade, "três meses atrasado"): quem decide é o Breno.
  const numeros = [...new Set(noAr.match(/\d+(?:[.,]\d+)*/g) ?? [])].filter((n) => n.replace(/\D/g, "").length >= 2);
  const semFonte = numeros.filter((n) => !corpusFatos.includes(n) && !calculados.has(n));
  itens.push({
    regra: "Números com fonte",
    ok: semFonte.length === 0,
    detalhe: semFonte.length
      ? `Não encontrados nas evidências: ${semFonte.join(", ")}. Se for número da cena, e não da oferta, pode ficar.`
      : numeros.length
        ? `${numeros.length} número(s), todos nas evidências${calculados.size ? `, nos fatos ou em conta conferida` : ""}.`
        : "Nenhum número no texto.",
  });
  // Pedido "corrido" (D78): a edição só podia mexer no que listou.
  const edicao = conferirEdicao(c);
  if (edicao) itens.push(edicao);
  return itens;
}

// Palavras do texto, sem pontuação, para comparar o texto do redator com o editado.
function palavrasDe(t: string): string[] {
  return t
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

// Quantas palavras diferem entre duas sequências (as que sobram fora da maior sequência comum).
function palavrasDiferentes(a: string[], b: string[]): number {
  let anterior = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const atual = [0];
    for (let j = 1; j <= b.length; j++) atual[j] = a[i - 1] === b[j - 1] ? anterior[j - 1] + 1 : Math.max(anterior[j], atual[j - 1]);
    anterior = atual;
  }
  return a.length + b.length - 2 * anterior[b.length];
}

// Confere, por código, que o texto editado é o do redator com as mudanças listadas e nada mais (D78). Só avisa.
function conferirEdicao(c: ConteudoRoteiro): ItemChecagem | null {
  if (!c.corrido) return null;
  let esperado = [...c.corrido.ganchos, c.corrido.texto].join("\n");
  let semTrecho = 0;
  for (const m of c.corrido.mudancas) {
    if (m.antes && esperado.includes(m.antes)) esperado = esperado.replace(m.antes, m.depois);
    else semTrecho++;
  }
  const editado = [...c.ganchos, ...falasDepoisDosGanchos(c)].join("\n");
  const diferentes = palavrasDiferentes(palavrasDe(esperado), palavrasDe(editado));
  const n = c.corrido.mudancas.length;
  if (diferentes === 0) {
    return { regra: "Edição mexeu só no que listou", ok: true, detalhe: n ? `${n} mudança(s) listada(s), nada além.` : "O texto do redator ficou como veio." };
  }
  return {
    regra: "Edição mexeu só no que listou",
    ok: true,
    aviso: true,
    detalhe: `${diferentes} palavra(s) diferentes do texto do redator fora das mudanças listadas${semTrecho ? ` (${semTrecho} mudança(s) com o trecho de antes fora do texto)` : ""}. Compare com o texto do redator no fim do documento.`,
  };
}

function itensDaChecagemClaude(s: z.infer<typeof SaidaChecagem>, temCompliance: boolean, comProduto = false): ItemChecagem[] {
  const faltas = s.promessasSemFato.filter((p) => p.falta);
  const descartados = s.promessasSemFato.filter((p) => !p.falta);
  // Fatos fora da ligação (D74): até um é normal; mais de um é falta leve, aviso sem reprovar.
  const foraDaLigacao = [...new Map((s.fatosForaDaLigacao ?? []).map((f) => [f.codigo.trim().toUpperCase(), f])).values()];
  const itemFatosAMais: ItemChecagem[] = comProduto
    ? [
        {
          regra: "Fatos da ligação e no máximo mais um",
          ok: true,
          aviso: foraDaLigacao.length > 1,
          detalhe: foraDaLigacao.length
            ? `${foraDaLigacao.length} fato(s) fora da ligação: ${foraDaLigacao.map((f) => `${f.codigo} ("${f.trecho}")`).join(", ")}.${foraDaLigacao.length > 1 ? " Corte até sobrar um." : ""}`
            : "Só os fatos da ligação.",
        },
      ]
    : [];
  const itens: ItemChecagem[] = [
    ...itemFatosAMais,
    {
      regra: "Gancho começa com frase falada, sem rótulo",
      ok: s.ganchoFalado.every((g) => g.ok),
      detalhe: s.ganchoFalado.some((g) => !g.ok)
        ? s.ganchoFalado.filter((g) => !g.ok).map((f) => `H${f.gancho}: ${f.explicacao}`).join(" ")
        : "Todos começam com frase falada.",
    },
    {
      regra: "O corpo continua depois de cada gancho",
      ok: (s.corpoDepoisDoGancho ?? []).every((g) => g.ok),
      detalhe: (s.corpoDepoisDoGancho ?? []).some((g) => !g.ok)
        ? s.corpoDepoisDoGancho.filter((g) => !g.ok).map((g) => `H${g.gancho}: ${g.explicacao}`).join(" ")
        : "Os 3 ganchos levam ao texto.",
    },
    {
      regra: "Sem termo interno do sistema",
      ok: (s.termoInterno ?? []).length === 0,
      detalhe: s.termoInterno?.length ? s.termoInterno.map((t) => `"${t.trecho}": ${t.explicacao}`).join(" ") : "Nenhum.",
    },
    {
      regra: comProduto ? "Fatos da oferta sustentados pelos fatos do produto" : "Fatos da oferta sustentados pelas evidências",
      ok: faltas.length === 0,
      detalhe: [
        faltas.length ? faltas.map((p) => `"${p.trecho}": ${p.explicacao}`).join(" ") : "Tudo sustentado.",
        descartados.length ? `Apontado e não é falta: ${descartados.map((p) => `"${p.trecho}" (${p.explicacao})`).join(" ")}` : "",
      ]
        .filter(Boolean)
        .join(" "),
    },
  ];
  // Compliance só é conferido quando o cliente tem regras cadastradas (D24).
  if (temCompliance) {
    itens.splice(0, 0, { regra: "Compliance do cliente", ok: s.compliance.ok, detalhe: s.compliance.explicacao });
  }
  return itens;
}

// ---------- Contexto comum a todos os roteiros do lote ----------

type Contexto = {
  sistema: Anthropic.TextBlockParam[];
  corpusFatos: string;
  textoEvidencias: string;
  // Cada evidência pelo código da análise (E1...) e o bloco da campanha, para o dossiê do conceito (D69, item 5).
  evidenciaPorCodigo: Map<string, string>;
  // A mesma evidência só com o código, a fonte e o trecho, para o pedido enxuto (D74).
  trechoPorCodigo: Map<string, string>;
  campanha: string | null;
  compliance: string | null;
  // Ficha do produto do cliente (D69): o produto de cada conceito e os fatos que o roteiro pode afirmar.
  ficha: { produtos: ProdutoNaTela[]; itens: ItemNaTela[] };
  // Gancho do Breno do lote (D71, item 4): vira o H1 palavra por palavra nos conceitos que abrem com ele.
  ganchoFixo: string | null;
  // Pedido enxuto (D74, item 10): texto de sistema curto e as frases literais do público que a análise separou.
  sistemaEnxuto: Anthropic.TextBlockParam[];
  frases: { frase: string; evidencia: string; tema: string }[];
  // Pedido "corrido" (D78): o sistema das duas etapas, cada evidência da análise pelo código e as personas do cliente
  // com as falas ligadas e a marca de hipótese.
  sistemaCorrido: Anthropic.TextBlockParam[];
  sistemaEdicao: Anthropic.TextBlockParam[];
  evidenciaInfo: Map<string, EvidenciaInfo>;
  // D79: as dores, desejos e objeções ligados a cada persona.
  personas: Map<string, { persona: typeof personas.$inferSelect; falas: EvidenciaInfo[]; hipotese: boolean; itens: { tipo: string; titulo: string; explicacao: string; hipotese: boolean }[] }>;
};

type EvidenciaInfo = { id: string; fonte: string; trecho: string };

// O gancho do Breno vale para o conceito enquanto o começo do gancho dele for esse gancho (se o Breno trocar o começo
// do gancho no cartão, o conceito volta à regra de sempre).
export function ganchoFixoDe(ctx: { ganchoFixo: string | null }, d: { inicioGancho: string }): string | null {
  const g = ctx.ganchoFixo?.trim();
  return g && d.inicioGancho.trim() === g ? g : null;
}

// Texto comparável do gancho: espaços juntos e sem a pontuação do fim.
function ganchoComparavel(t: string): string {
  return t.replace(/\s+/g, " ").trim().replace(/[.!?…]+$/u, "");
}

// Fatos do produto do conceito para a escrita e a checagem (D69, parte 6): os itens que podem ser prometidos do produto e
// os que valem para todos, com códigos IF1, IF2...; o que não pode ser afirmado vai listado à parte. Nulo quando o
// conceito não tem produto (anterior à D69, ou cliente sem ficha): aí vale a regra antiga, das evidências.
export function fatosDoProduto(
  d: { produtoId: string | null; ligacao: string | null; ligacaoItens?: unknown },
  ficha: Contexto["ficha"],
  // Pedido enxuto (D74): os mesmos fatos e a mesma numeração (IF1...), com rótulos sem as palavras internas.
  enxuto = false,
): { texto: string; corpus: string } | null {
  const produto = d.produtoId ? ficha.produtos.find((p) => p.id === d.produtoId) : null;
  if (!produto) return null;
  const doProduto = ficha.itens.filter((i) => i.produtoId === produto.id || !i.produtoId);
  const pode = doProduto.filter((i) => podePrometer(i));
  const naoPrometer = doProduto.filter((i) => i.tipo === "nao_prometer");
  const aConfirmar = doProduto.filter((i) => i.tipo !== "nao_prometer" && !podePrometer(i));
  const nome = (t: string) => TIPOS_ITEM[t as TipoItem]?.nome ?? t;
  // Os itens que o conceito escolheu para a ligação (D69): o redator usa estes e no máximo mais um (D74).
  const daLigacao = new Set(Array.isArray(d.ligacaoItens) ? (d.ligacaoItens as string[]) : []);
  if (enxuto) {
    const textoEnxuto = [
      `Produto: ${produto.nome}`,
      d.ligacao ? `Por que ele atende esta pessoa: ${d.ligacao}` : "",
      "Fatos que podem ser afirmados, os únicos fatos de oferta deste anúncio (preço, taxa, parcela, prazo, garantia, condição, resultado prometido, qualquer número sobre o produto). Cite o código em fatosUsados. Os marcados (escolhido) são os que a ideia escolheu.",
      ...(pode.length
        ? pode.map((i, n) => `- [IF${n + 1}]${daLigacao.has(i.id) ? " (escolhido)" : ""} ${nome(i.tipo)}: ${i.texto}`)
        : ["- Nenhum: o texto não afirma fato de oferta."]),
      naoPrometer.length ? `Não afirme nem sugira:\n${naoPrometer.map((i) => `- ${i.texto}`).join("\n")}` : "",
      aConfirmar.length ? `A confirmar (não afirme):\n${aConfirmar.map((i) => `- ${nome(i.tipo)}: ${i.texto}`).join("\n")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    return { texto: textoEnxuto, corpus: pode.map((i) => i.texto).join("\n") };
  }
  const texto = [
    `\nPRODUTO DESTE CRIATIVO: ${produto.nome}`,
    d.ligacao ? `Por que ele atende a pessoa deste criativo: ${d.ligacao}` : "",
    "Fatos do produto que podem ser afirmados (os únicos fatos de oferta deste roteiro; cite o código em fatosUsados):",
    ...(pode.length
      ? pode.map((i, n) => `- [IF${n + 1}]${daLigacao.has(i.id) ? " (da ligação)" : ""} ${nome(i.tipo)}: ${i.texto}`)
      : ["- Nenhum: o roteiro não afirma fato de oferta."]),
    naoPrometer.length ? `Não afirme nem sugira:\n${naoPrometer.map((i) => `- ${i.texto}`).join("\n")}` : "",
    aConfirmar.length ? `A confirmar (não afirme):\n${aConfirmar.map((i) => `- ${nome(i.tipo)}: ${i.texto}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return { texto, corpus: pode.map((i) => i.texto).join("\n") };
}

// Versões do método usadas na escrita. Sem elas (execuções antigas), vale o método gravado no lote.
type MetodosUsados = { metodoGlobalId?: string | null; metodoClienteId?: string | null };

async function montarContexto(
  loteId: string,
  usados: MetodosUsados = {},
): Promise<{ contexto: Contexto; clienteId: string }> {
  const db = await getDb();
  const [lote] = await db.select().from(lotes).where(eq(lotes.id, loteId));
  if (!lote) throw new Error("Lote não encontrado.");
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, lote.clienteId));
  const [analise] = lote.analiseId
    ? await db.select().from(analises).where(eq(analises.id, lote.analiseId))
    : await db.select().from(analises).where(eq(analises.clienteId, lote.clienteId)).orderBy(desc(analises.criadoEm)).limit(1);
  if (!analise) throw new Error("Análise não encontrada.");
  const idGlobal = usados.metodoGlobalId ?? lote.metodoGlobalId;
  const idCliente = usados.metodoGlobalId !== undefined ? usados.metodoClienteId : lote.metodoClienteId;
  const [mGlobal] = idGlobal ? await db.select().from(metodos).where(eq(metodos.id, idGlobal)) : [];
  const [mCliente] = idCliente ? await db.select().from(metodos).where(eq(metodos.id, idCliente)) : [];
  if (!mGlobal) throw new Error("Método global não encontrado.");

  const conteudo = analise.conteudo as AnaliseGuardada;
  const ids = Object.values(conteudo.codigos);
  const lista = ids.length ? await db.select().from(evidencias).where(inArray(evidencias.id, ids)) : [];
  const porId = new Map(lista.map((e) => [e.id, e]));
  const linhasEv: string[] = [];
  const evidenciaPorCodigo = new Map<string, string>();
  const trechoPorCodigo = new Map<string, string>();
  const evidenciaInfo = new Map<string, EvidenciaInfo>();
  for (const [codigo, id] of Object.entries(conteudo.codigos)) {
    const e = porId.get(id);
    if (!e) continue;
    evidenciaInfo.set(codigo, { id: e.id, fonte: e.fonte, trecho: e.trecho });
    const linha = `[${codigo}] ${e.fonte} | ${e.titulo ?? ""} | ${e.url}\n${e.trecho}`;
    linhasEv.push(linha);
    evidenciaPorCodigo.set(codigo, linha);
    trechoPorCodigo.set(codigo, `[${codigo}] (${e.fonte}) ${e.trecho}`);
  }
  // Lote de campanha: oferta, regras e materiais da campanha entram como fatos, junto das evidências.
  const campanha = await blocoCampanha(lote.campanhaId);
  const textoEvidencias = [linhasEv.join("\n\n"), campanha].filter(Boolean).join("\n\n");
  const { codigos: _c, ...analiseSemCodigos } = conteudo;
  void _c;

  const compliance = cliente?.compliance?.trim() || null;
  const sistema: Anthropic.TextBlockParam[] = [
    { type: "text", text: SISTEMA_ESCRITA },
    {
      type: "text",
      text: [
        "# MÉTODO DA AGÊNCIA",
        // Só "Vale para os dois" + "Escrita" (D64).
        metodoParaEscrita(mGlobal),
        "# REGRAS DESTE CLIENTE",
        mCliente?.texto?.trim() || "Nenhuma regra específica cadastrada.",
        compliance ? `# COMPLIANCE DESTE CLIENTE (obrigatório, vale acima do método)\n${compliance}` : "",
        "# CLIENTE",
        `Nome: ${cliente?.nome}`,
        cliente?.site ? `Site: ${cliente.site}` : "",
        cliente?.descricao ? `O que vende: ${cliente.descricao}` : "",
        "# ANÁLISE DA PESQUISA",
        JSON.stringify(analiseSemCodigos, null, 1),
        "# EVIDÊNCIAS (a única fonte de fatos da oferta, com a campanha quando houver)",
        textoEvidencias,
      ]
        .filter(Boolean)
        .join("\n\n"),
      // Igual para todos os roteiros do lote: fica em cache entre as chamadas.
      cache_control: { type: "ephemeral" },
    },
  ];
  // Pedido enxuto (D74): sem a análise inteira nem as evidências todas; cada roteiro recebe o próprio dossiê no pedido.
  const sistemaEnxuto: Anthropic.TextBlockParam[] = [
    { type: "text", text: SISTEMA_ENXUTO },
    {
      type: "text",
      text: [
        metodoParaEscritaEnxuta(mGlobal),
        mCliente?.texto?.trim() ? `# REGRAS DESTE CLIENTE\n${mCliente.texto.trim()}` : "",
        compliance ? `# COMPLIANCE DESTE CLIENTE (obrigatório, vale acima de tudo)\n${compliance}` : "",
        "# CLIENTE",
        `Nome: ${cliente?.nome}`,
        cliente?.site ? `Site: ${cliente.site}` : "",
        cliente?.descricao ? `O que vende: ${cliente.descricao}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      cache_control: { type: "ephemeral" },
    },
  ];
  // Pedido "corrido" (D78): sistema curto do redator; o da edição leva o método (Vale para os dois + Escrita) e as
  // regras do cliente, em cache entre os roteiros do lote.
  const sistemaCorrido: Anthropic.TextBlockParam[] = [
    {
      type: "text",
      text: [SISTEMA_CORRIDO, `Anunciante: ${cliente?.nome}${cliente?.descricao ? `. O que vende: ${cliente.descricao}` : ""}`].join("\n\n"),
    },
  ];
  const sistemaEdicao: Anthropic.TextBlockParam[] = [
    { type: "text", text: SISTEMA_EDICAO },
    {
      type: "text",
      text: [
        "# MÉTODO DA AGÊNCIA",
        metodoParaEscrita(mGlobal),
        "# REGRAS DESTE CLIENTE",
        mCliente?.texto?.trim() || "Nenhuma regra específica cadastrada.",
        compliance ? `# COMPLIANCE DESTE CLIENTE (obrigatório, vale acima do método)\n${compliance}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      cache_control: { type: "ephemeral" },
    },
  ];
  // Personas do cliente com as falas ligadas (as de compra primeiro) e a marca de hipótese, pela regra da tela.
  const listaPersonas = await db.select().from(personas).where(eq(personas.clienteId, lote.clienteId));
  const faltam = [...new Set(listaPersonas.flatMap((p) => [...p.compraEvidenciaIds, ...p.evidenciaIds]))].filter((id) => !porId.has(id));
  const extras = faltam.length ? await db.select().from(evidencias).where(inArray(evidencias.id, faltam)) : [];
  const todasEv = new Map([...lista, ...extras].map((e) => [e.id, e]));
  // Itens ligados a cada persona (D79), sem as ligações propostas e sem as reclamações.
  const itensDoCliente = new Map((await itensAtuais(lote.clienteId)).filter((i) => i.tipo !== "reclamacao").map((i) => [i.id, i]));
  const itensDe = new Map<string, { tipo: string; titulo: string; explicacao: string; hipotese: boolean }[]>();
  for (const l of await ligacoesDoCliente(lote.clienteId)) {
    const i = itensDoCliente.get(l.itemId);
    if (l.proposta || !i) continue;
    itensDe.set(l.personaId, [...(itensDe.get(l.personaId) ?? []), { tipo: i.tipo, titulo: i.titulo, explicacao: i.explicacao, hipotese: i.hipotese }]);
  }
  const personasCtx: Contexto["personas"] = new Map(
    listaPersonas.map((p) => [
      p.id,
      {
        persona: p,
        falas: [...new Set([...p.compraEvidenciaIds, ...p.evidenciaIds])]
          .map((id) => todasEv.get(id))
          .filter((e): e is NonNullable<typeof e> => Boolean(e))
          .map((e) => ({ id: e.id, fonte: e.fonte, trecho: e.trecho })),
        hipotese: ehHipotese(p.sinalCompra, apoioDaPersona(p.evidenciaIds, (id) => todasEv.get(id)?.fonte)),
        itens: itensDe.get(p.id) ?? [],
      },
    ]),
  );
  const frases = (conteudo.frases ?? [])
    .filter((f) => f.literal && !f.contraCliente)
    .map((f) => ({ frase: f.frase, evidencia: f.evidencia, tema: f.tema }));
  const corpusFatos = [textoEvidencias, cliente?.descricao ?? "", cliente?.site ?? ""].join("\n");
  const ficha = await fichaDoCliente(lote.clienteId);
  return {
    contexto: {
      sistema,
      corpusFatos,
      textoEvidencias,
      evidenciaPorCodigo,
      trechoPorCodigo,
      campanha: campanha || null,
      compliance,
      ficha,
      ganchoFixo: (lote.pedido as { ganchoFixo?: string | null } | null)?.ganchoFixo?.trim() || null,
      sistemaEnxuto,
      frases,
      sistemaCorrido,
      sistemaEdicao,
      evidenciaInfo,
      personas: personasCtx,
    },
    clienteId: lote.clienteId,
  };
}

// Limite de palavras da duração no pedido, antes da escrita (pedido do Breno, 2026-12-02); a checagem por código
// avisa depois com a mesma conta.
function blocoTamanho(d: Conceito): string {
  const segundos = d.midia.startsWith("video") ? segundosMaximos(d.duracao) : null;
  if (!segundos) return "";
  const cabem = Math.floor(segundos * PALAVRAS_POR_SEGUNDO);
  return `Tamanho: o texto depois dos 3 ganchos (todas as partes somadas) tem no máximo ${cabem} palavras (${segundos} s a ${String(PALAVRAS_POR_SEGUNDO).replace(".", ",")} palavras por segundo). Conte antes de entregar; se passar, corte, não acelere.`;
}

function pedidoDoRoteiro(
  d: Conceito,
  instrucao: string | null,
  estrutura: Estrutura | null,
  formato: FormatoAnuncio | null,
  referencias: Referencia[] = [],
  nomeDoFormato: (id: string | null) => string | null = () => null,
  fatos: { texto: string } | null = null,
  // Roteiros de referência ativos do formato (D74): abaixo de REFERENCIAS_PARA_FIRMAR, o formato é provisório.
  referenciasDoFormato: number | null = null,
): string {
  const esqueleto = partesDoFormato(formato);
  const provisorio = formato && referenciasDoFormato !== null && referenciasDoFormato < REFERENCIAS_PARA_FIRMAR;
  const partes = partesDoRoteiro(d.midia, estrutura, formatoParaPartes(formato));
  // Formato que é só um jeito de gravar, com conceito que tem estrutura: as partes vêm da estrutura (D63).
  const daEstrutura = d.midia.startsWith("video") && Boolean(formato?.usaEstrutura && estrutura);
  const blocoEstrutura = [
    daEstrutura
      ? `\nEstrutura do conceito: ${estrutura!.nome} (${estrutura!.descricao}). As partes abaixo são as dela; o formato ${formato!.nome} diz só como gravar.`
      : d.midia.startsWith("video") && esqueleto
        ? `\nEsqueleto do formato ${formato?.nome}: as partes abaixo são as deste formato.`
        : d.midia.startsWith("video") && estrutura
          ? `\nEstrutura: ${estrutura.nome}.`
          : "",
    "Depois dos 3 ganchos, escreva estas partes, nesta ordem e com estes rótulos exatos:",
    ...partes.map((p, i) => `${i + 1}. ${p.rotulo}${p.opcional ? " (opcional: escreva só se o conceito pedir; se não, deixe a parte fora, sem o rótulo)" : ""}: ${p.instrucao}`),
  ];
  return [
    "Escreva este criativo.",
    `Mídia: ${NOME_MIDIA[d.midia] ?? d.midia}${d.duracao ? `, ${d.duracao}` : ""}`,
    blocoTamanho(d),
    formato ? `Formato do anúncio: ${formato.nome}. Como executar: ${formato.comoExecutar}` : "",
    provisorio
      ? referenciasDoFormato
        ? `Formato provisório: só ${referenciasDoFormato} roteiro(s) de referência. O esqueleto e a ficha dele ainda são rascunho: apoie-se mais nos roteiros de referência (forma, jeito de falar) do que na ficha.`
        : "Formato provisório: ainda sem roteiro de referência. Siga o esqueleto e o como executar sem tratá-los como fórmula."
      : "",
    mesmaPergunta(formato)
      ? "Ganchos deste formato: os 3 ganchos são a MESMA pergunta do público, dita de 3 jeitos (outras palavras, outro jeito de chegar a ela: lida da caixinha, dita por quem pergunta, com o nome de quem responde). Vale acima da regra de mecanismos diferentes: em mecanismosGanchos, o mesmo mecanismo nos 3. O corpo começa pela resposta, sem repetir a pergunta."
      : "",
    d.persona ? `Persona: ${d.persona}` : "",
    // D80: conceito enxuto não traz público, gancho, mecanismo, quem fala nem CTA; o que vier vazio não entra.
    d.publico ? `Público: ${d.publico} (${d.consciencia})` : `Nível de consciência: ${d.consciencia}`,
    d.motivo
      ? `Motivo do conceito${d.tipoMotivo ? ` (${TIPOS_MOTIVO[d.tipoMotivo as TipoMotivo] ?? d.tipoMotivo})` : ""}: ${d.motivo}${d.forcaMotivo ? ` (força ${d.forcaMotivo} na pesquisa)` : ""}`
      : "",
    `Ângulo: ${d.angulo}`,
    d.situacao ? `Situação real que a persona vive: ${d.situacao}` : "",
    d.provaAMostrar ? `O que se vê ou se prova: ${d.provaAMostrar}` : "",
    d.falaQueAbre
      ? `Fala do público que ancora o conceito${d.falaQueAbreEvidencia ? ` (${d.falaQueAbreEvidencia})` : ""}: "${d.falaQueAbre}"${d.falaVerificada === false ? " (não encontrada no trecho da evidência: use como inspiração, não como citação)" : ""}`
      : "",
    d.portaVoz ? `Quem fala, em primeira pessoa: ${d.portaVoz}` : "",
    d.tipoGancho ? `Mecanismo do gancho principal: ${nomeDoMecanismo(d.tipoGancho) ?? d.tipoGancho}` : "",
    d.inicioGancho ? `Começo do gancho aprovado (a ideia; ajuste a abertura ao formato): ${d.inicioGancho}` : "Ganchos: os 3 são seus (o conceito não traz gancho). Partem do motivo, do ângulo e da cena, cada um com um mecanismo diferente.",
    `Promessa: ${d.promessa}`,
    d.formaCta ? `Forma do CTA: ${FORMAS_CTA[d.formaCta as FormaCta]?.nome ?? d.formaCta}` : "",
    `Evidências de base: ${(d.evidencias as string[]).join(", ")}`,
    `Por quê: ${d.porque}`,
    fatos?.texto ?? "",
    ...blocoEstrutura,
    formato?.ficha?.trim()
      ? `\nPADRÕES DO FORMATO ${formato.nome} (tirados dos roteiros de referência do Breno; siga a forma, nunca o assunto):\n${daEstrutura ? semDesenvolvimento(formato.ficha) : formato.ficha.trim()}`
      : "",
    blocoReferencias(referencias, nomeDoFormato),
    instrucao ? `\nAjuste pedido pelo Breno nesta versão: ${instrucao}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------- Pedido enxuto (D74, item 10) ----------
// Só o que o redator precisa: a ideia, o formato (partes e tamanho), as referências como guia principal, os padrões do
// formato, o que pode e não pode ser afirmado e o dossiê da ideia com as frases do público. Não usa as palavras
// internas da agência ("conceito" vira "ideia"). O pedido de antes continua como a versão "atual" (`pedidoDoRoteiro`).

const MAX_FRASES_ENXUTO = 10;

// Ficha do formato sem a linha de resumo (fala de "ficha") e sem "Diferenças da descrição" (assunto da curadoria).
function padroesEnxutos(ficha: string, semComoSeDesenvolvem: boolean): string {
  const secoes = (semComoSeDesenvolvem ? semDesenvolvimento(ficha) : ficha).split(/^(?=## )/m);
  return secoes
    // "O que evitar" vazio ("Nada além do método e do esqueleto") também sai.
    .filter((s) => s.startsWith("## ") && !/^## Diferenças da descrição/.test(s) && !/^## O que evitar\s+Nada além/.test(s))
    .join("")
    .trim();
}

// Frases literais do público (análise), as das evidências desta ideia primeiro; lista curta.
function frasesDaIdeia(ctx: Contexto, d: Conceito): string {
  const daIdeia = new Set([...((d.evidencias as string[]) ?? []), d.falaQueAbreEvidencia ?? ""].filter(Boolean));
  const ordenadas = [...ctx.frases.filter((f) => daIdeia.has(f.evidencia)), ...ctx.frases.filter((f) => !daIdeia.has(f.evidencia))];
  return ordenadas
    .slice(0, MAX_FRASES_ENXUTO)
    .map((f) => `- "${f.frase}" (${f.evidencia}; ${f.tema})`)
    .join("\n");
}

function linhaTamanhoEnxuta(d: Conceito): string {
  if (d.midia === "estatico")
    return `Estático: os 3 ganchos são 3 títulos de até ${ESCRITA.palavrasMaxTituloEstatico} palavras; nas partes, o texto de apoio curto na imagem; a legenda do anúncio (título e texto principal) e a descrição da imagem na direção de cena.`;
  if (d.midia === "carrossel") return "Carrossel: de 3 a 6 cartões, cada um com uma ideia; o primeiro funciona como gancho.";
  const segundos = segundosMaximos(d.duracao);
  const corpo = segundos
    ? ` O texto depois dos 3 ganchos (todas as partes somadas) tem no máximo ${Math.floor(segundos * PALAVRAS_POR_SEGUNDO)} palavras (${segundos} s a ${String(PALAVRAS_POR_SEGUNDO).replace(".", ",")} por segundo): conte antes de entregar e, se passar, corte.`
    : "";
  return `Tamanho: cada gancho mira em até 12 palavras, ${ESCRITA.palavrasMaxGancho} no máximo.${corpo}`;
}

function pedidoEnxuto(
  ctx: Contexto,
  d: Conceito,
  instrucao: string | null,
  estrutura: Estrutura | null,
  formato: FormatoAnuncio | null,
  apoio: Apoio,
): string {
  const referencias = referenciasDoRoteiro(apoio.referencias, d.formatoAnuncioId, d.ordem);
  const doFormato = formato ? apoio.referencias.filter((r) => r.formatoAnuncioId === formato.id && r.ativa).length : null;
  const provisorio = formato && doFormato !== null && doFormato < REFERENCIAS_PARA_FIRMAR;
  const daEstrutura = d.midia.startsWith("video") && Boolean(formato?.usaEstrutura && estrutura);
  const forma = d.formaCta ? FORMAS_CTA[d.formaCta as FormaCta]?.nome ?? d.formaCta : null;
  // A parte CTA ganha a instrução daqui: a do esqueleto repete o método e fala de "conceito".
  const partes = partesDoRoteiro(d.midia, estrutura, formatoParaPartes(formato)).map((p) =>
    p.rotulo === "CTA"
      ? {
          ...p,
          instrucao: `Continua o que acabou de ser dito, na voz de quem fala e para a pessoa deste anúncio, e diz o próximo passo concreto: o que ela encontra depois do clique e o que faz lá.${forma ? ` Forma: ${forma}.` : ""} Filtro de público e nome do botão só quando ajudam.`,
        }
      : p,
  );
  const fatos = fatosDoProduto(d, ctx.ficha, true);
  const dossie = dossieDoConceito(ctx, d, true);
  const frases = frasesDaIdeia(ctx, d);
  // Seções separadas por linha em branco; dentro de cada uma, a linha que não se aplica some.
  const secoes: string[][] = [
    ["Escreva este anúncio."],
    [
      "A IDEIA APROVADA",
      `Mídia: ${NOME_MIDIA[d.midia] ?? d.midia}${d.duracao ? `, ${d.duracao}` : ""}`,
      d.persona ? `Pessoa: ${d.persona}` : "",
      d.publico ? `Público: ${d.publico} (${d.consciencia})` : `Nível de consciência: ${d.consciencia}`,
      d.motivo
        ? `O que move esta pessoa${d.tipoMotivo ? ` (${TIPOS_MOTIVO[d.tipoMotivo as TipoMotivo] ?? d.tipoMotivo})` : ""}: ${d.motivo}${d.forcaMotivo ? ` (força ${d.forcaMotivo} na pesquisa)` : ""}`
        : "",
      `Ângulo: ${d.angulo}`,
      d.situacao ? `Situação que a pessoa vive: ${d.situacao}` : "",
      d.provaAMostrar ? `O que se vê ou se prova: ${d.provaAMostrar}` : "",
      d.falaQueAbre
        ? `Fala do público que abre a ideia${d.falaQueAbreEvidencia ? ` (${d.falaQueAbreEvidencia})` : ""}: "${d.falaQueAbre}"${d.falaVerificada === false ? " (não achada no trecho da evidência: use como inspiração, não como citação)" : ""}`
        : "",
      d.portaVoz ? `Quem fala, em primeira pessoa: ${d.portaVoz}` : "",
      d.tipoGancho ? `Mecanismo do gancho principal: ${nomeDoMecanismo(d.tipoGancho) ?? d.tipoGancho}` : "",
      d.inicioGancho ? `Começo do gancho aprovado (a ideia do gancho; ajuste a abertura ao formato): ${d.inicioGancho}` : "Ganchos: os 3 são seus (a ideia não traz gancho). Partem do motivo, do ângulo e da cena, cada um com um mecanismo diferente.",
      `Promessa: ${d.promessa}`,
      // "Por quê" fica fora: é a justificativa para o diretor de criação e costuma trazer palavras nossas.
    ],
    [
      "O FORMATO",
      formato ? `${formato.nome}. Como executar: ${formato.comoExecutar}` : "",
      provisorio
        ? doFormato
          ? `Formato provisório: só ${doFormato} roteiro(s) de referência. O esqueleto e os padrões dele ainda são rascunho: apoie-se mais nas referências.`
          : "Formato provisório: ainda sem roteiro de referência. Siga o esqueleto e o como executar sem tratá-los como fórmula."
        : "",
      mesmaPergunta(formato)
        ? "Ganchos deste formato: os 3 ganchos são a MESMA pergunta do público, dita de 3 jeitos (outras palavras, outro jeito de chegar a ela: lida da caixinha, dita por quem pergunta, com o nome de quem responde). Em mecanismosGanchos, o mesmo mecanismo nos 3. O texto começa pela resposta, sem repetir a pergunta."
        : "",
      // Só o nome da estrutura: a descrição dela fala de "conceito".
      daEstrutura ? `Forma da história: ${estrutura!.nome}. As partes abaixo são as dela; o formato diz só como gravar.` : "",
      "Depois dos 3 ganchos, escreva estas partes, nesta ordem e com estes rótulos exatos:",
      ...partes.map(
        (p, i) => `${i + 1}. ${p.rotulo}${p.opcional ? " (opcional: escreva só se a ideia pedir; se não, deixe a parte fora, sem o rótulo)" : ""}: ${p.instrucao}`,
      ),
      linhaTamanhoEnxuta(d),
    ],
    [blocoReferenciasEnxuto(referencias, apoio.nomeDoFormato)],
    [
      formato?.ficha?.trim()
        ? `PADRÕES DO FORMATO ${formato.nome} (tirados dos roteiros de referência do Breno; apoio às referências: quando discordarem, valem as referências; siga a forma, nunca o assunto):\n${padroesEnxutos(formato.ficha, daEstrutura)}`
        : "",
    ],
    [
      "O QUE PODE E O QUE NÃO PODE SER AFIRMADO",
      fatos?.texto ??
        "Sem produto definido: fato da oferta (preço, taxa, parcela, prazo, garantia, condição, resultado prometido, qualquer número sobre o produto) só das evidências abaixo, com o código (E1...) em fatosUsados.",
      "Quem fala e a cena são livres: porta-voz em primeira pessoa (dono, especialista, funcionário, cliente, pessoa comum), situação vivida, cliente encenado com nome, empresa e tempo de uso, reação e demonstração. A marca de outra ferramenta ou app pode aparecer como parte da cena e da dor. Se o formato pressupõe uma situação (caixinha, conversa, resposta a comentário), escreva como se tivesse acontecido. O limite é só o fato da oferta.",
      "Pergunta ou objeção cuja resposta depende de algo a confirmar, ou que não está nos fatos, fica fora do texto.",
      "Preço vai sempre com a condição dele (no plano anual, no primeiro ano...), em qualquer parte, inclusive nos ganchos.",
    ],
    [
      "O QUE A PESQUISA TRAZ DESTA IDEIA",
      dossie ? `Evidências:\n${dossie}` : "Nenhuma evidência citada.",
      frases ? `Frases literais do público (use quando servir):\n${frases}` : "",
    ],
    [instrucao ? `Ajuste pedido pelo Breno nesta versão: ${instrucao}` : ""],
  ];
  return secoes
    .map((linhas) => linhas.filter(Boolean).join("\n"))
    .filter(Boolean)
    .join("\n\n");
}

// ---------- Pedido "corrido" (D78): montagem ----------

const MAX_FALAS_CORRIDO = 5;
const MAX_FALAS_TOM = 2;
const CARACTERES_FALA = 500;

export function usaCorrido(pedido: VersaoPedido | undefined, d: Pick<Conceito, "midia">): boolean {
  return pedido === "corrido" && d.midia.startsWith("video");
}

// Partes do pedido "corrido": sempre o esqueleto do formato, nunca a estrutura do conceito (D78).
function partesDoCorrido(formato: FormatoAnuncio | null): Parte[] {
  return partesDoFormato(formato) ?? ESQUELETO_PADRAO;
}

// As partes que a checagem "Estrutura completa" espera: as do esqueleto do formato no roteiro do pedido "corrido".
function partesEsperadas(d: Conceito, estrutura: Estrutura | null, formato: FormatoAnuncio | null, c: ConteudoRoteiro): Parte[] {
  return c.corrido ? partesDoCorrido(formato) : partesDoRoteiro(d.midia, estrutura, formatoParaPartes(formato));
}

// Texto do item da ficha sem a nota de conferência do cadastro ("no original consta ...", que vira dúvida) e com a marca
// de valor com centavos (não vai na fala).
function limparItemDaFicha(texto: string): { texto: string; nota: string | null; centavos: boolean } {
  const notas: string[] = [];
  const limpo = texto
    .replace(/\s*\(([^()]*?\b(?:no original|consta|conferir|confirmar|verificar|revisar)\b[^()]*)\)/giu, (_, n: string) => {
      notas.push(n.trim());
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
  return { texto: limpo, nota: notas.length ? notas.join("; ") : null, centavos: /R\$\s?\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)/.test(limpo) };
}

// Fatos da oferta do pedido "corrido" (D78, item 1d): os da ligação e, à parte, os outros que podem ser prometidos
// ("no máximo um destes"), com a mesma numeração IF1... da checagem; e o que não pode ser afirmado. As notas de
// conferência saem do texto e voltam como dúvidas do roteiro.
function fatosCorridos(d: Conceito, ficha: Contexto["ficha"]): { texto: string; notas: string[] } | null {
  const produto = d.produtoId ? ficha.produtos.find((p) => p.id === d.produtoId) : null;
  if (!produto) return null;
  const doProduto = ficha.itens.filter((i) => i.produtoId === produto.id || !i.produtoId);
  const pode = doProduto.filter((i) => podePrometer(i));
  const naoPrometer = doProduto.filter((i) => i.tipo === "nao_prometer");
  const aConfirmar = doProduto.filter((i) => i.tipo !== "nao_prometer" && !podePrometer(i));
  const nome = (t: string) => TIPOS_ITEM[t as TipoItem]?.nome ?? t;
  const daLigacao = new Set(Array.isArray(d.ligacaoItens) ? (d.ligacaoItens as string[]) : []);
  const notas: string[] = [];
  const linha = (i: ItemNaTela, n: number) => {
    const { texto, nota, centavos } = limparItemDaFicha(i.texto);
    if (nota) notas.push(`IF${n + 1} (${nome(i.tipo)}: ${texto}): o cadastro traz a nota "${nota}". Confirmar com o cliente.`);
    return `- [IF${n + 1}] ${nome(i.tipo)}: ${texto}${centavos ? " (valor com centavos: não diga na fala; se precisar, fica para a legenda)" : ""}`;
  };
  const numerados = pode.map((i, n) => ({ i, n }));
  const escolhidos = numerados.filter(({ i }) => daLigacao.has(i.id));
  const outros = numerados.filter(({ i }) => !daLigacao.has(i.id));
  const texto = [
    "O QUE PODE SER DITO DA OFERTA",
    `Produto: ${produto.nome}`,
    d.ligacao ? `Por que ele atende esta pessoa: ${d.ligacao}` : "",
    "Fatos escolhidos para este anúncio (fato da oferta só destes; cite o código):",
    ...(escolhidos.length ? escolhidos.map(({ i, n }) => linha(i, n)) : ["- Nenhum escolhido."]),
    outros.length ? `Pode usar no máximo um destes:\n${outros.map(({ i, n }) => linha(i, n)).join("\n")}` : "",
    naoPrometer.length ? `Não afirme nem sugira:\n${naoPrometer.map((i) => `- ${limparItemDaFicha(i.texto).texto}`).join("\n")}` : "",
    aConfirmar.length ? `A confirmar (não afirme):\n${aConfirmar.map((i) => `- ${nome(i.tipo)}: ${limparItemDaFicha(i.texto).texto}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return { texto, notas };
}

// A pessoa inteira (D78, item 1a), com as dores, desejos e objeções ligados a ela (D79, item 7), não os do cliente
// inteiro. Conceito antigo, sem persona ligada: o nome e o público do conceito.
function blocoPessoa(ctx: Contexto, d: Conceito): string {
  const dela = d.personaId ? ctx.personas.get(d.personaId) : undefined;
  const p = dela?.persona;
  if (!p) {
    return ["A PESSOA", d.persona ? `Quem é: ${d.persona}` : "", `Neste anúncio: ${d.publico}`, `Nível de consciência: ${d.consciencia}`].filter(Boolean).join("\n");
  }
  return [
    "A PESSOA",
    p.nomeFicticio ? `Nome: ${p.nomeFicticio} (para você imaginar a pessoa; não precisa entrar no texto)` : "",
    `Em uma frase: ${p.nome}`,
    `Quem é: ${p.quem}`,
    `O que quer: ${p.quer}`,
    `O que trava: ${p.trava}`,
    p.gatilho ? `Gatilho de compra: ${p.gatilho}` : "",
    `Nível de consciência: ${p.consciencia}${d.consciencia && d.consciencia !== p.consciencia ? ` (neste anúncio: ${d.consciencia})` : ""}`,
    d.publico ? `Neste anúncio, quem exatamente: ${d.publico}` : "",
    dela?.itens.length
      ? `O que ela vive (dores, desejos e objeções dela; o anúncio parte do motivo da ideia, os outros são contexto):\n${dela.itens
          .map((i) => `- ${TIPOS_ITEM_ANALISE[i.tipo as TipoItemAnalise]?.nome ?? i.tipo}: ${i.titulo}${i.explicacao ? `. ${i.explicacao}` : ""}${i.hipotese ? " (hipótese)" : ""}`)
          .join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// A ideia, curta (D78, item 1b).
function blocoIdeia(ctx: Contexto, d: Conceito): string {
  const mecanismo = normalizarMecanismo(d.tipoGancho);
  const forma = d.formaCta ? FORMAS_CTA[d.formaCta as FormaCta] : null;
  const fixo = ganchoFixoDe(ctx, d);
  // D80: o conceito enxuto não traz gancho, quem fala nem CTA: o redator decide, dentro do formato.
  return [
    "A IDEIA",
    d.motivo ? `O que move esta pessoa neste anúncio: ${d.motivo}` : "",
    `Ângulo: ${d.angulo}`,
    `Promessa: ${d.promessa}`,
    d.situacao ? `A cena: ${d.situacao}` : "",
    d.portaVoz ? `Quem fala, em primeira pessoa: ${d.portaVoz}` : "Quem fala: quem o formato pede (veja o como executar); você escolhe dentro dele.",
    d.provaAMostrar ? `Ideia de prova, não lista: ${d.provaAMostrar}` : "",
    fixo
      ? `Primeiro gancho: exatamente esta frase, palavra por palavra: "${fixo}". Os outros dois abrem o mesmo texto de outros jeitos.`
      : d.inicioGancho
        ? `Primeiro gancho: parta desta ideia, ajustando as palavras: "${d.inicioGancho}".${mecanismo ? ` Jeito de abrir: ${MECANISMOS[mecanismo].nome} (${MECANISMOS[mecanismo].descricao}).` : ""}`
        : `Ganchos: os 3 são seus. Partem do motivo, do ângulo e da cena, cada um com um jeito diferente de abrir: ${CHAVES_MECANISMO.map((k) => MECANISMOS[k].nome.toLowerCase()).join(", ")}.`,
    forma ? `Como fecha: ${forma.nome} (${forma.descricao}).` : "Como fecha: o fechamento que nasce do que acabou de ser dito, com o próximo passo concreto.",
  ]
    .filter(Boolean)
    .join("\n");
}

// A voz do público (D78, item 1c). Persona com evidência: as falas literais do público das evidências de base do
// conceito e as ligadas à persona, até 5. Persona hipótese: nenhuma fala como dela; até 2 falas gerais, só para tom.
function blocoVoz(ctx: Contexto, d: Conceito): string {
  const pessoa = d.personaId ? ctx.personas.get(d.personaId) : undefined;
  const doConceito = [d.falaQueAbreEvidencia ?? "", ...((d.evidencias as string[]) ?? [])]
    .map((k) => ctx.evidenciaInfo.get(k))
    .filter((e): e is EvidenciaInfo => Boolean(e));
  const vistas = new Set<string>();
  const falas = [...doConceito, ...(pessoa?.falas ?? [])].filter((e) => {
    if (e.fonte !== "publico" || vistas.has(e.id)) return false;
    vistas.add(e.id);
    return true;
  });
  const corta = (t: string) => {
    const s = t.replace(/\s+/g, " ").trim();
    return s.length > CARACTERES_FALA ? `${s.slice(0, CARACTERES_FALA).trimEnd()}…` : s;
  };
  const nunca = "Nunca apresente como depoimento real uma fala que não existe.";
  if (pessoa?.hipotese) {
    const tom = falas.slice(0, MAX_FALAS_TOM);
    return [
      "A VOZ DO PÚBLICO",
      `Esta pessoa é hipótese: não há fala dela. A voz sai do que ela quer, do que trava e do gatilho. ${nunca}`,
      tom.length
        ? `Falas de outro público, só para tom, nunca como depoimento nem como fala desta pessoa:\n${tom.map((f) => `- "${corta(f.trecho)}"`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  const lista = falas.slice(0, MAX_FALAS_CORRIDO);
  if (!lista.length) return `A VOZ DO PÚBLICO\nNenhuma fala literal do público ligada a esta pessoa. A voz sai do que ela quer, do que trava e do gatilho. ${nunca}`;
  return [
    "A VOZ DO PÚBLICO",
    `Falas literais de quem vive isso (comentários, reclamações, avaliações), copiadas como foram escritas. Use o jeito de falar; pode citar uma como fala de alguém do público. ${nunca}`,
    ...lista.map((f) => `- "${corta(f.trecho)}"`),
  ].join("\n");
}

// O formato (D78, item 1e): nome, como executar, duração e o limite de palavras.
function blocoFormatoCorrido(d: Conceito, formato: FormatoAnuncio | null): string {
  const segundos = segundosMaximos(d.duracao);
  return [
    "O FORMATO",
    formato ? `${formato.nome}. Como executar: ${formato.comoExecutar}` : "",
    d.duracao ? `Duração: ${d.duracao}` : "",
    segundos
      ? `Tamanho: depois dos 3 ganchos, no máximo ${Math.floor(segundos * PALAVRAS_POR_SEGUNDO)} palavras (${segundos} s a ${String(PALAVRAS_POR_SEGUNDO).replace(".", ",")} por segundo). Conte antes de entregar; se passar, corte.`
      : "",
    `Cada gancho: no máximo ${ESCRITA.palavrasMaxGancho} palavras.`,
    mesmaPergunta(formato)
      ? "Ganchos deste formato: os 3 são a MESMA pergunta do público, dita de 3 jeitos. O texto começa pela resposta, sem repetir a pergunta."
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function pedidoCorrido(ctx: Contexto, d: Conceito, instrucao: string | null, formato: FormatoAnuncio | null, apoio: Apoio): string {
  const fatos = fatosCorridos(d, ctx.ficha);
  const secoes = [
    "Escreva este anúncio em vídeo.",
    blocoPessoa(ctx, d),
    blocoIdeia(ctx, d),
    blocoVoz(ctx, d),
    fatos?.texto ?? "O QUE PODE SER DITO DA OFERTA\nSem produto definido: não afirme nenhum fato da oferta (preço, prazo, o que inclui, garantia, resultado prometido).",
    ctx.campanha ? `CAMPANHA (oferta e regras deste período)\n${ctx.campanha}` : "",
    blocoFormatoCorrido(d, formato),
    blocoExemplares(exemplaresDoRoteiro(apoio.referencias, d.formatoAnuncioId, d.ordem)),
    "COMO ENTREGAR\nEm ganchos, os 3 ganchos. Em texto, o resto do vídeo, corrido, do jeito que vai ser falado.",
    instrucao ? `Ajuste pedido pelo Breno nesta versão: ${instrucao}` : "",
  ];
  return secoes.filter(Boolean).join("\n\n");
}

// Etapa 2 (Sonnet): o pedido da edição.
function paramsEdicao(ctx: Contexto, d: Conceito, formato: FormatoAnuncio | null, bruto: TextoCorrido): Anthropic.MessageCreateParamsNonStreaming {
  const fixo = ganchoFixoDe(ctx, d);
  const partes = partesDoCorrido(formato);
  const conteudo = [
    [
      `Mídia: ${NOME_MIDIA[d.midia] ?? d.midia}${d.duracao ? `, ${d.duracao}` : ""}${formato ? `. Formato: ${formato.nome}. Como executar: ${formato.comoExecutar}` : ""}`,
      "PARTES (na ordem, com estes rótulos exatos):",
      ...partes.map((p, i) => `${i + 1}. ${p.rotulo}${p.opcional ? " (opcional)" : ""}: ${p.instrucao}`),
      mesmaPergunta(formato) ? "Os 3 ganchos deste formato são a mesma pergunta dita de 3 jeitos: em mecanismosGanchos, o mesmo mecanismo nos 3." : "",
      fixo ? `O primeiro gancho é do dono da agência, palavra por palavra ("${fixo}"): não mude.` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    fatosCorridos(d, ctx.ficha)?.texto ?? "O QUE PODE SER DITO DA OFERTA\nSem produto definido: o texto não afirma fato da oferta.",
    ctx.campanha ? `CAMPANHA\n${ctx.campanha}` : "",
    `ROTEIRO DO REDATOR\n${bruto.ganchos.map((g, i) => `H${i + 1}: ${g}`).join("\n")}\n\nTEXTO:\n${bruto.texto.trim()}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    model: ESCRITA.modeloEdicao,
    max_tokens: ESCRITA.maxTokensRoteiro,
    system: ctx.sistemaEdicao,
    output_config: { effort: "medium", format: zodOutputFormat(SaidaEdicao) },
    messages: [{ role: "user", content: conteudo }],
  };
}

async function editarCorrido(
  anthropic: Anthropic,
  ctx: Contexto,
  d: Conceito,
  formato: FormatoAnuncio | null,
  bruto: TextoCorrido,
  signal?: AbortSignal,
): Promise<{ conteudo: ConteudoRoteiro; usage: Anthropic.Usage }> {
  const resposta = await anthropic.messages.create(paramsEdicao(ctx, d, formato, bruto), { signal });
  const { mudancas, ...resto } = lerJson(resposta, SaidaEdicao);
  const notas = fatosCorridos(d, ctx.ficha)?.notas ?? [];
  return {
    conteudo: { ...resto, duvidas: [...resto.duvidas, ...notas], corrido: { ganchos: bruto.ganchos, texto: bruto.texto, mudancas } },
    usage: resposta.usage,
  };
}

function paramsRoteiro(
  ctx: Contexto,
  d: Conceito,
  instrucao: string | null,
  estrutura: Estrutura | null,
  formato: FormatoAnuncio | null,
  apoio: Apoio,
  pedido: VersaoPedido = "atual",
): Anthropic.MessageCreateParamsNonStreaming {
  // Pedido "corrido" (D78), etapa 1: o texto falado. A etapa 2 é `editarCorrido`.
  if (usaCorrido(pedido, d)) {
    return {
      model: ESCRITA.modelo,
      max_tokens: ESCRITA.maxTokensCorrido,
      system: ctx.sistemaCorrido,
      output_config: { effort: "medium", format: zodOutputFormat(SaidaCorrida) },
      messages: [{ role: "user", content: pedidoCorrido(ctx, d, instrucao, formato, apoio) }],
    };
  }
  if (pedido === "enxuto") {
    return {
      model: ESCRITA.modelo,
      max_tokens: ESCRITA.maxTokensRoteiro,
      system: ctx.sistemaEnxuto,
      output_config: { effort: "medium", format: zodOutputFormat(SaidaRoteiroEnxuta) },
      messages: [
        { role: "user", content: pedidoEnxuto(ctx, d, instrucao, estrutura, formato, apoio) + blocoGanchoFixo(ganchoFixoDe(ctx, d), mesmaPergunta(formato)) },
      ],
    };
  }
  return {
    model: ESCRITA.modelo,
    max_tokens: ESCRITA.maxTokensRoteiro,
    system: ctx.sistema,
    output_config: { effort: "medium", format: zodOutputFormat(SaidaRoteiro) },
    messages: [
      {
        role: "user",
        content: pedidoDoRoteiro(
          d,
          instrucao,
          estrutura,
          formato,
          referenciasDoRoteiro(apoio.referencias, d.formatoAnuncioId, d.ordem),
          apoio.nomeDoFormato,
          fatosDoProduto(d, ctx.ficha),
          formato ? apoio.referencias.filter((r) => r.formatoAnuncioId === formato.id && r.ativa).length : null,
        ) + blocoGanchoFixo(ganchoFixoDe(ctx, d), mesmaPergunta(formato)),
      },
    ],
  };
}

// Gancho do Breno (D71, item 4): o H1 é ele, palavra por palavra; H2 e H3 com outros mecanismos.
function blocoGanchoFixo(gancho: string | null, mesma = false): string {
  if (!gancho) return "";
  return [
    "",
    "GANCHO DO BRENO (vale acima da linha \"Começo do gancho aprovado\"):",
    `- O H1 é exatamente esta frase, palavra por palavra, sem mudar nem acrescentar nada: "${gancho}"`,
    mesma
      ? "- H2 e H3 são a mesma pergunta do H1, dita de outros jeitos."
      : "- Em mecanismosGanchos, o primeiro é o mecanismo dessa frase. H2 e H3 usam mecanismos diferentes do H1 e entre si.",
    "- Na direção de cena, a primeira linha é a fala do H1 igual a ela.",
  ].join("\n");
}

// Dossiê do conceito (D69, item 5): só as evidências citadas no conceito (as de base e a da fala que abre), mais a
// campanha quando houver, no lugar de todas as evidências da análise.
function dossieDoConceito(ctx: Contexto, d: Conceito, curto = false): string {
  const codigos = [...new Set([...((d.evidencias as string[]) ?? []), d.falaQueAbreEvidencia ?? ""].filter(Boolean))];
  const porCodigo = curto ? ctx.trechoPorCodigo : ctx.evidenciaPorCodigo;
  return [...codigos.map((k) => porCodigo.get(k)).filter(Boolean), ctx.campanha].filter(Boolean).join("\n\n");
}

// Evidências que a checagem pelo Claude recebe. Padrão desde 2026-12-01 (D69): o dossiê do conceito, porque os fatos
// da oferta vêm dos fatos do produto e as evidências são só contexto. Conceito sem produto (anterior à D69 ou cliente
// sem ficha) recebe todas: lá as evidências são a fonte dos fatos e o redator pode ter citado qualquer uma.
// `todas` força a lista inteira (comparação).
function evidenciasDaChecagem(ctx: Contexto, d: Conceito, todas = false): { texto: string; dossie: boolean } {
  const dossie = !todas && Boolean(fatosDoProduto(d, ctx.ficha));
  return { texto: dossie ? dossieDoConceito(ctx, d) : ctx.textoEvidencias, dossie };
}

function paramsChecagem(ctx: Contexto, c: ConteudoRoteiro, d: Conceito, todas = false): Anthropic.MessageCreateParamsNonStreaming {
  const fatos = fatosDoProduto(d, ctx.ficha);
  const { texto: textoEvidencias, dossie } = evidenciasDaChecagem(ctx, d, todas);
  // Só as contas que o código refez e deram certo (D70).
  const contas = conferirContas(c.contas).filter((k) => k.certa);
  const blocoContas = contas.length
    ? `CONTAS DO REDATOR (a aritmética foi conferida pelo código):\n${contas.map((k) => `- ${k.resultado} = ${k.conta}`).join("\n")}\n\n`
    : "";
  return {
    model: ESCRITA.modelo,
    max_tokens: ESCRITA.maxTokensChecagem,
    system: SISTEMA_CHECAGEM,
    output_config: { effort: "low", format: zodOutputFormat(SaidaChecagem) },
    messages: [
      {
        role: "user",
        content: `REGRAS DE COMPLIANCE DO CLIENTE:\n${ctx.compliance ?? "Nenhuma."}\n\n${fatos ? `FATOS DO PRODUTO (a única fonte de fato da oferta deste anúncio):${fatos.texto}\n\n` : ""}${blocoContas}EVIDÊNCIAS DO CLIENTE${dossie ? ", as citadas no conceito" : ""}${fatos ? " (só contexto: quem fala e a cena)" : ""}:\n${textoEvidencias}\n\nGANCHOS:\n${c.ganchos.map((g, i) => `H${i + 1}: ${g}`).join("\n")}\n\nTEXTO COMPLETO:\n${[...falasDepoisDosGanchos(c), c.legenda.titulo, c.legenda.textoPrincipal].join("\n")}`,
      },
    ],
  };
}

function lerJson<T>(resposta: Anthropic.Message, schema: z.ZodType<T>): T {
  if (resposta.stop_reason === "max_tokens") throw new Error("A resposta veio cortada.");
  const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
  const r = schema.safeParse(JSON.parse(texto));
  if (!r.success) throw new Error("Resposta em formato inesperado.");
  return r.data;
}

// Estrutura de cada conceito (D63; nos conceitos antigos, a estrutura da D32). Vale mesmo se foi arquivada depois.
// Prévia sem custo do que o redator recebe (D74): o texto de sistema e o pedido de um conceito, na versão escolhida e
// com o método dado (sem método, o gravado no lote). Para conferir o pedido e estimar o teste às cegas.
export async function previaDoPedido(conceitoId: string, pedido: VersaoPedido, usados: MetodosUsados = {}) {
  const db = await getDb();
  const [d] = await db.select().from(conceitos).where(eq(conceitos.id, conceitoId));
  if (!d) throw new Error("Conceito não encontrado.");
  const { contexto } = await montarContexto(d.loteId, usados);
  const estrutura = (await estruturasDosConceitos([d]))(d);
  const { formatoDe, apoio } = await formatosDosConceitos();
  const p = paramsRoteiro(contexto, d, null, estrutura, formatoDe(d), apoio, pedido);
  const sistema = (p.system as Anthropic.TextBlockParam[]).map((b) => b.text).join("\n\n");
  const mensagem = String(p.messages[0].content);
  // Pedido "corrido" (D78): também a entrada da edição, com um texto do tamanho máximo no lugar do que o redator escreveria.
  let tokensEdicao: number | null = null;
  if (usaCorrido(pedido, d)) {
    const e = paramsEdicao(contexto, d, formatoDe(d), { ganchos: ["", "", ""], texto: "" });
    tokensEdicao = tokensDe((e.system as Anthropic.TextBlockParam[]).map((b) => b.text).join("").length + String(e.messages[0].content).length) + 400;
  }
  return { sistema, mensagem, tokensEntrada: tokensDe(sistema.length + mensagem.length), tokensEdicao };
}

async function estruturasDosConceitos(lista: Conceito[]): Promise<(d: Conceito) => Estrutura | null> {
  void lista;
  const todas = new Map((await listarEstruturas()).map((e) => [e.id, e]));
  return (d) => (d.midia.startsWith("video") && d.estruturaId ? (todas.get(d.estruturaId) ?? null) : null);
}

// O que partesDoRoteiro precisa do formato.
function formatoParaPartes(f: FormatoAnuncio | null) {
  return f ? { partes: partesDoFormato(f), usaEstrutura: f.usaEstrutura } : null;
}

// Nos formatos que usam a estrutura do conceito, quem manda no desenvolvimento é a estrutura: a seção
// "Como se desenvolvem" da ficha sai do pedido (D63). As outras seções (como abrem, ritmo, como fecham) ficam.
export function semDesenvolvimento(ficha: string): string {
  const linhas = ficha.trim().split("\n");
  const inicio = linhas.findIndex((l) => /^##\s*Como se desenvolvem/i.test(l));
  if (inicio < 0) return ficha.trim();
  const fim = linhas.findIndex((l, i) => i > inicio && /^##\s/.test(l));
  return [...linhas.slice(0, inicio), ...(fim < 0 ? [] : linhas.slice(fim))].join("\n").trim();
}

// O que a escrita precisa além do conceito: os formatos e as referências do Breno.
type Apoio = { referencias: Referencia[]; nomeDoFormato: (id: string | null) => string | null };

// Formato de anúncio de cada conceito (nulo em conceitos antigos). Vale mesmo se o formato foi arquivado depois.
async function formatosDosConceitos(): Promise<{ formatoDe: (d: Conceito) => FormatoAnuncio | null; apoio: Apoio }> {
  const todos = new Map((await listarFormatosAnuncio()).map((f) => [f.id, f]));
  return {
    formatoDe: (d) => (d.formatoAnuncioId ? todos.get(d.formatoAnuncioId) ?? null : null),
    apoio: { referencias: await listarReferencias(true), nomeDoFormato: (id) => (id ? todos.get(id)?.nome ?? null : null) },
  };
}

// ---------- Estimativa ----------

export async function estimarEscrita(loteId: string, quantidade: number, usados: MetodosUsados = {}, pedido: VersaoPedido = ESCRITA.pedidoPadrao) {
  const { contexto } = await montarContexto(loteId, usados);
  const p = PRECOS[ESCRITA.modelo];
  // Pedido "corrido" (D78): etapa 1 no Opus (sistema curto, pedido de até 2.500 tokens e até 4 exemplares) com saída
  // curta; etapa 2 no Sonnet (método, regras e o texto), sempre na hora; a checagem de sempre.
  if (pedido === "corrido") {
    const s = PRECOS[ESCRITA.modeloEdicao];
    const t1 = tokensDe(contexto.sistemaCorrido.map((b) => b.text).join("").length) + 2500 + REFERENCIA.exemplaresPorRoteiro * tokensDe(REFERENCIA.caracteresNoPedido);
    const t2 = tokensDe(contexto.sistemaEdicao.map((b) => b.text).join("").length) + 3000;
    const etapa1 = (p.entrada * t1 + p.saida * ESCRITA.maxTokensCorrido) / 1e6;
    const etapa2 = (s.entrada * t2 + s.saida * ESCRITA.maxTokensRoteiro) / 1e6;
    const dbC = await getDb();
    const doLoteC = await dbC.select().from(conceitos).where(eq(conceitos.loteId, loteId));
    const maiorC = Math.max(0, ...doLoteC.map((d) => evidenciasDaChecagem(contexto, d).texto.length));
    const checagemC = (p.entrada * (tokensDe(maiorC) + 2500) + p.saida * ESCRITA.maxTokensChecagem) / 1e6;
    return { imediatoMax: quantidade * (etapa1 + etapa2 + checagemC), loteMax: quantidade * (etapa1 / 2 + etapa2 + checagemC) };
  }
  // Pedido enxuto (D74): sistema curto, mais o dossiê, as frases do público e os fatos de cada roteiro (até 2.500 tokens).
  const tokensSistema =
    pedido === "enxuto"
      ? tokensDe(contexto.sistemaEnxuto.map((b) => b.text).join("").length) + 2500
      : tokensDe(contexto.sistema.map((b) => b.text).join("").length);
  // Evidências da checagem: o maior dossiê do lote (ou todas, se algum conceito não tem produto).
  const db = await getDb();
  const doLote = await db.select().from(conceitos).where(eq(conceitos.loteId, loteId));
  const maiorEvidencias = Math.max(0, ...doLote.map((d) => evidenciasDaChecagem(contexto, d).texto.length));
  // Mais o bloco dos fatos do produto (D69), que entra no pedido de cada roteiro e na checagem: até 1.000 tokens.
  const tokensChecagem = tokensDe(maiorEvidencias) + 2500;
  // Máximo por roteiro: entrada sem cache + saída máxima; mais a checagem com saída máxima.
  // 600 do pedido, mais até 3 referências de 3.500 caracteres cada (cerca de 3.000 tokens).
  const roteiroMax = (p.entrada * (tokensSistema + 6300) + p.saida * ESCRITA.maxTokensRoteiro) / 1e6;
  const checagemMax = (p.entrada * tokensChecagem + p.saida * ESCRITA.maxTokensChecagem) / 1e6;
  return {
    imediatoMax: quantidade * (roteiroMax + checagemMax),
    loteMax: quantidade * (roteiroMax / 2 + checagemMax),
  };
}

// ---------- Rascunho de comparação ----------

// Escreve o roteiro de um conceito SEM guardar nada, para comparar jeitos de escrever (D37): com outro formato
// que o do conceito e com ou sem a ficha de padrões e os roteiros de referência. Mesma chamada da escrita normal,
// sem a checagem. É paga: quem chama avisa o custo antes.
export async function escreverRascunhoDeComparacao(conceitoId: string, opcoes: { formatoAnuncioId?: string; semReferencias?: boolean }) {
  const db = await getDb();
  const [original] = await db.select().from(conceitos).where(eq(conceitos.id, conceitoId));
  if (!original) throw new Error("Conceito não encontrado.");
  const d: Conceito = { ...original, formatoAnuncioId: opcoes.formatoAnuncioId ?? original.formatoAnuncioId };
  const { contexto } = await montarContexto(d.loteId);
  const { formatoDe, apoio } = await formatosDosConceitos();
  const completo = formatoDe(d);
  const formato = completo && opcoes.semReferencias ? { ...completo, ficha: null } : completo;
  const usadas = opcoes.semReferencias ? [] : referenciasDoRoteiro(apoio.referencias, d.formatoAnuncioId, d.ordem);
  const estrutura = (await estruturasDosConceitos([d]))(d);
  const anthropic = new Anthropic();
  const resposta = await anthropic.messages
    .stream(paramsRoteiro(contexto, d, null, estrutura, formato, { ...apoio, referencias: opcoes.semReferencias ? [] : apoio.referencias }))
    .finalMessage();
  const { consumo, somar } = criarConsumo();
  somar(resposta.usage);
  const conteudo = lerJson(resposta, SaidaRoteiro);
  return {
    texto: montarTexto(d.midia, conteudo),
    custoUsd: custoUsd(ESCRITA.modelo, consumo),
    formato: completo?.nome ?? null,
    comFicha: Boolean(formato?.ficha),
    referencias: usadas.map((r) => r.titulo),
    conceito: { ordem: d.ordem, persona: d.persona, angulo: d.angulo, inicioGancho: d.inicioGancho, promessa: d.promessa, duracao: d.duracao },
  };
}

// ---------- Checagem de novo, sem guardar ----------

// Roda de novo só a checagem pelo Claude de um roteiro já escrito, sem gravar nada no roteiro, para comparar jeitos
// de conferir (D69, item 5: o dossiê do conceito no lugar de todas as evidências). Paga: quem chama avisa o custo.
// Sem opção, usa as mesmas evidências da escrita (o dossiê, quando o conceito tem produto); `todas` força a lista
// inteira. `contarTodas` conta, sem custo, os tokens de entrada da checagem com todas as evidências.
export async function rechecarRoteiro(roteiroId: string, opcoes: { todas?: boolean; contarTodas?: boolean }) {
  const db = await getDb();
  const [r] = await db.select().from(roteiros).where(eq(roteiros.id, roteiroId));
  if (!r) throw new Error("Roteiro não encontrado.");
  const [d] = await db.select().from(conceitos).where(eq(conceitos.id, r.conceitoId));
  if (!d) throw new Error("Conceito não encontrado.");
  const { contexto, clienteId } = await montarContexto(d.loteId);
  const conteudo = r.conteudo as ConteudoRoteiro;
  const anthropic = new Anthropic();
  let tokensTodas: number | null = null;
  if (opcoes.contarTodas) {
    const p = paramsChecagem(contexto, conteudo, d, true);
    tokensTodas = (await anthropic.messages.countTokens({ model: p.model, system: p.system, messages: p.messages, output_config: p.output_config })).input_tokens;
  }
  const resposta = await anthropic.messages.create(paramsChecagem(contexto, conteudo, d, opcoes.todas));
  const { consumo, somar } = criarConsumo();
  somar(resposta.usage);
  return {
    itens: itensDaChecagemClaude(lerJson(resposta, SaidaChecagem), Boolean(contexto.compliance), Boolean(fatosDoProduto(d, contexto.ficha))),
    consumo,
    custoUsd: custoUsd(ESCRITA.modelo, consumo),
    tokensTodas,
    clienteId,
  };
}

// ---------- Roteiro escrito no chat ----------

// Máximo da checagem pelo Claude de um roteiro deste conceito (entrada da checagem + saída máxima), sem chamar a API.
export async function estimarChecagem(conceitoId: string): Promise<number> {
  const db = await getDb();
  const [d] = await db.select().from(conceitos).where(eq(conceitos.id, conceitoId));
  if (!d) throw new Error("Conceito não encontrado.");
  const { contexto } = await montarContexto(d.loteId);
  const p = PRECOS[ESCRITA.modelo];
  // Evidências da checagem (o dossiê, quando o conceito tem produto), os fatos do produto e o roteiro: até 2.500 tokens além delas.
  const tokens = tokensDe(evidenciasDaChecagem(contexto, d).texto.length) + 2500 + 3000;
  return (p.entrada * tokens + p.saida * ESCRITA.maxTokensChecagem) / 1e6;
}

// Guarda como versão nova um roteiro que o Claude escreveu na conversa do chat (D33). Roda a checagem por código e a
// checagem pelo Claude contra os fatos do produto do conceito, a mesma do lote (D71, item 6: gancho falado,
// compliance, fatos da oferta pela ficha, termo interno). Paga: quem chama mostra o custo antes. A chamada vira
// uma linha em `execucoes` (tipo "checagem_chat"). Fica o aviso de que o texto não passou pelo redator do sistema.
export async function guardarRoteiroDoChat(conceitoId: string, conteudo: ConteudoRoteiro, instrucao: string | null) {
  const db = await getDb();
  const [d] = await db.select().from(conceitos).where(eq(conceitos.id, conceitoId));
  if (!d) throw new Error("Conceito não encontrado.");
  const { contexto, clienteId } = await montarContexto(d.loteId);
  const { formatoDe } = await formatosDosConceitos();
  const estrutura = (await estruturasDosConceitos([d]))(d);
  const [execucao] = await novaExecucao(db, { clienteId, tipo: "checagem_chat", status: "rodando", modelo: ESCRITA.modelo, parametros: { conceitoId, tetoUsd: await estimarChecagem(conceitoId) } }, [CARGA]);
  const { consumo, somar } = criarConsumo();
  let itensClaude: ItemChecagem[];
  try {
    const resposta = await new Anthropic().messages.create(paramsChecagem(contexto, conteudo, d));
    somar(resposta.usage);
    itensClaude = itensDaChecagemClaude(lerJson(resposta, SaidaChecagem), Boolean(contexto.compliance), Boolean(fatosDoProduto(d, contexto.ficha)));
  } catch (erro) {
    await db
      .update(execucoes)
      .set({ status: "erro", concluidoEm: new Date(), erro: mensagemDeErro(erro), custoUsd: custoUsd(ESCRITA.modelo, consumo) })
      .where(eq(execucoes.id, execucao.id));
    throw erro;
  }
  const custo = custoUsd(ESCRITA.modelo, consumo);
  const checagem: ItemChecagem[] = [
    ...checarPorCodigo(d.midia, conteudo, `${contexto.corpusFatos}\n${fatosDoProduto(d, contexto.ficha)?.corpus ?? ""}`, partesEsperadas(d, estrutura, formatoDe(d), conteudo), { duracao: d.duracao, ganchoFixo: ganchoFixoDe(contexto, d), mesmaPergunta: mesmaPergunta(formatoDe(d)) }),
    ...itensClaude,
    {
      regra: "Escrito no chat",
      ok: true,
      aviso: true,
      detalhe: "O texto foi escrito na conversa, não pelo redator do sistema (método da escrita, roteiros de referência e ficha do formato). As regras acima foram conferidas.",
    },
  ];
  const versao = await proximaVersao(conceitoId);
  const [novo] = await db
    .insert(roteiros)
    .values({ conceitoId, execucaoId: execucao.id, versao, modo: "chat", conteudo, texto: montarTexto(d.midia, conteudo), checagem, instrucao, custoUsd: custo })
    .returning({ id: roteiros.id });
  const falhas = checagem.filter((c) => !c.ok).length;
  await db
    .update(execucoes)
    .set({
      status: "concluida",
      concluidoEm: new Date(),
      custoUsd: custo,
      tokensEntrada: consumo.entrada,
      tokensSaida: consumo.saida,
      resumo: `Checagem do roteiro #${d.ordem} escrito no chat (versão ${versao}): ${falhas ? `${falhas} regra(s) a conferir` : "todas as regras ok"}.`,
    })
    .where(eq(execucoes.id, execucao.id));
  return { id: novo.id, versao, checagem, custoUsd: custo };
}

// ---------- Versão editada sem chamada paga ----------

// Guarda como versão nova um roteiro mexido à mão a partir de outro (cortes, troca de palavra), a pedido do Breno.
// Não chama a API: roda só a checagem por código e avisa, sem reprovar, que a checagem pelo Claude não rodou de novo.
// Mantém o modo da versão de origem.
export async function guardarVersaoEditada(roteiroId: string, conteudo: ConteudoRoteiro, instrucao: string) {
  const db = await getDb();
  const [base] = await db.select().from(roteiros).where(eq(roteiros.id, roteiroId));
  if (!base) throw new Error("Roteiro não encontrado.");
  const [d] = await db.select().from(conceitos).where(eq(conceitos.id, base.conceitoId));
  if (!d) throw new Error("Conceito não encontrado.");
  const { contexto } = await montarContexto(d.loteId);
  const { formatoDe } = await formatosDosConceitos();
  const estrutura = (await estruturasDosConceitos([d]))(d);
  const checagem: ItemChecagem[] = [
    ...checarPorCodigo(d.midia, conteudo, `${contexto.corpusFatos}\n${fatosDoProduto(d, contexto.ficha)?.corpus ?? ""}`, partesEsperadas(d, estrutura, formatoDe(d), conteudo), { duracao: d.duracao, ganchoFixo: ganchoFixoDe(contexto, d), mesmaPergunta: mesmaPergunta(formatoDe(d)) }),
    {
      regra: "Sem checagem pelo Claude",
      ok: true,
      aviso: true,
      detalhe: `Versão editada a partir da versão ${base.versao}, sem chamada paga: só a checagem por código rodou de novo.`,
    },
  ];
  const versao = await proximaVersao(d.id);
  const [novo] = await db
    .insert(roteiros)
    .values({ conceitoId: d.id, versao, modo: base.modo, conteudo, texto: montarTexto(d.midia, conteudo), checagem, instrucao })
    .returning({ id: roteiros.id });
  return { id: novo.id, versao, checagem };
}

// ---------- Execuções ----------

async function proximaVersao(conceitoId: string): Promise<number> {
  const db = await getDb();
  const [r] = await db.select({ v: max(roteiros.versao) }).from(roteiros).where(eq(roteiros.conceitoId, conceitoId));
  return (r?.v ?? 0) + 1;
}

type Parametros = {
  loteId: string;
  conceitoIds: string[];
  modo: "imediato" | "lote";
  instrucao?: string | null;
  batchId?: string;
  // Versão do pedido do redator (D74). Sem ela (execução anterior), "atual".
  pedido?: VersaoPedido;
} & MetodosUsados;

function criarConsumo() {
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  const somar = (u: Anthropic.Usage) => {
    consumo.entrada += u.input_tokens;
    consumo.saida += u.output_tokens;
    consumo.cacheEscrita += u.cache_creation_input_tokens ?? 0;
    consumo.cacheLeitura += u.cache_read_input_tokens ?? 0;
  };
  return { consumo, somar };
}

// Escreve na hora, um roteiro por vez, com trava de custo antes de cada um.
export async function executarEscritaImediata(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const par = execucao.parametros as Parametros;
  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const { consumo, somar } = criarConsumo();
  // Etapa 2 do pedido "corrido" (D78), no Sonnet.
  const edicao = criarConsumo();
  const gasto = () => custoUsd(ESCRITA.modelo, consumo) + custoUsd(ESCRITA.modeloEdicao, edicao.consumo);
  const salvar = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db
      .update(execucoes)
      .set({
        custoUsd: gasto(),
        tokensEntrada: consumo.entrada + edicao.consumo.entrada,
        tokensSaida: consumo.saida + edicao.consumo.saida,
        tokensCacheEscrita: consumo.cacheEscrita + edicao.consumo.cacheEscrita,
        tokensCacheLeitura: consumo.cacheLeitura + edicao.consumo.cacheLeitura,
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));
  let escritos = 0;
  let maiorUsd = 0;
  let streamAtual: ReturnType<Anthropic["messages"]["stream"]> | null = null;

  try {
    const { contexto } = await montarContexto(par.loteId, par);
    const lista = await db.select().from(conceitos).where(inArray(conceitos.id, par.conceitoIds));
    lista.sort((a, b) => a.ordem - b.ordem);
    const estruturaDe = await estruturasDosConceitos(lista);
    const { formatoDe, apoio } = await formatosDosConceitos();
    const anthropic = new Anthropic();
    registrar("inicio", `Escrita imediata de ${lista.length} roteiro(s). Teto de ${usd(ESCRITA.tetoUsd)}.`);

    for (const [i, d] of lista.entries()) {
      const reserva = Math.max(ESCRITA.reservaMinimaUsd, maiorUsd);
      if (gasto() + reserva > ESCRITA.tetoUsd) {
        registrar("aviso", `Parou antes de passar do teto de ${usd(ESCRITA.tetoUsd)}. ${lista.length - i} roteiro(s) ficaram para outra execução.`);
        break;
      }
      const antes = gasto();
      registrar("etapa", `Roteiro ${i + 1} de ${lista.length}: conceito #${d.ordem}, ${[formatoDe(d)?.nome, NOME_MIDIA[d.midia] ?? d.midia].filter(Boolean).join(", ")}`);
      registrar("nota", `Escrevendo: "${d.inicioGancho}..."`);
      const estrutura = estruturaDe(d);
      const doFormato = partesDoFormato(formatoDe(d));
      const corrido = usaCorrido(par.pedido, d);
      if (doFormato) registrar("nota", `Partes do formato ${formatoDe(d)?.nome}: ${doFormato.map((x) => x.rotulo).join(", ")}.`);
      else if (estrutura && !corrido) registrar("nota", `Conceito antigo, sem formato: estrutura ${estrutura.nome}.`);
      if (corrido) {
        registrar("nota", "Pedido corrido (D78). Etapa 1: o redator (Opus) escreve o texto falado.");
        if (!exemplaresDoRoteiro(apoio.referencias, d.formatoAnuncioId, d.ordem).length) {
          registrar("aviso", `O formato ${formatoDe(d)?.nome ?? "do conceito"} não tem roteiro exemplar marcado: o roteiro #${d.ordem} vai sem referência.`);
        }
      }
      const stream = anthropic.messages.stream(paramsRoteiro(contexto, d, par.instrucao ?? null, estrutura, formatoDe(d), apoio, par.pedido ?? "atual"), {
        signal: controle.signal,
      });
      streamAtual = stream;
      const resposta = await stream.finalMessage();
      streamAtual = null;
      somar(resposta.usage);
      await salvar();
      let conteudo: ConteudoRoteiro;
      if (corrido) {
        registrar("nota", "Etapa 2: o editor (Sonnet) divide nas partes do formato, monta cena e legenda e confere as regras.");
        const editado = await editarCorrido(anthropic, contexto, d, formatoDe(d), lerJson(resposta, SaidaCorrida), controle.signal);
        edicao.somar(editado.usage);
        await salvar();
        conteudo = editado.conteudo;
        const n = conteudo.corrido?.mudancas.length ?? 0;
        registrar("nota", n ? `A edição mudou ${n} trecho(s) por regra.` : "A edição não mudou o texto do redator.");
      } else {
        conteudo = lerJson(resposta, SaidaRoteiro);
      }

      registrar(
        "nota",
        contexto.compliance
          ? "Conferindo regras (gancho falado, compliance do cliente, promessas com fato, termo interno)."
          : "Conferindo regras (gancho falado, promessas com fato, termo interno).",
      );
      const respChecagem = await anthropic.messages.create(paramsChecagem(contexto, conteudo, d), { signal: controle.signal });
      somar(respChecagem.usage);
      const checagem = [
        ...checarPorCodigo(d.midia, conteudo, `${contexto.corpusFatos}\n${fatosDoProduto(d, contexto.ficha)?.corpus ?? ""}`, partesEsperadas(d, estrutura, formatoDe(d), conteudo), { duracao: d.duracao, ganchoFixo: ganchoFixoDe(contexto, d), mesmaPergunta: mesmaPergunta(formatoDe(d)) }),
        ...itensDaChecagemClaude(lerJson(respChecagem, SaidaChecagem), Boolean(contexto.compliance), Boolean(fatosDoProduto(d, contexto.ficha))),
      ];
      const custoDeste = gasto() - antes;
      maiorUsd = Math.max(maiorUsd, custoDeste);

      await db.insert(roteiros).values({
        conceitoId: d.id,
        execucaoId,
        versao: await proximaVersao(d.id),
        modo: "imediato",
        conteudo,
        texto: montarTexto(d.midia, conteudo),
        checagem,
        instrucao: par.instrucao ?? null,
        custoUsd: custoDeste,
      });
      escritos++;
      const falhas = checagem.filter((c) => !c.ok).length;
      registrar("evidencia", `Roteiro #${d.ordem} pronto${falhas ? `, com ${falhas} regra(s) a conferir` : ", todas as regras ok"}. Custo ${usd(custoDeste)}.`);
      await salvar();
    }
    registrar("fim", `${escritos} roteiro(s) escritos. Custo ${usd(gasto())}.`);
    await aguardar();
    await salvar({ status: "concluida", concluidoEm: new Date(), resumo: `${escritos} roteiro(s) escritos.` });
  } catch (erro) {
    if (controle.signal.aborted) {
      const parcial = streamAtual?.currentMessage?.usage;
      if (parcial) somar(parcial);
      registrar("aviso", `Parada por você. ${escritos} roteiro(s) já escritos ficam guardados.`);
      await aguardar();
      await salvar({ status: "interrompida", concluidoEm: new Date(), resumo: `Parada por você. ${escritos} roteiro(s) escritos.` });
    } else {
      const mensagem = mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvar({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}

// Escreve pelo processamento em lote da API (metade do preço). Envia, acompanha a fila e, no fim,
// confere as regras de cada roteiro na hora (checagem é barata e não vale esperar a fila de novo).
export async function executarEscritaLote(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const par = execucao.parametros as Parametros;
  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const lote = criarConsumo(); // tokens da fila, cobrados pela metade
  const checagens = criarConsumo(); // tokens das checagens, preço cheio
  const edicao = criarConsumo(); // etapa 2 do pedido "corrido" (D78), no Sonnet, preço cheio
  const gasto = () =>
    custoUsd(ESCRITA.modelo, lote.consumo) / 2 + custoUsd(ESCRITA.modelo, checagens.consumo) + custoUsd(ESCRITA.modeloEdicao, edicao.consumo);
  const salvar = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db
      .update(execucoes)
      .set({
        custoUsd: gasto(),
        tokensEntrada: lote.consumo.entrada + checagens.consumo.entrada + edicao.consumo.entrada,
        tokensSaida: lote.consumo.saida + checagens.consumo.saida + edicao.consumo.saida,
        tokensCacheEscrita: lote.consumo.cacheEscrita + checagens.consumo.cacheEscrita + edicao.consumo.cacheEscrita,
        tokensCacheLeitura: lote.consumo.cacheLeitura + checagens.consumo.cacheLeitura + edicao.consumo.cacheLeitura,
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));
  const anthropic = new Anthropic();
  let batchId = par.batchId;

  try {
    const { contexto } = await montarContexto(par.loteId, par);
    const lista = await db.select().from(conceitos).where(inArray(conceitos.id, par.conceitoIds));
    const porId = new Map(lista.map((d) => [d.id, d]));
    const estruturaDe = await estruturasDosConceitos(lista);
    const { formatoDe, apoio } = await formatosDosConceitos();

    if (!batchId) {
      for (const d of lista) {
        if (usaCorrido(par.pedido, d) && !exemplaresDoRoteiro(apoio.referencias, d.formatoAnuncioId, d.ordem).length) {
          registrar("aviso", `O formato ${formatoDe(d)?.nome ?? "do conceito"} não tem roteiro exemplar marcado: o roteiro #${d.ordem} vai sem referência.`);
        }
      }
      const batch = await anthropic.messages.batches.create({
        requests: lista.map((d) => ({
          custom_id: d.id,
          params: paramsRoteiro(contexto, d, par.instrucao ?? null, estruturaDe(d), formatoDe(d), apoio, par.pedido ?? "atual"),
        })),
      });
      batchId = batch.id;
      await db.update(execucoes).set({ parametros: { ...par, batchId } }).where(eq(execucoes.id, execucaoId));
      registrar("inicio", `${lista.length} roteiro(s) enviados para a fila da API (metade do preço). Normalmente fica pronto em minutos; pode levar até 1 hora.`);
    } else {
      registrar("nota", "Retomando o acompanhamento da fila depois de reiniciar o servidor.");
    }

    let ultimoTexto = "";
    while (true) {
      if (controle.signal.aborted) {
        await anthropic.messages.batches.cancel(batchId).catch(() => undefined);
        throw new Error("Parada por você.");
      }
      const b = await anthropic.messages.batches.retrieve(batchId);
      const texto = `Na fila: ${b.request_counts.processing} processando, ${b.request_counts.succeeded} prontos, ${b.request_counts.errored} com erro.`;
      if (texto !== ultimoTexto) {
        registrar("nota", texto);
        ultimoTexto = texto;
      }
      if (b.processing_status === "ended") break;
      await new Promise((r) => setTimeout(r, 20_000));
    }

    let escritos = 0;
    for await (const r of await anthropic.messages.batches.results(batchId)) {
      const d = porId.get(r.custom_id);
      if (!d) continue;
      if (r.result.type !== "succeeded") {
        registrar("aviso", `Roteiro #${d.ordem} não foi escrito (${r.result.type}).`);
        continue;
      }
      const msg = r.result.message;
      lote.somar(msg.usage);
      let conteudo: ConteudoRoteiro;
      const antesEdicao = custoUsd(ESCRITA.modeloEdicao, edicao.consumo);
      try {
        if (usaCorrido(par.pedido, d)) {
          registrar("nota", `Roteiro #${d.ordem}: etapa 2, o editor (Sonnet) divide nas partes do formato e confere as regras.`);
          const editado = await editarCorrido(anthropic, contexto, d, formatoDe(d), lerJson(msg, SaidaCorrida), controle.signal);
          edicao.somar(editado.usage);
          conteudo = editado.conteudo;
        } else {
          conteudo = lerJson(msg, SaidaRoteiro);
        }
      } catch (e) {
        registrar("aviso", `Roteiro #${d.ordem}: ${mensagemDeErro(e)}`);
        continue;
      }
      registrar("nota", `Conferindo regras do roteiro #${d.ordem}.`);
      const antesChecagem = custoUsd(ESCRITA.modelo, checagens.consumo);
      const respChecagem = await anthropic.messages.create(paramsChecagem(contexto, conteudo, d), { signal: controle.signal });
      checagens.somar(respChecagem.usage);
      const checagem = [
        ...checarPorCodigo(d.midia, conteudo, `${contexto.corpusFatos}\n${fatosDoProduto(d, contexto.ficha)?.corpus ?? ""}`, partesEsperadas(d, estruturaDe(d), formatoDe(d), conteudo), { duracao: d.duracao, ganchoFixo: ganchoFixoDe(contexto, d), mesmaPergunta: mesmaPergunta(formatoDe(d)) }),
        ...itensDaChecagemClaude(lerJson(respChecagem, SaidaChecagem), Boolean(contexto.compliance), Boolean(fatosDoProduto(d, contexto.ficha))),
      ];
      const custoDeste = custoUsd(ESCRITA.modelo, (() => {
        const c = criarConsumo();
        c.somar(msg.usage);
        return c.consumo;
      })()) / 2 + (custoUsd(ESCRITA.modelo, checagens.consumo) - antesChecagem) + (custoUsd(ESCRITA.modeloEdicao, edicao.consumo) - antesEdicao);

      await db.insert(roteiros).values({
        conceitoId: d.id,
        execucaoId,
        versao: await proximaVersao(d.id),
        modo: "lote",
        conteudo,
        texto: montarTexto(d.midia, conteudo),
        checagem,
        instrucao: par.instrucao ?? null,
        custoUsd: custoDeste,
      });
      escritos++;
      const falhas = checagem.filter((c) => !c.ok).length;
      registrar("evidencia", `Roteiro #${d.ordem} pronto${falhas ? `, com ${falhas} regra(s) a conferir` : ", todas as regras ok"}.`);
      await salvar();
    }
    registrar("fim", `${escritos} roteiro(s) escritos pela fila. Custo ${usd(gasto())}.`);
    await aguardar();
    await salvar({ status: "concluida", concluidoEm: new Date(), resumo: `${escritos} roteiro(s) escritos pela fila.` });
  } catch (erro) {
    if (controle.signal.aborted) {
      registrar("aviso", "Parada por você. A fila foi cancelada.");
      await aguardar();
      await salvar({ status: "interrompida", concluidoEm: new Date(), resumo: "Parada por você." });
    } else {
      const mensagem = mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvar({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}

// Depois de reiniciar o servidor, volta a acompanhar filas que estavam em andamento.
export async function retomarFilasPendentes(): Promise<void> {
  const db = await getDb();
  const pendentes = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.tipo, "escrita_lote"), eq(execucoes.status, "rodando")));
  for (const p of pendentes) void executarEscritaLote(p.id);
}

