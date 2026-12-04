import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { metodos, type Metodo } from "@/db/schema";

// Método global em três blocos (D64): "Vale para os dois" vai para a criação de conceitos e para a escrita;
// "Conceito" só para a criação de conceitos; "Escrita" só para o roteiro. Cada versão guarda os três em
// metodos.blocos, e metodos.texto é a junção deles com os títulos fixos abaixo (o que o chat lê e devolve).
// Versões anteriores à D64 não têm blocos: o texto inteiro vai para os dois lados.
// As regras de um cliente (metodos com cliente_id) continuam um texto só e vão para os dois.
// O método global é do Breno (D31): sem exemplos de nicho (D24); compliance fica no cliente (clientes.compliance).

export type BlocosMetodo = { comum: string; conceito: string; escrita: string };

export const BLOCOS_METODO: Record<keyof BlocosMetodo, { titulo: string; nome: string; vaiPara: string }> = {
  comum: { titulo: "# Vale para os dois (criação de conceitos e escrita)", nome: "Vale para os dois", vaiPara: "criação de conceitos e roteiro" },
  conceito: { titulo: "# Conceito (só a criação de conceitos)", nome: "Conceito", vaiPara: "só a criação de conceitos" },
  escrita: { titulo: "# Escrita (só o roteiro)", nome: "Escrita", vaiPara: "só o roteiro" },
};
const ORDEM: (keyof BlocosMetodo)[] = ["comum", "conceito", "escrita"];

