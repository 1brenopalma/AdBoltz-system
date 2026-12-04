import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { and, asc, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { proximoNumeroDeLote } from "@/lib/codigo-anuncio-banco";
import { listarEstruturas } from "@/lib/estrutura";
import {
  analises,
  campanhas,
  clientes,
  conceitos,
  eventosExecucao,
  evidencias,
  execucoes,
  itensAnalise,
  lotes,
  materiais,
  personas,
  roteiros,
} from "@/db/schema";
import {
  coletarYoutubeAcao,
  iniciarAnalise,
  iniciarColetaMeta,
  iniciarColetaPublico,
  iniciarColetaWeb,
  iniciarDescobertaMeta,
  iniciarExtracaoMaterial,
  pararExecucao,
} from "@/app/actions";
import {
  aceitarSugestoesDeFormato,
  aprovarConceitos,
  avaliarRoteiro,
  definirEstruturaAtiva,
  definirFormatoAnuncioAtivo,
  definirReferenciaAtiva,
  definirStatusConceito,
  estimarConceitos,
  estimarEscritaAcao,
  iniciarConceitos,
  iniciarEscrita,
  limparAprendizadoDeFormato,
  reescreverRoteiro,
  salvarEstrutura,
  salvarCampanha,
  salvarFormatoAnuncio,
  salvarReferencia,
} from "@/app/acoes-criativos";
import { ANALISE, carregarEvidenciasParaAnalise, custoMaximoAnalise, tokensEstimados, type AnaliseGuardada } from "@/lib/analise";
import { analiseComPersonasDoCliente } from "@/lib/personas";
import { COLETA_META, DESCOBERTA_META } from "@/lib/coleta-meta";
import {
  caracteresMaximosColetaPublico,
  caracteresMaximosYoutube,
  custoMaximoColetaPublico,
  FONTES_PUBLICO,
  validarPedidoPublico,
  type FontePublico,
} from "@/lib/coleta-publico";
import { COLETA_WEB } from "@/lib/coleta-web";
import { DURACOES, MIDIAS, NIVEIS_CONSCIENCIA, produtoDoFoco, type Midia } from "@/lib/conceitos";
import { conferirCamposDoConceito, motivosParaOChat, produtoDoContexto } from "@/lib/conceito-chat";

// Produto em foco de um lote pedido pelo chat (D76, fatia 5): "todos" = nenhum; sem valor, o do cliente no Painel.
async function produtoDoPedidoDoChat(clienteId: string, produtoId: string | undefined): Promise<{ id: string; nome: string } | null> {
  const v = produtoId?.trim() ?? "";
  if (v.toLowerCase() === "todos") return null;
  if (!v) return produtoDoContexto(clienteId, null);
  if (!/^[0-9a-f-]{36}$/i.test(v)) throw new Error("produtoId: use o id de um produto ativo (ver_ficha) ou \"todos\".");
  return produtoDoFoco(clienteId, v);
}
import { TIPOS_MOTIVO } from "@/lib/motivos";
import { usd } from "@/lib/execucao-util";
import { listarFormatosAnuncio, partesDoFormato, serveParaMidia } from "@/lib/formato-anuncio";
import { custoMaximoExtracao, limparTexto, MATERIAL } from "@/lib/material";
import { metodoAtual, metodoGlobal, salvarMetodo } from "@/lib/metodo";
import { listarReferencias } from "@/lib/referencia";
import { estimarChecagem, estimarEscrita, guardarRoteiroDoChat, SaidaRoteiro } from "@/lib/roteiro";
import { personasAtuais } from "@/lib/personas";
import { criarPersonaDoChat, editarPersonaDoChat, personasParaOChat, previaDaForca } from "@/lib/persona-chat";
import { arquivarPersona, definirPersonaAtiva, iniciarRefazerPersonas, reativarPersona, substituirPersonas } from "@/app/acoes-personas";
import { salvarFontesColeta, iniciarPreparoFontes } from "@/app/acoes-coleta";
import { sincronizarObsidianAcao } from "@/app/acoes-obsidian";
import { salvarSigla } from "@/app/actions";
import { PREPARO_FONTES } from "@/lib/preparo-fontes";
import { siglaTravada } from "@/lib/codigo-anuncio-banco";
import { escolhasDeFormato } from "@/lib/aprendizado-formato";
import { compararLotes, exportarRoteiros, formatosSemReferencia, nomesDeAnuncio } from "@/lib/lotes-chat";
import { custoMaximoRefazer, montarEntradaRefazer } from "@/lib/refazer-personas";
import { fichaDoCliente } from "@/lib/ficha";
import { confirmavelEmBloco, hojeLocal, motivoDeFora, podePrometer, TIPOS_ITEM, type TipoItem } from "@/lib/ficha-tipos";
import { confirmarItensDoSiteDeHoje, definirProdutoAtivo, iniciarRascunhoFicha, prepararRascunhoFicha, salvarItem, salvarProduto } from "@/app/acoes-ficha";
import { maximoDoRascunhoSemLer } from "@/lib/rascunho-ficha";
import { estimarRefazerFicha, iniciarRefazerFicha } from "@/app/acoes-curadoria";
import { estimarRascunho, RASCUNHO_FICHA } from "@/lib/rascunho-custo";
import {
  aprovarPersona,
  arquivarItemAnalise,
  definirProdutoFoco,
  descartarPersona,
  desligarItemDaPersona,
  excluirItemAnalise,
  iniciarSugerirPersonas,
  ligarItemAPersona,
  procurarEvidencias,
  reativarItemAnalise,
} from "@/app/acoes-painel";
import { ligacoesDoCliente } from "@/lib/itens-personas";
import { conceitosDoItem, inserirItem, itensArquivados, itensAtuais } from "@/lib/itens-analise";
import { alvosDoPedido, custoMaximoLigacao, entradaDaLigacao, gravarLigacaoItem, LIGACAO } from "@/lib/ligar-evidencias";
import { estimarSugerir, SUGERIR } from "@/lib/sugerir-personas";
import { definirNomeFicticio } from "@/lib/avatares";

// Ferramentas do chat (D33): o que o Claude consegue ler e fazer no sistema durante uma conversa.
// Cada uma reaproveita as mesmas leituras e ações das telas. As que gastam dinheiro têm `estimar`:
// o chat para e só as executa depois que o Breno confirma na tela (src/lib/chat.ts).
// A ordem da lista e os textos fazem parte do pedido à API: mudar aqui invalida o cache das conversas abertas.

type Definicao<T> = {
  nome: string;
  descricao: string;
  entrada: z.ZodType<T>;
  // Texto curto mostrado na conversa enquanto a ferramenta roda.
  rotulo: (e: T) => string;
  // Presente = ação paga. Devolve a estimativa mostrada ao Breno antes de confirmar.
  estimar?: (e: T) => Promise<string>;
  // Ação grátis que só roda com o ok do Breno na tela: devolve o que muda (ou null quando, com esta entrada, não
  // precisa de ok). O laço para e a tela pede a confirmação, como numa ação paga.
  confirmar?: (e: T) => Promise<string | null>;
  executar: (e: T) => Promise<unknown>;
};

export type Ferramenta = Definicao<unknown>;

function definir<T>(d: Definicao<T>): Ferramenta {
  return d as unknown as Ferramenta;
}

const id = (oQue: string) => z.string().regex(/^[0-9a-fA-F-]{36}$/, "id inválido").describe(`Id (uuid) ${oQue}`);
const LIMITE_RESULTADO = 60_000;

async function nomeDoCliente(clienteId: string): Promise<string> {
  const db = await getDb();
  const [c] = await db.select({ nome: clientes.nome }).from(clientes).where(eq(clientes.id, clienteId));
  if (!c) throw new Error("Cliente não encontrado. Use listar_clientes para ver os ids.");
  return c.nome;
}

async function clienteDoLote(loteId: string) {
  const db = await getDb();
  const [l] = await db.select().from(lotes).where(eq(lotes.id, loteId));
  if (!l) throw new Error("Lote não encontrado.");
  return l;
}

async function conceitoComLote(conceitoId: string) {
  const db = await getDb();
  const [d] = await db.select().from(conceitos).where(eq(conceitos.id, conceitoId));
  if (!d) throw new Error("Conceito não encontrado.");
  return { d, lote: await clienteDoLote(d.loteId) };
}

// Depois de iniciar uma execução paga: acha o id dela para o Claude poder consultar depois.
async function execucaoIniciada(clienteId: string, tipos: string[]) {
  const db = await getDb();
  const [e] = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), inArray(execucoes.tipo, tipos)))
    .orderBy(desc(execucoes.iniciadoEm))
    .limit(1);
  return {
    iniciada: true,
    execucaoId: e?.id ?? null,
    aviso:
      "A execução roda em segundo plano e só começa quando esta resposta terminar. Não consulte o andamento agora: encerre a resposta dizendo ao Breno que ela foi iniciada e que ele pode acompanhar na tela do cliente ou pedir o resultado aqui depois.",
  };
}

async function personaDoCliente(personaId: string) {
  const db = await getDb();
  const [p] = await db.select({ clienteId: personas.clienteId }).from(personas).where(eq(personas.id, personaId));
  if (!p) throw new Error("Persona não encontrada. Use ver_personas.");
  return p;
}

const NOME_ITEM: Record<string, string> = { dor: "a dor", desejo: "o desejo", objecao: "a objeção", reclamacao: "a reclamação" };

async function itemDoPainel(itemId: string) {
  const db = await getDb();
  const [i] = await db.select().from(itensAnalise).where(eq(itensAnalise.id, itemId));
  if (!i) throw new Error("Item não encontrado. Use ver_itens_analise.");
  return i;
}

async function propostaDoChat(personaId: string) {
  const db = await getDb();
  const [p] = await db.select().from(personas).where(eq(personas.id, personaId));
  if (!p) throw new Error("Persona não encontrada. Use ver_personas.");
  if (!p.proposta) throw new Error("Esta persona não é uma proposta: use as ferramentas de persona.");
  return p;
}

// "Nome · resumo" quando a persona tem nome fictício (D76).
const rotuloPersona = (p: { nome: string; nomeFicticio: string | null }) => (p.nomeFicticio ? `${p.nomeFicticio} · ${p.nome}` : p.nome);

async function itemDaFicha(clienteId: string, itemId: string) {
  const item = (await fichaDoCliente(clienteId)).itens.find((i) => i.id === itemId);
  if (!item) throw new Error("Item da ficha não encontrado neste cliente. Use ver_ficha para ver os ids.");
  return item;
}

// Itens que podem ser confirmados em bloco agora (todos, ou só os ids pedidos), com o trecho para o lado a lado.
async function confirmaveisHoje(clienteId: string, ids?: string[]) {
  const hoje = hojeLocal();
  return (await fichaDoCliente(clienteId)).itens.filter((i) => (!ids?.length || ids.includes(i.id)) && confirmavelEmBloco(i, hoje));
}

// Campos do conceito enxuto (D80; antes D64, D69, D71 item 5), com as mesmas conferências do lote
// (src/lib/conceito-chat.ts). Gancho, mecanismo, fala que abre, quem fala, CTA e estrutura saíram: são de quem escreve.
const CamposDoConceito = {
  formatoSugeridoId: id("do formato sugerido").optional(),
  personaId: id("da persona (ver_personas)").optional(),
  duracao: z.enum(DURACOES).optional().describe("Só para vídeo"),
  situacao: z.string().optional().describe("A cena: a situação concreta que a persona vive, em uma frase"),
  provaAMostrar: z.string().optional().describe("O que se vê ou se prova no anúncio: uma cena e no máximo um fato, nunca lista de itens"),
  motivo: z.string().optional().describe("Código do motivo da lista de ver_motivos (M1...), ligado à persona do conceito"),
  produtoId: z.string().optional().describe("Id do produto ativo da ficha (ver_ficha); vazio tira"),
  ligacao: z.string().optional().describe("Por que esse produto atende esse motivo, em uma frase, só com o que a ficha confirma"),
  ligacaoItens: z.array(z.string()).optional().describe("Ids dos itens confirmados da ficha que provam a ligação (do produto do conceito ou de todos)"),
  rotuloPersona: z.string().optional().describe("A persona em até 3 palavras, para o nome do anúncio"),
  rotuloMotivo: z.string().optional().describe("O motivo em até 3 palavras, para o nome do anúncio"),
  exploracao: z.boolean().optional().describe("Conceito de exploração (motivo de força média ainda sem conceito, ou persona média ou hipótese)"),
};

