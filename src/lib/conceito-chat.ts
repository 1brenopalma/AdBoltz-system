import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, clientes, conceitos, evidencias, lotes, produtos, type Conceito } from "@/db/schema";
import type { AnaliseGuardada } from "@/lib/analise";
import { combina, motivosEFicha, type PedidoLote } from "@/lib/conceitos";
import { listarEstruturas } from "@/lib/estrutura";
import { listarFormatosAnuncio, serveParaMidia } from "@/lib/formato-anuncio";
import { normalizarFormaCta } from "@/lib/formas-cta";
import { aberturaComRotulo, normalizarMecanismo } from "@/lib/mecanismos";
import { palavrasInternas } from "@/lib/palavras-internas";
import { analiseComPersonasDoCliente, combinaComProduto, personasAtuais, type PersonaDoPedido } from "@/lib/personas";

// Conceito criado ou editado pelo chat com todos os campos do conceito de hoje (D71, item 5) e as mesmas conferências
// do lote (`executarConceitos` e `conferirLote` em src/lib/conceitos.ts):
// - recusa o que o lote também não aceitaria: motivo fora da lista, produto fora da ficha, item da ligação que não
//   pode ser prometido ou é de outro produto, estrutura inativa ou fora de vídeo, formato que não serve à mídia ou
//   não combina com a estrutura, mecanismo e forma de CTA fora das listas fixas, código de evidência que não existe;
// - avisa o que o lote avisa: fala que abre não encontrada no trecho, gancho com rótulo e dois-pontos, palavras
//   internas, sem ligação, motivo repetido no lote, persona hipótese fora da exploração (só aviso: no chat, o pedido
//   do Breno vale acima da regra), exploração com motivo que não é de força média.
// Motivo, tipo, força e origem vêm da lista (ver_motivos), não do chat.

export type CamposConceito = {
  midia: string;
  formatoAnuncioId: string | null;
  formatoSugeridoId: string | null;
  estruturaId: string | null;
  personaId: string | null;
  duracao: string | null;
  publico: string;
  consciencia: string;
  angulo: string;
  situacao: string | null;
  provaAMostrar: string | null;
  falaQueAbre: string | null;
  falaQueAbreEvidencia: string | null;
  portaVoz: string | null;
  tipoGancho: string;
  inicioGancho: string;
  formaCta: string | null;
  promessa: string;
  evidencias: string[];
  porque: string;
  motivo: string | null; // código da lista (M1...)
  produtoId: string | null;
  ligacao: string | null;
  ligacaoItens: string[];
  rotuloPersona: string | null;
  rotuloMotivo: string | null;
  exploracao: boolean;
};

// Produto em foco do conceito pelo chat (D76, fatia 5): o do lote, quando houver (lote antigo sem ele = todos); sem
// lote, o produto em foco do cliente no Painel, se ainda estiver ativo.
export async function produtoDoContexto(clienteId: string, lote: { pedido: unknown } | null): Promise<{ id: string; nome: string } | null> {
  const db = await getDb();
  const id = lote
    ? ((lote.pedido as PedidoLote | null)?.produtoFocoId ?? null)
    : ((await db.select({ foco: clientes.produtoFocoId }).from(clientes).where(eq(clientes.id, clienteId)))[0]?.foco ?? null);
  if (!id) return null;
  const [p] = await db.select({ id: produtos.id, nome: produtos.nome, ativo: produtos.ativo }).from(produtos).where(eq(produtos.id, id));
  return p && (lote || p.ativo) ? { id: p.id, nome: p.nome } : null;
}

async function analiseDoLote(clienteId: string, loteId: string | null) {
  const db = await getDb();
  const [lote] = loteId ? await db.select().from(lotes).where(eq(lotes.id, loteId)) : [];
  if (loteId && (!lote || lote.clienteId !== clienteId)) throw new Error("Lote não encontrado neste cliente.");
  const [a] = lote?.analiseId
    ? await db.select().from(analises).where(eq(analises.id, lote.analiseId))
    : await db.select().from(analises).where(eq(analises.clienteId, clienteId)).orderBy(desc(analises.criadoEm)).limit(1);
  if (!a) throw new Error("O cliente ainda não tem análise. Sem ela não há evidências nem motivos para o conceito.");
  const produto = await produtoDoContexto(clienteId, lote ?? null);
  return { analiseId: a.id, produto, conteudo: await analiseComPersonasDoCliente(clienteId, a.conteudo as AnaliseGuardada, { produtoId: produto?.id }) };
}