// Rascunho inicial (versão 6 do Breno, D64, com o gancho da v8, D70): usado só num banco sem método salvo.
export const METODO_GLOBAL_INICIAL_BLOCOS: BlocosMetodo = {
  comum: `## O que é um bom criativo aqui
- Nasce de uma dor, desejo ou objeção real da pesquisa, dita com as palavras do público.
- É específico: número, prazo, situação, nome do problema. Nada de "qualidade", "solução completa", "inovador".
- Uma ideia por criativo. Se precisa explicar duas coisas, são dois criativos.
- Clareza antes de criatividade. Escreva para alguém distraído entender de primeira: sem jargão, sem metáfora sofisticada. Se a frase pode ser lida de dois jeitos, reescreva.
- O anúncio só faz duas coisas: gerar interesse e levar a pessoa ao próximo passo. Quebrar objeções e explicar o produto a fundo é trabalho da página ou do vídeo de vendas.
- Tem que parecer conteúdo da rede social, não propaganda. Por isso, quando o formato tem alguém falando, essa pessoa fala da própria experiência ou do próprio trabalho, em primeira pessoa, como num vídeo comum do feed.

## Gancho
- O gancho é dito como alguém fala, numa frase com verbo, nunca como rótulo seguido de dois-pontos ("[categoria]: ..."): isso não é como alguém fala.
- O gancho não precisa nomear o produto ou a categoria no começo: o gancho que parte da situação da persona já filtra o público.
- Aberturas de conversa de rede social funcionam (aviso de utilidade pública, "ninguém vai gostar de ouvir isso", segredo de bastidor).
- Comece já dentro da conversa.
- Mecanismos de gancho: a frase literal do público, um número ou resultado concreto, uma demonstração ou cena que se vê na tela, o problema afirmado sem rodeio, a pergunta como o público pergunta, o filtro com promessa ("se você tem X e Y, precisa ver isso"), a objeção dita com descrença ("duvido que dá pra..."), o contrário do que a pessoa espera ouvir.

## Saturação
- Fuja do que a pesquisa marcou como saturação (o que todos os concorrentes já dizem).

## Fatos da oferta e encenação
- Fato da oferta (preço, taxa, parcela, prazo, garantia, condição, resultado prometido, qualquer número sobre o produto) sai dos fatos e evidências do cliente. Se não está lá, não use; se faltar, diga nas dúvidas. Motivo: oferta inventada é propaganda enganosa e o risco cai sobre o cliente.
- Quem fala e a cena são livres e não precisam de evidência: porta-voz em primeira pessoa (dono, especialista, funcionário, cliente, pessoa comum), situação vivida, veredito, reação e demonstração. Pode encenar um cliente contando a própria experiência. O personagem só não afirma fato da oferta que as evidências não sustentam.
- Reclamações públicas contra o próprio cliente não viram dor do anúncio; no máximo viram objeção respondida com fato.

## Compliance
- Siga as regras de compliance do cliente, quando houver. Elas valem acima das outras regras deste método.`,
  conceito: `## Promessa
- Tangível: número, prazo ou situação que a pessoa quase sente na mão. "Mudar de vida" não serve.
- Crível: fica entre a realidade crua (ninguém se interessa) e a mágica (ninguém acredita).
- Número, prazo e condição da promessa: só o que as evidências do cliente sustentam.

## Variedade entre os criativos de um lote
- Varie a mensagem, não só o formato: público e nível de consciência, ângulo, mecanismo de gancho, promessa e estrutura do conceito.`,
  escrita: `## Gancho falado
- Frase falada e completa, como alguém fala. Mire em até 12 palavras (uns 4 segundos falados); 20 é o teto.
- Cada roteiro de vídeo traz 3 ganchos (H1, H2, H3) para o mesmo corpo, cada um com um mecanismo diferente, para o teste dizer qual mecanismo prende.
- Proponha um gancho visual na direção de cena: um cenário, objeto ou ação que prenda o olho no primeiro segundo, além da fala. Nada de parede branca.

## Promessa no roteiro
- Uma frase com o ganho concreto da pessoa, logo depois do gancho, quando o formato pedir.

## Corpo
- Começa pelo concreto que a estrutura do conceito pede: a situação que a persona vive, uma demonstração, um número ou a fala do público. O detalhe que dói entra quando o conceito parte de uma dor. Depois explica uma coisa só, em linguagem simples.
- Prova da oferta (número, resultado, valor com centavos) só quando o cliente tiver. Sem ela, descreva o mecanismo ou mostre uma cena.
- Uma objeção por roteiro, respondida em uma frase, a não ser que o formato peça mais (a caixinha de perguntas, por exemplo). O resto fica para a página.
- Cada frase tem que fazer a pessoa querer ouvir a seguinte. Corte explicação, ressalva e repetição; cena, detalhe concreto e a fala do público ficam.
- Varie o tamanho das frases como alguém fala: frases curtas de impacto (um veredito, uma reação, de 2 a 4 palavras) entre frases mais longas. Frases todas do mesmo tamanho soam como texto de IA.
- Tamanho pela duração, a cerca de 3 palavras por segundo falado: 30 s são umas 95 palavras, 45 s umas 140 e 60 s umas 190, contando ganchos e CTA.

## CTA
- Continua o que acabou de ser dito e diz o próximo passo concreto: o que a pessoa encontra depois do clique e o que faz lá.
- Use a forma de CTA do conceito (convite direto, pergunta, desafio, continuação da história ou fala do porta-voz). Filtro de público e nome do botão entram só quando ajudam.

## Partes do vídeo
- As partes de cada vídeo (depois dos 3 ganchos) vêm do conceito: nos formatos que são só um jeito de gravar, da estrutura do conceito; nos formatos com forma própria, do esqueleto do formato escolhido no conceito. Siga as partes e os rótulos pedidos, na ordem.

## Cara de IA (evitar)
- Travessão (o traço longo). Use vírgula, dois pontos, parênteses ou reescreva.
- Tom de locutor, frase de efeito solta, trio forçado ("rápido, fácil e barato"), "descubra", "revolucionário", "no mundo de hoje".
- Contraste montado ("não é X, é Y", "o problema pode não ser X, e sim Y"): no máximo um por roteiro; no gancho, só como forma do mecanismo contrário do esperado.
- Exclamação.

## Formato de entrega do vídeo
No topo, só o que vai ao ar, nesta ordem, cada rótulo em negrito entre colchetes com uma linha em branco depois:
**[HOOK 1]**, **[HOOK 2]**, **[HOOK 3]** e depois as partes do formato, com os rótulos dele.
Nos hooks, uma frase por linha. Nas outras partes, uma frase por parágrafo.
Depois de uma linha ---: direção de cena por fala (cena, texto na tela, som, com o gancho visual), legenda do anúncio (título e texto principal), mecânica de cada gancho, contagem de palavras, fatos usados com os códigos das evidências e dúvidas.

## Estático e carrossel
- Estático: título da imagem (até 8 palavras), texto de apoio curto na imagem, legenda do anúncio (título e texto principal) e descrição da imagem.
- Carrossel: de 3 a 6 cartões, cada um com uma ideia; o primeiro funciona como gancho.`,
};

export function juntarBlocos(b: BlocosMetodo): string {
  return ORDEM.map((k) => `${BLOCOS_METODO[k].titulo}\n\n${b[k].trim()}`).join("\n\n");
}

export const METODO_GLOBAL_INICIAL = juntarBlocos(METODO_GLOBAL_INICIAL_BLOCOS);

// Separa o texto inteiro pelos três títulos fixos (é como o chat salva). Devolve null se faltar algum título.
export function separarBlocos(texto: string): BlocosMetodo | null {
  const linhas = texto.replace(/\r\n/g, "\n").split("\n");
  const inicio = ORDEM.map((k) => linhas.findIndex((l) => l.trim().startsWith(BLOCOS_METODO[k].titulo.split(" (")[0])));
  if (inicio.some((i) => i < 0) || !(inicio[0] < inicio[1] && inicio[1] < inicio[2])) return null;
  const trecho = (i: number) => linhas.slice(inicio[i] + 1, i < 2 ? inicio[i + 1] : linhas.length).join("\n").trim();
  return { comum: trecho(0), conceito: trecho(1), escrita: trecho(2) };
}

