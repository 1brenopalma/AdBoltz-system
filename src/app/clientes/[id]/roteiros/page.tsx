import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { direcoes, lotes, roteiros } from "@/db/schema";
import { estimarEscritaAcao, iniciarEscrita } from "@/app/acoes-criativos";
import { Bloco, CabecalhoTela, Carregando } from "@/components/bloco";
import { FormEscrita } from "@/components/form-escrita";
import { ListaRoteiros } from "@/components/lista-roteiros";
import { AGUARDE, SEM_CHAVE, situacao } from "@/lib/cliente-dados";
import { FORMATOS } from "@/lib/direcao";
import { ESCRITA } from "@/lib/roteiro";

export default function PaginaRoteiros({ params }: PageProps<"/clientes/[id]/roteiros">) {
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
  const [lote] = await db.select().from(lotes).where(eq(lotes.clienteId, id)).orderBy(desc(lotes.criadoEm)).limit(1);
  const aprovadas = lote
    ? (await db.select().from(direcoes).where(eq(direcoes.loteId, lote.id)).orderBy(asc(direcoes.ordem))).filter(
        (d) => d.status === "aprovada",
      )
    : [];
  const versoes = aprovadas.length
    ? await db
        .select()
        .from(roteiros)
        .where(inArray(roteiros.direcaoId, aprovadas.map((d) => d.id)))
        .orderBy(desc(roteiros.versao))
    : [];
  const comRoteiro = new Set(versoes.map((v) => v.direcaoId)).size;

  return (
    <>
      <CabecalhoTela titulo="Roteiros">
        Um roteiro por direção aprovada em{" "}
        <Link href={`/clientes/${id}/criativos`} className="text-sky-700 hover:underline">
          Criativos
        </Link>
        , no formato de entrega do método. Cada um passa por uma checagem de regras (sem nota de gosto). Você aprova,
        reprova com motivo ou pede uma nova versão.
      </CabecalhoTela>

      <Bloco titulo="Escrever" estado={`${comRoteiro} de ${aprovadas.length} direções aprovadas com roteiro`}>
        {lote ? (
          <FormEscrita
            tetoUsd={ESCRITA.tetoUsd}
            desabilitado={rodando || !temChave || aprovadas.length === 0}
            motivoDesabilitado={
              !temChave
                ? SEM_CHAVE
                : aprovadas.length === 0
                  ? "Aprove pelo menos uma direção em Criativos."
                  : rodando
                    ? AGUARDE
                    : undefined
            }
            estimar={estimarEscritaAcao.bind(null, lote.id)}
            acao={iniciarEscrita.bind(null, lote.id)}
          />
        ) : (
          <p className="text-sm text-zinc-500">Gere e aprove um lote em Criativos antes.</p>
        )}
      </Bloco>

      {aprovadas.length > 0 && (
        <ListaRoteiros
          formatos={FORMATOS}
          itens={aprovadas.map((d) => ({
            direcaoId: d.id,
            ordem: d.ordem,
            formato: d.formato,
            duracao: d.duracao,
            inicioGancho: d.inicioGancho,
            versoes: versoes
              .filter((r) => r.direcaoId === d.id)
              .map((r) => ({
                id: r.id,
                versao: r.versao,
                modo: r.modo,
                texto: r.texto,
                checagem: r.checagem as { regra: string; ok: boolean; detalhe: string }[],
                instrucao: r.instrucao,
                status: r.status,
                motivo: r.motivo,
                custoUsd: r.custoUsd,
                criadoEm: r.criadoEm.toISOString(),
              })),
          }))}
        />
      )}
    </>
  );
}
