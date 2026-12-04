import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, eq, isNotNull, isNull, max } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { clientes, execucoes, itensPersonas, personas } from "@/db/schema";
import { TIPOS_MOTIVACAO } from "@/lib/apoio-persona";
import { NIVEIS_CONSCIENCIA } from "@/lib/conceitos";
import { criarRegistro, mensagemDeErro, usd } from "@/lib/execucao-util";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { fichaDoCliente } from "@/lib/ficha";
import { podePrometer } from "@/lib/ficha-tipos";
import { chamarLigacao, custoMaximoLigacao, entradaDaLigacao, LIGACAO, textoDaPersona } from "@/lib/ligar-evidencias";
import { apoioCalculado } from "@/lib/persona-chat";
import { darAvatares } from "@/lib/avatares";
import { inserirItem, itensAtuais, TIPOS_ITEM_ANALISE } from "@/lib/itens-analise";
import { gravarLigacaoItem, textoDoItem } from "@/lib/ligar-evidencias";
import { mesmoTexto } from "@/lib/motivos";
import { custoUsd, PRECOS, tokensDe, type Consumo } from "@/lib/precos";

// "Sugerir personas" (D76, item 4): pago. Não parte da pesquisa: lê o cadastro do cliente e, se houver, o produto em
// foco, e propõe pelo menos 10 personas mais amplas que as atuais, sem repetir motivação. Depois procura as evidências
// de cada uma (o mesmo passo da ligação automática, src/lib/ligar-evidencias.ts) e calcula a força pela regra de
// sempre; sem evidência, hipótese. Chegam como proposta (desativadas) e só entram nos conceitos quando o Breno aprova.
// O "Público, nas palavras do cliente" (item 5), quando preenchido, é uma hipótese entre outras: pelo menos metade das
// sugestões é de públicos que ele não cita, e cada uma vem marcada.

export const SUGERIR = {
  modelo: "claude-sonnet-5-5",
  minimo: 10,
  // 10 mil desde a D79: cada persona traz também os itens dela (os atuais pelo código e até 3 novos).
  maxTokensSaida: 10000,
  // Itens novos por persona (D79).
  itensNovos: 3,
};

const PersonaSugerida = z.object({
  nome: z.string().describe("Rótulo curto pela situação da pessoa, sem nome próprio inventado"),
  quem: z.string().describe("Quem é e em que situação está, em uma ou duas frases"),
  motivacao: z.string().describe("A motivação central, em uma frase"),
  tipoMotivacao: z.enum(Object.keys(TIPOS_MOTIVACAO) as [keyof typeof TIPOS_MOTIVACAO, ...(keyof typeof TIPOS_MOTIVACAO)[]]),
  gatilho: z.string().describe("O acontecimento que faz a pessoa comprar agora"),
  quer: z.string().describe("O que a pessoa quer ter ou viver"),
  trava: z.string().describe("O que trava a compra"),
  consciencia: z.enum(NIVEIS_CONSCIENCIA),
  doPublicoDoCliente: z.boolean().describe("true só se a persona nasceu do público que o cliente descreveu; false nas outras"),
  // D79: as dores, desejos e objeções desta persona.
  itensExistentes: z.array(z.string()).describe("Códigos (I1, I2...) das dores, desejos e objeções atuais que esta pessoa vive. Vazia se nenhum."),
  itensNovos: z
    .array(
      z.object({
        tipo: z.enum(["dor", "desejo", "objecao"]),
        titulo: z.string().describe("Em uma frase curta, como a pessoa diria"),
        explicacao: z.string().describe("Uma ou duas frases: quando aparece e por quê"),
      }),
    )
    .describe(`Até ${SUGERIR.itensNovos} dores, desejos ou objeções desta pessoa que não estão na lista atual. Vazia se a lista já cobre.`),
});
const Saida = z.object({ personas: z.array(PersonaSugerida) });

