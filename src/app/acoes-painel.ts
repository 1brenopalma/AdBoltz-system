"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, execucoes, itensAnalise, personas, produtos } from "@/db/schema";
import { salvarPersona } from "@/app/acoes-personas";
import { novaExecucao } from "@/lib/execucao-util";
import { alvosDoPedido, custoMaximoLigacao, entradaDaLigacao, executarLigacao, gravarLigacaoItem, gravarLigacaoPersona, LIGACAO, type AlvoGuardado } from "@/lib/ligar-evidencias";
import { estimarSugerir, executarSugerirPersonas, SUGERIR } from "@/lib/sugerir-personas";
import { NIVEIS_CONSCIENCIA } from "@/lib/conceitos";
import { importarItensDaAnalise, inserirItem, TIPOS_ITEM_ANALISE, type TipoItemAnalise } from "@/lib/itens-analise";
import { criarPersonaDoChat } from "@/lib/persona-chat";
import { TIPOS_MOTIVACAO, type TipoMotivacao } from "@/lib/apoio-persona";
import { aprovarLigacao, aprovarLigacoesPropostas, desligarItemPersona, ligarItemPersona } from "@/lib/itens-personas";
import { estimarLigarPersonas, executarLigarPersonas, LIGAR_PERSONAS } from "@/lib/ligar-itens-personas";

// Ações do Painel do cliente (D76): produto em foco, criar e apagar personas, e editar, criar, arquivar e apagar
// dores, desejos, objeções e reclamações (tabela itens_analise). Sem custo, menos as que começam uma execução paga:
// a ligação automática de evidências (ao salvar com "ligar" marcado, ou pelo botão) e o "Sugerir personas".
// Editar persona, ativar, arquivar e reativar continuam em acoes-personas.ts.

const FORCAS = ["alta", "media", "baixa"];
const revalidar = () => revalidatePath("/clientes/[id]", "layout");

export async function definirProdutoFoco(clienteId: string, produtoId: string | null) {
  const db = await getDb();
  if (produtoId) {
    const [p] = await db.select({ id: produtos.id }).from(produtos).where(and(eq(produtos.id, produtoId), eq(produtos.clienteId, clienteId)));
    if (!p) throw new Error("Produto não encontrado na ficha deste cliente.");
  }
  await db.update(clientes).set({ produtoFocoId: produtoId }).where(eq(clientes.id, clienteId));
  revalidar();
}

// Persona nova pela tela: mesma regra da criada pelo chat. Sem evidência ligada, nasce com força baixa e hipótese;
// o Breno ajusta depois. Nasce "editada", para a análise seguinte não trocá-la sem ele ver (D68).
export async function criarPersona(clienteId: string, form: FormData) {
  const campo = (n: string) => String(form.get(n) ?? "").trim();
  const nome = campo("nome");
  const quem = campo("quem");
  if (!nome || !quem) throw new Error("Preencha o nome e quem é.");
  const consciencia = campo("consciencia") || NIVEIS_CONSCIENCIA[1];
  if (!(NIVEIS_CONSCIENCIA as readonly string[]).includes(consciencia)) throw new Error("Escolha o nível de consciência.");
  const tipo = campo("tipoMotivacao");
  if (tipo && !(tipo in TIPOS_MOTIVACAO)) throw new Error("Tipo de motivação desconhecido.");
  const nova = await criarPersonaDoChat(
    clienteId,
    {
      nome,
      quem,
      quer: campo("quer"),
      trava: campo("trava"),
      consciencia,
      motivacao: campo("motivacao") || null,
      tipoMotivacao: (tipo || null) as TipoMotivacao | null,
      gatilho: campo("gatilho") || null,
    },
    [],
    [],
    null,
  );
  revalidar();
  if (form.get("ligar") === "1") return comecarLigacao(clienteId, [{ tipo: "persona", id: nova.personaId }]);
}

// Apaga de verdade (D44). Os conceitos que a usaram guardam o nome e perdem só a ligação (persona_id fica nulo).
export async function excluirPersona(id: string) {
  const db = await getDb();
  const [p] = await db.select({ id: personas.id }).from(personas).where(eq(personas.id, id));
  if (!p) throw new Error("Persona não encontrada.");
  // D79: os itens novos propostos junto dela (ainda não aprovados) vão junto.
  await db.delete(itensAnalise).where(and(eq(itensAnalise.personaPropostaId, id), eq(itensAnalise.proposta, true)));
  await db.delete(personas).where(eq(personas.id, id));
  revalidar();
}

