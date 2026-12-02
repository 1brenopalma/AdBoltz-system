import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { clientes, evidencias, execucoes, materiais } from "@/db/schema";
import { custoUsd, PRECOS, type Consumo, tokensDe } from "@/lib/precos";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, mensagemDeErro, normalizar, novaExecucao, usd } from "@/lib/execucao-util";

// Materiais do cliente: o Breno sobe a transcrição da call de onboarding, briefings e afins.
// O texto é lido aqui no computador (sem custo). Só a extração de evidências chama o Claude.

export const MATERIAL = {
  modelo: "claude-opus-5-5",
  // 12 mil cortou uma extração de 362 comentários do YouTube em 2026-11-27 (o raciocínio do modelo também
  // conta no limite). 24 mil dá folga para as 60 evidências.
  maxTokensSaida: 24000,
  tamanhoMaximoBytes: 10 * 1024 * 1024,
  // Cerca de 100 mil tokens: uma call de 3 horas transcrita cabe com folga.
  caracteresMaximos: 400_000,
  maxEvidencias: 60,
};

export const TIPOS_ACEITOS = ["pdf", "docx", "txt", "md", "csv"] as const;

// interno = o que o cliente sabe e não está na internet (call, briefing).
// publico = o que o público diz (exportação de reviews, depoimentos, comentários, prints de conversa transcritos).
export const NATUREZAS = {
  interno: "Material do cliente (call, briefing)",
  publico: "Falas do público (reviews, depoimentos, comentários)",
} as const;
export type Natureza = keyof typeof NATUREZAS;

// Lê o texto do arquivo enviado. PDF escaneado (só imagem) volta vazio.
export async function lerTexto(nome: string, dados: Uint8Array): Promise<{ tipo: string; texto: string }> {
  const ext = nome.toLowerCase().split(".").pop() ?? "";
  if (ext === "txt" || ext === "md" || ext === "csv") return { tipo: ext, texto: new TextDecoder("utf-8").decode(dados) };
  if (ext === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(dados);
    const { text } = await extractText(pdf, { mergePages: true });
    return { tipo: "pdf", texto: text };
  }
  if (ext === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(dados) });
    return { tipo: "docx", texto: value };
  }
  throw new Error("Use PDF, DOCX, TXT, MD ou CSV. Para outro formato (planilha do Excel, por exemplo), exporte em CSV ou copie o texto e cole.");
}

export function limparTexto(texto: string): string {
  return texto.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

// Pior caso de custo de uma extração: o texto inteiro de entrada mais o máximo de saída.
export function custoMaximoExtracao(caracteres: number): number {
  const p = PRECOS[MATERIAL.modelo];
  const entrada = tokensDe(caracteres) + 2500;
  return (p.entrada * entrada + p.saida * MATERIAL.maxTokensSaida) / 1_000_000;
}

// Os dois números da conta acima, para as telas mostrarem o custo máximo antes de coletar ou subir um arquivo
// (a extração roda sozinha em seguida, D45).
export const PRECO_EXTRACAO = {
  fixoUsd: (PRECOS[MATERIAL.modelo].entrada * 2500 + PRECOS[MATERIAL.modelo].saida * MATERIAL.maxTokensSaida) / 1_000_000,
  porCaractereUsd: PRECOS[MATERIAL.modelo].entrada / 4 / 1_000_000,
  caracteresMaximos: MATERIAL.caracteresMaximos,
};
export type PrecoExtracao = typeof PRECO_EXTRACAO;

// Abre a execução da extração de um material. Quem chama roda `executarExtracaoMaterial` depois de responder.
// Devolve o motivo quando não dá para começar agora; o material fica guardado e pode ser extraído depois.
export async function abrirExtracao(materialId: string): Promise<{ execucaoId: string } | { motivo: string }> {
  if (!process.env.ANTHROPIC_API_KEY) return { motivo: "Falta a chave ANTHROPIC_API_KEY no arquivo .env.local." };
  const db = await getDb();
  const [material] = await db
    .select({ clienteId: materiais.clienteId, caracteres: sql<number>`length(${materiais.texto})` })
    .from(materiais)
    .where(eq(materiais.id, materialId));
  if (!material) return { motivo: "Material não encontrado." };
  const emAndamento = await db
    .select({ id: execucoes.id })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, material.clienteId), eq(execucoes.status, "rodando")));
  if (emAndamento.length > 0) return { motivo: "Já há uma execução rodando para este cliente." };
  const [execucao] = await novaExecucao(db, {
      clienteId: material.clienteId,
      tipo: "extracao_material",
      status: "rodando",
      modelo: MATERIAL.modelo,
      parametros: { materialId, tetoUsd: custoMaximoExtracao(material.caracteres) },
    });
  return { execucaoId: execucao.id };
}

