import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { clientes, evidencias, execucoes, materiais } from "@/db/schema";
import { custoUsd, PRECOS, type Consumo } from "@/lib/precos";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { criarRegistro, mensagemDeErro, normalizar, usd } from "@/lib/execucao-util";

// Materiais do cliente: o Breno sobe a transcrição da call de onboarding, briefings e afins.
// O texto é lido aqui no computador (sem custo). Só a extração de evidências chama o Claude.

export const MATERIAL = {
  modelo: "claude-opus-5-5",
  maxTokensSaida: 12000,
  tamanhoMaximoBytes: 10 * 1024 * 1024,
  // Cerca de 100 mil tokens: uma call de 3 horas transcrita cabe com folga.
  caracteresMaximos: 400_000,
  maxEvidencias: 60,
};

export const TIPOS_ACEITOS = ["pdf", "docx", "txt", "md"] as const;

// Lê o texto do arquivo enviado. PDF escaneado (só imagem) volta vazio.
export async function lerTexto(nome: string, dados: Uint8Array): Promise<{ tipo: string; texto: string }> {
  const ext = nome.toLowerCase().split(".").pop() ?? "";
  if (ext === "txt" || ext === "md") return { tipo: ext, texto: new TextDecoder("utf-8").decode(dados) };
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
  throw new Error("Use PDF, DOCX, TXT ou MD. Para outro formato, copie o texto e cole.");
}

export function limparTexto(texto: string): string {
  return texto.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

// Pior caso de custo de uma extração: o texto inteiro de entrada mais o máximo de saída.
export function custoMaximoExtracao(caracteres: number): number {
  const p = PRECOS[MATERIAL.modelo];
  const entrada = Math.ceil(caracteres / 4) + 2500;
  return (p.entrada * entrada + p.saida * MATERIAL.maxTokensSaida) / 1_000_000;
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
    registrar("inicio", `Extração de evidências de "${titulo}" (${Math.round(material.texto.length / 1000)} mil caracteres).`);
    registrar("nota", "O Claude está lendo o material. Leva de 1 a 3 minutos.");

    const entrada = [
      `Cliente: ${cliente.nome}`,
      cliente.descricao ? `O que vende: ${cliente.descricao}` : "",
      `Material: ${titulo}`,
      "",
      "# TEXTO DO MATERIAL",
      material.texto,
    ]
      .filter((l) => l !== "")
      .join("\n");

    const anthropic = new Anthropic();
    const stream = anthropic.messages.stream(
      {
        model: MATERIAL.modelo,
        max_tokens: MATERIAL.maxTokensSaida,
        system: SISTEMA,
        output_config: { effort: "medium", format: zodOutputFormat(SaidaExtracao) },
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
    const saida = SaidaExtracao.safeParse(JSON.parse(texto));
    if (!saida.success) throw new Error("As evidências vieram num formato inesperado. Nada foi salvo.");

    // Confere cada trecho no texto do material; troca as evidências da extração anterior pelas novas.
    const corpo = normalizar(material.texto);
    const novas = saida.data.evidencias.slice(0, MATERIAL.maxEvidencias).map((e) => ({
      clienteId: cliente.id,
      execucaoId,
      fonte: "material",
      url: `/api/clientes/${cliente.id}/materiais/${material.id}`,
      titulo,
      trecho: e.trecho.trim(),
      verificado: corpo.includes(normalizar(e.trecho)),
      observacao: `${TEMAS[e.tema]}: ${e.observacao}`,
      metadados: { materialId: material.id, tema: e.tema },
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
      const mensagem = mensagemDeErro(erro);
      registrar("erro", mensagem);
      await aguardar();
      await salvarConsumo({ status: "erro", concluidoEm: new Date(), erro: mensagem });
    }
  } finally {
    liberarExecucao(execucaoId);
  }
}
