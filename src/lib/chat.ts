import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, conversas, mensagensChat, type MensagemChat } from "@/db/schema";
import { produtoDoContexto } from "@/lib/conceito-chat";
import { ferramenta, ferramentasParaApi, resultadoComoTexto, validarEntrada, type Ferramenta } from "@/lib/chat-ferramentas";
import type { Confirmacao, EventoChat, MensagemTela, ParteTela } from "@/lib/chat-modelos";
import { encurtar, mensagemDeErro } from "@/lib/execucao-util";
import { registrarCarga, cargasDaChamada } from "@/lib/versao-codigo";
import { lerTexto, limparTexto } from "@/lib/material";
import { custoUsd } from "@/lib/precos";

// Chat (D33): conversa com o Claude que lê e opera o sistema por ferramentas (src/lib/chat-ferramentas.ts).
// Regras que não podem ser quebradas aqui:
// - O histórico só cresce. As mensagens voltam para a API exatamente como foram guardadas, com os blocos de
//   raciocínio: a API confere que nada antes deles mudou. Nada de editar, cortar ou resumir mensagem antiga.
// - O texto de sistema e a lista de ferramentas são fixos. Tudo que varia (data, cliente em foco) entra na
//   mensagem do Breno, que fica guardada. Se o código mudar o sistema ou as ferramentas, as conversas antigas
//   continuam: o pedido manda a API descartar o raciocínio antigo em vez de recusar (`drop_block`).
// - Ação paga só roda depois do "sim" do Breno na tela.

export const CHAT = {
  maxTokensSaida: 32_000,
  // Voltas de ferramenta numa mesma resposta. Não é teto de custo: só evita um laço sem fim.
  maxVoltas: 40,
  imagemMaximaBytes: 5 * 1024 * 1024,
  arquivoMaximoBytes: 10 * 1024 * 1024,
  caracteresMaximosPorArquivo: 300_000,
  anexosPorMensagem: 10,
};

const PASTA = path.join(process.cwd(), "data", "chat");
// Commit e conteúdo deste arquivo quando o servidor o carregou (D72): vai para cada execução
// que uma ferramenta do chat criar.
const CARGA = registrarCarga("src/lib/chat.ts");
const BETA_RACIOCINIO = "thinking-binding-controls-2026-08-01";
const MARCA_CONTEXTO = "[contexto do sistema]";
const IMAGENS: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