// Coletar de novo substitui (D48): quando a extração de uma coleta de fala (YouTube, Reclame Aqui, Google) termina
// bem, as coletas anteriores da mesma fonte saem, com as evidências delas. Só vale para arquivo criado por coleta
// (sem arquivo enviado, natureza "publico", mesmo nome); o que o Breno subiu nunca é apagado aqui.
export async function substituirColetasAnteriores(materialId: string): Promise<void> {
  const db = await getDb();
  const [novo] = await db.select().from(materiais).where(eq(materiais.id, materialId));
  if (!novo || !novo.extraidoEm || novo.natureza !== "publico" || novo.arquivo || novo.campanhaId) return;
  const antigos = await db
    .select({ id: materiais.id })
    .from(materiais)
    .where(
      and(
        eq(materiais.clienteId, novo.clienteId),
        eq(materiais.nome, novo.nome),
        eq(materiais.natureza, "publico"),
        isNull(materiais.arquivo),
        isNull(materiais.campanhaId),
        ne(materiais.id, novo.id),
      ),
    );
  for (const m of antigos) {
    await db
      .delete(evidencias)
      .where(and(eq(evidencias.clienteId, novo.clienteId), eq(evidencias.url, `/api/clientes/${novo.clienteId}/materiais/${m.id}`)));
    await db.delete(materiais).where(eq(materiais.id, m.id));
  }
}

export const TEMAS = {
  oferta: "Oferta e preço",
  diferencial: "Diferencial",
  prova: "Prova e resultado",
  publico: "Quem compra",
  dor: "Dor do cliente final",
  desejo: "Desejo do cliente final",
  objecao: "Objeção que o comercial ouve",
  fala_publico: "Fala do cliente final",
  historico: "O que já testaram em anúncio",
  concorrente: "Concorrente",
  restricao: "O que não pode dizer",
  tom: "Tom e jeito de falar",
} as const;

const SaidaExtracao = z.object({
  evidencias: z.array(
    z.object({
      tema: z.enum(Object.keys(TEMAS) as [keyof typeof TEMAS, ...(keyof typeof TEMAS)[]]),
      trecho: z
        .string()
        .describe("Copiado exatamente do texto, sem mudar, cortar no meio ou juntar pedaços. De uma a três frases."),
      observacao: z.string().describe("Uma frase dizendo por que isso importa para criar anúncios."),
    }),
  ),
  resumo: z.string().describe("Duas ou três frases sobre o que o material trouxe de mais útil."),
});

const SISTEMA = `Você é estrategista de pesquisa de uma agência de criativos de anúncio no Brasil.
Você recebe um material enviado pela agência sobre um cliente: transcrição de call de onboarding, briefing, apresentação comercial ou parecido.
Tire dele as evidências que ajudam a criar anúncios melhores. Esse material traz o que não está na internet: quem compra de verdade, o que o comercial ouve, o que já foi testado, o que a marca não aceita.

Regras:
- Cada evidência é um trecho copiado exatamente do texto. Não corrija, não resuma, não junte pedaços de lugares diferentes. Se a fala tiver erro de transcrição, copie mesmo assim.
- Prefira trechos com detalhe concreto: número, prazo, situação, palavra que o cliente final usa, caso real.
- Tema "fala_publico" só quando o trecho reproduz o que um cliente final disse (por exemplo, "o pessoal sempre pergunta se...").
- Tema "restricao" para o que a marca não quer ou não pode dizer em anúncio. Tema "tom" para como a marca quer soar.
- Ignore conversa social, combinados de agenda e assuntos sem relação com anúncio.
- Não repita a mesma informação em dois trechos.
- No máximo ${MATERIAL.maxEvidencias} evidências; se o material for curto, entregue poucas.`;