const SISTEMA = `Você é estrategista de público de uma agência de criativos de anúncio para Meta Ads no Brasil.
Você propõe grupos de quem pode comprar de um cliente. Não há pesquisa aqui: você parte do cadastro do cliente (o que ele vende, site, concorrentes) e, quando vier, do produto em foco com os fatos confirmados dele. Depois, o sistema procura nas evidências coletadas o que sustenta cada grupo; o que não tiver evidência fica marcado como hipótese, e quem decide o que fica é o dono da agência.

Regras:
- Proponha pelo menos ${SUGERIR.minimo} grupos, mais amplos que as personas atuais: outras situações de vida, outros momentos, outros motivos para comprar, outros perfis que também compram. Não repita a motivação de uma persona atual nem a de outra sugestão.
- As personas já recusadas pelo dono da agência (descartadas ou arquivadas) não voltam: não sugira nenhuma delas de novo, nem variações (a mesma situação ou a mesma motivação com outras palavras).
- Cada grupo se define pela situação e pela motivação, não por idade, gênero ou renda inventados. Nome curto pela situação, sem nome próprio.
- Varie o tipo de motivação (dor, desejo, momento de vida, status) quando fizer sentido.
- Gatilho é o acontecimento que faz comprar agora. "O que trava" é o que faz a pessoa desistir ou adiar.
- Com produto em foco, todos os grupos são de quem compraria esse produto.
- Público nas palavras do cliente, quando vier: é uma hipótese entre outras, nunca regra. Pelo menos metade das sugestões é de públicos que ele não cita. Marque doPublicoDoCliente = true só nas que nasceram do que ele disse. Sem esse texto, todas vão com false.
- Não invente fato do produto (preço, prazo, garantia); fale da pessoa.
- Para cada grupo, diga as dores, desejos e objeções que ele vive: as da lista atual, pelo código (itensExistentes), e até ${SUGERIR.itensNovos} que faltam na lista (itensNovos), sem repetir as atuais com outras palavras. Cada grupo fica com pelo menos um item, ligado ou novo.`;

export type EntradaSugerir = {
  texto: string;
  produtoId: string | null;
  produtoNome: string | null;
  temPublico: boolean;
  // Dores, desejos e objeções atuais com os códigos do pedido (D79).
  itens: { codigo: string; id: string; titulo: string }[];
};

export async function montarEntradaSugerir(clienteId: string): Promise<EntradaSugerir> {
  const db = await getDb();
  const [c] = await db.select().from(clientes).where(eq(clientes.id, clienteId));
  if (!c) throw new Error("Cliente não encontrado.");
  const ficha = await fichaDoCliente(clienteId);
  const produto = ficha.produtos.find((p) => p.id === c.produtoFocoId && p.ativo) ?? null;
  const atuais = await db
    .select({ nome: personas.nome, motivacao: personas.motivacao })
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), isNull(personas.arquivadaEm)));
  // Descartadas e arquivadas: as que o Breno já recusou (a descartada também tem arquivada_em).
  const recusadas = await db
    .select({ nome: personas.nome, motivacao: personas.motivacao })
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), isNotNull(personas.arquivadaEm)));
  const fatos = produto
    ? ficha.itens.filter((i) => (i.produtoId === produto.id || !i.produtoId) && podePrometer(i)).map((i) => `- ${i.texto}`)
    : [];
  const itens = (await itensAtuais(clienteId))
    .filter((i) => i.tipo !== "reclamacao")
    .map((i, n) => ({ codigo: `I${n + 1}`, id: i.id, titulo: i.titulo, tipo: i.tipo, explicacao: i.explicacao }));
  const linhas = [
    "# CADASTRO DO CLIENTE",
    `Nome: ${c.nome}`,
    c.site ? `Site: ${c.site}` : "",
    c.descricao ? `O que vende: ${c.descricao}` : "",
    c.concorrentes ? `Concorrentes: ${c.concorrentes.split("\n").map((x) => x.trim()).filter(Boolean).join(", ")}` : "",
    c.publico?.trim() ? `\n# PÚBLICO, NAS PALAVRAS DO CLIENTE (hipótese entre outras, nunca regra)\n${c.publico.trim()}` : "",
    produto ? `\n# PRODUTO EM FOCO\n${produto.nome}${produto.descricao ? `: ${produto.descricao}` : ""}${fatos.length ? `\nFatos confirmados:\n${fatos.join("\n")}` : ""}` : "\n# PRODUTO EM FOCO\nNenhum: os grupos podem ser de qualquer produto do cliente.",
    `\n# PERSONAS ATUAIS (não repita a motivação delas)\n${atuais.length ? atuais.map((p) => `- ${p.nome}${p.motivacao ? `: ${p.motivacao}` : ""}`).join("\n") : "Nenhuma."}`,
    `\n# JÁ RECUSADAS PELO DONO DA AGÊNCIA (descartadas ou arquivadas: não sugira de novo nem variações delas)\n${recusadas.length ? recusadas.map((p) => `- ${p.nome}${p.motivacao ? `: ${p.motivacao}` : ""}`).join("\n") : "Nenhuma."}`,
    `\n# DORES, DESEJOS E OBJEÇÕES ATUAIS (ligue pelo código; não repita com outras palavras)\n${itens.length ? itens.map((i) => `[${i.codigo}] ${TIPOS_ITEM_ANALISE[i.tipo as keyof typeof TIPOS_ITEM_ANALISE]?.nome ?? i.tipo}: ${i.titulo}${i.explicacao ? `. ${i.explicacao}` : ""}`).join("\n") : "Nenhum."}`,
  ];
  return {
    texto: linhas.filter(Boolean).join("\n"),
    produtoId: produto?.id ?? null,
    produtoNome: produto?.nome ?? null,
    temPublico: Boolean(c.publico?.trim()),
    itens: itens.map(({ codigo, id, titulo }) => ({ codigo, id, titulo })),
  };
}