function blocosDe(m: Metodo): BlocosMetodo | null {
  const b = m.blocos as BlocosMetodo | null;
  return b && typeof b.comum === "string" ? b : null;
}

// O que vai no pedido da criação de conceitos: "Vale para os dois" + "Conceito" (versão antiga: o texto inteiro).
export function metodoParaConceitos(m: Metodo): string {
  const b = blocosDe(m);
  return b ? `${b.comum.trim()}

${b.conceito.trim()}` : m.texto;
}

// O que vai no pedido do roteiro: "Vale para os dois" + "Escrita" (versão antiga: o texto inteiro).
export function metodoParaEscrita(m: Metodo): string {
  const b = blocosDe(m);
  return b ? `${b.comum.trim()}

${b.escrita.trim()}` : m.texto;
}

// Pedido enxuto do redator (D74, item 10): só o bloco "Escrita" (desde a v9, os 8 princípios). O que era do "Vale
// para os dois" foi para o bloco do que pode e não pode ser afirmado, ou saiu do redator.
export function metodoParaEscritaEnxuta(m: Metodo): string {
  const b = blocosDe(m);
  return b ? b.escrita.trim() : m.texto;
}

// A versão do método global feita para o pedido enxuto (D74): o bloco Escrita são os 8 princípios. Depois do teste
// às cegas (D75), o enxuto ficou guardado preso a ela, e o "atual" usa a última versão que não é ela (a v10 voltou
// ao bloco Escrita da v8, com a limpeza da D75).
export const VERSAO_METODO_ENXUTO = 9;

// O pedido "corrido" (D78) usa o mesmo método do "atual", na etapa da edição.
export async function metodoGlobalDoPedido(pedido: "atual" | "enxuto" | "corrido"): Promise<Metodo> {
  const ultimo = await metodoGlobal();
  const db = await getDb();
  const versao = pedido === "enxuto" ? eq(metodos.versao, VERSAO_METODO_ENXUTO) : ne(metodos.versao, VERSAO_METODO_ENXUTO);
  const [m] = await db
    .select()
    .from(metodos)
    .where(and(isNull(metodos.clienteId), versao))
    .orderBy(desc(metodos.versao))
    .limit(1);
  return m ?? ultimo;
}

export async function metodoAtual(clienteId: string | null): Promise<Metodo | null> {
  const db = await getDb();
  const [atual] = await db
    .select()
    .from(metodos)
    .where(clienteId ? eq(metodos.clienteId, clienteId) : isNull(metodos.clienteId))
    .orderBy(desc(metodos.versao))
    .limit(1);
  return atual ?? null;
}

// Garante que exista o método global (cria a versão 1 com o rascunho na primeira vez).
export async function metodoGlobal(): Promise<Metodo> {
  const atual = await metodoAtual(null);
  if (atual) return atual;
  return salvarMetodo(null, METODO_GLOBAL_INICIAL, "Rascunho inicial", METODO_GLOBAL_INICIAL_BLOCOS);
}

// Grava uma versão nova. No método global, os três blocos são obrigatórios: vêm prontos da tela ou são
// separados do texto inteiro pelos títulos (chat). Regras de cliente continuam um texto só.
export async function salvarMetodo(clienteId: string | null, texto: string, nota: string | null, blocos?: BlocosMetodo): Promise<Metodo> {
  let gravarTexto = texto;
  let gravarBlocos: BlocosMetodo | null = null;
  if (!clienteId) {
    gravarBlocos = blocos ?? separarBlocos(texto);
    if (!gravarBlocos) {
      throw new Error(`O método global tem três blocos. Mantenha os títulos "${ORDEM.map((k) => BLOCOS_METODO[k].titulo).join('", "')}", nesta ordem.`);
    }
    gravarBlocos = { comum: gravarBlocos.comum.trim(), conceito: gravarBlocos.conceito.trim(), escrita: gravarBlocos.escrita.trim() };
    if (ORDEM.some((k) => !gravarBlocos![k])) throw new Error("Nenhum dos três blocos do método pode ficar vazio.");
    gravarTexto = juntarBlocos(gravarBlocos);
  }
  const db = await getDb();
  const atual = await metodoAtual(clienteId);
  const [novo] = await db
    .insert(metodos)
    .values({ clienteId, versao: (atual?.versao ?? 0) + 1, texto: gravarTexto, blocos: gravarBlocos, nota })
    .returning();
  return novo;
}

export async function historicoMetodo(clienteId: string | null): Promise<Metodo[]> {
  const db = await getDb();
  return db
    .select()
    .from(metodos)
    .where(clienteId ? eq(metodos.clienteId, clienteId) : isNull(metodos.clienteId))
    .orderBy(desc(metodos.versao));
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/metodo.ts");