// ---------- Falas do público (reviews, depoimentos, comentários enviados pelo Breno) ----------

export const TEMAS_PUBLICO = {
  dor: "Dor",
  desejo: "Desejo",
  objecao: "Objeção ou medo antes de comprar",
  motivo: "Motivo da compra",
  resultado: "Resultado depois da compra",
  elogio: "Elogio",
  reclamacao: "Reclamação",
  duvida: "Dúvida",
} as const;

const SaidaExtracaoPublico = z.object({
  evidencias: z.array(
    z.object({
      tema: z.enum(Object.keys(TEMAS_PUBLICO) as [keyof typeof TEMAS_PUBLICO, ...(keyof typeof TEMAS_PUBLICO)[]]),
      trecho: z
        .string()
        .describe("A fala de UMA pessoa, copiada exatamente do texto, sem mudar, cortar no meio ou juntar pedaços. De uma a três frases."),
      observacao: z.string().describe("Uma frase dizendo o que essa fala mostra e por que importa para criar anúncios."),
    }),
  ),
  resumo: z.string().describe("Duas ou três frases: os temas que mais se repetem nas falas."),
});

const SISTEMA_PUBLICO = `Você é estrategista de pesquisa de uma agência de criativos de anúncio no Brasil.
Você recebe falas reais do público de um cliente: exportação de reviews, depoimentos, comentários de redes sociais ou conversas transcritas.
Sua tarefa é minerar essas falas: separar as que mostram, nas palavras da própria pessoa, por que ela compra, o que a trava e o que mudou depois.

Regras:
- Cada evidência é a fala de uma pessoa, copiada exatamente do texto. Não corrija erro de português, não resuma, não junte falas de pessoas diferentes.
- Prefira falas com detalhe concreto: situação, número, prazo, comparação com outra opção, a palavra exata que a pessoa usa para o problema ou para o resultado.
- Procure os temas que se repetem. Quando várias pessoas dizem a mesma coisa, traga as duas ou três falas mais fortes daquele tema, não todas.
- Cubra temas diferentes: dor, desejo, objeção antes de comprar, motivo da compra, resultado, elogio, reclamação e dúvida.
- Ignore falas genéricas sem conteúdo ("muito bom", "recomendo"), nomes, datas, notas em estrelas e resposta da empresa.
- Se o texto for uma tabela (CSV), copie só o conteúdo da fala, sem as outras colunas.
- Coletas das plataformas vêm com cabeçalhos (linhas que começam com ## ou ###) e marcações entre colchetes, como [1 de 5 estrelas, data]. Nunca copie cabeçalho, marcação, título ou link dentro do trecho: só a fala.
- Quando o cabeçalho disser de que empresa é a fala e se ela é "o próprio cliente" ou "concorrente", comece a observação por isso (ex.: "Reclamação contra o próprio cliente: ..." ou "Reclamação contra o concorrente X: ..."). Reclamação contra o próprio cliente usa o tema reclamacao.
- No máximo ${MATERIAL.maxEvidencias} evidências; se houver poucas falas úteis, entregue poucas.`;