const SISTEMA_CHAT = `Você é o assistente de operação da AdBoltz, uma agência brasileira de criativos de anúncio feitos com IA. Você conversa com o Breno, dono da agência, dentro da plataforma dele, e tem ferramentas para ler e operar essa plataforma. Responda sempre em português do Brasil, direto, sem enrolação.

# A plataforma
Para cada cliente existem a página do cliente (dados, ficha do produto, regras e arquivos), o Painel (produto em foco, coleta, evidências, análise da pesquisa, personas, dores, desejos, objeções e reclamações) e a Copy (campanhas, lotes de conceitos e roteiros). Fora dos clientes ficam o método de escrita da agência, os formatos de anúncio com os roteiros de referência e o banco de avatares das personas.
- Persona: tem um nome, que é um resumo ("Viajante maduro que não fala inglês"), e um nome fictício só para mostrar ("Seu Antônio"). Ao listar personas, escreva "nome fictício · resumo"; nas ferramentas, nos conceitos e nos motivos, a persona é o resumo. Persona proposta (do "Sugerir personas") só entra nos conceitos depois de aprovada.
- Dores, desejos, objeções e reclamações ficam no Painel, editáveis; dor, desejo e objeção de força alta e média e a motivação das personas viram os motivos dos conceitos. Reclamação é contra o próprio cliente e não vira motivo.
- Produto em foco: escolhido no Painel; na criação de conceitos só entram as personas e os motivos que combinam com ele, e todos os conceitos o vendem.
- Evidência: trecho literal coletado, com link. A fala do público (fonte "publico": reviews, comentários, reclamações) é a que mais pesa; notícia e mercado são contexto.
- Análise: personas, dores, desejos, objeções, concorrentes, saturação e frases literais do público, cada item com códigos de evidência (E1, E2...).
- Conceito: o plano de um criativo antes do roteiro (persona, ângulo, gancho, promessa).
- Mídia: estático, carrossel ou vídeo. Se o vídeo é falado ou narrado, quem define é o formato de anúncio.
- Formato de anúncio: o jeito de executar da AdBoltz (Depoimento, Clone, Tela Verde...). Cada formato tem "como executar", um esqueleto (as partes do vídeo depois dos 3 ganchos) e roteiros de referência. Quem escolhe o formato de cada conceito é o Breno.
- Método: as regras de escrita da agência e as de cada cliente. Compliance do cliente é obrigatório.

# Como trabalhar
- Antes de afirmar algo sobre um cliente, leia com as ferramentas. Não responda de memória nem invente dado, número, fala ou nome. Se a informação não está no sistema, diga que não está.
- Cada mensagem do Breno pode trazer uma linha "${MARCA_CONTEXTO}" com a data e o cliente em foco. Use esse cliente quando ele não disser outro.
- Faça o que foi pedido e pare. Não crie, altere nem aprove nada que ele não pediu. Para mudar método, compliance, formato, conceito ou status, só com pedido claro. Apagar só quando ele pedir com essa palavra; a tela pede o ok dele, e item já usado em conceito tem a opção de arquivar.
- Ações pagas (as ferramentas marcadas PAGA) gastam dinheiro do Breno. Diga em uma frase o que vai rodar e por quê e chame a ferramenta: a tela mostra a estimativa e pede a confirmação dele antes de executar. Nunca chame uma ação paga que ele não pediu ou não aceitou. Se ele recusar, não insista. Algumas ações grátis que mudam dados importantes (confirmar item da ficha, por exemplo) também param e pedem o ok dele na tela, mostrando o que muda: chame só quando ele pedir na conversa.
- Execuções pagas rodam em segundo plano e só começam quando a sua resposta termina. Depois de iniciar uma, encerre a resposta; não fique consultando o andamento.
- Se uma ferramenta falhar, leia o erro, corrija a entrada se o erro for seu e, se não der, explique ao Breno o que travou.

# Quando o pedido for um roteiro ou outro texto de anúncio
1. Leia a base antes de escrever: a análise do cliente, o método (global e do cliente), o compliance (vem em ver_cliente) e o formato de anúncio pedido, com os roteiros de referência dele. Se ele não disse o formato, pergunte ou proponha um e diga por quê.
2. Escreva para o formato: quem fala, como fala e as partes seguem o "como executar" e o esqueleto. Vídeo tem 3 ganchos e depois as partes do esqueleto, com os rótulos dele.
3. Cada gancho começa com uma frase falada, com verbo, nunca com o rótulo do assunto seguido de dois-pontos.
4. Fato da oferta (preço, taxa, parcela, prazo, garantia, condição, resultado prometido, número sobre o produto) só dos itens confirmados da ficha do produto (ver_ficha); sem ficha, das evidências do cliente. Preço vai sempre com a condição dele, em qualquer parte, inclusive nos ganchos. Respeite o compliance. Pergunta ou objeção cuja resposta depende de um fato a confirmar (ou que não está nos fatos) sai do roteiro: não levante a dúvida para responder de lado, nem com uma resposta vaga. Fato da oferta que falta não entra no texto: avise no fim o que faltou. Quem fala e a cena são livres: porta-voz em primeira pessoa, situação vivida, reação, demonstração, inclusive um cliente encenado contando a experiência dele, com nome, empresa e tempo de uso. A ferramenta ou marca que a pessoa usa ou usava pode aparecer como parte da cena e da dor.
5. Escreva como gente fala. Comece pelo concreto que o conceito pede: a situação que a persona vive, uma demonstração, um número ou a fala do público; o detalhe que dói entra quando o conceito parte de uma dor. Use a voz do público (as frases literais da análise). Nada de ressalva de contrato dentro do texto, nada de apresentação ("meu nome é", "hoje vim falar"), nada de travessão. Use a forma de CTA do conceito; se ele não trouxer, a que nasce do que acabou de ser dito.
6. Roteiros de referência mostram ritmo, tamanho de frase e jeito de falar. Nunca copie fato, frase ou assunto deles.
7. Mostre o roteiro na conversa. O que você escreve aqui é rascunho: não passou pela checagem automática do sistema. Ao terminar, ofereça guardar: para cada roteiro, criar_conceito (grátis, com as conferências do lote) e depois guardar_roteiro (paga: roda a checagem pela ficha, e a tela mostra o custo antes). Só guarde se o Breno aceitar. Para um roteiro escrito pelo redator do sistema, existe o fluxo normal (iniciar_conceitos, iniciar_escrita, reescrever_roteiro), que é pago.

# Anexos
O Breno pode anexar arquivos. Texto de PDF, DOCX, TXT, MD e CSV chega dentro de <arquivo nome="...">; imagens e PDFs sem texto chegam como imagem ou documento. Se ele quiser manter um anexo no cliente, use salvar_material; se for um roteiro bom para servir de exemplo, salvar_referencia.

# Formato da resposta
Markdown simples: títulos curtos, listas, negrito. Roteiro em blocos com o rótulo em negrito entre colchetes (**[HOOK 1]**, **[CTA]**). Sem tabela larga.`;