async function doItem(id: string) {
  const db = await getDb();
  const [i] = await db.select().from(itensAnalise).where(eq(itensAnalise.id, id));
  if (!i) throw new Error("Item não encontrado.");
  return i;
}

function camposDoItem(form: FormData, tipo: string) {
  const campo = (n: string) => String(form.get(n) ?? "").trim();
  const titulo = campo("titulo");
  const forca = campo("forca");
  if (!titulo) throw new Error("Dê um título ao item.");
  if (!FORCAS.includes(forca)) throw new Error("Escolha a força.");
  return {
    titulo,
    explicacao: campo("explicacao"),
    forca,
    ...(tipo === "reclamacao" ? { comoResponder: campo("comoResponder") || null } : {}),
  };
}

export async function salvarItemAnalise(id: string, form: FormData) {
  const i = await doItem(id);
  const db = await getDb();
  await db
    .update(itensAnalise)
    .set({ ...camposDoItem(form, i.tipo), editado: true, atualizadoEm: new Date() })
    .where(eq(itensAnalise.id, id));
  revalidar();
  if (form.get("ligar") === "1" && i.tipo !== "reclamacao") return comecarLigacao(i.clienteId, [{ tipo: "item", id }]);
}

// Editar persona pela gaveta do Painel: salva e, com "ligar" marcado, procura as evidências de novo.
export async function salvarPersonaDoPainel(id: string, form: FormData) {
  await salvarPersona(id, form);
  if (form.get("ligar") !== "1") return;
  const db = await getDb();
  const [p] = await db.select({ clienteId: personas.clienteId }).from(personas).where(eq(personas.id, id));
  if (p) return comecarLigacao(p.clienteId, [{ tipo: "persona", id }]);
}

// Item novo do Breno: entra no fim do tipo, sem evidência ligada, já "editado".
export async function criarItemAnalise(clienteId: string, tipo: TipoItemAnalise, form: FormData) {
  if (!(tipo in TIPOS_ITEM_ANALISE)) throw new Error("Tipo desconhecido.");
  const novoId = await inserirItem(clienteId, tipo, camposDoItem(form, tipo));
  revalidar();
  if (form.get("ligar") === "1" && tipo !== "reclamacao") return comecarLigacao(clienteId, [{ tipo: "item", id: novoId }]);
}

export async function arquivarItemAnalise(id: string) {
  const i = await doItem(id);
  if (i.arquivadoEm) throw new Error("Este item já está arquivado.");
  const db = await getDb();
  await db.update(itensAnalise).set({ arquivadoEm: new Date(), atualizadoEm: new Date() }).where(eq(itensAnalise.id, id));
  revalidar();
}

export async function reativarItemAnalise(id: string) {
  await doItem(id);
  const db = await getDb();
  await db.update(itensAnalise).set({ arquivadoEm: null, atualizadoEm: new Date() }).where(eq(itensAnalise.id, id));
  revalidar();
}

// Apaga de verdade (D44). Conceitos que partiram do item guardam o texto do motivo; só a contagem do Painel some.
export async function excluirItemAnalise(id: string) {
  await doItem(id);
  const db = await getDb();
  await db.delete(itensAnalise).where(eq(itensAnalise.id, id));
  revalidar();
}

// Troca os itens atuais pelos da análise mais recente; os atuais vão para os arquivados.
export async function substituirItensAnalise(clienteId: string) {
  await importarItensDaAnalise(clienteId);
  revalidar();
}

// ---------- Ligação automática de evidências (D76) ----------

async function execucaoRodando(clienteId: string) {
  const db = await getDb();
  const [rodando] = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, clienteId), eq(execucoes.status, "rodando")))
    .limit(1);
  return Boolean(rodando);
}

