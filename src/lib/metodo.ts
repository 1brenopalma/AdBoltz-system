import "server-only";
import { desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { metodos, type Metodo } from "@/db/schema";

// Método global usado quando ainda não há versão salva (versão 3; regra de fatos dividida pela D58). Vale para qualquer cliente: sem exemplos
// de nicho (D24). Junta: regra global do Breno (produto no primeiro segundo do gancho), as escolhas feitas
// nesta plataforma (formato de entrega, conceito aprovado antes, fato só do cliente) e
// princípios de copy (clareza, especificidade, língua do público, uma ideia por bloco).
// Compliance não fica aqui: cada cliente tem o seu campo (clientes.compliance).
export const METODO_GLOBAL_INICIAL = `# Método de escrita da AdBoltz

## O que é um bom criativo aqui
- Nasce de uma dor, desejo ou objeção real da pesquisa, dita com as palavras do público.
- É específico: número, prazo, situação, nome do problema. Nada de "qualidade", "solução completa", "inovador".
- Uma ideia por criativo. Se precisa explicar duas coisas, são dois criativos.
- Clareza antes de criatividade. Escreva para alguém distraído entender de primeira: sem jargão, sem metáfora sofisticada. Se a frase pode ser lida de dois jeitos, reescreva.
- O anúncio só faz duas coisas: gerar interesse e levar a pessoa ao próximo passo. Quebrar objeções e explicar o produto a fundo é trabalho da página ou do vídeo de vendas.
- Tem que parecer conteúdo da rede social, não propaganda. Por isso, quando o formato tem alguém falando, essa pessoa fala da própria experiência ou do próprio trabalho, em primeira pessoa, como num vídeo comum do feed.

## Gancho (os 3 primeiros segundos)
- A primeira palavra ou o primeiro segundo já diz do que se trata: o produto ou a categoria aparece no começo da frase, não no meio nem no fim. Teste: lido em voz alta, em 1 segundo o ouvinte já sabe o assunto? Se não, refaça. Motivo: a Meta entrega para públicos amplos; sem o assunto no primeiro segundo, o público certo não para e o errado não se filtra.
- Aberturas de conversa de rede social funcionam (aviso de utilidade pública, "ninguém vai gostar de ouvir isso", segredo de bastidor), desde que o produto ou a categoria venha colado no começo.
- Frase falada e completa, como alguém fala. Mire em até 12 palavras (uns 4 segundos falados); 20 é o teto.
- Cada roteiro de vídeo traz 3 ganchos (H1, H2, H3) para o mesmo corpo, cada um com um mecanismo diferente, para o teste dizer qual mecanismo prende. Mecanismos: a frase literal do público, um número ou resultado concreto, uma demonstração ou cena que se vê na tela, o problema afirmado sem rodeio, a pergunta como o público pergunta, o filtro com promessa ("se você tem X e Y, precisa ver isso"), a objeção dita com descrença ("duvido que dá pra..."), o contrário do que a pessoa espera ouvir.
- Comece pelo assunto, já dentro da conversa.
- Proponha um gancho visual na direção de cena: um cenário, objeto ou ação que prenda o olho no primeiro segundo, além da fala. Nada de parede branca.

## Promessa
- Uma frase com o ganho concreto da pessoa, logo depois do gancho, quando o formato pedir.
- Tangível: número, prazo ou situação que a pessoa quase sente na mão. "Mudar de vida" não serve.
- Crível: fica entre a realidade crua (ninguém se interessa) e a mágica (ninguém acredita).
- Número, prazo e condição da promessa: só o que as evidências do cliente sustentam.

## Corpo
- Começa por uma cena: um momento concreto que a persona vive, com o detalhe que dói. Depois explica uma coisa só, em linguagem simples.
- Prova da oferta (número, resultado, valor com centavos) só quando o cliente tiver. Sem ela, descreva o mecanismo ou mostre uma cena.
- Uma objeção por roteiro, respondida em uma frase, a não ser que o formato peça mais (a caixinha de perguntas, por exemplo). O resto fica para a página.
- Cada frase tem que fazer a pessoa querer ouvir a seguinte. Corte explicação, ressalva e repetição; cena, detalhe concreto e a fala do público ficam.
- Varie o tamanho das frases como alguém fala: frases curtas de impacto (um veredito, uma reação, de 2 a 4 palavras) entre frases mais longas. Frases todas do mesmo tamanho soam como texto de IA.
- Tamanho pela duração, a cerca de 3 palavras por segundo falado: 30 s são umas 95 palavras, 45 s umas 140 e 60 s umas 190, contando ganchos e CTA.

## CTA
- Continua o que acabou de ser dito e diz o próximo passo concreto: o que a pessoa encontra depois do clique e o que faz lá.
- Varie a forma de um roteiro para o outro: convite direto, pergunta, desafio, continuação da história, a fala do porta-voz. Filtro de público e nome do botão entram só quando ajudam.

## Partes do vídeo
- As partes de cada vídeo (depois dos 3 ganchos) vêm do formato de anúncio escolhido no conceito. Siga as partes e os rótulos dele, na ordem.

## Variedade entre os criativos de um lote
- Varie a mensagem, não só o formato: público e nível de consciência, ângulo, mecanismo de gancho, promessa e tipo de conceito (história, demonstração, depoimento encenado, pergunta, comparação).
- Fuja do que a pesquisa marcou como saturação (o que todos os concorrentes já dizem).

## Fatos da oferta e encenação
- Fato da oferta (preço, taxa, parcela, prazo, garantia, condição, resultado prometido, qualquer número sobre o produto) sai dos fatos e evidências do cliente. Se não está lá, não use; se faltar, diga nas dúvidas. Motivo: oferta inventada é propaganda enganosa e o risco cai sobre o cliente.
- Quem fala e a cena são livres e não precisam de evidência: porta-voz em primeira pessoa (dono, especialista, funcionário, cliente, pessoa comum), situação vivida, veredito, reação e demonstração. Pode encenar um cliente contando a própria experiência. O personagem só não afirma fato da oferta que as evidências não sustentam.
- Reclamações públicas contra o próprio cliente não viram dor do anúncio; no máximo viram objeção respondida com fato.

## Compliance
- Siga as regras de compliance do cliente, quando houver. Elas valem acima das outras regras deste método.

## Cara de IA (evitar)
- Travessão (o traço longo). Use vírgula, dois pontos, parênteses ou reescreva.
- Tom de locutor, frase de efeito solta, trio forçado ("rápido, fácil e barato"), "descubra", "revolucionário", "no mundo de hoje".
- Contraste montado ("não é X, é Y", "o problema pode não ser X, e sim Y"): no máximo um por roteiro e nunca no gancho.
- Exclamação.

## Formato de entrega do vídeo
No topo, só o que vai ao ar, nesta ordem, cada rótulo em negrito entre colchetes com uma linha em branco depois:
**[HOOK 1]**, **[HOOK 2]**, **[HOOK 3]** e depois as partes do formato, com os rótulos dele.
Nos hooks, uma frase por linha. Nas outras partes, uma frase por parágrafo.
Depois de uma linha ---: direção de cena por fala (cena, texto na tela, som, com o gancho visual), legenda do anúncio (título e texto principal), mecânica de cada gancho, contagem de palavras, fatos usados com os códigos das evidências e dúvidas.

## Estático e carrossel
- Estático: título da imagem (até 8 palavras, com o produto ou a categoria no começo), texto de apoio curto na imagem, legenda do anúncio (título e texto principal) e descrição da imagem.
- Carrossel: de 3 a 6 cartões, cada um com uma ideia; o primeiro funciona como gancho.
`;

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
  return salvarMetodo(null, METODO_GLOBAL_INICIAL, "Rascunho inicial");
}

export async function salvarMetodo(clienteId: string | null, texto: string, nota: string | null): Promise<Metodo> {
  const db = await getDb();
  const atual = await metodoAtual(clienteId);
  const [novo] = await db
    .insert(metodos)
    .values({ clienteId, versao: (atual?.versao ?? 0) + 1, texto, nota })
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