// A lista de motivos (M1, M2...) como a criação de conceitos a monta para este cliente (e lote, quando houver), só com
// os que combinam com o produto em foco (do lote, ou do cliente sem lote; D76, fatia 5).
export async function motivosParaOChat(clienteId: string, loteId: string | null, personaId?: string | null) {
  const { conteudo, produto } = await analiseDoLote(clienteId, loteId);
  const { motivos } = await motivosEFicha(clienteId, conteudo, loteId ?? undefined, { soPersonaId: personaId ?? null, produtoId: produto?.id });
  return { motivos, produto };
}

// Confere e converte os campos enviados. `atual`: o conceito antes da edição (os campos não enviados ficam como estão).
export async function conferirCamposDoConceito(
  clienteId: string,
  loteId: string | null,
  campos: Partial<CamposConceito>,
  atual: Conceito | null,
): Promise<{ valores: Partial<typeof conceitos.$inferInsert>; avisos: string[]; analiseId: string }> {
  const { analiseId, conteudo, produto: foco } = await analiseDoLote(clienteId, loteId);
  const db = await getDb();
  const avisos: string[] = [];
  const valores: Partial<typeof conceitos.$inferInsert> = {};
  const tem = <K extends keyof CamposConceito>(k: K) => campos[k] !== undefined;
  const midia = campos.midia ?? atual?.midia ?? "video";
  const video = midia === "video";

  // Evidências: só códigos da análise do lote.
  const codigos = conteudo.codigos ?? {};
  const conferirCodigo = (c: string) => {
    const k = c.trim().toUpperCase();
    if (!codigos[k]) throw new Error(`A evidência ${c} não existe na análise deste lote. Use buscar_evidencias ou ver_analise para os códigos.`);
    return k;
  };
  if (tem("evidencias")) {
    valores.evidencias = [...new Set((campos.evidencias ?? []).map(conferirCodigo))];
    const ids = (valores.evidencias as string[]).map((k) => codigos[k]);
    const doPublico = ids.length ? await db.select({ id: evidencias.id }).from(evidencias).where(and(inArray(evidencias.id, ids), eq(evidencias.fonte, "publico"))) : [];
    valores.falasPublico = doPublico.length;
  }

  // Fala que abre: copiada da evidência; o código confere que está no trecho (D64).
  if (tem("falaQueAbre") || tem("falaQueAbreEvidencia")) {
    const fala = (campos.falaQueAbre ?? atual?.falaQueAbre ?? "").trim();
    const codigo = (campos.falaQueAbreEvidencia ?? atual?.falaQueAbreEvidencia ?? "").trim();
    if (fala && !codigo) throw new Error("A fala que abre precisa do código da evidência de onde foi copiada.");
    let verificada: boolean | null = null;
    if (fala) {
      const k = conferirCodigo(codigo);
      const [ev] = await db.select({ trecho: evidencias.trecho }).from(evidencias).where(eq(evidencias.id, codigos[k]));
      const limpo = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      verificada = limpo(fala).length >= 8 && limpo(ev?.trecho ?? "").includes(limpo(fala));
      if (!verificada) avisos.push(`A fala que abre não foi encontrada no trecho de ${k}: o cartão marca, e o redator a usa como inspiração, não como citação.`);
      valores.falaQueAbreEvidencia = k;
    } else valores.falaQueAbreEvidencia = null;
    valores.falaQueAbre = fala || null;
    valores.falaVerificada = verificada;
  }

  // Persona atual do cliente, pelo id.
  let personaDoPedido: PersonaDoPedido | null = null;
  if (tem("personaId")) {
    if (campos.personaId) {
      const p = (await personasAtuais(clienteId)).find((x) => x.id === campos.personaId);
      if (!p) throw new Error("Persona não encontrada entre as atuais do cliente. Use ver_personas.");
      valores.persona = p.nome;
      valores.personaId = p.id;
      if (!p.ativa) avisos.push(`A persona “${p.nome}” está desativada: o conceito fica com ela mesmo assim.`);
      if (!combinaComProduto(p, foco?.id)) avisos.push(`A persona “${p.nome}” é ligada a outro produto, não ao produto em foco (${foco?.nome}).`);
      personaDoPedido = ((conteudo.personas ?? []) as PersonaDoPedido[]).find((x) => x.nome === p.nome) ?? null;
    } else {
      valores.persona = null;
      valores.personaId = null;
    }
  }

  // Motivo pela lista: texto, tipo, força e origem vêm dela.
  if (tem("motivo")) {
    if (campos.motivo) {
      const lista = (await motivosEFicha(clienteId, conteudo, loteId ?? undefined, { produtoId: foco?.id })).motivos;
      const m = lista.find((x) => x.codigo === campos.motivo!.trim().toUpperCase());
      if (!m) throw new Error(`O motivo ${campos.motivo} não está na lista. Use ver_motivos (força baixa não vira conceito).`);
      Object.assign(valores, { motivo: m.texto, forcaMotivo: m.forca, tipoMotivo: m.tipo, motivoOrigem: m.origem });
      // D79: o motivo tem que servir à persona do conceito (estar ligado a ela).
      const daPersona = (valores.personaId as string | null | undefined) !== undefined ? (valores.personaId as string | null) : (atual?.personaId ?? null);
      if (m.personas.length && daPersona && !m.personas.some((p) => p.id === daPersona)) {
        avisos.push(`O motivo ${m.codigo} não está ligado à persona do conceito: serve a ${m.personas.map((p) => `“${p.nome}”`).join(", ")}.`);
      }
      if (m.hipotese) avisos.push(`O motivo ${m.codigo} é hipótese (sem evidência): só para conceito de exploração.`);
      if (loteId) {
        const mesmos = await db
          .select({ ordem: conceitos.ordem })
          .from(conceitos)
          .where(and(eq(conceitos.loteId, loteId), eq(conceitos.motivo, m.texto), ne(conceitos.status, "descartado"), ...(atual ? [ne(conceitos.id, atual.id)] : [])));
        if (mesmos.length) avisos.push(`Motivo repetido no lote: o conceito #${mesmos.map((x) => x.ordem).join(", #")} já parte dele.`);
      }
    } else Object.assign(valores, { motivo: null, forcaMotivo: null, tipoMotivo: null, motivoOrigem: null });
  }

  // Produto e ligação: produto ativo da ficha; itens que podem ser prometidos, do produto ou de todos.
  if (tem("produtoId") || tem("ligacaoItens") || tem("ligacao")) {
    const { ficha } = await motivosEFicha(clienteId, conteudo, loteId ?? undefined);
    const produtoId = campos.produtoId !== undefined ? campos.produtoId : (atual?.produtoId ?? null);
    if (produtoId && !ficha.produtos.some((p) => p.id === produtoId)) throw new Error("Produto não encontrado entre os ativos da ficha. Use ver_ficha.");
    if (foco && produtoId && produtoId !== foco.id) avisos.push(`O produto do conceito não é o produto em foco (${foco.nome}).`);
    const itens = campos.ligacaoItens !== undefined ? [...new Set(campos.ligacaoItens)] : ((atual?.ligacaoItens as string[]) ?? []);
    const invalidos = itens.filter((i) => !ficha.itens.some((x) => x.id === i && (!x.produtoId || x.produtoId === produtoId)));
    if (invalidos.length) {
      throw new Error(`${invalidos.length} item(ns) da ligação não podem ser prometidos ou são de outro produto: só item confirmado (e oferta com validade vigente) do produto do conceito.`);
    }
    if (produtoId === null && itens.length) throw new Error("Sem produto, o conceito não tem itens de ligação.");
    valores.produtoId = produtoId;
    valores.ligacaoItens = itens;
    if (tem("ligacao")) valores.ligacao = campos.ligacao?.trim() || null;
    if (ficha.texto && (!produtoId || itens.length === 0)) avisos.push("Sem ligação: sem produto da ficha ou sem item confirmado que prove por que o produto atende o motivo. O cartão marca \"sem ligação\".");
  }

  // Estrutura (só vídeo) e formatos: o formato serve à mídia e, em vídeo com estrutura, combina com ela.
  const estruturas = await listarEstruturas(true);
  const estruturaId = campos.estruturaId !== undefined ? campos.estruturaId : (atual?.estruturaId ?? null);
  const estrutura = estruturaId ? (await listarEstruturas()).find((e) => e.id === estruturaId) ?? null : null;
  if (tem("estruturaId")) {
    if (estruturaId && !estruturas.some((e) => e.id === estruturaId)) throw new Error("Estrutura não encontrada entre as ativas. Use listar_estruturas.");
    if (estruturaId && !video) throw new Error("Estrutura narrativa é só para vídeo.");
    valores.estruturaId = estruturaId;
  }
  const formatos = await listarFormatosAnuncio();
  for (const k of ["formatoAnuncioId", "formatoSugeridoId"] as const) {
    if (!tem(k)) continue;
    const id = campos[k];
    if (!id) {
      valores[k] = null;
      continue;
    }
    const f = formatos.find((x) => x.id === id);
    if (!f) throw new Error("Formato não encontrado. Use listar_formatos.");
    if (!serveParaMidia(f, midia)) throw new Error(`${f.nome} não serve para esta mídia.`);
    if (estrutura && f.midia !== "estatico" && !combina(f, estrutura)) {
      throw new Error(`${f.nome} tem forma própria e não combina com a estrutura ${estrutura.nome}. Troque o formato ou a estrutura.`);
    }
    valores[k] = id;
  }

  // Mecanismo do gancho e forma do CTA: chaves das listas fixas.
  if (tem("tipoGancho")) {
    const m = normalizarMecanismo(campos.tipoGancho);
    if (!m) throw new Error("Mecanismo do gancho fora da lista fixa. Use a chave de um dos 8 mecanismos.");
    valores.tipoGancho = m;
  }
  if (tem("formaCta")) {
    if (campos.formaCta) {
      const f = normalizarFormaCta(campos.formaCta);
      if (!f) throw new Error("Forma de CTA fora da lista fixa.");
      valores.formaCta = f;
    } else valores.formaCta = null;
  }
  if (tem("inicioGancho")) {
    const rotulo = aberturaComRotulo(campos.inicioGancho!);
    if (rotulo) avisos.push(`O gancho abre com "${rotulo}:", rótulo e dois-pontos, que não é como alguém fala.`);
  }

  // Textos simples.
  for (const k of ["publico", "consciencia", "angulo", "promessa", "porque", "inicioGancho"] as const) if (tem(k)) valores[k] = String(campos[k]).trim();
  for (const k of ["situacao", "provaAMostrar", "portaVoz", "rotuloPersona", "rotuloMotivo"] as const) if (tem(k)) valores[k] = campos[k]?.trim() || null;
  if (tem("midia")) valores.midia = midia;
  if (tem("duracao") || tem("midia")) valores.duracao = video ? (campos.duracao ?? atual?.duracao ?? null) : null;
  if (tem("exploracao")) valores.exploracao = Boolean(campos.exploracao);

  // Palavras internas nos campos que vão para o redator.
  const internas = palavrasInternas(
    [campos.angulo, campos.situacao, campos.provaAMostrar, campos.falaQueAbre, campos.promessa, campos.inicioGancho, campos.ligacao, campos.porque].filter(Boolean).join("\n"),
  );
  if (internas.length) avisos.push(`Palavras internas nos campos que vão para o roteiro: ${internas.join(", ")}.`);

  // Persona hipótese e exploração: no lote automático, regra; no chat, só aviso (vale o pedido do Breno).
  const exploracao = valores.exploracao ?? atual?.exploracao ?? false;
  if (personaDoPedido?.hipotese && !exploracao) avisos.push("A persona é hipótese e o conceito não é de exploração: no lote automático não seria assim; vale o seu pedido.");
  const forca = (valores.forcaMotivo as string | undefined) ?? atual?.forcaMotivo;
  if (exploracao && forca && forca !== "media" && !personaDoPedido?.hipotese) avisos.push("Conceito de exploração com motivo que não é de força média.");
  if (video && tem("midia") && !estruturaId) avisos.push("Conceito de vídeo sem estrutura narrativa: o roteiro segue o esqueleto do formato.");

  return { valores, avisos, analiseId };
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/conceito-chat.ts");