type Bloco = { type: string; [chave: string]: unknown };
type Emitir = (e: EventoChat) => void;

// ---------- Leitura e gravação ----------

export async function mensagensDaConversa(conversaId: string): Promise<MensagemChat[]> {
  const db = await getDb();
  return db.select().from(mensagensChat).where(eq(mensagensChat.conversaId, conversaId)).orderBy(asc(mensagensChat.id));
}

const blocosDe = (m: MensagemChat) => m.conteudo as Bloco[];

async function gravarMensagem(conversaId: string, papel: "user" | "assistant", conteudo: Bloco[], extra: { modelo?: string; custoUsd?: number } = {}) {
  const db = await getDb();
  await db.insert(mensagensChat).values({ conversaId, papel, conteudo, modelo: extra.modelo ?? null, custoUsd: extra.custoUsd ?? 0 });
  await db.update(conversas).set({ atualizadoEm: new Date() }).where(eq(conversas.id, conversaId));
}

export async function excluirArquivosDaConversa(conversaId: string) {
  await rm(path.join(PASTA, conversaId), { recursive: true, force: true });
}

// ---------- Mensagem do Breno ----------

// Lê os anexos: texto vira bloco de texto; imagem e PDF sem texto ficam em data/chat e entram como "anexo".
async function blocosDosAnexos(conversaId: string, arquivos: File[]): Promise<Bloco[]> {
  const blocos: Bloco[] = [];
  for (const [i, arquivo] of arquivos.slice(0, CHAT.anexosPorMensagem).entries()) {
    const nome = arquivo.name.slice(0, 200);
    const ext = nome.toLowerCase().split(".").pop() ?? "";
    const dados = new Uint8Array(await arquivo.arrayBuffer());
    const guardar = async (midia: string) => {
      const pasta = path.join(PASTA, conversaId);
      await mkdir(pasta, { recursive: true });
      const salvo = `${Date.now()}-${i}.${ext}`;
      await writeFile(path.join(pasta, salvo), dados);
      blocos.push({ type: "anexo", nome, midia, arquivo: salvo });
    };
    if (ext in IMAGENS) {
      if (arquivo.size > CHAT.imagemMaximaBytes) throw new Error(`${nome}: imagem passa de 5 MB.`);
      await guardar(IMAGENS[ext]);
      continue;
    }
    if (arquivo.size > CHAT.arquivoMaximoBytes) throw new Error(`${nome}: arquivo passa de 10 MB.`);
    // lerTexto recusa o que não é PDF, DOCX, TXT, MD ou CSV.
    const texto = limparTexto((await lerTexto(nome, dados.slice())).texto);
    if (texto.length >= 50) {
      const cortado = texto.length > CHAT.caracteresMaximosPorArquivo;
      blocos.push({
        type: "text",
        text: `<arquivo nome="${nome.replace(/"/g, "'")}">\n${texto.slice(0, CHAT.caracteresMaximosPorArquivo)}\n</arquivo>${cortado ? `\n[O arquivo tinha ${texto.length} caracteres; só os primeiros ${CHAT.caracteresMaximosPorArquivo} foram lidos.]` : ""}`,
      });
    } else if (ext === "pdf") {
      // PDF escaneado: sem texto para extrair, vai inteiro para o Claude ler as páginas.
      await guardar("application/pdf");
    } else {
      throw new Error(`${nome}: não achei texto no arquivo.`);
    }
  }
  return blocos;
}

