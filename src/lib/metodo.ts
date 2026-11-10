import "server-only";
import { desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { metodos, type Metodo } from "@/db/schema";

// Primeira versão do método global. Rascunho para o Breno corrigir na tela "Método".
// Junta: regra global do Breno (produto no primeiro segundo do gancho), as escolhas feitas
// nesta plataforma (formato de entrega, direção aprovada antes, fato só do cliente) e
// princípios de copy (clareza, especificidade, língua do público, uma ideia por bloco).
export const METODO_GLOBAL_INICIAL = `# Método de escrita da AdBoltz (rascunho, corrija à vontade)

## O que é um bom criativo aqui
- Nasce de uma dor, desejo ou objeção real da pesquisa, dita com as palavras do público.
- É específico: número, prazo, situação, nome do problema. Nada de "qualidade", "solução completa", "inovador".
- Uma ideia por criativo. Se precisa explicar duas coisas, são dois criativos.
- Clareza antes de criatividade. Se a frase pode ser lida de dois jeitos, reescreva.
- Promessa clara e oferta explícita valem mais que frase bonita.

## Gancho (os 3 primeiros segundos)
- A primeira palavra ou o primeiro segundo já diz do que se trata: o produto ou a categoria aparece no começo da frase, não no meio nem no fim. Teste: lido em voz alta, em 1 segundo o ouvinte já sabe o assunto? Se não, refaça.
- Frase falada e completa, como alguém fala, com no máximo 20 palavras.
- Tipos que funcionam: filtro mais promessa ("se você tem X e Y, precisa ver isso"), pergunta como o público pergunta, número concreto com tempo curto, a frase literal de uma reclamação do público.
- Cada roteiro de vídeo traz 3 ganchos diferentes (H1, H2, H3) para o mesmo corpo. Diferentes de verdade: tipo de gancho diferente, não a mesma frase reescrita.

## Corpo
- Explica uma coisa concreta em linguagem simples, com o detalhe que dói.
- Prova específica quando o cliente tiver (número, nome, cidade, valor com centavos). Sem prova, sem inventar: descreva o mecanismo.
- Responda a objeção mais forte daquele público antes do CTA.
- Frases curtas o bastante para a locução, mas sem picotar tudo em frases de quatro palavras.

## CTA
- Diz para quem é (filtro), o que a pessoa ganha ao clicar e qual botão apertar.

## Variedade entre os criativos de um lote
- Varie a mensagem, não só o formato: público e nível de consciência, ângulo, tipo de gancho e promessa diferentes.
- Fuja do que a pesquisa marcou como saturação (o que todos os concorrentes já dizem).

## Fatos e compliance
- Todo número, preço, prazo, garantia, prova ou promessa sai dos fatos e evidências do cliente. Se não está lá, não use; se faltar, diga nas dúvidas.
- Nunca pergunte nem afirme nada sobre a situação pessoal de quem assiste: finanças, saúde, dívidas, aparência e afins (política de atributos pessoais da Meta).
- Reclamações públicas contra o próprio cliente não viram dor do anúncio; no máximo viram objeção respondida com fato.

## Cara de IA (evitar)
- Travessão (o traço longo). Use vírgula, dois pontos, parênteses ou reescreva.
- Tom de locutor, frase de efeito solta, trio forçado ("rápido, fácil e barato"), "descubra", "revolucionário", "no mundo de hoje".
- Exclamação.

## Formato de entrega do vídeo
No topo, só o que vai ao ar, nesta ordem, cada rótulo em negrito entre colchetes com uma linha em branco depois:
**[HOOK 1]**, **[HOOK 2]**, **[HOOK 3]**, **[DESENVOLVIMENTO]**, **[CTA]**.
Nos hooks, uma frase por linha. No desenvolvimento e no CTA, uma frase por parágrafo.
Depois de uma linha ---: direção de cena por fala (cena, texto na tela, som), legenda do anúncio (título e texto principal), mecânica de cada gancho, contagem de palavras, fatos usados com os códigos das evidências e dúvidas.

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