// Começa a execução paga que procura as evidências dos alvos. Devolve o que dizer na tela (sem lançar: o que foi
// salvo antes continua salvo).
async function comecarLigacao(clienteId: string, alvos: AlvoGuardado[]): Promise<string> {
  if (!process.env.ANTHROPIC_API_KEY) return "Salvo. A busca de evidências não começou: falta a chave ANTHROPIC_API_KEY no .env.local.";
  if (await execucaoRodando(clienteId)) return "Salvo. A busca de evidências não começou porque outra execução está rodando; quando ela acabar, use \"Procurar evidências de novo\".";
  const { alvos: validos } = await alvosDoPedido(alvos);
  if (validos.length === 0) return "Salvo.";
  const entrada = await entradaDaLigacao(clienteId);
  if (entrada.quantas === 0) return "Salvo. Não há evidências coletadas para ligar.";
  const db = await getDb();
  const [execucao] = await novaExecucao(db, {
    clienteId,
    tipo: "ligacao_evidencias",
    status: "rodando",
    modelo: LIGACAO.modelo,
    parametros: { alvos, tetoUsd: custoMaximoLigacao(entrada, validos.length), evidencias: entrada.quantas },
  });
  after(() => executarLigacao(execucao.id));
  revalidar();
  return "Salvo. Procurando as evidências; a força nova aparece quando terminar.";
}

// Botão "Procurar evidências de novo" da gaveta.
export async function procurarEvidencias(clienteId: string, alvo: AlvoGuardado): Promise<string> {
  return comecarLigacao(clienteId, [alvo]);
}

// Tirar ou acrescentar uma fala à mão (sem custo): grava a lista e recalcula a força pela regra de sempre.
export async function definirEvidenciasPersona(id: string, evidenciaIds: string[], compraIds: string[]) {
  await gravarLigacaoPersona(id, evidenciaIds, compraIds.filter((c) => evidenciaIds.includes(c)));
  revalidar();
}
export async function definirEvidenciasItem(id: string, evidenciaIds: string[]) {
  await gravarLigacaoItem(id, evidenciaIds);
  revalidar();
}

// ---------- "Sugerir personas" (D76, item 4) ----------

export async function iniciarSugerirPersonas(clienteId: string) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  if (await execucaoRodando(clienteId)) throw new Error("Já há uma execução rodando para este cliente.");
  const estimativa = await estimarSugerir(clienteId);
  const db = await getDb();
  const [execucao] = await novaExecucao(db, {
    clienteId,
    tipo: "sugerir_personas",
    status: "rodando",
    modelo: SUGERIR.modelo,
    parametros: { tetoUsd: estimativa.maximo, produto: estimativa.produto, evidencias: estimativa.evidencias, comPublico: estimativa.temPublico },
  });
  after(() => executarSugerirPersonas(execucao.id));
  revalidar();
}

async function daProposta(id: string) {
  const db = await getDb();
  const [p] = await db.select().from(personas).where(eq(personas.id, id));
  if (!p) throw new Error("Persona não encontrada.");
  if (!p.proposta) throw new Error("Esta persona não é uma proposta.");
  return p;
}

// Itens novos propostos junto de personas propostas (D79): valem quando a persona é aprovada e vão para os
// descartados quando ela é descartada.
async function itensDaPropostaValem(personaIds: string[]) {
  if (!personaIds.length) return;
  const db = await getDb();
  await db
    .update(itensAnalise)
    .set({ proposta: false, atualizadoEm: new Date() })
    .where(and(inArray(itensAnalise.personaPropostaId, personaIds), eq(itensAnalise.proposta, true), isNull(itensAnalise.arquivadoEm)));
}
async function itensDaPropostaDescartados(personaIds: string[], agora: Date) {
  if (!personaIds.length) return;
  const db = await getDb();
  await db
    .update(itensAnalise)
    .set({ descartadoEm: agora, arquivadoEm: agora, atualizadoEm: agora })
    .where(and(inArray(itensAnalise.personaPropostaId, personaIds), eq(itensAnalise.proposta, true), isNull(itensAnalise.arquivadoEm)));
}

// Aprovar: a proposta vira persona ativa e entra nos conceitos.
export async function aprovarPersona(id: string) {
  const p = await daProposta(id);
  if (p.descartadaEm) throw new Error("Esta proposta foi descartada: recupere antes de aprovar.");
  const db = await getDb();
  await db.update(personas).set({ proposta: false, ativa: true, atualizadoEm: new Date() }).where(eq(personas.id, id));
  await itensDaPropostaValem([id]);
  revalidar();
}

// Descartar: a proposta sai do Painel, dos conceitos e das contagens, mas fica guardada como descartada (com a data),
// para o "Sugerir personas" não propor a mesma ideia de novo. Até 2026-12-03, descartar apagava.
export async function descartarPersona(id: string) {
  const p = await daProposta(id);
  if (p.descartadaEm) throw new Error("Esta proposta já foi descartada.");
  const db = await getDb();
  const agora = new Date();
  await db.update(personas).set({ descartadaEm: agora, arquivadaEm: agora, ativa: false, atualizadoEm: agora }).where(eq(personas.id, id));
  await itensDaPropostaDescartados([id], agora);
  revalidar();
}