async function linhaDeContexto(clienteId: string | null): Promise<string> {
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  let foco = "nenhum";
  if (clienteId) {
    const db = await getDb();
    const [c] = await db.select({ nome: clientes.nome }).from(clientes).where(eq(clientes.id, clienteId));
    if (c) foco = `${c.nome} (id ${clienteId})`;
    // Produto em foco do cliente no Painel (D76, fatia 5): vai na mensagem, nunca no texto de sistema.
    const p = c ? await produtoDoContexto(clienteId, null) : null;
    if (p) foco += `. Produto em foco no Painel: ${p.nome} (id ${p.id})`;
  }
  return `${MARCA_CONTEXTO} Hoje é ${hoje}. Cliente em foco: ${foco}.`;
}

// ---------- Ferramentas pendentes e confirmação ----------

type Uso = { id: string; name: string; input: unknown };
// `estimativa`: custo da ação paga. `mudanca`: o que muda numa ação grátis que precisa do ok do Breno.
type Plano = { uso: Uso; f: Ferramenta | null; dados?: unknown; erro?: string; estimativa?: string; mudanca?: string };

// Chamadas de ferramenta da última resposta que ainda não receberam resultado.
function usosPendentes(mensagens: MensagemChat[]): Uso[] {
  const ultima = mensagens.at(-1);
  if (!ultima || ultima.papel !== "assistant") return [];
  return blocosDe(ultima).filter((b) => b.type === "tool_use") as unknown as Uso[];
}

// Confere cada chamada e calcula a estimativa das pagas. Erro de entrada ou de estimativa vira resultado de erro.
async function planejar(usos: Uso[]): Promise<Plano[]> {
  const planos: Plano[] = [];
  for (const uso of usos) {
    const f = ferramenta(uso.name);
    if (!f) {
      planos.push({ uso, f: null, erro: `Ferramenta desconhecida: ${uso.name}.` });
      continue;
    }
    const v = validarEntrada(f, uso.input);
    if (!v.ok) {
      planos.push({ uso, f, erro: v.erro });
      continue;
    }
    const plano: Plano = { uso, f, dados: v.dados };
    try {
      if (f.estimar) plano.estimativa = await f.estimar(v.dados);
      const mudanca = f.confirmar ? await f.confirmar(v.dados) : null;
      if (mudanca) plano.mudanca = mudanca;
    } catch (erro) {
      plano.erro = mensagemDeErro(erro);
    }
    planos.push(plano);
  }
  return planos;
}

function rotuloDe(p: { f: Ferramenta | null; dados?: unknown; uso: Uso }): string {
  try {
    return p.f ? p.f.rotulo(p.dados ?? p.uso.input ?? {}) : p.uso.name;
  } catch {
    return p.uso.name;
  }
}

const confirmacoes = (planos: Plano[]): Confirmacao[] =>
  planos
    .filter((p) => p.estimativa || p.mudanca)
    .map((p) => ({ id: p.uso.id, rotulo: rotuloDe(p), estimativa: (p.estimativa ?? p.mudanca) as string, pago: Boolean(p.estimativa) }));

// O que a tela precisa para mostrar o pedido de confirmação ao reabrir a conversa.
export async function confirmacaoPendente(mensagens: MensagemChat[]): Promise<Confirmacao[]> {
  return confirmacoes(await planejar(usosPendentes(mensagens)));
}