// As duas etapas no pior caso: a proposta (saída inteira) e a ligação de 12 personas e dos itens novos delas (até 3
// cada, D79), sem cache aproveitado.
export async function estimarSugerir(clienteId: string) {
  const entrada = await montarEntradaSugerir(clienteId);
  const ligacao = await entradaDaLigacao(clienteId);
  const p = PRECOS[SUGERIR.modelo];
  const proposta = (p.entrada * (tokensDe(entrada.texto.length + SISTEMA.length) + 300) + p.saida * SUGERIR.maxTokensSaida) / 1_000_000;
  const ligar = custoMaximoLigacao(ligacao, (SUGERIR.minimo + 2) * (1 + SUGERIR.itensNovos));
  return { maximo: proposta + ligar, proposta, ligar, evidencias: ligacao.quantas, produto: entrada.produtoNome, temPublico: entrada.temPublico };
}

const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export async function executarSugerirPersonas(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const clienteId = execucao.clienteId;
  const teto = ((execucao.parametros ?? {}) as { tetoUsd?: number }).tetoUsd ?? Infinity;
  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  // As duas etapas usam o mesmo modelo: o custo soma num consumo só.
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  const somar = (u: Anthropic.Usage) => {
    consumo.entrada += u.input_tokens;
    consumo.saida += u.output_tokens;
    consumo.cacheEscrita += u.cache_creation_input_tokens ?? 0;
    consumo.cacheLeitura += u.cache_read_input_tokens ?? 0;
  };
  const salvar = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db
      .update(execucoes)
      .set({
        custoUsd: custoUsd(SUGERIR.modelo, consumo),
        tokensEntrada: consumo.entrada,
        tokensSaida: consumo.saida,
        tokensCacheEscrita: consumo.cacheEscrita,
        tokensCacheLeitura: consumo.cacheLeitura,
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));
  try {
    if (LIGACAO.modelo !== SUGERIR.modelo) throw new Error("A ligação e a sugestão precisam do mesmo modelo para o custo somar certo.");
    const entrada = await montarEntradaSugerir(clienteId);
    registrar(
      "inicio",
      `Sugerindo personas a partir do cadastro${entrada.produtoNome ? ` e do produto em foco "${entrada.produtoNome}"` : ""}${entrada.temPublico ? ", com o público nas palavras do cliente como uma hipótese entre outras" : ""}. Não parte da pesquisa.`,
    );
    const anthropic = new Anthropic();
    const resposta = await anthropic.messages
      .stream(
        {
          model: SUGERIR.modelo,
          max_tokens: SUGERIR.maxTokensSaida,
          system: SISTEMA,
          output_config: { format: zodOutputFormat(Saida) },
          messages: [{ role: "user", content: entrada.texto }],
        },
        { signal: controle.signal },
      )
      .finalMessage();
    somar(resposta.usage);
    await salvar();
    if (resposta.stop_reason === "max_tokens") throw new Error("A resposta passou do limite de saída e veio cortada. Nada foi gravado.");
    const lida = Saida.safeParse(JSON.parse(resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? ""));
    if (!lida.success) throw new Error("As personas vieram num formato inesperado. Nada foi gravado.");

    // Conferências do código: motivação repetida (de uma atual, de uma descartada ou de outra sugestão) sai; nomes
    // que já existem ganham "(sugerida)".
    const atuais = await db.select({ nome: personas.nome, motivacao: personas.motivacao }).from(personas).where(and(eq(personas.clienteId, clienteId), isNull(personas.arquivadaEm)));
    const descartadas = await db.select({ motivacao: personas.motivacao }).from(personas).where(and(eq(personas.clienteId, clienteId), isNotNull(personas.descartadaEm)));
    const motivacoes = new Set(atuais.map((p) => normal(p.motivacao ?? "")).filter(Boolean));
    const motivacoesDescartadas = new Set(descartadas.map((p) => normal(p.motivacao ?? "")).filter(Boolean));
    const nomes = new Set(atuais.map((p) => normal(p.nome)));
    const sugeridas = lida.data.personas.filter((p) => {
      const m = normal(p.motivacao);
      if (motivacoesDescartadas.has(m)) {
        registrar("aviso", `"${p.nome}" repetia a motivação de uma proposta descartada e ficou de fora.`);
        return false;
      }
      if (motivacoes.has(m)) {
        registrar("aviso", `"${p.nome}" repetia a motivação de outra persona e ficou de fora.`);
        return false;
      }
      motivacoes.add(m);
      return true;
    });
    for (const p of sugeridas) {
      if (nomes.has(normal(p.nome))) p.nome = `${p.nome} (sugerida)`;
      nomes.add(normal(p.nome));
      if (!entrada.temPublico) p.doPublicoDoCliente = false;
    }
    if (sugeridas.length < SUGERIR.minimo) registrar("aviso", `Vieram ${sugeridas.length} sugestões, menos que as ${SUGERIR.minimo} pedidas.`);
    const doPublico = sugeridas.filter((p) => p.doPublicoDoCliente).length;
    if (entrada.temPublico) {
      registrar("nota", `${doPublico} de ${sugeridas.length} nasceram do público nas palavras do cliente.`);
      if (doPublico > sugeridas.length / 2) registrar("aviso", "Mais da metade nasceu do público que o cliente descreveu; a regra pede pelo menos metade de outros públicos.");
    }
    registrar("nota", `${sugeridas.length} sugestões: ${sugeridas.map((p) => p.nome).join("; ")}. Procurando as evidências de cada uma.`);

    if (custoUsd(SUGERIR.modelo, consumo) >= teto) throw new Error("O teto foi atingido antes de procurar as evidências. Nada foi gravado.");
    const ligacao = await entradaDaLigacao(clienteId);
    // Itens novos (D79): o que já existe com o mesmo texto vira ligação ao existente; os outros também procuram evidência.
    const atuaisItens = entrada.itens;
    const novosDe = sugeridas.map((p) =>
      p.itensNovos.slice(0, SUGERIR.itensNovos).filter((i) => i.titulo.trim() && !atuaisItens.some((a) => mesmoTexto(a.titulo, i.titulo))),
    );
    const alvos = [
      ...sugeridas.map((p, n) => ({ chave: `S${n + 1}`, tipo: "persona" as const, texto: textoDaPersona(p) })),
      ...novosDe.flatMap((lista, n) => lista.map((i, k) => ({ chave: `S${n + 1}-N${k + 1}`, tipo: i.tipo, texto: textoDoItem(i) }))),
    ];
    const { resultado, uso, descartados } = await chamarLigacao(ligacao, alvos, controle.signal);
    somar(uso);
    await salvar();
    if (descartados) registrar("aviso", `${descartados} código(s) de evidência que não estão na lista foram ignorados.`);

    const [ultima] = await db.select({ ordem: max(personas.ordem) }).from(personas).where(eq(personas.clienteId, clienteId));
    let ordem = ultima?.ordem ?? 0;
    let hipoteses = 0;
    for (const [n, p] of sugeridas.entries()) {
      const r = resultado.get(`S${n + 1}`) ?? { ids: [], compra: [], porque: "" };
      const calc = await apoioCalculado(clienteId, r.ids, r.compra, r.compra.length ? "compra" : null);
      if (calc.hipotese) hipoteses++;
      const [nova] = await db.insert(personas).values({
        clienteId,
        analiseId: null,
        ordem: ++ordem,
        nome: p.nome,
        quem: p.quem,
        quer: p.quer,
        trava: p.trava,
        consciencia: p.consciencia,
        motivacao: p.motivacao,
        tipoMotivacao: p.tipoMotivacao,
        gatilho: p.gatilho,
        forca: calc.forca,
        sinalCompra: calc.sinalCompra,
        evidenciaIds: calc.evidenciaIds,
        compraEvidenciaIds: calc.compraEvidenciaIds,
        ativa: false,
        editada: true,
        proposta: true,
        produtoId: entrada.produtoId,
        doPublicoCliente: entrada.temPublico ? p.doPublicoDoCliente : null,
      }).returning({ id: personas.id });
      // Avatar do banco, escolhido ao nascer (D76).
      await darAvatares(clienteId, [nova.id]);
      // D79: os itens dela. Os atuais pelo código (e os novos que repetiam um atual); os novos entram como propostos,
      // valendo quando a persona for aprovada. Persona hipótese gera itens hipótese, sem evidência; item novo sem
      // evidência também fica hipótese.
      const existentes = new Set([
        ...p.itensExistentes.map((c) => atuaisItens.find((a) => a.codigo === c.trim().toUpperCase())?.id).filter((x): x is string => Boolean(x)),
        ...p.itensNovos.flatMap((i) => atuaisItens.filter((a) => mesmoTexto(a.titulo, i.titulo)).map((a) => a.id)),
      ]);
      for (const itemId of existentes) await db.insert(itensPersonas).values({ itemId, personaId: nova.id, origem: "sugerir" }).onConflictDoNothing();
      let novosHipotese = 0;
      for (const [k, i] of novosDe[n].entries()) {
        const achadas = calc.hipotese ? [] : (resultado.get(`S${n + 1}-N${k + 1}`)?.ids ?? []);
        const itemId = await inserirItem(
          clienteId,
          i.tipo,
          { titulo: i.titulo.trim(), explicacao: i.explicacao.trim(), forca: "baixa" },
          { hipotese: achadas.length === 0, proposta: true, personaPropostaId: nova.id },
        );
        if (achadas.length) await gravarLigacaoItem(itemId, achadas);
        else novosHipotese++;
        await db.insert(itensPersonas).values({ itemId, personaId: nova.id, origem: "sugerir" }).onConflictDoNothing();
      }
      registrar(
        "nota",
        `${p.nome}: ${calc.evidenciaIds.length} evidência(s), força ${calc.forca} (${calc.porque})${calc.hipotese ? ", hipótese" : ""}. ${r.porque} Itens: ${existentes.size} atual(is) ligado(s), ${novosDe[n].length} novo(s)${novosHipotese ? ` (${novosHipotese} hipótese)` : ""}.`,
      );
    }
    const resumo = `${sugeridas.length} personas propostas${entrada.produtoNome ? ` para "${entrada.produtoNome}"` : ""}, ${hipoteses} hipótese(s). Esperam a sua aprovação no Painel.`;
    registrar("fim", `${resumo} Custo ${usd(custoUsd(SUGERIR.modelo, consumo))}.`);
    await aguardar();
    await salvar({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    const parada = controle.signal.aborted;
    const mensagem = parada ? "Parada por você. Nada foi gravado." : mensagemDeErro(erro);
    registrar(parada ? "aviso" : "erro", mensagem);
    await aguardar();
    await salvar(parada ? { status: "interrompida", concluidoEm: new Date(), resumo: mensagem } : { status: "erro", concluidoEm: new Date(), erro: mensagem });
  } finally {
    liberarExecucao(execucaoId);
  }
}

registrarCarga("src/lib/sugerir-personas.ts");