export const FERRAMENTAS: Ferramenta[] = [
  // ---------- Leitura ----------
  definir({
    nome: "listar_clientes",
    descricao: "Lista todos os clientes cadastrados, com id, nome, site e o que vendem.",
    entrada: z.object({}),
    rotulo: () => "Listando os clientes",
    executar: async () => {
      const db = await getDb();
      return db
        .select({ id: clientes.id, nome: clientes.nome, site: clientes.site, descricao: clientes.descricao })
        .from(clientes)
        .orderBy(asc(clientes.nome));
    },
  }),
  definir({
    nome: "ver_cliente",
    descricao:
      "Visão geral de um cliente: dados, compliance, quantas evidências por fonte, materiais, campanhas, lotes de criativos, execuções rodando e as 8 últimas execuções. Use antes de qualquer trabalho com o cliente.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Abrindo o cliente",
    executar: async ({ clienteId }) => {
      const db = await getDb();
      const [cliente] = await db.select().from(clientes).where(eq(clientes.id, clienteId));
      if (!cliente) throw new Error("Cliente não encontrado. Use listar_clientes para ver os ids.");
      const porFonte = await db
        .select({ fonte: evidencias.fonte, quantidade: count() })
        .from(evidencias)
        .where(eq(evidencias.clienteId, clienteId))
        .groupBy(evidencias.fonte);
      const mats = await db.select().from(materiais).where(eq(materiais.clienteId, clienteId)).orderBy(desc(materiais.criadoEm));
      const camps = await db.select().from(campanhas).where(eq(campanhas.clienteId, clienteId));
      const lts = await db.select().from(lotes).where(eq(lotes.clienteId, clienteId)).orderBy(desc(lotes.criadoEm));
      const todos = lts.length
        ? await db
            .select({ loteId: conceitos.loteId, status: conceitos.status })
            .from(conceitos)
            .where(inArray(conceitos.loteId, lts.map((l) => l.id)))
        : [];
      const [ultimaAnalise] = await db
        .select({ id: analises.id, criadoEm: analises.criadoEm })
        .from(analises)
        .where(eq(analises.clienteId, clienteId))
        .orderBy(desc(analises.criadoEm))
        .limit(1);
      const execs = await db
        .select()
        .from(execucoes)
        .where(eq(execucoes.clienteId, clienteId))
        .orderBy(desc(execucoes.iniciadoEm))
        .limit(8);
      const { foto: _f, metaConta: _m, ...dados } = cliente;
      void _f;
      void _m;
      return {
        cliente: dados,
        evidenciasPorFonte: porFonte,
        ultimaAnalise: ultimaAnalise ?? null,
        materiais: mats.map((m) => ({
          id: m.id,
          nome: m.nome,
          descricao: m.descricao,
          natureza: m.natureza,
          campanhaId: m.campanhaId,
          caracteres: m.texto.length,
          evidenciasExtraidasEm: m.extraidoEm,
        })),
        campanhas: camps.map((c) => ({ id: c.id, nome: c.nome, inicio: c.inicio, fim: c.fim, oferta: c.oferta, regras: c.regras })),
        lotes: lts.map((l) => {
          const doLote = todos.filter((p) => p.loteId === l.id);
          return {
            id: l.id,
            criadoEm: l.criadoEm,
            campanhaId: l.campanhaId,
            conceitos: doLote.length,
            aprovados: doLote.filter((p) => p.status === "aprovado").length,
            propostos: doLote.filter((p) => p.status === "proposto").length,
          };
        }),
        ultimasExecucoes: execs.map((e) => ({
          id: e.id,
          tipo: e.tipo,
          status: e.status,
          custoUsd: e.custoUsd,
          iniciadoEm: e.iniciadoEm,
          resumo: e.resumo,
          erro: e.erro,
        })),
      };
    },
  }),
  definir({
    nome: "ver_analise",
    descricao:
      "A análise mais recente da pesquisa do cliente: personas (só as ativas, na versão editada pelo Breno), dores, desejos, objeções, concorrentes, saturação, frases literais do público e lacunas. Cada item cita códigos de evidência (E1, E2...). É a base para qualquer conceito ou roteiro.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Lendo a análise da pesquisa",
    executar: async ({ clienteId }) => {
      const db = await getDb();
      const [a] = await db.select().from(analises).where(eq(analises.clienteId, clienteId)).orderBy(desc(analises.criadoEm)).limit(1);
      if (!a) return { analise: null, aviso: "Este cliente ainda não tem análise. É preciso coletar evidências e rodar a análise." };
      // Personas: as ativas da tabela, na versão editada pelo Breno (D68), não as que a análise trouxe.
      const { codigos, ...conteudo } = await analiseComPersonasDoCliente(clienteId, a.conteudo as AnaliseGuardada);
      return { analiseId: a.id, feitaEm: a.criadoEm, codigosDisponiveis: Object.keys(codigos).length, analise: conteudo };
    },
  }),
  definir({
    nome: "buscar_evidencias",
    descricao:
      "Busca trechos literais coletados do cliente (com link). Fontes: site_cliente, concorrente, noticia, mercado, publico (fala do público, a que mais pesa), anuncio_meta, material. Use para achar fatos, números, falas e anúncios de concorrentes.",
    entrada: z.object({
      clienteId: id("do cliente"),
      fonte: z.enum(["site_cliente", "concorrente", "noticia", "mercado", "publico", "anuncio_meta", "material"]).optional(),
      termo: z.string().optional().describe("Palavra ou expressão que deve aparecer no trecho ou no título"),
      limite: z.number().int().min(1).max(60).optional().describe("Padrão 25"),
    }),
    rotulo: (e) => `Buscando evidências${e.termo ? ` com “${e.termo}”` : ""}${e.fonte ? ` (${e.fonte})` : ""}`,
    executar: async ({ clienteId, fonte, termo, limite }) => {
      const db = await getDb();
      const filtros = [eq(evidencias.clienteId, clienteId)];
      if (fonte) filtros.push(eq(evidencias.fonte, fonte));
      if (termo?.trim()) {
        const alvo = `%${termo.trim()}%`;
        const porTexto = or(ilike(evidencias.trecho, alvo), ilike(evidencias.titulo, alvo), ilike(evidencias.observacao, alvo));
        if (porTexto) filtros.push(porTexto);
      }
      const lista = await db
        .select()
        .from(evidencias)
        .where(and(...filtros))
        .orderBy(desc(evidencias.coletadoEm))
        .limit(limite ?? 25);
      return lista.map((e) => ({
        id: e.id,
        fonte: e.fonte,
        url: e.url,
        titulo: e.titulo,
        trecho: e.trecho.slice(0, 1200),
        verificado: e.verificado,
        nota: e.observacao,
      }));
    },
  }),
  definir({
    nome: "ler_material",
    descricao: "Lê o texto de um material do cliente (call, briefing, falas do público). Texto longo vem em pedaços de 30 mil caracteres.",
    entrada: z.object({ materialId: id("do material"), inicio: z.number().int().min(0).optional().describe("Posição inicial, padrão 0") }),
    rotulo: () => "Lendo um material",
    executar: async ({ materialId, inicio }) => {
      const db = await getDb();
      const [m] = await db.select().from(materiais).where(eq(materiais.id, materialId));
      if (!m) throw new Error("Material não encontrado.");
      const de = inicio ?? 0;
      return { nome: m.nome, descricao: m.descricao, natureza: m.natureza, total: m.texto.length, inicio: de, texto: m.texto.slice(de, de + 30_000) };
    },
  }),
  definir({
    nome: "ver_lote",
    descricao:
      "Os conceitos de um lote de criativos: mídia, formato escolhido e sugerido (com as alternativas), persona, motivo (tipo e força), produto, ligação e os itens da ficha que a provam, a cena (situação), o que se prova, ângulo, promessa, exploração, status e se já têm roteiro. Nos conceitos anteriores à D80, os campos que saíram do conceito (estrutura, gancho e mecanismo, fala que abre, quem fala, forma do CTA, público) vêm em doModeloAnterior: hoje quem escreve o roteiro decide isso. Traz também a persona e o gancho fixos do lote, quando houver.",
    entrada: z.object({ loteId: id("do lote") }),
    rotulo: () => "Abrindo o lote de criativos",
    executar: async ({ loteId }) => {
      const db = await getDb();
      const lote = await clienteDoLote(loteId);
      const ficha = await fichaDoCliente(lote.clienteId);
      const nomeProduto = new Map(ficha.produtos.map((p) => [p.id, p.nome]));
      const itemPorId = new Map(ficha.itens.map((i) => [i.id, i]));
      const lista = await db.select().from(conceitos).where(eq(conceitos.loteId, loteId)).orderBy(asc(conceitos.ordem));
      const formatos = new Map((await listarFormatosAnuncio()).map((f) => [f.id, f.nome]));
      const estruturasPorId = new Map((await listarEstruturas()).map((e) => [e.id, e.nome]));
      const rots = lista.length
        ? await db
            .select({ id: roteiros.id, conceitoId: roteiros.conceitoId, versao: roteiros.versao, status: roteiros.status })
            .from(roteiros)
            .where(inArray(roteiros.conceitoId, lista.map((d) => d.id)))
            .orderBy(desc(roteiros.versao))
        : [];
      return {
        clienteId: lote.clienteId,
        campanhaId: lote.campanhaId,
        pedido: lote.pedido,
        conceitos: lista.map((d) => {
          const r = rots.find((x) => x.conceitoId === d.id);
          return {
            id: d.id,
            ordem: d.ordem,
            status: d.status,
            midia: d.midia,
            formatoEscolhido: d.formatoAnuncioId ? { id: d.formatoAnuncioId, nome: formatos.get(d.formatoAnuncioId) } : null,
            formatoSugerido: d.formatoSugeridoId ? { id: d.formatoSugeridoId, nome: formatos.get(d.formatoSugeridoId) } : null,
            persona: d.persona,
            motivo: d.motivo,
            tipoMotivo: d.tipoMotivo,
            forcaMotivo: d.forcaMotivo,
            produto: d.produtoId ? nomeProduto.get(d.produtoId) ?? "(produto apagado)" : null,
            ligacao: d.ligacao,
            itensDaLigacao: ((d.ligacaoItens as string[]) ?? []).map((i) => {
              const it = itemPorId.get(i);
              return it ? { id: i, tipo: TIPOS_ITEM[it.tipo as TipoItem]?.nome ?? it.tipo, texto: it.texto, situacao: it.situacao } : { id: i, apagado: true };
            }),
            exploracao: d.exploracao,
            situacao: d.situacao,
            provaAMostrar: d.provaAMostrar,
            rotuloPersona: d.rotuloPersona,
            rotuloMotivo: d.rotuloMotivo,
            formatosAlternativos: ((d.formatosAlternativos as string[]) ?? []).map((f) => ({ id: f, nome: formatos.get(f) })),
            falasDoPublico: d.falasPublico,
            duracao: d.duracao,
            consciencia: d.consciencia,
            angulo: d.angulo,
            // Gancho fixo do Breno (D71): segue no começo do gancho.
            ...(d.inicioGancho && !d.tipoGancho ? { ganchoFixo: d.inicioGancho } : {}),
            promessa: d.promessa,
            evidencias: d.evidencias,
            porque: d.porque,
            // D80: os campos que saíram do conceito, só nos antigos.
            ...(d.tipoGancho || d.portaVoz || d.formaCta || d.falaQueAbre || d.estruturaId || d.publico
              ? {
                  doModeloAnterior: {
                    estrutura: d.estruturaId ? (estruturasPorId.get(d.estruturaId) ?? null) : null,
                    publico: d.publico || null,
                    mecanismoDoGancho: d.tipoGancho || null,
                    inicioGancho: d.inicioGancho || null,
                    falaQueAbre: d.falaQueAbre ? { texto: d.falaQueAbre, evidencia: d.falaQueAbreEvidencia, encontradaNaEvidencia: d.falaVerificada } : null,
                    portaVoz: d.portaVoz,
                    formaCta: d.formaCta,
                  },
                }
              : {}),
            roteiro: r ? { id: r.id, versao: r.versao, status: r.status } : null,
          };
        }),
      };
    },
  }),
  definir({
    nome: "ver_motivos",
    descricao:
      "A lista de motivos (M1, M2...) que a criação de conceitos usa neste cliente: dores, desejos e objeções ligados às personas ativas e a motivação e o gatilho de cada persona (quando não repetem um item dela), com tipo, força (alta e média; força baixa só no motivo hipótese, que vai só para exploração), as personas que cada um serve (o conceito fala com uma delas), origem, se já teve conceito e quais falam do mesmo assunto. Persona sem dor, desejo ou objeção ligada fica fora. Os códigos servem para o campo motivo de criar_conceito e editar_conceito agora (podem mudar se a análise ou as personas mudarem). Com loteId, marca como já usados os motivos de outros lotes; com personaId, só os motivos dessa persona e os da análise. Só entram os motivos que combinam com o produto em foco (o do lote; sem lote, o do cliente no Painel): personas ligadas a outro produto ficam de fora.",
    entrada: z.object({ clienteId: id("do cliente"), loteId: id("do lote").optional(), personaId: id("da persona").optional() }),
    rotulo: () => "Lendo a lista de motivos",
    executar: async ({ clienteId, loteId, personaId }) => {
      const { motivos, produto } = await motivosParaOChat(clienteId, loteId ?? null, personaId ?? null);
      return {
        produtoEmFoco: produto?.nome ?? "todos os produtos",
        motivos: motivos.map((m) => ({
        codigo: m.codigo,
        motivo: m.texto,
        detalhe: m.detalhe,
        tipo: TIPOS_MOTIVO[m.tipo] ?? m.tipo,
        forca: m.forca,
        hipotese: m.hipotese,
        paraPersonas: m.personas,
        origem: m.origem,
        evidencias: m.evidencias,
        jaTeveConceito: m.jaUsado,
        mesmoAssuntoQue: m.parecidos,
        })),
      };
    },
  }),
  definir({
    nome: "listar_estruturas",
    descricao: "As estruturas narrativas de vídeo (História, Demonstração, Depoimento...), com id, quando usar, partes, se está ativa e os formatos de forma própria que combinam com cada uma.",
    entrada: z.object({ incluirInativas: z.boolean().optional() }),
    rotulo: () => "Listando as estruturas narrativas",
    executar: async ({ incluirInativas }) => {
      const formatos = new Map((await listarFormatosAnuncio()).map((f) => [f.id, f.nome]));
      return (await listarEstruturas(!incluirInativas)).map((e) => ({
        id: e.id,
        nome: e.nome,
        quandoUsar: e.descricao,
        partes: e.partes,
        ativa: e.ativa,
        formatosEquivalentes: ((e.formatosEquivalentes as string[] | null) ?? []).map((f) => formatos.get(f) ?? f),
      }));
    },
  }),
  definir({
    nome: "ver_roteiro",
    descricao: "O roteiro mais recente de um conceito: texto completo, checagem de regras, status e motivo da avaliação.",
    entrada: z.object({ conceitoId: id("do conceito") }),
    rotulo: () => "Lendo o roteiro",
    executar: async ({ conceitoId }) => {
      const db = await getDb();
      const lista = await db.select().from(roteiros).where(eq(roteiros.conceitoId, conceitoId)).orderBy(desc(roteiros.versao));
      if (lista.length === 0) return { roteiro: null, aviso: "Este conceito ainda não tem roteiro." };
      const r = lista[0];
      return {
        roteiro: { id: r.id, versao: r.versao, modo: r.modo, status: r.status, motivo: r.motivo, instrucao: r.instrucao, texto: r.texto, checagem: r.checagem },
        versoesAnteriores: lista.slice(1).map((v) => ({ id: v.id, versao: v.versao, status: v.status, motivo: v.motivo })),
      };
    },
  }),
  definir({
    nome: "listar_formatos",
    descricao:
      "Lista os formatos de anúncio da AdBoltz (Depoimento, Clone, Tela Verde...), com id, mídia a que servem e quantos roteiros de referência têm.",
    entrada: z.object({ busca: z.string().optional().describe("Parte do nome"), incluirArquivados: z.boolean().optional() }),
    rotulo: () => "Listando os formatos de anúncio",
    executar: async ({ busca, incluirArquivados }) => {
      const formatos = await listarFormatosAnuncio(!incluirArquivados);
      const refs = await listarReferencias(true);
      const alvo = busca?.trim().toLowerCase();
      return {
        formatos: formatos
          .filter((f) => !alvo || f.nome.toLowerCase().includes(alvo))
          .map((f) => ({
            id: f.id,
            nome: f.nome,
            midia: f.midia,
            ativo: f.ativa,
            referencias: refs.filter((r) => r.formatoAnuncioId === f.id).length,
          })),
        referenciasGerais: refs.filter((r) => !r.formatoAnuncioId).length,
      };
    },
  }),
  definir({
    nome: "ver_formato",
    descricao:
      "Um formato de anúncio completo: como executar, o esqueleto (as partes do vídeo depois dos 3 ganchos) e os roteiros de referência dele. Leia antes de escrever um roteiro nesse formato. Sem formatoId, devolve só as referências gerais.",
    entrada: z.object({ formatoId: id("do formato").optional() }),
    rotulo: () => "Lendo o formato e as referências",
    executar: async ({ formatoId }) => {
      const refs = await listarReferencias(true);
      const paraSaida = (lista: typeof refs) => lista.map((r) => ({ id: r.id, titulo: r.titulo, porqueEBom: r.porque, texto: r.texto }));
      const gerais = paraSaida(refs.filter((r) => !r.formatoAnuncioId));
      if (!formatoId) return { referenciasGerais: gerais };
      const f = (await listarFormatosAnuncio()).find((x) => x.id === formatoId);
      if (!f) throw new Error("Formato não encontrado. Use listar_formatos.");
      return {
        id: f.id,
        nome: f.nome,
        midia: f.midia,
        ativo: f.ativa,
        comoExecutar: f.comoExecutar,
        partesDoVideo: partesDoFormato(f) ?? [],
        fichaDePadroes: f.ficha ?? null,
        referencias: paraSaida(refs.filter((r) => r.formatoAnuncioId === f.id)),
        referenciasGerais: gerais,
      };
    },
  }),
  definir({
    nome: "ver_metodo",
    descricao:
      "O método de escrita atual: o global da agência e, com clienteId, também as regras daquele cliente. Todo roteiro segue o método. Leia antes de escrever.",
    entrada: z.object({ clienteId: id("do cliente").optional() }),
    rotulo: () => "Lendo o método de escrita",
    executar: async ({ clienteId }) => {
      const global = await metodoGlobal();
      const doCliente = clienteId ? await metodoAtual(clienteId) : null;
      return {
        global: { versao: global.versao, texto: global.texto },
        doCliente: doCliente ? { versao: doCliente.versao, texto: doCliente.texto } : null,
      };
    },
  }),
  definir({
    nome: "ver_execucao",
    descricao: "Estado de uma execução (coleta, análise, criação de conceitos, escrita): status, custo, resumo, erro e os últimos passos.",
    entrada: z.object({ execucaoId: id("da execução") }),
    rotulo: () => "Consultando a execução",
    executar: async ({ execucaoId }) => {
      const db = await getDb();
      const [e] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
      if (!e) throw new Error("Execução não encontrada.");
      const eventos = await db
        .select({ tipo: eventosExecucao.tipo, texto: eventosExecucao.texto })
        .from(eventosExecucao)
        .where(eq(eventosExecucao.execucaoId, execucaoId))
        .orderBy(desc(eventosExecucao.id))
        .limit(15);
      return {
        tipo: e.tipo,
        status: e.status,
        custoUsd: e.custoUsd,
        iniciadoEm: e.iniciadoEm,
        concluidoEm: e.concluidoEm,
        resumo: e.resumo,
        erro: e.erro,
        parametros: e.parametros,
        resultado: e.resultado,
        ultimosPassos: eventos.reverse(),
      };
    },
  }),

  // ---------- Ações sem custo ----------
  definir({
    nome: "criar_cliente",
    descricao: "Cadastra um cliente novo.",
    entrada: z.object({
      nome: z.string().min(1),
      site: z.string().optional(),
      descricao: z.string().optional().describe("O que o cliente vende"),
      concorrentes: z.string().optional().describe("Um por linha"),
      publico: z.string().optional(),
    }),
    rotulo: (e) => `Cadastrando o cliente ${e.nome}`,
    executar: async (e) => {
      const db = await getDb();
      const [novo] = await db
        .insert(clientes)
        .values({
          nome: e.nome.trim(),
          site: e.site?.trim() || null,
          descricao: e.descricao?.trim() || null,
          concorrentes: e.concorrentes?.trim() || null,
          publico: e.publico?.trim() || null,
        })
        .returning({ id: clientes.id });
      revalidatePath("/", "layout");
      return { clienteId: novo.id };
    },
  }),
  definir({
    nome: "atualizar_cliente",
    descricao:
      "Altera dados do cliente. Só os campos enviados mudam; texto vazio apaga o campo. Compliance são as regras obrigatórias do cliente, que entram na criação de conceitos, na escrita e na checagem.",
    entrada: z.object({
      clienteId: id("do cliente"),
      nome: z.string().min(1).optional(),
      site: z.string().optional(),
      descricao: z.string().optional(),
      concorrentes: z.string().optional(),
      publico: z.string().optional(),
      compliance: z.string().optional(),
    }),
    rotulo: () => "Atualizando os dados do cliente",
    executar: async ({ clienteId, ...campos }) => {
      await nomeDoCliente(clienteId);
      const mudancas: Partial<typeof clientes.$inferInsert> = {};
      if (campos.nome !== undefined) mudancas.nome = campos.nome.trim();
      for (const c of ["site", "descricao", "concorrentes", "publico"] as const) {
        if (campos[c] !== undefined) mudancas[c] = campos[c]?.trim() || null;
      }
      if (campos.compliance !== undefined) mudancas.compliance = campos.compliance.trim().slice(0, 6000) || null;
      if (Object.keys(mudancas).length === 0) throw new Error("Nenhum campo para alterar.");
      const db = await getDb();
      await db.update(clientes).set(mudancas).where(eq(clientes.id, clienteId));
      revalidatePath("/", "layout");
      revalidatePath("/clientes/[id]", "layout");
      return { alterados: Object.keys(mudancas) };
    },
  }),
  definir({
    nome: "salvar_metodo",
    descricao:
      "Grava uma versão nova do método de escrita: sem clienteId, o método global da agência; com clienteId, as regras daquele cliente. Envie o texto INTEIRO (leia o atual com ver_metodo e altere), não só o trecho novo. Só use quando o Breno pedir para mudar o método.",
    entrada: z.object({
      clienteId: id("do cliente").optional(),
      texto: z.string().describe("Texto completo do método"),
      nota: z.string().describe("O que mudou nesta versão, em uma frase"),
    }),
    rotulo: (e) => (e.clienteId ? "Gravando as regras do cliente" : "Gravando o método global"),
    executar: async ({ clienteId, texto, nota }) => {
      if (!clienteId && !texto.trim()) throw new Error("O método global não pode ficar vazio.");
      const novo = await salvarMetodo(clienteId ?? null, texto.trim(), nota.trim() || null);
      revalidatePath("/metodo");
      revalidatePath("/clientes/[id]", "layout");
      return { versao: novo.versao };
    },
  }),
  definir({
    nome: "salvar_formato",
    descricao:
      "Cria um formato de anúncio (sem formatoId) ou altera um existente. Formato que serve a vídeo precisa de pelo menos uma parte no esqueleto; os 3 ganchos já vêm antes e não entram nas partes. Com `ativo`, arquiva ou reativa.",
    entrada: z.object({
      formatoId: id("do formato").optional(),
      nome: z.string(),
      midia: z.enum(["video", "estatico", "carrossel", "ambos"]),
      comoExecutar: z.string().describe("Quem aparece e como o criativo é gravado, até 800 caracteres"),
      partes: z.array(z.object({ rotulo: z.string(), instrucao: z.string(), opcional: z.boolean().optional() })).optional(),
      usaEstrutura: z.boolean().optional().describe("Vídeo: true se o formato é só um jeito de gravar (usa a estrutura do conceito). Sem valor, fica como está."),
      ganchos: z
        .enum(["mecanismos", "mesma_pergunta"])
        .optional()
        .describe("Como são os 3 ganchos: mecanismos (3 mecanismos diferentes, o padrão) ou mesma_pergunta (a mesma pergunta do público dita de 3 jeitos; o corpo começa pela resposta). Sem valor, fica como está."),
      ativo: z.boolean().optional(),
    }),
    rotulo: (e) => `Gravando o formato ${e.nome}`,
    executar: async ({ formatoId, ativo, ...dados }) => {
      await salvarFormatoAnuncio(formatoId ?? null, dados);
      if (formatoId && ativo !== undefined) await definirFormatoAnuncioAtivo(formatoId, ativo);
      return { ok: true };
    },
  }),
  definir({
    nome: "salvar_referencia",
    descricao:
      "Guarda um roteiro de referência (um roteiro que o Breno considera bom) num formato, ou como geral sem formatoAnuncioId. Com referenciaId, altera um existente. Os roteiros de referência ensinam ritmo e jeito de falar à escrita.",
    entrada: z.object({
      referenciaId: id("da referência").optional(),
      titulo: z.string(),
      formatoAnuncioId: id("do formato").optional(),
      texto: z.string().describe("O roteiro, como foi ao ar"),
      porque: z.string().describe("O que ele tem de bom, nas palavras do Breno. Vazio se ele não disse."),
    }),
    rotulo: (e) => `Guardando o roteiro de referência “${e.titulo}”`,
    executar: async ({ referenciaId, titulo, formatoAnuncioId, texto, porque }) => {
      await salvarReferencia(referenciaId ?? null, { titulo, formatoAnuncioId: formatoAnuncioId ?? null, texto, porque });
      return { ok: true };
    },
  }),
  definir({
    nome: "salvar_material",
    descricao:
      "Guarda um texto como material do cliente (página do cliente, aba Arquivos): `interno` (call, briefing, o que o cliente contou) ou `publico` (reviews, depoimentos, comentários). Use para um anexo ou texto que o Breno mandou na conversa e quer manter no cliente. Guardar é grátis; extrair evidências dele é outra ação, paga.",
    entrada: z.object({
      clienteId: id("do cliente"),
      nome: z.string().describe("Nome curto do material"),
      descricao: z.string().optional(),
      natureza: z.enum(["interno", "publico"]),
      texto: z.string().describe("O texto inteiro, sem resumir"),
    }),
    rotulo: (e) => `Guardando o material “${e.nome}”`,
    executar: async ({ clienteId, nome, descricao, natureza, texto }) => {
      await nomeDoCliente(clienteId);
      const limpo = limparTexto(texto);
      if (limpo.length < 50) throw new Error("O texto precisa ter pelo menos 50 caracteres.");
      if (limpo.length > MATERIAL.caracteresMaximos) {
        throw new Error(`O texto passa de ${MATERIAL.caracteresMaximos / 1000} mil caracteres. Divida em partes.`);
      }
      const db = await getDb();
      const [novo] = await db
        .insert(materiais)
        .values({ clienteId, nome: nome.trim().slice(0, 200), descricao: descricao?.trim().slice(0, 300) || null, tipo: "texto", natureza, texto: limpo })
        .returning({ id: materiais.id });
      revalidatePath("/clientes/[id]", "layout");
      return { materialId: novo.id, caracteres: limpo.length };
    },
  }),
  definir({
    nome: "salvar_campanha",
    descricao:
      "Cria (sem campanhaId) ou altera uma campanha pontual do cliente (Black Friday, lançamento): oferta e regras que valem só no período e entram nos lotes da campanha.",
    entrada: z.object({
      clienteId: id("do cliente"),
      campanhaId: id("da campanha").optional(),
      nome: z.string(),
      inicio: z.string().optional().describe("AAAA-MM-DD"),
      fim: z.string().optional().describe("AAAA-MM-DD"),
      oferta: z.string().describe("O que muda na oferta: preço, condição, prazo, bônus"),
      regras: z.string().describe("O que dizer e não dizer na campanha"),
    }),
    rotulo: (e) => `Gravando a campanha ${e.nome}`,
    executar: async ({ clienteId, campanhaId, ...dados }) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(dados)) if (v !== undefined) form.set(k, v);
      await salvarCampanha(clienteId, campanhaId ?? null, form);
      return { ok: true };
    },
  }),
  definir({
    nome: "criar_conceito",
    descricao:
      "Cria um conceito escrito aqui na conversa, enxuto como os do lote (D80): persona e motivo (ver_motivos; o motivo tem que estar ligado à persona), produto e ligação da ficha (ver_ficha), ângulo, promessa, a cena (situacao), o que se prova (uma cena e no máximo um fato), formato escolhido e sugerido (listar_formatos), porquê e evidências. Gancho, fala que abre, quem fala e CTA não são do conceito: quem escreve o roteiro decide (quem fala vem do formato). O código faz as mesmas conferências do lote: recusa motivo fora da lista, item da ficha que não pode ser prometido e formato que não serve à mídia; avisa motivo de outra persona, palavras internas, sem ligação e motivo repetido. Sem loteId, abre um lote novo. Com formato escolhido (ou mídia sem formato que sirva), nasce aprovado; senão, proposto. Mostre os avisos ao Breno.",
    entrada: z.object({
      clienteId: id("do cliente"),
      loteId: id("do lote").optional(),
      midia: z.enum(["video", "estatico", "carrossel"]),
      formatoAnuncioId: id("do formato de anúncio escolhido").optional(),
      angulo: z.string().describe("A ideia central do criativo, em uma frase"),
      promessa: z.string().describe("O que a pessoa ganha, só com fatos confirmados da ficha"),
      evidencias: z.array(z.string()).describe("Códigos da análise que sustentam o conceito (E1, E2...)"),
      porque: z.string().describe("Por que este criativo, em uma frase"),
      ...CamposDoConceito,
      motivo: z.string().describe("Código do motivo da lista de ver_motivos (M1...)"),
    }),
    rotulo: () => "Criando o conceito",
    executar: async (e) => {
      const db = await getDb();
      await nomeDoCliente(e.clienteId);
      const { clienteId, loteId: loteIdPedido, ...campos } = e;
      const { valores, avisos, analiseId } = await conferirCamposDoConceito(
        clienteId,
        loteIdPedido ?? null,
        { ...campos, formatoAnuncioId: campos.formatoAnuncioId ?? null, evidencias: campos.evidencias },
        null,
      );
      let loteId = loteIdPedido ?? null;
      if (!loteId) {
        const global = await metodoGlobal();
        const doCliente = await metodoAtual(clienteId);
        const [novo] = await db
          .insert(lotes)
          .values({
            clienteId,
            analiseId,
            metodoGlobalId: global.id,
            metodoClienteId: doCliente?.id ?? null,
            pedido: { quantidade: 1, midias: [e.midia as Midia], duracoes: e.duracao ? [e.duracao] : [], observacao: "Lote aberto pelo chat." },
            numero: await proximoNumeroDeLote(db, clienteId),
          })
          .returning({ id: lotes.id });
        loteId = novo.id;
      }
      // Aprovado só com formato escolhido, como na tela (D30), ou quando nenhum formato ativo serve à mídia.
      const servem = (await listarFormatosAnuncio(true)).some((f) => serveParaMidia(f, e.midia));
      const status = e.formatoAnuncioId || !servem ? "aprovado" : "proposto";
      const existentes = await db.select({ ordem: conceitos.ordem }).from(conceitos).where(eq(conceitos.loteId, loteId));
      const [d] = await db
        .insert(conceitos)
        .values({
          // D80: sem público, gancho e mecanismo; o nível de consciência vem da persona.
          publico: "",
          consciencia: e.personaId
            ? ((await db.select({ c: personas.consciencia }).from(personas).where(eq(personas.id, e.personaId)))[0]?.c ?? NIVEIS_CONSCIENCIA[1])
            : NIVEIS_CONSCIENCIA[1],
          angulo: e.angulo,
          tipoGancho: "",
          inicioGancho: "",
          promessa: e.promessa,
          porque: e.porque,
          evidencias: [],
          ...valores,
          loteId,
          ordem: Math.max(0, ...existentes.map((x) => x.ordem)) + 1,
          midia: e.midia,
          status,
          editado: true,
          // Não foi sugestão do sistema seguida de escolha do Breno: fica fora do aprendizado de formatos.
          foraDoAprendizado: true,
        })
        .returning({ id: conceitos.id, ordem: conceitos.ordem });
      revalidatePath("/clientes/[id]", "layout");
      return {
        loteId,
        conceitoId: d.id,
        ordem: d.ordem,
        midia: MIDIAS[e.midia as Midia],
        status,
        avisos,
        ...(status === "proposto" ? { falta: "Escolher o formato (editar_conceito com formatoAnuncioId) antes de aprovar." } : {}),
      };
    },
  }),
  definir({
    nome: "editar_conceito",
    descricao:
      "Altera um conceito, com as mesmas conferências da criação (motivo da lista e ligado à persona, produto e itens da ficha, formato que serve à mídia). Só os campos enviados mudam; os do modelo anterior (gancho, fala que abre, quem fala, CTA, estrutura) não se editam mais (D80). Também troca o formato escolhido (formatoAnuncioId; vazio tira) e o status: aprovar (exige formato em vídeo), descartar ou voltar a proposto. Mostre os avisos ao Breno.",
    entrada: z.object({
      conceitoId: id("do conceito"),
      angulo: z.string().optional(),
      promessa: z.string().optional(),
      evidencias: z.array(z.string()).optional(),
      porque: z.string().optional(),
      ...CamposDoConceito,
      personaId: z.string().optional().describe("Id da persona (ver_personas); vazio tira"),
      formatoAnuncioId: z.string().optional().describe("Id do formato escolhido; vazio tira a escolha"),
      status: z.enum(["proposto", "aprovado", "descartado"]).optional(),
    }),
    rotulo: () => "Alterando o conceito",
    executar: async ({ conceitoId, status, ...campos }) => {
      const { d, lote } = await conceitoComLote(conceitoId);
      const limpos = Object.fromEntries(
        Object.entries(campos)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => [k, ["estruturaId", "personaId", "formatoAnuncioId", "formatoSugeridoId", "produtoId", "motivo"].includes(k) && v === "" ? null : v]),
      );
      const { valores, avisos } = await conferirCamposDoConceito(lote.clienteId, lote.id, limpos, d);
      if (Object.keys(valores).length) {
        const db = await getDb();
        await db.update(conceitos).set({ ...valores, editado: true, atualizadoEm: new Date() }).where(eq(conceitos.id, conceitoId));
      }
      if (status) await definirStatusConceito(conceitoId, status);
      revalidatePath("/clientes/[id]", "layout");
      return { alterados: [...Object.keys(valores), ...(status ? ["status"] : [])], avisos };
    },
  }),
  definir({
    nome: "aprovar_conceitos",
    descricao:
      "Aprova todos os conceitos ainda propostos de um lote. Com aceitarSugestoes, antes preenche o formato dos conceitos sem escolha com o formato sugerido. A escolha de formato é do Breno: só aceite as sugestões quando ele disser.",
    entrada: z.object({ loteId: id("do lote"), aceitarSugestoes: z.boolean() }),
    rotulo: () => "Aprovando os conceitos do lote",
    executar: async ({ loteId, aceitarSugestoes }) => {
      if (aceitarSugestoes) await aceitarSugestoesDeFormato(loteId);
      await aprovarConceitos(loteId);
      return { ok: true };
    },
  }),
  definir({
    nome: "guardar_roteiro",
    descricao:
      "PAGA. Guarda no sistema, como versão nova, o roteiro de um conceito escrito aqui na conversa. As partes devem ter exatamente os rótulos e a ordem do esqueleto do formato do conceito (ver_formato). O código monta o texto de entrega e roda a checagem por código e a checagem pelo Claude contra os fatos do produto do conceito, a mesma do lote (gancho falado, compliance, fatos da oferta pela ficha, termo interno). O resultado volta para você mostrar ao Breno. Use só depois que o Breno aprovar o texto na conversa ou pedir para guardar. Para um roteiro pelo redator do sistema, use reescrever_roteiro ou iniciar_escrita.",
    entrada: z.object({
      conceitoId: id("do conceito"),
      roteiro: SaidaRoteiro,
      instrucao: z.string().optional().describe("O que o Breno pediu, em uma frase"),
    }),
    rotulo: () => "Guardando o roteiro no conceito",
    estimar: async ({ conceitoId }) => {
      const { d } = await conceitoComLote(conceitoId);
      return `Guardar o roteiro do conceito #${d.ordem} com a checagem pelo Claude (fatos pela ficha): até ${usd(await estimarChecagem(conceitoId))} (API do Claude).`;
    },
    executar: async ({ conceitoId, roteiro, instrucao }) => {
      const r = await guardarRoteiroDoChat(conceitoId, roteiro, instrucao?.trim().slice(0, 1500) || null);
      revalidatePath("/clientes/[id]", "layout");
      return { roteiroId: r.id, versao: r.versao, checagem: r.checagem, custo: usd(r.custoUsd) };
    },
  }),
  definir({
    nome: "avaliar_roteiro",
    descricao: "Marca um roteiro como aprovado, reprovado (com motivo obrigatório: é o que ensina o sistema) ou a revisar. Só quando o Breno der o veredito.",
    entrada: z.object({ roteiroId: id("do roteiro"), status: z.enum(["aprovado", "reprovado", "a_revisar"]), motivo: z.string().optional() }),
    rotulo: (e) => `Marcando o roteiro como ${e.status.replace("_", " ")}`,
    executar: async ({ roteiroId, status, motivo }) => {
      await avaliarRoteiro(roteiroId, status, motivo ?? "");
      return { ok: true };
    },
  }),
  definir({
    nome: "parar_execucao",
    descricao: "Para uma execução que está rodando. O que já foi coletado ou escrito fica guardado.",
    entrada: z.object({ execucaoId: id("da execução") }),
    rotulo: () => "Parando a execução",
    executar: async ({ execucaoId }) => {
      await pararExecucao(execucaoId);
      return { ok: true };
    },
  }),

  // ---------- Ações pagas (o Breno confirma na tela antes) ----------
  definir({
    nome: "iniciar_coleta_web",
    descricao:
      "PAGA. Inicia a coleta de sites e notícias do cliente (site, falas do público, concorrentes, notícias, mercado) com o Claude buscando e lendo páginas. Teto de US$ 1,00.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Coleta de sites e notícias",
    estimar: async ({ clienteId }) => `Coleta de sites e notícias de ${await nomeDoCliente(clienteId)}: até ${usd(COLETA_WEB.tetoUsd)} (API do Claude).`,
    executar: async ({ clienteId }) => {
      await iniciarColetaWeb(clienteId);
      return execucaoIniciada(clienteId, ["coleta_web"]);
    },
  }),
  definir({
    nome: "coletar_youtube",
    descricao:
      "PAGA. Coleta comentários do YouTube pela API oficial (a coleta é grátis) por termos de busca ou links de vídeos, guarda como material de falas do público do cliente e inicia em seguida, sozinha, a extração das evidências desse material (API do Claude).",
    entrada: z.object({ clienteId: id("do cliente"), termos: z.array(z.string()), links: z.array(z.string()) }),
    rotulo: () => "Coletando comentários do YouTube",
    estimar: async ({ clienteId, termos, links }) =>
      `Comentários do YouTube para ${await nomeDoCliente(clienteId)}: coleta grátis; extração das evidências em seguida, até ${usd(custoMaximoExtracao(caracteresMaximosYoutube(termos.length, links.length)))} (API do Claude).`,
    executar: async ({ clienteId, termos, links }) => ({ resultado: await coletarYoutubeAcao(clienteId, termos, links) }),
  }),
  definir({
    nome: "iniciar_coleta_publico",
    descricao:
      "PAGA (Apify). Coleta reclamações do Reclame Aqui (`reclame_aqui`, só devolve cerca de 10 por empresa) ou avaliações do Google (`google`, exige o link exato do lugar no Google Maps) do cliente e de concorrentes. Vira material de falas do público, e a extração das evidências desse material (API do Claude) começa sozinha quando a coleta termina.",
    entrada: z.object({
      clienteId: id("do cliente"),
      fonte: z.enum(["reclame_aqui", "google"]),
      alvos: z.array(z.object({ url: z.string(), doCliente: z.boolean().describe("true = página do próprio cliente; false = concorrente") })),
      quantidade: z.number().int().min(1).describe("Itens por endereço"),
    }),
    rotulo: (e) => `Coleta de ${e.fonte === "google" ? "avaliações do Google" : "reclamações do Reclame Aqui"}`,
    estimar: async ({ clienteId, fonte, alvos, quantidade }) => {
      const pedido = validarPedidoPublico(fonte as FontePublico, alvos, quantidade);
      const f = fonte as FontePublico;
      const coleta = custoMaximoColetaPublico(f, pedido.alvos.length, pedido.quantidade);
      const extracao = custoMaximoExtracao(caracteresMaximosColetaPublico(f, pedido.alvos.length, pedido.quantidade));
      return `${FONTES_PUBLICO[f].ator} em ${pedido.alvos.length} endereço(s) de ${await nomeDoCliente(clienteId)}: até ${usd(coleta + extracao)} no total (coleta até ${usd(coleta)} na Apify; extração das evidências em seguida, até ${usd(extracao)} na API do Claude).`;
    },
    executar: async ({ clienteId, fonte, alvos, quantidade }) => {
      await iniciarColetaPublico(clienteId, fonte, alvos, quantidade);
      return execucaoIniciada(clienteId, ["coleta_publico"]);
    },
  }),
  definir({
    nome: "iniciar_descoberta_meta",
    descricao:
      "PAGA (Apify). Descobre quem anuncia sobre um tema na Biblioteca de Anúncios da Meta: ranking de anunciantes por número de anúncios ativos. O ranking fica no resultado da execução (ver_execucao).",
    entrada: z.object({ clienteId: id("do cliente"), termos: z.array(z.string()).min(1).describe("Frases exatas do nicho") }),
    rotulo: () => "Descoberta de anunciantes na Meta",
    estimar: async ({ clienteId, termos }) =>
      `Descoberta de anunciantes para ${await nomeDoCliente(clienteId)} com ${termos.length} termo(s): até ${usd(DESCOBERTA_META.tetoUsd)} (Apify).`,
    executar: async ({ clienteId, termos }) => {
      await iniciarDescobertaMeta(clienteId, termos);
      return execucaoIniciada(clienteId, ["descoberta_meta"]);
    },
  }),
  definir({
    nome: "iniciar_coleta_meta",
    descricao:
      "PAGA (Apify). Coleta os anúncios ativos de anunciantes na Biblioteca da Meta, pelo nome ou pela página (nome e paginaId vindos da descoberta). Viram evidências com fonte anuncio_meta.",
    entrada: z.object({
      clienteId: id("do cliente"),
      anunciantes: z.array(z.union([z.string(), z.object({ nome: z.string(), paginaId: z.string() })])).min(1),
    }),
    rotulo: () => "Coleta de anúncios da Meta",
    estimar: async ({ clienteId, anunciantes }) =>
      `Anúncios da Meta de ${anunciantes.length} anunciante(s) para ${await nomeDoCliente(clienteId)}: até ${usd(COLETA_META.tetoUsd)} (Apify).`,
    executar: async ({ clienteId, anunciantes }) => {
      await iniciarColetaMeta(clienteId, anunciantes);
      return execucaoIniciada(clienteId, ["coleta_meta"]);
    },
  }),
  definir({
    nome: "iniciar_extracao_material",
    descricao: "PAGA. O Claude lê um material do cliente e extrai evidências (trechos literais) dele.",
    entrada: z.object({ materialId: id("do material") }),
    rotulo: () => "Extração de evidências do material",
    estimar: async ({ materialId }) => {
      const db = await getDb();
      const [m] = await db.select().from(materiais).where(eq(materiais.id, materialId));
      if (!m) throw new Error("Material não encontrado.");
      return `Extrair evidências de “${m.nome}” (${Math.round(m.texto.length / 1000)} mil caracteres): até ${usd(custoMaximoExtracao(m.texto.length))} (API do Claude).`;
    },
    executar: async ({ materialId }) => {
      const db = await getDb();
      const [m] = await db.select({ clienteId: materiais.clienteId }).from(materiais).where(eq(materiais.id, materialId));
      await iniciarExtracaoMaterial(materialId);
      return m ? execucaoIniciada(m.clienteId, ["extracao_material"]) : { iniciada: true };
    },
  }),
  definir({
    nome: "iniciar_analise",
    descricao: "PAGA. Roda a análise da pesquisa sobre todas as evidências do cliente (personas, dores, desejos, objeções, concorrentes, saturação, frases).",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Análise da pesquisa",
    estimar: async ({ clienteId }) => {
      const lista = await carregarEvidenciasParaAnalise(clienteId);
      if (lista.length === 0) throw new Error("Não há evidências para analisar. Rode uma coleta antes.");
      return `Análise de ${lista.length} evidências de ${await nomeDoCliente(clienteId)} com ${ANALISE.modelo}: até ${usd(custoMaximoAnalise(tokensEstimados(lista)))} (API do Claude).`;
    },
    executar: async ({ clienteId }) => {
      await iniciarAnalise(clienteId);
      return execucaoIniciada(clienteId, ["analise"]);
    },
  }),
  definir({
    nome: "iniciar_conceitos",
    descricao:
      "PAGA. Pede ao sistema um lote de conceitos (de 1 a 10) para o cliente pelo fluxo normal (método, análise, motivos, ficha do produto, estruturas, aprendizado de formatos): cada conceito sai completo, com motivo, produto e ligação, estrutura, formato sugerido, situação e fala que abre. Quando o Breno pedir conceitos para uma persona ou com um gancho dele (\"faça 3 conceitos para essa persona com este gancho\"), passe personaId (ver_personas) e ganchoFixo (o gancho dele, palavra por palavra): o pedido dele vale acima das regras de força e de exploração; os conceitos variam motivo, estrutura e situação, e o gancho vira o H1 de cada roteiro. Produto em foco: sem produtoId, vale o do cliente no Painel (linha de contexto); \"todos\" para nenhum; com ele, só entram as personas e os motivos que combinam com o produto e todos os conceitos o vendem. Se faltarem motivos diferentes, o lote sai menor e os eventos avisam. Quando a execução terminar, mostre os conceitos com ver_lote antes de qualquer roteiro; aprovar, escolher o formato e escrever só quando o Breno pedir.",
    entrada: z.object({
      clienteId: id("do cliente"),
      quantidade: z.number().int().min(1).max(10),
      personaId: id("da persona fixa (ativa)").optional().describe("Só quando o Breno escolher a persona"),
      ganchoFixo: z.string().max(300).optional().describe("O gancho do Breno, copiado palavra por palavra"),
      produtoId: z.string().optional().describe("Id do produto em foco (ver_ficha) ou \"todos\"; sem ele, o produto em foco do cliente no Painel"),
      midias: z.array(z.enum(["video", "estatico", "carrossel"])).min(1),
      duracoes: z.array(z.enum(DURACOES)).describe("Obrigatório se houver vídeo"),
      formatosAnuncio: z.array(z.string()).optional().describe("Ids dos formatos permitidos; vazio = todos os ativos"),
      campanhaId: z.string().optional(),
      observacao: z.string().optional().describe("Pedido do Breno para este lote"),
    }),
    rotulo: (e) => `Criação de ${e.quantidade} conceito(s)`,
    estimar: async ({ clienteId, quantidade, midias, duracoes, formatosAnuncio, campanhaId, observacao, personaId, ganchoFixo, produtoId }) => {
      const produto = await produtoDoPedidoDoChat(clienteId, produtoId);
      const maximo = await estimarConceitos(clienteId, {
        produtoFocoId: produto?.id ?? null,
        quantidade,
        midias,
        duracoes,
        formatosAnuncio,
        campanhaId: campanhaId || null,
        observacao: observacao ?? "",
        personaFixaId: personaId ?? null,
        ganchoFixo: ganchoFixo ?? null,
      });
      if (maximo === null) throw new Error("O cliente ainda não tem análise. Rode a análise antes.");
      const fixos = [
        personaId ? `persona fixa “${(await personasAtuais(clienteId)).find((p) => p.id === personaId)?.nome ?? "?"}”` : "",
        ganchoFixo ? `gancho fixo “${ganchoFixo.trim()}”` : "",
      ].filter(Boolean);
      return `Criação de ${quantidade} conceito(s) para ${await nomeDoCliente(clienteId)}, produto em foco: ${produto?.nome ?? "todos"}${fixos.length ? `, com ${fixos.join(" e ")}` : ""}: até ${usd(maximo)} (API do Claude).`;
    },
    executar: async ({ clienteId, quantidade, midias, duracoes, formatosAnuncio, campanhaId, observacao, personaId, ganchoFixo, produtoId }) => {
      const produto = await produtoDoPedidoDoChat(clienteId, produtoId);
      await iniciarConceitos(clienteId, {
        produtoFocoId: produto?.id ?? null,
        quantidade,
        midias,
        duracoes,
        formatosAnuncio,
        campanhaId: campanhaId || null,
        observacao: observacao ?? "",
        personaFixaId: personaId ?? null,
        ganchoFixo: ganchoFixo ?? null,
      });
      return execucaoIniciada(clienteId, ["conceitos"]);
    },
  }),
  definir({
    nome: "iniciar_escrita",
    descricao:
      "PAGA. Escreve, pelo fluxo normal do sistema (com checagem automática completa), os roteiros dos conceitos aprovados de um lote que ainda não têm roteiro. Modo `imediato` (na hora) ou `lote` (fila, mais barato, demora).",
    entrada: z.object({ loteId: id("do lote"), modo: z.enum(["imediato", "lote"]) }),
    rotulo: () => "Escrita dos roteiros do lote",
    estimar: async ({ loteId, modo }) => {
      const e = await estimarEscritaAcao(loteId);
      if (e.quantidade === 0) throw new Error("Não há conceito aprovado sem roteiro neste lote.");
      return `Escrever ${e.quantidade} roteiro(s), modo ${modo}: até ${usd(modo === "lote" ? e.loteMax : e.imediatoMax)} (API do Claude).`;
    },
    executar: async ({ loteId, modo }) => {
      const lote = await clienteDoLote(loteId);
      await iniciarEscrita(loteId, modo);
      return execucaoIniciada(lote.clienteId, ["escrita", "escrita_lote"]);
    },
  }),
  definir({
    nome: "reescrever_roteiro",
    descricao:
      "PAGA. Reescreve o roteiro de um conceito pelo fluxo normal do sistema (com checagem automática completa), seguindo a instrução. Cria uma versão nova.",
    entrada: z.object({ conceitoId: id("do conceito"), instrucao: z.string().describe("O que mudar, nas palavras do Breno") }),
    rotulo: () => "Reescrita do roteiro",
    estimar: async ({ conceitoId }) => {
      const { d } = await conceitoComLote(conceitoId);
      const e = await estimarEscrita(d.loteId, 1);
      return `Reescrever o roteiro do conceito #${d.ordem}: até ${usd(e.imediatoMax)} (API do Claude).`;
    },
    executar: async ({ conceitoId, instrucao }) => {
      const { lote } = await conceitoComLote(conceitoId);
      await reescreverRoteiro(conceitoId, instrucao);
      return execucaoIniciada(lote.clienteId, ["escrita"]);
    },
  }),
  // ---------- Personas (fatia "o chat faz tudo", item 2) ----------
  definir({
    nome: "ver_personas",
    descricao:
      "As personas do cliente: as atuais (ativas e desativadas), com força, se é hipótese, de onde veio, motivação, gatilho, sinal de compra, as evidências ligadas (id, fonte, trecho, se é fala de compra) e as dores, desejos e objeções ligados a ela (itensLigados; ligacoesPropostas são as sugeridas pelo \"Ligar com o Claude\", que esperam aprovação). Persona sem item ligado não entra na criação de conceitos; o conceito só usa os itens ligados à persona dele. E as arquivadas (nome e data). nomeFicticio (\"Seu Antônio\") é só para mostrar: ao listar, escreva \"nomeFicticio · nome\"; o nome (o resumo) é a chave nos conceitos e motivos.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Abrindo as personas",
    executar: async ({ clienteId }) => personasParaOChat(clienteId),
  }),
  definir({
    nome: "criar_persona",
    descricao:
      "Cria uma persona a partir de uma ideia do Breno. Antes, procure com buscar_evidencias trechos que sustentem a persona (de preferência fala do público, material e site do cliente) e passe os ids em evidenciaIds; em evidenciasCompraIds vão só as falas de quem comprou, usa ou diz com todas as letras que vai comprar. O código calcula a força pelas evidências (mesma regra da análise: sem evidência, uma só, ou só notícia e mercado, é baixa; alta exige fala de compra e várias falas ou fontes) e marca 'hipótese' quando não há fala de compra nem dado do cliente. Mostre ao Breno a força, o porquê e os avisos que voltarem.",
    entrada: z.object({
      clienteId: id("do cliente"),
      nome: z.string().min(3).describe("Rótulo curto pela situação da pessoa, sem nome próprio inventado"),
      quem: z.string().min(3).describe("Quem é e em que situação está"),
      quer: z.string().min(3),
      trava: z.string().min(3),
      consciencia: z.enum(NIVEIS_CONSCIENCIA),
      motivacao: z.string().describe("A motivação central, em uma frase"),
      tipoMotivacao: z.enum(["dor", "desejo", "momento", "status"]),
      gatilho: z.string().describe("O que faz a pessoa comprar agora; vazio se não souber"),
      evidenciaIds: z.array(z.string()).describe("Ids das evidências que mostram a persona (vazio se nenhuma)"),
      evidenciasCompraIds: z.array(z.string()).describe("Ids só das falas de compra, uso ou intenção explícita"),
      sinalCompra: z.enum(["compra", "intencao"]).optional().describe("compra (comprou ou usa) ou intencao, quando houver fala de compra"),
    }),
    rotulo: (e) => `Criando a persona “${e.nome}”`,
    executar: async ({ clienteId, evidenciaIds, evidenciasCompraIds, sinalCompra, ...dados }) => {
      await nomeDoCliente(clienteId);
      const r = await criarPersonaDoChat(
        clienteId,
        { ...dados, motivacao: dados.motivacao.trim() || null, gatilho: dados.gatilho.trim() || null },
        evidenciaIds,
        evidenciasCompraIds,
        sinalCompra ?? null,
      );
      revalidatePath("/clientes/[id]", "layout");
      return r;
    },
  }),
  definir({
    nome: "editar_persona",
    descricao:
      "Edita uma persona (qualquer origem). Só os campos enviados mudam. Mudando as evidências, as falas de compra ou o sinal, o código recalcula o sinal e a hipótese, mas a força de hoje fica: o resultado traz a força de hoje e a calculada para você mostrar ao Breno. Envie forca só quando o Breno pedir na conversa: 'calculada' para usar a força calculada pelas evidências, ou a força que ele escolher; o Breno confirma na tela vendo a força de hoje e a nova.",
    entrada: z.object({
      personaId: id("da persona"),
      nome: z.string().min(3).optional(),
      quem: z.string().optional(),
      quer: z.string().optional(),
      trava: z.string().optional(),
      consciencia: z.enum(NIVEIS_CONSCIENCIA).optional(),
      motivacao: z.string().optional(),
      tipoMotivacao: z.enum(["dor", "desejo", "momento", "status"]).optional(),
      gatilho: z.string().optional(),
      evidenciaIds: z.array(z.string()).optional().describe("A lista inteira nova de evidências ligadas"),
      evidenciasCompraIds: z.array(z.string()).optional().describe("A lista inteira nova de falas de compra"),
      sinalCompra: z.enum(["compra", "intencao", "nenhum"]).optional(),
      forca: z.enum(["alta", "media", "baixa", "calculada"]).optional().describe("Só quando o Breno pedir na conversa"),
    }),
    rotulo: () => "Editando a persona",
    // Força só muda com o ok do Breno na tela, vendo a de hoje e a nova.
    confirmar: async ({ personaId, evidenciaIds, evidenciasCompraIds, sinalCompra, forca }) => {
      if (!forca) return null;
      const v = await previaDaForca(personaId, {
        evidenciaIds,
        compraIds: evidenciasCompraIds,
        sinal: sinalCompra === undefined ? undefined : sinalCompra === "nenhum" ? null : sinalCompra,
      });
      const nova = forca === "calculada" ? v.forcaCalculada : forca;
      const n = (f: string) => ({ alta: "alta", media: "média", baixa: "baixa" })[f] ?? f;
      return `Persona “${v.nome}”: força de hoje ${n(v.forcaHoje)}; nova ${n(nova)}.
Calculada pelas evidências: ${n(v.forcaCalculada)} (${v.porque}).`;
    },
    executar: async ({ personaId, evidenciaIds, evidenciasCompraIds, sinalCompra, forca, ...campos }) => {
      const r = await editarPersonaDoChat(
        personaId,
        campos,
        { evidenciaIds, compraIds: evidenciasCompraIds, sinal: sinalCompra === undefined ? undefined : sinalCompra === "nenhum" ? null : sinalCompra },
        forca,
      );
      revalidatePath("/clientes/[id]", "layout");
      return r;
    },
  }),
  definir({
    nome: "definir_persona_ativa",
    descricao: "Desativa (sai da criação de conceitos) ou ativa de novo uma persona atual.",
    entrada: z.object({ personaId: id("da persona"), ativa: z.boolean() }),
    rotulo: (e) => (e.ativa ? "Ativando a persona" : "Desativando a persona"),
    executar: async ({ personaId, ativa }) => {
      await definirPersonaAtiva(personaId, ativa);
      return { ok: true, ativa };
    },
  }),
  definir({
    nome: "reativar_persona_arquivada",
    descricao: "Traz de volta, ativa, uma persona arquivada (de uma análise anterior ou de um 'refazer personas'), junto das atuais.",
    entrada: z.object({ personaId: id("da persona arquivada") }),
    rotulo: () => "Reativando a persona arquivada",
    executar: async ({ personaId }) => {
      await reativarPersona(personaId);
      return { ok: true };
    },
  }),
  definir({
    nome: "refazer_personas",
    descricao:
      "PAGA. Refaz as personas do cliente numa chamada só (lê os itens da análise e as evidências de público, material e site do cliente). Todas as atuais vão para as arquivadas, inclusive as editadas e as criadas no chat.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Refazer as personas",
    estimar: async ({ clienteId }) => {
      const entrada = await montarEntradaRefazer(clienteId);
      if (!entrada) throw new Error("Rode a análise antes de refazer as personas.");
      const atuais = await personasAtuais(clienteId);
      return `Refazer as personas de ${await nomeDoCliente(clienteId)} (${entrada.evidencias} evidências): até ${usd(custoMaximoRefazer(entrada))} (API do Claude). As ${atuais.length} personas atuais vão para as arquivadas.`;
    },
    executar: async ({ clienteId }) => {
      await iniciarRefazerPersonas(clienteId);
      return execucaoIniciada(clienteId, ["refazer_personas"]);
    },
  }),

  // ---------- Ficha do produto (item 3) ----------
  definir({
    nome: "ver_ficha",
    descricao:
      "A ficha do produto do cliente: produtos (id, nome, ativo) e itens (id, produto, tipo, texto, situação, se pode ser prometido, origem, URL e trecho da página, se o trecho foi conferido, quando foi lido, validade, pergunta ao cliente, se pode ser confirmado em bloco hoje), mais a lista 'Perguntar ao cliente' pronta para copiar.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Abrindo a ficha do produto",
    executar: async ({ clienteId }) => {
      const { produtos: lista, itens } = await fichaDoCliente(clienteId);
      const hoje = hojeLocal();
      const nomeProduto = (pid: string | null) => (pid ? (lista.find((p) => p.id === pid)?.nome ?? "?") : "todos os produtos");
      const perguntas = itens.filter((i) => i.situacao === "a_confirmar" && i.pergunta?.trim());
      return {
        produtos: lista,
        itens: itens.map((i) => ({
          ...i,
          produto: nomeProduto(i.produtoId),
          tipoNome: TIPOS_ITEM[i.tipo as TipoItem]?.nome ?? i.tipo,
          podePrometer: podePrometer(i, hoje),
          foraDoConceito: motivoDeFora(i, hoje),
          confirmavelEmBloco: confirmavelEmBloco(i, hoje),
        })),
        perguntarAoCliente: perguntas.length ? perguntas.map((i) => `- ${nomeProduto(i.produtoId)}: ${i.pergunta!.trim()}`).join("\n") : "Nenhuma pergunta aberta.",
      };
    },
  }),
  definir({
    nome: "salvar_item_ficha",
    descricao:
      "Cria (sem itemId) ou edita (com itemId) um item da ficha do produto. Na edição, os campos não enviados ficam como estão. Item novo do chat tem origem breno (o Breno disse) ou cliente (o cliente disse); página lida e evidência só vêm do sistema. Situação: a_confirmar por padrão; confirmado só quando o Breno pedir na conversa, e a tela ainda pede o ok dele antes de gravar. Editar texto ou URL de um item de página tira a marca de trecho conferido.",
    entrada: z.object({
      clienteId: id("do cliente"),
      itemId: z.string().optional().describe("Id do item para editar; vazio cria um novo"),
      produtoId: z.string().optional().describe("Id do produto; texto vazio = vale para todos os produtos"),
      tipo: z.enum(Object.keys(TIPOS_ITEM) as [TipoItem, ...TipoItem[]]).optional(),
      texto: z.string().optional(),
      situacao: z.enum(["confirmado", "a_confirmar"]).optional(),
      prova: z.string().optional(),
      vistoEm: z.string().optional().describe("AAAA-MM-DD, oferta"),
      validoAte: z.string().optional().describe("AAAA-MM-DD, oferta: sem validade conhecida e vigente, oferta não entra em conceito"),
      pergunta: z.string().optional().describe("O que perguntar ao cliente enquanto está a confirmar"),
      url: z.string().optional(),
      origem: z.enum(["breno", "cliente"]).optional(),
    }),
    rotulo: (e) => (e.itemId ? "Editando um item da ficha" : "Criando um item da ficha"),
    confirmar: async (e) => {
      if (e.situacao !== "confirmado") return null;
      const antes = e.itemId ? await itemDaFicha(e.clienteId, e.itemId) : null;
      if (antes?.situacao === "confirmado") return null;
      const tipo = e.tipo ?? antes?.tipo ?? "";
      return `Confirmar o item [${TIPOS_ITEM[tipo as TipoItem]?.nome ?? tipo}] "${e.texto ?? antes?.texto ?? ""}". Confirmado, ele pode ser afirmado nos anúncios.`;
    },
    executar: async ({ clienteId, itemId, ...e }) => {
      const antes = itemId ? await itemDaFicha(clienteId, itemId) : null;
      const valor = (novo: string | undefined, velho: string | null | undefined) => (novo !== undefined ? novo : (velho ?? ""));
      const form = new FormData();
      form.set("tipo", valor(e.tipo, antes?.tipo));
      form.set("texto", valor(e.texto, antes?.texto));
      form.set("situacao", valor(e.situacao, antes?.situacao ?? "a_confirmar"));
      form.set("produtoId", valor(e.produtoId, antes ? antes.produtoId : null));
      form.set("prova", valor(e.prova, antes?.prova));
      form.set("vistoEm", valor(e.vistoEm, antes?.vistoEm));
      form.set("validoAte", valor(e.validoAte, antes?.validoAte));
      form.set("pergunta", valor(e.pergunta, antes?.pergunta));
      form.set("url", valor(e.url, antes?.url));
      if (e.origem) form.set("origem", e.origem);
      await salvarItem(clienteId, itemId || null, form);
      return { ok: true };
    },
  }),
  definir({
    nome: "confirmar_itens_do_site_de_hoje",
    descricao:
      "Confirma em bloco os itens da ficha tirados de página lida hoje, com o trecho conferido (os que ver_ficha marca confirmavelEmBloco: nunca preço, oferta nem item com pergunta aberta). Sem itemIds, todos os que podem. Só quando o Breno pedir: a tela mostra cada item lado a lado com o trecho da página e pede o ok dele.",
    entrada: z.object({ clienteId: id("do cliente"), itemIds: z.array(z.string()).optional() }),
    rotulo: () => "Confirmando os itens do site lidos hoje",
    confirmar: async ({ clienteId, itemIds }) => {
      const lista = await confirmaveisHoje(clienteId, itemIds);
      if (lista.length === 0) throw new Error("Nenhum item pode ser confirmado em bloco agora (precisa ser de página lida hoje, com o trecho conferido, sem ser preço, oferta ou ter pergunta aberta).");
      return `${lista.length} item(ns), o texto e o trecho da página lado a lado:\n${lista.map((i) => `• ${i.texto}\n   trecho: "${i.trecho}" (${i.url})`).join("\n")}`;
    },
    executar: async ({ clienteId, itemIds }) => {
      const lista = await confirmaveisHoje(clienteId, itemIds);
      await confirmarItensDoSiteDeHoje(clienteId, lista.map((i) => i.id));
      return { confirmados: lista.length };
    },
  }),
  definir({
    nome: "ver_paginas_rascunho_ficha",
    descricao:
      "Grátis. Lê o site do cliente pela leitura direta e mostra as páginas que o rascunho da ficha leria (até 10 além da home), com o tamanho de cada uma e o custo esperado e máximo se todas forem lidas. Use antes de rascunho_ficha para o Breno escolher as páginas. Demora até um minuto.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Lendo as páginas do site (grátis)",
    executar: async ({ clienteId }) => {
      const previa = await prepararRascunhoFicha(clienteId);
      const lidas = previa.paginas.filter((p) => p.lida).map((p) => p.url);
      const custo = estimarRascunho(previa, lidas);
      return { paginas: previa.paginas, seLerTodasAsLidas: { esperadoUsd: custo.esperado, maximoUsd: custo.maximo }, tetoUsd: RASCUNHO_FICHA.tetoUsd };
    },
  }),
  definir({
    nome: "rascunho_ficha",
    descricao:
      "PAGA. O Claude lê as páginas escolhidas do site do cliente e preenche ou cria itens da ficha, todos a confirmar, com o trecho literal conferido pelo código. Passe as URLs que o Breno escolheu (de ver_paginas_rascunho_ficha) e a observação dele (o que não entra, condições a respeitar).",
    entrada: z.object({
      clienteId: id("do cliente"),
      urls: z.array(z.string()).min(1),
      observacao: z.string().optional(),
    }),
    rotulo: (e) => `Rascunho da ficha (${e.urls.length} página(s))`,
    estimar: async ({ clienteId, urls }) =>
      `Rascunho da ficha de ${await nomeDoCliente(clienteId)}, ${urls.length} página(s): até ${usd(await maximoDoRascunhoSemLer(clienteId, urls.length))} (API do Claude; teto de ${usd(RASCUNHO_FICHA.tetoUsd)}, que vale também para página lida pelo navegador da Apify).`,
    executar: async ({ clienteId, urls, observacao }) => {
      await iniciarRascunhoFicha(clienteId, urls, observacao ?? "");
      return execucaoIniciada(clienteId, ["rascunho_ficha"]);
    },
  }),
  // ---------- O resto das telas (D71, item 7 e as 9 que o Breno aprovou), menos excluir ----------
  definir({
    nome: "arquivar_persona",
    descricao: "Arquiva uma persona atual: ela sai das atuais e da criação de conceitos (os conceitos que já falam com ela ficam). Volta com reativar_persona_arquivada. Pede o ok do Breno na tela.",
    entrada: z.object({ personaId: id("da persona") }),
    rotulo: () => "Arquivando a persona",
    confirmar: async ({ personaId }) => {
      const p = (await personasParaOChat((await personaDoCliente(personaId)).clienteId)).atuais.find((x) => x.personaId === personaId);
      if (!p) throw new Error("Persona não encontrada entre as atuais.");
      return `Arquivar a persona “${p.nome}” (${p.ativa ? "ativa" : "desativada"}, força ${p.forca === "media" ? "média" : p.forca}). Ela volta com “reativar”.`;
    },
    executar: async ({ personaId }) => {
      await arquivarPersona(personaId);
      return { ok: true };
    },
  }),
  // ---------- Painel (D76, fatia 6): dores, desejos, objeções e reclamações; propostas; produto em foco ----------
  definir({
    nome: "ver_itens_analise",
    descricao:
      "As dores, desejos, objeções e reclamações do cliente (tabela do Painel, a que vale para os motivos dos conceitos), com itemId, tipo, título, explicação, força, se é hipótese, se foi editado por você, as evidências ligadas (id, fonte, trecho curto), as personas ligadas (personas; as propostas, que esperam aprovação, em personasPropostas) e quantos conceitos partiram de cada um; item sem persona ligada não vira motivo; com incluirArquivados, também os arquivados. Reclamação é contra o próprio cliente, não vira motivo e tem \"como responder\".",
    entrada: z.object({ clienteId: id("do cliente"), incluirArquivados: z.boolean().optional() }),
    rotulo: () => "Lendo dores, desejos, objeções e reclamações",
    executar: async ({ clienteId, incluirArquivados }) => {
      await nomeDoCliente(clienteId);
      const lista = [...(await itensAtuais(clienteId)), ...(incluirArquivados ? await itensArquivados(clienteId) : [])];
      const ids = [...new Set(lista.flatMap((i) => i.evidenciaIds))];
      const db = await getDb();
      const evs = ids.length ? await db.select({ id: evidencias.id, fonte: evidencias.fonte, trecho: evidencias.trecho }).from(evidencias).where(inArray(evidencias.id, ids)) : [];
      const porId = new Map(evs.map((e) => [e.id, e]));
      const ligacoes = await ligacoesDoCliente(clienteId);
      const personasDo = (itemId: string, proposta: boolean) => ligacoes.filter((l) => l.itemId === itemId && l.proposta === proposta).map((l) => l.personaId);
      return Promise.all(
        lista.map(async (i) => ({
          itemId: i.id,
          tipo: i.tipo,
          titulo: i.titulo,
          explicacao: i.explicacao,
          forca: i.forca,
          ...(i.hipotese ? { hipotese: true } : {}),
          personas: personasDo(i.id, false),
          ...(personasDo(i.id, true).length ? { personasPropostas: personasDo(i.id, true) } : {}),
          ...(i.tipo === "reclamacao" ? { comoResponder: i.comoResponder } : {}),
          editado: i.editado,
          arquivado: Boolean(i.arquivadoEm),
          conceitos: await conceitosDoItem(clienteId, i.titulo),
          evidencias: i.evidenciaIds.map((e) => ({ id: e, fonte: porId.get(e)?.fonte ?? null, trecho: porId.get(e)?.trecho.slice(0, 160) ?? null })),
        })),
      );
    },
  }),
  definir({
    nome: "criar_item_analise",
    descricao:
      "Cria uma dor, um desejo, uma objeção ou uma reclamação contra o cliente no Painel, a partir de uma ideia do Breno. Antes, procure com buscar_evidencias trechos que mostrem o item (de preferência fala do público) e passe os ids em evidenciaIds: com evidências, a força é calculada pelo código (regra da análise: 3 ou mais falas do público, ou 3 evidências de 2 fontes, é alta; uma só ou só contexto, baixa) e a força enviada só vale sem evidência. Dor, desejo e objeção de força alta e média viram motivos dos conceitos. Mostre ao Breno a força e o porquê.",
    entrada: z.object({
      clienteId: id("do cliente"),
      tipo: z.enum(["dor", "desejo", "objecao", "reclamacao"]),
      titulo: z.string().min(3).describe("Frase curta, como o público diria"),
      explicacao: z.string().describe("O que é e por que importa, em uma ou duas frases"),
      forca: z.enum(["alta", "media", "baixa"]).describe("Só vale sem evidências"),
      comoResponder: z.string().optional().describe("Só em reclamação: como o cliente responde, só com fato do cliente"),
      evidenciaIds: z.array(z.string()).optional().describe("Ids das evidências (buscar_evidencias); vazio = nenhuma"),
    }),
    rotulo: (e) => `Criando ${e.tipo === "objecao" ? "a objeção" : e.tipo === "desejo" ? "o desejo" : `a ${e.tipo === "dor" ? "dor" : "reclamação"}`} “${e.titulo}”`,
    executar: async ({ clienteId, tipo, titulo, explicacao, forca, comoResponder, evidenciaIds }) => {
      await nomeDoCliente(clienteId);
      const itemId = await inserirItem(clienteId, tipo, { titulo: titulo.trim(), explicacao: explicacao.trim(), forca, comoResponder: comoResponder?.trim() || null });
      const ligacao = evidenciaIds?.length ? await gravarLigacaoItem(itemId, evidenciaIds) : null;
      revalidatePath("/clientes/[id]", "layout");
      return {
        itemId,
        forca: ligacao?.depois ?? forca,
        porque: ligacao ? ligacao.porque : "sem evidência ligada: vale a força escolhida",
        ...(ligacao && evidenciaIds && evidenciaIds.length ? { evidenciasLigadas: evidenciaIds.length } : {}),
      };
    },
  }),
  definir({
    nome: "editar_item_analise",
    descricao:
      "Edita uma dor, desejo, objeção ou reclamação do Painel (itemId de ver_itens_analise). Os campos não enviados ficam como estão. Com evidenciaIds, troca as evidências ligadas e a força é recalculada pelo código (a enviada não vale). Mudar a força só quando o Breno pedir. O item fica marcado como editado: a análise seguinte não o troca sem ele ver.",
    entrada: z.object({
      itemId: id("do item"),
      titulo: z.string().min(3).optional(),
      explicacao: z.string().optional(),
      forca: z.enum(["alta", "media", "baixa"]).optional(),
      comoResponder: z.string().optional().describe("Só em reclamação"),
      evidenciaIds: z.array(z.string()).optional().describe("A lista inteira de evidências ligadas (substitui a de hoje)"),
    }),
    rotulo: () => "Editando um item do Painel",
    executar: async ({ itemId, titulo, explicacao, forca, comoResponder, evidenciaIds }) => {
      const db = await getDb();
      const i = await itemDoPainel(itemId);
      const mudar = {
        ...(titulo !== undefined ? { titulo: titulo.trim() } : {}),
        ...(explicacao !== undefined ? { explicacao: explicacao.trim() } : {}),
        ...(forca !== undefined ? { forca } : {}),
        ...(comoResponder !== undefined && i.tipo === "reclamacao" ? { comoResponder: comoResponder.trim() || null } : {}),
      };
      await db.update(itensAnalise).set({ ...mudar, editado: true, atualizadoEm: new Date() }).where(eq(itensAnalise.id, itemId));
      const ligacao = evidenciaIds ? await gravarLigacaoItem(itemId, evidenciaIds) : null;
      revalidatePath("/clientes/[id]", "layout");
      return ligacao ? { ok: true, forcaAntes: ligacao.antes, forcaAgora: ligacao.depois, porque: ligacao.porque } : { ok: true };
    },
  }),
  definir({
    nome: "arquivar_item_analise",
    descricao: "Arquiva uma dor, desejo, objeção ou reclamação do Painel: sai dos motivos dos conceitos (os conceitos que já partiram dela ficam) e volta com reativar_item_analise. Use no lugar de apagar quando o item já foi usado em conceito. Pede o ok do Breno na tela.",
    entrada: z.object({ itemId: id("do item") }),
    rotulo: () => "Arquivando um item do Painel",
    confirmar: async ({ itemId }) => {
      const i = await itemDoPainel(itemId);
      if (i.arquivadoEm) throw new Error("Este item já está arquivado.");
      const n = await conceitosDoItem(i.clienteId, i.titulo);
      return `Arquivar ${NOME_ITEM[i.tipo] ?? i.tipo} “${i.titulo}” (força ${i.forca === "media" ? "média" : i.forca}${n ? `, usada em ${n} conceito(s)` : ""}). Sai dos motivos e volta com “reativar”.`;
    },
    executar: async ({ itemId }) => {
      await arquivarItemAnalise(itemId);
      return { ok: true };
    },
  }),
  definir({
    nome: "ligar_item_persona",
    descricao:
      "Liga uma dor, desejo, objeção ou reclamação (itemId, de ver_itens_analise) a uma persona (personaId, de ver_personas). Um item pode servir a várias personas. Também aprova uma ligação proposta. O conceito só usa os itens ligados à persona dele, e persona sem item ligado não entra no lote. Sem custo.",
    entrada: z.object({ itemId: id("do item"), personaId: id("da persona") }),
    rotulo: () => "Ligando um item a uma persona",
    executar: async ({ itemId, personaId }) => {
      await ligarItemAPersona(itemId, personaId);
      return { ok: true };
    },
  }),
  definir({
    nome: "desligar_item_persona",
    descricao:
      "Desliga um item de uma persona (ou recusa a ligação proposta). A ligação automática por evidência não religa esse par. Sem custo.",
    entrada: z.object({ itemId: id("do item"), personaId: id("da persona") }),
    rotulo: () => "Desligando um item de uma persona",
    executar: async ({ itemId, personaId }) => {
      await desligarItemDaPersona(itemId, personaId);
      return { ok: true };
    },
  }),
  definir({
    nome: "reativar_item_analise",
    descricao: "Traz de volta uma dor, desejo, objeção ou reclamação arquivada (ver_itens_analise com incluirArquivados).",
    entrada: z.object({ itemId: id("do item") }),
    rotulo: () => "Reativando um item do Painel",
    executar: async ({ itemId }) => {
      await reativarItemAnalise(itemId);
      return { ok: true };
    },
  }),
  definir({
    nome: "apagar_item_analise",
    descricao:
      "Apaga de verdade uma dor, desejo, objeção ou reclamação do Painel, sem desfazer. Só quando o Breno pedir para apagar. Se o item já foi usado em conceito, diga isso a ele e ofereça arquivar_item_analise no lugar (os conceitos guardam o texto do motivo, mas a contagem some). Pede o ok do Breno na tela, mostrando o que some.",
    entrada: z.object({ itemId: id("do item") }),
    rotulo: () => "Apagando um item do Painel",
    confirmar: async ({ itemId }) => {
      const i = await itemDoPainel(itemId);
      const n = await conceitosDoItem(i.clienteId, i.titulo);
      return [
        `Apagar ${NOME_ITEM[i.tipo] ?? i.tipo} “${i.titulo}” de vez, com ${i.evidenciaIds.length} evidência(s) ligada(s). Não dá para desfazer.`,
        n ? `Atenção: ${n} conceito(s) partiram deste item. Eles guardam o texto do motivo, mas perdem a ligação. Para guardar o item, recuse e peça para arquivar.` : "Nenhum conceito partiu deste item.",
      ].join(" ");
    },
    executar: async ({ itemId }) => {
      await excluirItemAnalise(itemId);
      return { ok: true, apagado: true };
    },
  }),
  definir({
    nome: "procurar_evidencias",
    descricao:
      "PAGA. Procura nas evidências do cliente (sem notícia e mercado) as falas que mostram uma persona ou uma dor, desejo ou objeção, liga pelo id e recalcula a força pela regra de sempre (o botão \"Procurar evidências de novo\" da gaveta do Painel). Use quando o Breno pedir para procurar as evidências de um item ou persona, ou depois de criar um sem evidências, se ele quiser. Reclamação não passa por esta busca.",
    entrada: z.object({ clienteId: id("do cliente"), alvo: z.enum(["persona", "item"]), alvoId: id("da persona ou do item") }),
    rotulo: () => "Procurando as evidências",
    estimar: async ({ clienteId, alvo, alvoId }) => {
      const { alvos } = await alvosDoPedido([{ tipo: alvo, id: alvoId }]);
      if (alvos.length === 0) throw new Error(alvo === "item" ? "Item não encontrado (reclamação não passa pela busca)." : "Persona não encontrada.");
      const entrada = await entradaDaLigacao(clienteId);
      if (entrada.quantas === 0) throw new Error("Não há evidências coletadas para ligar.");
      return `Procurar as evidências de 1 ${alvo === "persona" ? "persona" : "item"} entre ${entrada.quantas} evidências de ${await nomeDoCliente(clienteId)}, com ${LIGACAO.modelo}: até ${usd(custoMaximoLigacao(entrada, 1))} (API do Claude).`;
    },
    executar: async ({ clienteId, alvo, alvoId }) => {
      const msg = await procurarEvidencias(clienteId, { tipo: alvo, id: alvoId });
      return msg.includes("Procurando") ? { ...(await execucaoIniciada(clienteId, ["ligacao_evidencias"])), mensagem: msg } : { iniciada: false, mensagem: msg };
    },
  }),
  definir({
    nome: "sugerir_personas",
    descricao:
      "PAGA. O \"Sugerir personas\" do Painel: lê o cadastro, o público nas palavras do cliente (uma hipótese entre outras), o produto em foco do Painel com os fatos confirmados e as personas atuais, propõe pelo menos 10 personas mais amplas e liga as evidências de cada uma. Elas chegam como propostas (fora dos conceitos), para o Breno aprovar ou descartar (aprovar_persona_proposta, descartar_persona_proposta). Para outro produto, mude antes o produto em foco (definir_produto_foco).",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Sugerir personas",
    estimar: async ({ clienteId }) => {
      const e = await estimarSugerir(clienteId);
      return `Sugerir personas para ${await nomeDoCliente(clienteId)}${e.produto ? `, com “${e.produto}” em foco` : ", sem produto em foco"}, ligando a ${e.evidencias} evidências, com ${SUGERIR.modelo}: até ${usd(e.maximo)} (API do Claude).`;
    },
    executar: async ({ clienteId }) => {
      await iniciarSugerirPersonas(clienteId);
      return execucaoIniciada(clienteId, ["sugerir_personas"]);
    },
  }),
  definir({
    nome: "aprovar_persona_proposta",
    descricao: "Aprova uma persona proposta pelo \"Sugerir personas\" (proposta: true em ver_personas): ela vira ativa e entra nos conceitos. Pede o ok do Breno na tela.",
    entrada: z.object({ personaId: id("da persona proposta") }),
    rotulo: () => "Aprovando a persona proposta",
    confirmar: async ({ personaId }) => {
      const p = await propostaDoChat(personaId);
      return `Aprovar “${rotuloPersona(p)}” (força ${p.forca === "media" ? "média" : p.forca}): ela vira ativa e passa a entrar na criação de conceitos.`;
    },
    executar: async ({ personaId }) => {
      await aprovarPersona(personaId);
      return { ok: true };
    },
  }),
  definir({
    nome: "descartar_persona_proposta",
    descricao: "Descarta uma persona proposta pelo \"Sugerir personas\": ela sai do Painel e fica guardada como descartada, para o \"Sugerir personas\" não propor de novo (o Breno recupera pela tela). Pede o ok do Breno na tela.",
    entrada: z.object({ personaId: id("da persona proposta") }),
    rotulo: () => "Descartando a persona proposta",
    confirmar: async ({ personaId }) => {
      const p = await propostaDoChat(personaId);
      if (p.descartadaEm) throw new Error("Esta proposta já foi descartada.");
      return `Descartar a proposta “${rotuloPersona(p)}”, com ${p.evidenciaIds.length} evidência(s) ligada(s). Ela sai do Painel e fica em "ver descartadas", de onde pode ser recuperada; o "Sugerir personas" não a propõe de novo.`;
    },
    executar: async ({ personaId }) => {
      await descartarPersona(personaId);
      return { ok: true, descartada: true };
    },
  }),
  definir({
    nome: "definir_produto_foco",
    descricao:
      "Troca o produto em foco do cliente no Painel (produtoId de ver_ficha, ou \"todos\"). Ele vem escolhido na criação de conceitos (só personas e motivos que combinam com ele, e a ficha só dele) e é o produto do \"Sugerir personas\".",
    entrada: z.object({ clienteId: id("do cliente"), produtoId: z.string().describe("Id do produto ativo ou \"todos\"") }),
    rotulo: () => "Trocando o produto em foco",
    executar: async ({ clienteId, produtoId }) => {
      const p = await produtoDoPedidoDoChat(clienteId, produtoId.trim().toLowerCase() === "todos" ? "todos" : produtoId);
      if (produtoId.trim().toLowerCase() !== "todos" && !p) throw new Error("Produto não encontrado.");
      await definirProdutoFoco(clienteId, p?.id ?? null);
      return { ok: true, produtoEmFoco: p?.nome ?? "todos os produtos" };
    },
  }),
  definir({
    nome: "definir_nome_ficticio",
    descricao:
      "Troca o nome fictício de uma persona (\"Seu Antônio\"), o que aparece nas telas e no chat. Não muda o nome da persona (o resumo), que é a chave nos conceitos. Escrito pelo Breno, fica fixo mesmo se o avatar mudar; vazio volta ao automático (pelo gênero e idade do avatar). Não repete nome no cliente.",
    entrada: z.object({ personaId: id("da persona"), nome: z.string().max(60) }),
    rotulo: () => "Trocando o nome fictício",
    executar: async ({ personaId, nome }) => {
      await personaDoCliente(personaId);
      await definirNomeFicticio(personaId, nome);
      revalidatePath("/clientes/[id]", "layout");
      const db = await getDb();
      const [p] = await db.select({ n: personas.nomeFicticio }).from(personas).where(eq(personas.id, personaId));
      return { ok: true, nomeFicticio: p?.n ?? null };
    },
  }),
  definir({
    nome: "substituir_personas",
    descricao: "Troca as personas atuais do cliente pelas da análise mais recente (o botão \"Substituir pelas novas\" da tela). As atuais, inclusive as editadas e as criadas no chat, vão para as arquivadas. Pede o ok do Breno na tela, mostrando o que sai e o que entra.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Substituindo as personas pelas da análise",
    confirmar: async ({ clienteId }) => {
      const db = await getDb();
      const [a] = await db.select().from(analises).where(eq(analises.clienteId, clienteId)).orderBy(desc(analises.criadoEm)).limit(1);
      if (!a) throw new Error("Este cliente ainda não tem análise.");
      const novas = ((a.conteudo as AnaliseGuardada).personas ?? []).map((p) => p.nome);
      const atuais = await personasAtuais(clienteId);
      return [
        `Saem para as arquivadas (${atuais.length}): ${atuais.map((p) => `${p.nome}${p.editada ? " (editada)" : ""}`).join("; ") || "nenhuma"}.`,
        `Entram, da análise de ${a.criadoEm.toISOString().slice(0, 10)} (${novas.length}): ${novas.join("; ") || "nenhuma"}.`,
      ].join("\n");
    },
    executar: async ({ clienteId }) => {
      await substituirPersonas(clienteId);
      return { ok: true, personas: (await personasAtuais(clienteId)).map((p) => p.nome) };
    },
  }),
  definir({
    nome: "limpar_aprendizado_de_formato",
    descricao: "Tira do aprendizado de formatos todas as escolhas de formato feitas até agora neste cliente (as próximas sugestões deixam de usá-las). Conceitos e roteiros ficam. Pede o ok do Breno na tela.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Limpando o aprendizado de formato",
    confirmar: async ({ clienteId }) => {
      const nome = await nomeDoCliente(clienteId);
      const escolhas = (await escolhasDeFormato(clienteId)).filter((e) => e.doCliente).length;
      return `Tirar do aprendizado as ${escolhas} escolha(s) de formato de ${nome}. As de outros clientes continuam; conceitos e roteiros ficam.`;
    },
    executar: async ({ clienteId }) => {
      await limparAprendizadoDeFormato(clienteId);
      return { ok: true };
    },
  }),
  definir({
    nome: "salvar_produto",
    descricao: "Cria (sem produtoId) ou renomeia e descreve (com produtoId) um produto ou plano da ficha do cliente.",
    entrada: z.object({ clienteId: id("do cliente"), produtoId: id("do produto").optional(), nome: z.string().min(2), descricao: z.string().optional() }),
    rotulo: (e) => `Salvando o produto “${e.nome}”`,
    executar: async ({ clienteId, produtoId, nome, descricao }) => {
      const form = new FormData();
      form.set("nome", nome);
      if (descricao !== undefined) form.set("descricao", descricao);
      else if (produtoId) form.set("descricao", (await fichaDoCliente(clienteId)).produtos.find((p) => p.id === produtoId)?.descricao ?? "");
      await salvarProduto(clienteId, produtoId ?? null, form);
      return { ok: true };
    },
  }),
  definir({
    nome: "definir_produto_ativo",
    descricao: "Ativa ou desativa um produto da ficha. Produto desativado não entra na criação de conceitos.",
    entrada: z.object({ produtoId: id("do produto"), ativo: z.boolean() }),
    rotulo: (e) => (e.ativo ? "Ativando o produto" : "Desativando o produto"),
    executar: async ({ produtoId, ativo }) => {
      await definirProdutoAtivo(produtoId, ativo);
      return { ok: true };
    },
  }),
  definir({
    nome: "salvar_estrutura",
    descricao:
      "Cria (sem estruturaId) ou edita uma estrutura narrativa de vídeo: nome, quando usar, partes (rótulo e instrução; a última é o CTA) e os ids dos formatos de forma própria que combinam com ela.",
    entrada: z.object({
      estruturaId: id("da estrutura").optional(),
      nome: z.string().min(2),
      descricao: z.string().describe("Quando usar"),
      partes: z.array(z.object({ rotulo: z.string(), instrucao: z.string() })).min(2),
      formatosEquivalentes: z.array(z.string()).describe("Ids de formatos de forma própria"),
    }),
    rotulo: (e) => `Salvando a estrutura “${e.nome}”`,
    executar: async ({ estruturaId, ...dados }) => {
      await salvarEstrutura(estruturaId ?? null, dados);
      return { ok: true };
    },
  }),
  definir({
    nome: "definir_estrutura_ativa",
    descricao: "Ativa ou desativa uma estrutura narrativa. Desativada, não entra na criação de conceitos; os conceitos que apontam para ela continuam.",
    entrada: z.object({ estruturaId: id("da estrutura"), ativa: z.boolean() }),
    rotulo: (e) => (e.ativa ? "Ativando a estrutura" : "Desativando a estrutura"),
    executar: async ({ estruturaId, ativa }) => {
      await definirEstruturaAtiva(estruturaId, ativa);
      return { ok: true };
    },
  }),
  definir({
    nome: "definir_referencia_ativa",
    descricao: "Ativa ou desativa um roteiro de referência (desativado, não vai para a escrita). Referência que vem do Obsidian não muda por aqui: é só leitura.",
    entrada: z.object({ referenciaId: id("da referência"), ativa: z.boolean() }),
    rotulo: (e) => (e.ativa ? "Ativando a referência" : "Desativando a referência"),
    executar: async ({ referenciaId, ativa }) => {
      await definirReferenciaAtiva(referenciaId, ativa);
      return { ok: true };
    },
  }),
  definir({
    nome: "sincronizar_obsidian",
    descricao: "Lê a pasta de roteiros do Obsidian (a mesma da tela Formatos) e atualiza os roteiros de referência. Local e sem custo. Devolve quantas notas foram criadas, atualizadas e removidas e os avisos.",
    entrada: z.object({}),
    rotulo: () => "Sincronizando a base do Obsidian",
    executar: async () => sincronizarObsidianAcao(),
  }),
  definir({
    nome: "ver_formatos_sem_referencia",
    descricao: "Os formatos de anúncio ativos que não têm roteiro de referência ativo (a escrita não tem roteiro para imitar neles) e quantas referências gerais existem.",
    entrada: z.object({}),
    rotulo: () => "Procurando formatos sem referência",
    executar: async () => formatosSemReferencia(),
  }),
  definir({
    nome: "ver_nomes_do_anuncio",
    descricao: "O código do anúncio (SIGLA-L<lote>-C<ordem>-v<versão>) e os 3 nomes sugeridos (um por gancho) do roteiro mais recente de um conceito, ou de uma versão.",
    entrada: z.object({ conceitoId: id("do conceito"), versao: z.number().int().min(1).optional() }),
    rotulo: () => "Montando o código e os nomes do anúncio",
    executar: async ({ conceitoId, versao }) => nomesDeAnuncio(conceitoId, versao),
  }),
  definir({
    nome: "trocar_sigla",
    descricao: "Define ou troca a sigla do cliente no código dos anúncios (2 a 5 letras ou números, começando por letra). Com roteiros já escritos, a antiga fica guardada e continua aceita na leitura dos nomes. Pede o ok do Breno na tela.",
    entrada: z.object({ clienteId: id("do cliente"), sigla: z.string().min(2).max(5) }),
    rotulo: (e) => `Trocando a sigla para ${e.sigla.toUpperCase()}`,
    confirmar: async ({ clienteId, sigla }) => {
      const db = await getDb();
      const [c] = await db.select({ nome: clientes.nome, sigla: clientes.sigla }).from(clientes).where(eq(clientes.id, clienteId));
      if (!c) throw new Error("Cliente não encontrado.");
      const travada = Boolean(c.sigla) && (await siglaTravada(clienteId));
      return `Sigla de ${c.nome}: hoje ${c.sigla ?? "nenhuma"}, nova ${sigla.toUpperCase()}.${travada ? `\nJá há roteiros com o código ${c.sigla}: os nomes novos saem com ${sigla.toUpperCase()}, e ${c.sigla} continua aceita na leitura dos nomes da Meta.` : ""}`;
    },
    executar: async ({ clienteId, sigla }) => {
      const r = await salvarSigla(clienteId, sigla, true);
      if (r.erro) throw new Error(r.erro);
      return { sigla: r.sigla };
    },
  }),
  definir({
    nome: "comparar_lotes",
    descricao:
      "Compara dois lotes de criativos: pedido (quantidade, mídias, exploração, persona e gancho fixos), conceitos por status, variedade (motivos, tipos e força, personas, estruturas, formatos, mecanismos, CTAs, produtos, sem ligação, exploração, falas encontradas), roteiros (status, regras que falharam, motivos de reprovação, custo) e o custo da criação. Devolve os dois resumos para você comparar com o Breno.",
    entrada: z.object({ loteA: id("do primeiro lote"), loteB: id("do segundo lote") }),
    rotulo: () => "Comparando os dois lotes",
    executar: async ({ loteA, loteB }) => compararLotes(loteA, loteB),
  }),
  definir({
    nome: "exportar_roteiros",
    descricao: "Exporta para um arquivo Markdown em \"Claude outputs/\" a versão mais recente dos roteiros de um ou mais lotes do mesmo cliente, com status, checagem e código. Só lê o banco. Devolve o caminho do arquivo.",
    entrada: z.object({ loteIds: z.array(id("do lote")).min(1).max(10) }),
    rotulo: () => "Exportando os roteiros",
    executar: async ({ loteIds }) => exportarRoteiros(loteIds),
  }),
  definir({
    nome: "ver_fontes_coleta",
    descricao: "Os termos e endereços de coleta guardados no cliente (YouTube, Reclame Aqui, Google, páginas da Meta), os mesmos do cartão \"Coletar pesquisa\".",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Lendo as fontes de coleta",
    executar: async ({ clienteId }) => {
      const db = await getDb();
      const [c] = await db.select({ fontes: clientes.fontesColeta }).from(clientes).where(eq(clientes.id, clienteId));
      if (!c) throw new Error("Cliente não encontrado.");
      return c.fontes ?? {};
    },
  }),
  definir({
    nome: "salvar_fontes_coleta",
    descricao:
      "Guarda os termos e endereços de coleta do cliente. Só as fontes enviadas mudam; cada fonte enviada vai inteira (leia antes com ver_fontes_coleta). YouTube: termos e links. Reclame Aqui e Google: endereços do cliente, dos concorrentes e quantidade por endereço. Meta: páginas do Facebook (nome e link).",
    entrada: z.object({
      clienteId: id("do cliente"),
      youtube: z.object({ termos: z.array(z.string()), links: z.array(z.string()) }).optional(),
      reclame_aqui: z.object({ doCliente: z.array(z.string()), concorrentes: z.array(z.string()), quantidade: z.number().int().min(1) }).optional(),
      google: z.object({ doCliente: z.array(z.string()), concorrentes: z.array(z.string()), quantidade: z.number().int().min(1) }).optional(),
      meta: z.object({ paginas: z.array(z.object({ nome: z.string(), url: z.string() })) }).optional(),
    }),
    rotulo: () => "Guardando as fontes de coleta",
    executar: async ({ clienteId, ...novas }) => {
      const db = await getDb();
      const [c] = await db.select({ fontes: clientes.fontesColeta }).from(clientes).where(eq(clientes.id, clienteId));
      if (!c) throw new Error("Cliente não encontrado.");
      const enviadas = Object.fromEntries(Object.entries(novas).filter(([, v]) => v !== undefined));
      await salvarFontesColeta(clienteId, { ...((c.fontes as object | null) ?? {}), ...enviadas });
      revalidatePath("/clientes/[id]", "layout");
      const [depois] = await db.select({ fontes: clientes.fontesColeta }).from(clientes).where(eq(clientes.id, clienteId));
      return { guardado: depois?.fontes, aviso: "Endereço inválido (página do Facebook fora do padrão, por exemplo) é descartado: confira o que voltou." };
    },
  }),
  definir({
    nome: "refazer_ficha_formato",
    descricao:
      "PAGA. O botão \"Refazer a ficha\" da tela Formatos: anota os roteiros de referência do formato que ainda não têm anotação e reescreve a ficha de padrões dele, seguindo as referências quando a descrição do formato discordar (a ficha aponta as diferenças). Copia a ficha de hoje para data/copias-obsidian antes. Precisa de 2 roteiros de vídeo ou mais do formato no Obsidian.",
    entrada: z.object({ formatoId: id("do formato de anúncio") }),
    rotulo: () => "Refazendo a ficha do formato",
    estimar: async ({ formatoId }) => {
      const p = await estimarRefazerFicha(formatoId);
      return `Refazer a ficha do formato ${p.formato}: até ${usd(p.tetoUsd)} (API do Claude). ${p.anotar ? `Anota ${p.anotar} roteiro(s) sem anotação e reescreve` : "Reescreve"} a ficha com ${p.roteiros} roteiros; a ficha de hoje vai para data/copias-obsidian.`;
    },
    executar: async ({ formatoId }) => {
      const { id: curadoriaId } = await iniciarRefazerFicha(formatoId);
      return { curadoriaId, situacao: "começou; a ficha nova aparece na tela Formatos ao terminar" };
    },
  }),
  definir({
    nome: "buscar_fontes_com_o_claude",
    descricao:
      "PAGA. O botão \"Buscar as fontes com o Claude\": o Claude busca os termos do YouTube, os concorrentes e os endereços de Reclame Aqui, Google e páginas do Facebook, uma empresa por vez, e guarda nas fontes de coleta para o Breno conferir. Exige o que o cliente vende preenchido.",
    entrada: z.object({ clienteId: id("do cliente") }),
    rotulo: () => "Busca das fontes de coleta",
    estimar: async ({ clienteId }) => `Buscar as fontes de coleta de ${await nomeDoCliente(clienteId)} com o Claude: até ${usd(PREPARO_FONTES.tetoUsd)} (API do Claude, com buscas).`,
    executar: async ({ clienteId }) => {
      await iniciarPreparoFontes(clienteId);
      return execucaoIniciada(clienteId, ["preparo_fontes"]);
    },
  }),
];