// Executa as chamadas e devolve os blocos de resultado. `pagas`: "rodar" (o Breno confirmou) ou o motivo da recusa.
async function executar(planos: Plano[], pagas: "rodar" | string, emitir: Emitir, negarTudo: string | null = null): Promise<Bloco[]> {
  const resultados: Bloco[] = [];
  for (const p of planos) {
    const erro = (texto: string) => {
      resultados.push({ type: "tool_result", tool_use_id: p.uso.id, is_error: true, content: texto });
      emitir({ t: "resultado", id: p.uso.id, ok: false, detalhe: encurtar(texto, 200) });
    };
    emitir({ t: "ferramenta", id: p.uso.id, rotulo: rotuloDe(p) });
    if (negarTudo) erro(negarTudo);
    else if (p.erro || !p.f) erro(p.erro ?? "Ferramenta desconhecida.");
    else if ((p.f.estimar || p.mudanca) && pagas !== "rodar") erro(pagas);
    else {
      try {
        resultados.push({ type: "tool_result", tool_use_id: p.uso.id, content: resultadoComoTexto(await cargasDaChamada.run([CARGA], () => p.f!.executar(p.dados))) });
        emitir({ t: "resultado", id: p.uso.id, ok: true });
      } catch (e) {
        erro(mensagemDeErro(e));
      }
    }
  }
  return resultados;
}

// ---------- Conversa com a API ----------

// Os blocos guardados no formato da API: só o anexo binário muda (o arquivo é lido do disco, sempre igual).
async function paraApi(conversaId: string, mensagens: MensagemChat[]): Promise<Anthropic.Beta.BetaMessageParam[]> {
  const saida: { role: "user" | "assistant"; content: Bloco[] }[] = [];
  for (const m of mensagens) {
    const content: Bloco[] = [];
    for (const b of blocosDe(m)) {
      if (b.type !== "anexo") {
        content.push(b);
        continue;
      }
      const data = (await readFile(path.join(PASTA, conversaId, String(b.arquivo)))).toString("base64");
      const source = { type: "base64", media_type: b.midia, data };
      content.push(b.midia === "application/pdf" ? { type: "document", source, title: b.nome } : { type: "image", source });
    }
    saida.push({ role: m.papel as "user" | "assistant", content });
  }
  return saida as unknown as Anthropic.Beta.BetaMessageParam[];
}

async function somarCusto(conversaId: string, modelo: string, uso: Anthropic.Beta.BetaUsage | undefined): Promise<number> {
  if (!uso) return 0;
  const consumo = {
    entrada: uso.input_tokens ?? 0,
    saida: uso.output_tokens ?? 0,
    cacheEscrita: uso.cache_creation_input_tokens ?? 0,
    cacheLeitura: uso.cache_read_input_tokens ?? 0,
    buscas: 0,
  };
  const custo = custoUsd(modelo, consumo);
  const db = await getDb();
  await db
    .update(conversas)
    .set({
      custoUsd: sql`${conversas.custoUsd} + ${custo}`,
      tokensEntrada: sql`${conversas.tokensEntrada} + ${consumo.entrada}`,
      tokensSaida: sql`${conversas.tokensSaida} + ${consumo.saida}`,
      tokensCacheEscrita: sql`${conversas.tokensCacheEscrita} + ${consumo.cacheEscrita}`,
      tokensCacheLeitura: sql`${conversas.tokensCacheLeitura} + ${consumo.cacheLeitura}`,
      atualizadoEm: new Date(),
    })
    .where(eq(conversas.id, conversaId));
  return custo;
}

async function custoTotal(conversaId: string): Promise<number> {
  const db = await getDb();
  const [c] = await db.select({ custoUsd: conversas.custoUsd }).from(conversas).where(eq(conversas.id, conversaId));
  return c?.custoUsd ?? 0;
}

// Só o texto de uma resposta que não pode ser guardada inteira (recusada, cortada ou interrompida).
const soTexto = (conteudo: Bloco[]) => conteudo.filter((b) => b.type === "text" && String(b.text ?? "").trim());