// Aprovar ou descartar de uma vez todas as propostas atuais do cliente (D76, 2026-12-03: "Aprovar todas" e "Descartar
// todas" no topo de "Para revisar", sempre depois da confirmação na tela). Devolve quantas mudaram.
const ehPropostaAtual = (clienteId: string) => and(eq(personas.clienteId, clienteId), eq(personas.proposta, true), isNull(personas.arquivadaEm));

export async function aprovarTodasPropostas(clienteId: string): Promise<number> {
  const db = await getDb();
  const feitas = await db.update(personas).set({ proposta: false, ativa: true, atualizadoEm: new Date() }).where(ehPropostaAtual(clienteId)).returning({ id: personas.id });
  await itensDaPropostaValem(feitas.map((f) => f.id));
  revalidar();
  return feitas.length;
}

export async function descartarTodasPropostas(clienteId: string): Promise<number> {
  const db = await getDb();
  const agora = new Date();
  const feitas = await db
    .update(personas)
    .set({ descartadaEm: agora, arquivadaEm: agora, ativa: false, atualizadoEm: agora })
    .where(ehPropostaAtual(clienteId))
    .returning({ id: personas.id });
  await itensDaPropostaDescartados(feitas.map((f) => f.id), agora);
  revalidar();
  return feitas.length;
}

// Recuperar uma descartada: volta a ser proposta, esperando o "Aprovar" ou o "Descartar".
export async function recuperarPersona(id: string) {
  const p = await daProposta(id);
  if (!p.descartadaEm) throw new Error("Esta proposta não está descartada.");
  const db = await getDb();
  // Duas personas atuais com o mesmo nome confundiriam a ligação com os conceitos (a regra de reativarPersona).
  const atuais = await db
    .select({ nome: personas.nome })
    .from(personas)
    .where(and(eq(personas.clienteId, p.clienteId), isNull(personas.arquivadaEm), ne(personas.id, id)));
  if (atuais.some((a) => a.nome.trim().toLowerCase() === p.nome.trim().toLowerCase())) throw new Error("Já existe outra persona com esse nome.");
  await db.update(personas).set({ descartadaEm: null, arquivadaEm: null, ativa: false, atualizadoEm: new Date() }).where(eq(personas.id, id));
  // D79: os itens novos dela voltam como propostos.
  await db
    .update(itensAnalise)
    .set({ descartadoEm: null, arquivadoEm: null, atualizadoEm: new Date() })
    .where(and(eq(itensAnalise.personaPropostaId, id), isNotNull(itensAnalise.descartadoEm)));
  revalidar();
}

// ---------- Dores, desejos e objeções ligados a personas (D79) ----------

export async function ligarItemAPersona(itemId: string, personaId: string) {
  await ligarItemPersona(itemId, personaId, "breno");
  revalidar();
}

export async function desligarItemDaPersona(itemId: string, personaId: string) {
  await desligarItemPersona(itemId, personaId);
  revalidar();
}

// Aprovar uma ligação proposta pelo "Ligar com o Claude" (recusar é desligar).
export async function aprovarLigacaoItem(itemId: string, personaId: string) {
  await aprovarLigacao(itemId, personaId);
  revalidar();
}

export async function aprovarTodasLigacoes(clienteId: string): Promise<number> {
  const n = await aprovarLigacoesPropostas(clienteId);
  revalidar();
  return n;
}

// "Ligar com o Claude" (pago): os itens sem persona, com a estimativa mostrada antes na tela.
export async function iniciarLigarPersonas(clienteId: string) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta a chave ANTHROPIC_API_KEY no arquivo .env.local.");
  if (await execucaoRodando(clienteId)) throw new Error("Já há uma execução rodando para este cliente.");
  const estimativa = await estimarLigarPersonas(clienteId);
  if (!estimativa.itens) throw new Error("Nenhum item sem persona.");
  const db = await getDb();
  const [execucao] = await novaExecucao(db, {
    clienteId,
    tipo: "ligacao_itens_personas",
    status: "rodando",
    modelo: LIGAR_PERSONAS.modelo,
    parametros: { tetoUsd: estimativa.maximo, itens: estimativa.itens, personas: estimativa.personas },
  });
  after(() => executarLigarPersonas(execucao.id));
  revalidar();
}
