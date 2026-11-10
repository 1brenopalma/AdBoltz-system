import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, direcoes, lotes } from "@/db/schema";
import { estimarDirecao, iniciarDirecao, salvarMetodoAcao } from "@/app/acoes-criativos";
import { Bloco, CabecalhoTela, Carregando } from "@/components/bloco";
import { EditorMetodo } from "@/components/editor-metodo";
import { FormDirecao } from "@/components/form-direcao";
import { ListaDirecoes } from "@/components/lista-direcoes";
import { AGUARDE, SEM_CHAVE, situacao } from "@/lib/cliente-dados";
import { DURACOES, FORMATOS, NIVEIS_CONSCIENCIA } from "@/lib/direcao";
import { dataHora } from "@/lib/formato";
import { metodoAtual } from "@/lib/metodo";

export default function PaginaCriativos({ params }: PageProps<"/clientes/[id]/criativos">) {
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
  const regras = await metodoAtual(id);
  const [ultimaAnalise] = await db
    .select({ id: analises.id })
    .from(analises)
    .where(eq(analises.clienteId, id))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  const [lote] = await db.select().from(lotes).where(eq(lotes.clienteId, id)).orderBy(desc(lotes.criadoEm)).limit(1);
  const lista = lote
    ? await db.select().from(direcoes).where(eq(direcoes.loteId, lote.id)).orderBy(asc(direcoes.ordem))
    : [];

  return (
    <>
      <CabecalhoTela titulo="Criativos">
        O Claude propõe de 6 a 10 criativos com mensagens diferentes (público, ângulo, gancho, promessa), seguindo o{" "}
        <Link href="/metodo" className="text-sky-700 hover:underline">
          método
        </Link>{" "}
        e as regras deste cliente. Você aprova, edita ou descarta cada um antes de qualquer roteiro ser escrito.
      </CabecalhoTela>

      <Bloco titulo="Novo lote de criativos" estado={lote ? `último lote em ${dataHora(lote.criadoEm)}` : "nenhum lote ainda"}>
        <details className="rounded-md border border-zinc-200 px-3 py-2 text-sm">
          <summary className="cursor-pointer">
            Regras deste cliente{" "}
            <span className="text-zinc-500">{regras ? `(versão ${regras.versao})` : "(nenhuma ainda)"}</span>
          </summary>
          <div className="mt-2">
            <EditorMetodo
              texto={regras?.texto ?? ""}
              versao={regras?.versao ?? null}
              linhas={8}
              dica="Regras que valem só para este cliente: o que nunca dizer, números ou promessas proibidos, CTA e destino, tom, categoria sensível na Meta."
              acao={salvarMetodoAcao.bind(null, id)}
            />
          </div>
        </details>
        <FormDirecao
          formatos={FORMATOS}
          duracoes={DURACOES}
          desabilitado={rodando || !temChave || !ultimaAnalise}
          motivoDesabilitado={
            !temChave ? SEM_CHAVE : !ultimaAnalise ? "Rode a análise antes." : rodando ? AGUARDE : undefined
          }
          estimar={estimarDirecao.bind(null, id)}
          acao={iniciarDirecao.bind(null, id)}
        />
      </Bloco>

      {lote && lista.length > 0 && (
        <Bloco titulo="Direções do último lote">
          <ListaDirecoes
            loteId={lote.id}
            formatos={FORMATOS}
            niveis={NIVEIS_CONSCIENCIA}
            itens={lista.map((d) => ({
              id: d.id,
              ordem: d.ordem,
              formato: d.formato,
              duracao: d.duracao,
              publico: d.publico,
              consciencia: d.consciencia,
              angulo: d.angulo,
              tipoGancho: d.tipoGancho,
              inicioGancho: d.inicioGancho,
              promessa: d.promessa,
              evidencias: d.evidencias as string[],
              porque: d.porque,
              status: d.status,
              editada: d.editada,
            }))}
          />
        </Bloco>
      )}
    </>
  );
}
