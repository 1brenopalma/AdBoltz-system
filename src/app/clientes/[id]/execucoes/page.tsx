import { Suspense } from "react";
import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, evidencias, execucoes } from "@/db/schema";
import { CabecalhoTela, Carregando } from "@/components/bloco";
import { PainelExecucao } from "@/components/painel-execucao";
import { paraPainel } from "@/lib/execucao-tela";
import { formatarUsd } from "@/lib/precos";

// Todas as execuções pagas de um cliente: passo a passo, custo, parar e excluir.
export default function PaginaExecucoes({ params }: PageProps<"/clientes/[id]/execucoes">) {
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

  const lista = await db.select().from(execucoes).where(eq(execucoes.clienteId, id)).orderBy(desc(execucoes.iniciadoEm));
  const trechos = await db.select({ execucaoId: evidencias.execucaoId }).from(evidencias).where(eq(evidencias.clienteId, id));
  const comAnalise = await db.select({ execucaoId: analises.execucaoId }).from(analises).where(eq(analises.clienteId, id));
  const idsAnalises = new Set(comAnalise.map((a) => a.execucaoId));
  const custoTotal = lista.reduce((soma, e) => soma + e.custoUsd, 0);

  return (
    <>
      <CabecalhoTela titulo="Execuções">
        Toda chamada paga deste cliente, da mais nova para a mais antiga: {lista.length} execuções, custo total
        estimado {formatarUsd(custoTotal)}.
      </CabecalhoTela>
      {lista.length === 0 ? (
        <p className="text-sm text-zinc-500">Nenhuma execução ainda.</p>
      ) : (
        <div className="space-y-3">
          {lista.map((e) => (
            <PainelExecucao
              key={e.id}
              inicial={paraPainel(e)}
              vinculados={{
                trechos: trechos.filter((t) => t.execucaoId === e.id).length,
                analises: idsAnalises.has(e.id) ? 1 : 0,
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