const PELO_NOME = new Map(FERRAMENTAS.map((f) => [f.nome, f]));

export function ferramenta(nome: string): Ferramenta | null {
  return PELO_NOME.get(nome) ?? null;
}

// Definições no formato da API. O resultado é o mesmo a cada chamada (ordem e textos fixos).
export function ferramentasParaApi() {
  return FERRAMENTAS.map((f) => {
    const { $schema: _s, ...esquema } = z.toJSONSchema(f.entrada) as Record<string, unknown>;
    void _s;
    return { name: f.nome, description: f.descricao, input_schema: esquema as { type: "object"; [k: string]: unknown } };
  });
}

// Confere a entrada que o Claude mandou. Erro vira texto para ele corrigir.
export function validarEntrada(f: Ferramenta, entrada: unknown): { ok: true; dados: unknown } | { ok: false; erro: string } {
  const r = f.entrada.safeParse(entrada ?? {});
  if (r.success) return { ok: true, dados: r.data };
  return { ok: false, erro: `Entrada inválida: ${r.error.issues.map((i) => `${i.path.join(".") || "entrada"}: ${i.message}`).join("; ")}` };
}

export function resultadoComoTexto(valor: unknown): string {
  const texto = typeof valor === "string" ? valor : JSON.stringify(valor, null, 1);
  return texto.length > LIMITE_RESULTADO
    ? `${texto.slice(0, LIMITE_RESULTADO)}\n[cortado: o resultado tinha ${texto.length} caracteres; refine o pedido para ver o resto]`
    : texto;
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/chat-ferramentas.ts");