// Chama o Claude e roda as ferramentas até ele terminar a resposta ou pedir uma ação paga.
async function responder(conversaId: string, modelo: string, emitir: Emitir, sinal: AbortSignal): Promise<void> {
  const anthropic = new Anthropic();
  const tools = ferramentasParaApi();
  for (let volta = 0; volta < CHAT.maxVoltas; volta++) {
    const historico = await mensagensDaConversa(conversaId);
    const stream = anthropic.beta.messages.stream(
      {
        model: modelo,
        max_tokens: CHAT.maxTokensSaida,
        system: SISTEMA_CHAT,
        tools,
        messages: await paraApi(conversaId, historico),
        thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
        // Cache automático: o que já foi enviado nesta conversa é cobrado como leitura de cache nas voltas seguintes.
        cache_control: { type: "ephemeral" },
        betas: [BETA_RACIOCINIO],
      },
      { signal: sinal },
    );
    stream.on("text", (d) => emitir({ t: "texto", d }));

    let resposta: Anthropic.Beta.BetaMessage;
    try {
      resposta = await stream.finalMessage();
    } catch (erro) {
      // Parada pelo Breno: guarda o texto que já tinha saído e o custo do que foi gerado.
      const parcial = stream.currentMessage;
      if (sinal.aborted && parcial) {
        const custo = await somarCusto(conversaId, modelo, parcial.usage);
        const texto = soTexto(parcial.content as unknown as Bloco[]);
        if (texto.length) await gravarMensagem(conversaId, "assistant", texto, { modelo, custoUsd: custo });
      }
      throw erro;
    }

    const custo = await somarCusto(conversaId, modelo, resposta.usage);
    emitir({ t: "custo", total: await custoTotal(conversaId) });
    const conteudo = resposta.content as unknown as Bloco[];

    if (resposta.stop_reason === "refusal" || resposta.stop_reason === "max_tokens") {
      // Não roda ferramenta de uma resposta recusada ou cortada: a chamada pode ter vindo pela metade.
      const texto = soTexto(conteudo);
      if (texto.length) await gravarMensagem(conversaId, "assistant", texto, { modelo, custoUsd: custo });
      emitir({
        t: "aviso",
        m:
          resposta.stop_reason === "refusal"
            ? "O modelo recusou este pedido pelos filtros de segurança dele. Reformule ou tente outro modelo."
            : "A resposta bateu no limite de tamanho e foi cortada. Peça para continuar.",
      });
      return;
    }

    if (conteudo.length) await gravarMensagem(conversaId, "assistant", conteudo, { modelo, custoUsd: custo });
    const usos = conteudo.filter((b) => b.type === "tool_use") as unknown as Uso[];
    if (usos.length === 0) return;

    const planos = await planejar(usos);
    const aConfirmar = confirmacoes(planos);
    if (aConfirmar.length) {
      // Para aqui: a resposta fica guardada com as chamadas em aberto até o Breno decidir na tela.
      emitir({ t: "confirmar", itens: aConfirmar });
      return;
    }
    await gravarMensagem(conversaId, "user", await executar(planos, "rodar", emitir));
  }
  emitir({ t: "aviso", m: `Parei depois de ${CHAT.maxVoltas} voltas de ferramenta nesta resposta. Diga “continue” se quiser seguir.` });
}

// ---------- Entrada da rota ----------

// Uma resposta por vez em cada conversa (neste processo).
const global_ = globalThis as unknown as { __adboltzChat?: Set<string> };
const ativas = (global_.__adboltzChat ??= new Set<string>());

export type PedidoChat = {
  conversaId: string | null;
  modelo: string;
  clienteId: string | null;
  texto: string;
  arquivos: File[];
  // Resposta do Breno a um pedido de confirmação de ação paga.
  decisao: "confirmar" | "cancelar" | null;
};

