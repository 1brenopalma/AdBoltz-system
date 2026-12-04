import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { execucoes, itensPersonas, personas } from "@/db/schema";
import { criarRegistro, mensagemDeErro, usd } from "@/lib/execucao-util";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { itensSemPersona } from "@/lib/itens-personas";
import { TIPOS_ITEM_ANALISE, type TipoItemAnalise } from "@/lib/itens-analise";
import { custoUsd, PRECOS, tokensDe, type Consumo } from "@/lib/precos";

// "Ligar com o Claude" (D79): pago, com a estimativa antes. Para as dores, desejos e objeções que ficaram sem persona
// depois da ligação automática por evidência, o Claude lê as personas atuais e os itens e propõe a quais personas cada
// item serve. As ligações entram como proposta (itens_personas.proposta) e só valem quando o Breno aprova no Painel.

export const LIGAR_PERSONAS = {
  modelo: "claude-sonnet-5-5",
  saidaPorItem: 120,
};

const SISTEMA = `Você organiza a pesquisa de público de uma agência de anúncios. Recebe as personas de um cliente (grupos de quem compra) e uma lista de dores, desejos e objeções que ainda não estão ligados a nenhuma persona.
Para cada item, diga a quais personas ele serve: quem vive aquela dor, tem aquele desejo ou levanta aquela objeção. Um item pode servir a várias personas; pode também não servir a nenhuma (lista vazia).
Regras:
- Ligue só quando a persona vive o item de verdade, pela situação, pela motivação ou pelo que trava. Tema parecido não basta.
- Use só os códigos da lista (P1, P2... e I1, I2...). Não invente códigos.
- Em "porque", uma frase curta para o dono da agência conferir.`;

const Saida = z.object({
  ligacoes: z.array(
    z.object({
      item: z.string().describe("O código do item (I1, I2...)"),
      personas: z.array(z.string()).describe("Os códigos das personas que vivem o item (P1, P2...); vazia se nenhuma"),
      porque: z.string().describe("Uma frase: por que essas personas, ou por que nenhuma"),
    }),
  ),
});

async function montarEntrada(clienteId: string) {
  const db = await getDb();
  const lista = await db
    .select()
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), isNull(personas.arquivadaEm), eq(personas.proposta, false)))
    .orderBy(asc(personas.ordem));
  const itens = (await itensSemPersona(clienteId)).filter((i) => i.tipo !== "reclamacao");
  const pCod = lista.map((p, n) => ({ codigo: `P${n + 1}`, p }));
  const iCod = itens.map((i, n) => ({ codigo: `I${n + 1}`, i }));
  const texto = [
    `PERSONAS (${lista.length})`,
    ...pCod.map(({ codigo, p }) =>
      [`[${codigo}] ${p.nome}`, `Quem é: ${p.quem}`, p.motivacao && `Motivação: ${p.motivacao}`, p.gatilho && `Gatilho: ${p.gatilho}`, `Quer: ${p.quer}`, `Trava: ${p.trava}`]
        .filter(Boolean)
        .join("\n"),
    ),
    "",
    `ITENS SEM PERSONA (${itens.length})`,
    ...iCod.map(({ codigo, i }) => `[${codigo}] ${TIPOS_ITEM_ANALISE[i.tipo as TipoItemAnalise]?.nome ?? i.tipo}: ${i.titulo}${i.explicacao ? `. ${i.explicacao}` : ""}`),
  ].join("\n\n");
  return { texto, pCod, iCod };
}

// Custo máximo sem chamar a API: a entrada inteira e a saída máxima.
export async function estimarLigarPersonas(clienteId: string): Promise<{ maximo: number; itens: number; personas: number }> {
  const { texto, pCod, iCod } = await montarEntrada(clienteId);
  const p = PRECOS[LIGAR_PERSONAS.modelo];
  const maximo = (p.entrada * (tokensDe(texto.length + SISTEMA.length) + 300) + p.saida * (LIGAR_PERSONAS.saidaPorItem * iCod.length + 500)) / 1_000_000;
  return { maximo, itens: iCod.length, personas: pCod.length };
}

export async function executarLigarPersonas(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const clienteId = execucao.clienteId;
  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  const salvar = (extra: Partial<typeof execucoes.$inferInsert> = {}) =>
    db
      .update(execucoes)
      .set({ custoUsd: custoUsd(LIGAR_PERSONAS.modelo, consumo), tokensEntrada: consumo.entrada, tokensSaida: consumo.saida, ...extra })
      .where(eq(execucoes.id, execucaoId));
  try {
    const { texto, pCod, iCod } = await montarEntrada(clienteId);
    if (!iCod.length) throw new Error("Nenhum item sem persona: nada a ligar.");
    if (!pCod.length) throw new Error("O cliente não tem personas aprovadas.");
    registrar("inicio", `Ligando ${iCod.length} item(ns) sem persona às ${pCod.length} personas. As ligações chegam como proposta.`);
    const resposta = await new Anthropic().messages
      .stream(
        {
          model: LIGAR_PERSONAS.modelo,
          max_tokens: LIGAR_PERSONAS.saidaPorItem * iCod.length + 1500,
          system: SISTEMA,
          output_config: { format: zodOutputFormat(Saida) },
          messages: [{ role: "user", content: texto }],
        },
        { signal: controle.signal },
      )
      .finalMessage();
    consumo.entrada += resposta.usage.input_tokens;
    consumo.saida += resposta.usage.output_tokens;
    await salvar();
    if (resposta.stop_reason === "max_tokens") throw new Error("A resposta veio cortada. Nada foi ligado.");
    const lida = Saida.safeParse(JSON.parse(resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? ""));
    if (!lida.success) throw new Error("A resposta veio num formato inesperado. Nada foi ligado.");
    let propostas = 0;
    let semNenhuma = 0;
    for (const l of lida.data.ligacoes) {
      const item = iCod.find((x) => x.codigo === l.item.trim().toUpperCase())?.i;
      if (!item) continue;
      const ids = [...new Set(l.personas.map((c) => pCod.find((x) => x.codigo === c.trim().toUpperCase())?.p.id).filter((x): x is string => Boolean(x)))];
      if (!ids.length) semNenhuma++;
      for (const personaId of ids) {
        if (item.desligadas.includes(personaId)) continue;
        await db.insert(itensPersonas).values({ itemId: item.id, personaId, proposta: true, origem: "claude", porque: l.porque.trim() || null }).onConflictDoNothing();
        propostas++;
      }
      registrar("nota", `${item.titulo}: ${ids.length ? ids.map((id) => pCod.find((x) => x.p.id === id)?.p.nome).join("; ") : "nenhuma persona"}. ${l.porque}`);
    }
    const resumo = `${propostas} ligação(ões) proposta(s); ${semNenhuma} item(ns) sem persona que sirva. Aprove no Painel.`;
    registrar("fim", `${resumo} Custo ${usd(custoUsd(LIGAR_PERSONAS.modelo, consumo))}.`);
    await aguardar();
    await salvar({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    const parada = controle.signal.aborted;
    const mensagem = parada ? "Parada por você. Nada foi ligado." : mensagemDeErro(erro);
    registrar(parada ? "aviso" : "erro", mensagem);
    await aguardar();
    await salvar(parada ? { status: "interrompida", concluidoEm: new Date(), resumo: mensagem } : { status: "erro", concluidoEm: new Date(), erro: mensagem });
  } finally {
    liberarExecucao(execucaoId);
  }
}

registrarCarga("src/lib/ligar-itens-personas.ts");