export async function executarExtracaoMaterial(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const { materialId } = (execucao.parametros ?? {}) as { materialId?: string };
  const [material] = materialId ? await db.select().from(materiais).where(eq(materiais.id, materialId)) : [];
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, execucao.clienteId));

  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  let streamAtual: ReturnType<Anthropic["messages"]["stream"]> | null = null;
  const salvarConsumo = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db
      .update(execucoes)
      .set({
        custoUsd: custoUsd(MATERIAL.modelo, consumo),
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
    if (!material || !cliente) throw new Error("Material não encontrado.");
    const titulo = material.descricao?.trim() || material.nome;
    // Falas do público usam outras instruções e entram com a fonte "publico", como fala de consumidor.
    const doPublico = material.natureza === "publico";
    const temas: Record<string, string> = doPublico ? TEMAS_PUBLICO : TEMAS;
    const formatoSaida = doPublico ? SaidaExtracaoPublico : SaidaExtracao;
    registrar(
      "inicio",
      `Extração de ${doPublico ? "falas do público" : "evidências"} de "${titulo}" (${Math.round(material.texto.length / 1000)} mil caracteres).`,
    );
    registrar("nota", "O Claude está lendo o material. Leva de 1 a 3 minutos.");

    const entrada = [
      `Cliente: ${cliente.nome}`,
      cliente.descricao ? `O que vende: ${cliente.descricao}` : "",
      `Material: ${titulo}`,
      "",
      doPublico ? "# FALAS DO PÚBLICO" : "# TEXTO DO MATERIAL",
      material.texto,
    ]
      .filter((l) => l !== "")
      .join("\n");

    const anthropic = new Anthropic();
    const stream = anthropic.messages.stream(
      {
        model: MATERIAL.modelo,
        max_tokens: MATERIAL.maxTokensSaida,
        system: doPublico ? SISTEMA_PUBLICO : SISTEMA,
        output_config: { effort: "medium", format: zodOutputFormat(formatoSaida) },
        messages: [{ role: "user", content: entrada }],
      },
      { signal: controle.signal },
    );
    streamAtual = stream;
    let ultimoAviso = Date.now();
    stream.on("text", (_d, snapshot) => {
      if (Date.now() - ultimoAviso < 5000) return;
      ultimoAviso = Date.now();
      registrar("nota", `Separando trechos (${(snapshot.match(/"trecho"/g) ?? []).length} até agora).`);
    });
    const resposta = await stream.finalMessage();
    streamAtual = null;
    somarUso(resposta.usage);
    await salvarConsumo();

    if (resposta.stop_reason === "max_tokens") throw new Error("A resposta veio cortada. Nada foi salvo.");
    const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
    const saida = (formatoSaida as typeof SaidaExtracao).safeParse(JSON.parse(texto));
    if (!saida.success) throw new Error("As evidências vieram num formato inesperado. Nada foi salvo.");

    // Confere cada trecho no texto do material; troca as evidências da extração anterior pelas novas.
    const corpo = normalizar(material.texto);
    const novas = saida.data.evidencias.slice(0, MATERIAL.maxEvidencias).map((e) => ({
      clienteId: cliente.id,
      execucaoId,
      fonte: doPublico ? "publico" : "material",
      url: `/api/clientes/${cliente.id}/materiais/${material.id}`,
      titulo,
      trecho: e.trecho.trim(),
      verificado: corpo.includes(normalizar(e.trecho)),
      observacao: `${temas[e.tema] ?? e.tema}: ${e.observacao}`,
      metadados: { materialId: material.id, tema: e.tema, natureza: material.natureza },
    }));
    await db.transaction(async (tx) => {
      await tx
        .delete(evidencias)
        .where(and(eq(evidencias.clienteId, cliente.id), eq(evidencias.url, `/api/clientes/${cliente.id}/materiais/${material.id}`)));
      if (novas.length) await tx.insert(evidencias).values(novas);
      await tx.update(materiais).set({ execucaoId, extraidoEm: new Date() }).where(eq(materiais.id, material.id));
    });

    for (const e of novas.slice(0, 40)) registrar("evidencia", `${e.verificado ? "" : "(não conferido) "}${e.trecho.slice(0, 200)}`);
    const verificadas = novas.filter((e) => e.verificado).length;
    const resumo = `${novas.length} evidências (${verificadas} conferidas no texto). ${saida.data.resumo}`;
    registrar("fim", `${resumo} Custo ${usd(custoUsd(MATERIAL.modelo, consumo))}.`);
    await aguardar();
    await salvarConsumo({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    if (controle.signal.aborted) {
      const parcial = streamAtual?.currentMessage?.usage;
      if (parcial) somarUso(parcial);
      registrar("aviso", "Parada por você. Nenhuma evidência foi salva.");
      await aguardar();
      await salvarConsumo({ status: "interrompida", concluidoEm: new Date(), resumo: "Parada por você." });
    } else {
      // A chamada pode ter falhado depois de gastar (ex.: resposta cortada no limite de saída): registra o gasto.
      const parcial = streamAtual?.currentMessage;
      if (parcial?.usage) somarUso(parcial.usage);
      const cortada = parcial?.stop_reason === "max_tokens";
      const mensagem = cortada
        ? "A resposta passou do limite de saída e veio cortada. Nada foi salvo, mas a chamada foi cobrada."
        : mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvarConsumo({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/material.ts");