export async function atenderChat(pedido: PedidoChat, emitir: Emitir, sinal: AbortSignal): Promise<void> {
  const db = await getDb();
  let conversaId = pedido.conversaId;
  try {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
    if (!pedido.decisao && !pedido.texto.trim() && pedido.arquivos.length === 0) throw new Error("Escreva uma mensagem ou anexe um arquivo.");
    if (conversaId) {
      const [existe] = await db.select({ id: conversas.id }).from(conversas).where(eq(conversas.id, conversaId));
      if (!existe) throw new Error("Conversa não encontrada.");
    } else {
      if (pedido.decisao) throw new Error("Conversa não encontrada.");
      const titulo = encurtar(pedido.texto || pedido.arquivos[0]?.name || "Nova conversa", 60);
      const [nova] = await db.insert(conversas).values({ titulo, modelo: pedido.modelo, clienteId: pedido.clienteId }).returning({ id: conversas.id });
      conversaId = nova.id;
    }
    emitir({ t: "conversa", id: conversaId });
    if (ativas.has(conversaId)) throw new Error("Esta conversa já está respondendo. Espere terminar ou pare a resposta.");
    ativas.add(conversaId);
  } catch (erro) {
    emitir({ t: "erro", m: mensagemDeErro(erro) });
    emitir({ t: "fim" });
    return;
  }

  try {
    await db.update(conversas).set({ modelo: pedido.modelo, clienteId: pedido.clienteId, atualizadoEm: new Date() }).where(eq(conversas.id, conversaId));
    const pendentes = await planejar(usosPendentes(await mensagensDaConversa(conversaId)));

    if (pedido.decisao) {
      if (pendentes.length === 0) throw new Error("Não há ação esperando confirmação.");
      const resultados = await executar(pendentes, pedido.decisao === "confirmar" ? "rodar" : "Ação recusada pelo Breno, que é quem conversa com você. Não tente de novo sem ele pedir.", emitir);
      await gravarMensagem(conversaId, "user", resultados);
    } else {
      const anexos = await blocosDosAnexos(conversaId, pedido.arquivos);
      // Chamadas em aberto (confirmação ignorada ou resposta interrompida) precisam de resultado antes da mensagem nova.
      const emAberto = await executar(pendentes, "", () => undefined, "Não executada: o Breno mandou outra mensagem antes de esta ação rodar.");
      const blocos: Bloco[] = [
        ...emAberto,
        { type: "text", text: await linhaDeContexto(pedido.clienteId) },
        ...anexos,
        ...(pedido.texto.trim() ? [{ type: "text", text: pedido.texto.trim() }] : []),
      ];
      await gravarMensagem(conversaId, "user", blocos);
    }
    await responder(conversaId, pedido.modelo, emitir, sinal);
  } catch (erro) {
    if (!sinal.aborted) emitir({ t: "erro", m: mensagemDeErro(erro) });
  } finally {
    ativas.delete(conversaId);
    emitir({ t: "fim" });
  }
}

// ---------- Para a tela ----------

export function paraTela(mensagens: MensagemChat[]): MensagemTela[] {
  // Resultado de cada chamada de ferramenta, pelo id dela.
  const resultados = new Map<string, { erro: boolean; texto: string }>();
  for (const m of mensagens) {
    if (m.papel !== "user") continue;
    for (const b of blocosDe(m)) {
      if (b.type === "tool_result") resultados.set(String(b.tool_use_id), { erro: Boolean(b.is_error), texto: typeof b.content === "string" ? b.content : "" });
    }
  }
  const saida: MensagemTela[] = [];
  for (const m of mensagens) {
    const partes: ParteTela[] = [];
    for (const b of blocosDe(m)) {
      if (b.type === "anexo") partes.push({ tipo: "anexo", nome: String(b.nome) });
      else if (b.type === "text") {
        const texto = String(b.text ?? "");
        const arquivo = texto.match(/^<arquivo nome="([^"]*)">/);
        if (texto.startsWith(MARCA_CONTEXTO)) continue;
        if (m.papel === "user" && arquivo) partes.push({ tipo: "anexo", nome: arquivo[1] });
        else if (texto.trim()) partes.push({ tipo: "texto", texto });
      } else if (b.type === "tool_use") {
        const uso = b as unknown as Uso;
        const r = resultados.get(uso.id);
        partes.push({
          tipo: "ferramenta",
          id: uso.id,
          rotulo: rotuloDe({ f: ferramenta(uso.name), uso }),
          estado: r ? (r.erro ? "erro" : "ok") : "pendente",
          detalhe: r?.erro ? encurtar(r.texto, 200) : undefined,
        });
      }
    }
    // Mensagem só com resultados de ferramenta não aparece: o resultado já está no selo da chamada.
    if (partes.length) saida.push({ id: m.id, papel: m.papel as "user" | "assistant", partes, modelo: m.modelo, custoUsd: m.custoUsd });
  }
  return saida;
}
