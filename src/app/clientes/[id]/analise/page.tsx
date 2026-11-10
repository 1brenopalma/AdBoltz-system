import { Suspense } from "react";
import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, evidencias } from "@/db/schema";
import { iniciarAnalise } from "@/app/actions";
import { Bloco, CabecalhoTela, Carregando } from "@/components/bloco";
import { BotaoComEstimativa } from "@/components/botao-com-estimativa";
import { VisaoAnalise } from "@/components/visao-analise";
import { custoMaximoAnalise, tokensEstimados, type AnaliseGuardada } from "@/lib/analise";
import { SEM_CHAVE, situacao } from "@/lib/cliente-dados";
import { dataHora } from "@/lib/formato";
import { formatarUsd } from "@/lib/precos";

export default function PaginaAnalise({ params }: PageProps<"/clientes/[id]/analise">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo params={params} />
    </Suspense>
  );
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const db = await getDb();
  const { rodando, temChave } = await situacao(id);
  const lista = await db.select().from(evidencias).where(eq(evidencias.clienteId, id));
  const [ultima] = await db
    .select()
    .from(analises)
    .where(eq(analises.clienteId, id))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  const maximo = custoMaximoAnalise(tokensEstimados(lista));

  return (
    <>
      <CabecalhoTela titulo="Análise">
        O Claude lê todas as evidências e organiza dores, desejos, objeções, reclamações contra o cliente,
        concorrentes, o que o mercado já satura e frases do público. Cada item aponta para os trechos que o sustentam.
      </CabecalhoTela>

      <Bloco
        titulo={ultima ? "Refazer a análise" : "Rodar a análise"}
        estado={ultima ? `última em ${dataHora(ultima.criadoEm)}` : `${lista.length} evidências prontas`}
      >
        <BotaoComEstimativa
          rotulo={rodando ? "Aguarde a execução em andamento..." : ultima ? "Refazer análise" : "Rodar análise"}
          estimativa={`no máximo ${formatarUsd(maximo)}`}
          detalhe={`Uma chamada ao Claude com as ${lista.length} evidências. O máximo considera a saída mais longa possível; o normal é bem menos. Você pode parar a qualquer momento.`}
          desabilitado={rodando || !temChave || lista.length === 0}
          motivoDesabilitado={
            !temChave ? SEM_CHAVE : lista.length === 0 ? "Rode a pesquisa antes: não há evidências para analisar." : undefined
          }
          acao={iniciarAnalise.bind(null, id)}
        />
      </Bloco>

      {ultima ? (
        <VisaoAnalise
          analise={ultima.conteudo as AnaliseGuardada}
          criadoEm={ultima.criadoEm.toISOString()}
          evidencias={Object.fromEntries(lista.map((ev) => [ev.id, { url: ev.url, titulo: ev.titulo, trecho: ev.trecho }]))}
        />
      ) : (
        <p className="text-sm text-zinc-500">Nenhuma análise ainda.</p>
      )}
    </>
  );
}
