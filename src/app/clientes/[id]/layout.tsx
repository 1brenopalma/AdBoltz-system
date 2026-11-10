import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { count, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, direcoes, evidencias, execucoes, lotes, roteiros } from "@/db/schema";
import { AvisoExecucao } from "@/components/aviso-execucao";
import { AvatarCliente, urlFoto } from "@/components/avatar-cliente";
import { MenuCliente, type ItemMenu } from "@/components/menu-cliente";
import { carregarCliente, execucoesRodando } from "@/lib/cliente-dados";
import { TITULO_TIPO } from "@/lib/execucao-tela";
import { dataHora } from "@/lib/formato";
import { formatarUsd } from "@/lib/precos";

// Em qual tela aparece cada tipo de execução (para a bolinha de "rodando" no menu).
const TELA_DO_TIPO: Record<string, string> = {
  coleta_web: "pesquisa",
  coleta_meta: "pesquisa",
  analise: "analise",
  direcao: "criativos",
  escrita: "roteiros",
  escrita_lote: "roteiros",
};

// Tela do cliente: menu lateral com as etapas e o estado de cada uma; o conteúdo da etapa à direita.
export default function LayoutCliente({ children, params }: LayoutProps<"/clientes/[id]">) {
  return (
    <div className="grid gap-6 md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="space-y-4 md:sticky md:top-4 md:self-start">
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-900">
          Todos os clientes
        </Link>
        <Suspense fallback={<p className="text-sm text-zinc-500">Carregando...</p>}>
          <Lateral params={params} />
        </Suspense>
      </aside>
      <div className="min-w-0 space-y-6">
        <Suspense fallback={null}>
          <Avisos params={params} />
        </Suspense>
        {children}
      </div>
    </div>
  );
}

async function Lateral({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const db = await getDb();
  const cliente = await carregarCliente(id);

  const [{ total: totalEvidencias }] = await db
    .select({ total: count() })
    .from(evidencias)
    .where(eq(evidencias.clienteId, id));
  const [ultimaAnalise] = await db
    .select({ criadoEm: analises.criadoEm })
    .from(analises)
    .where(eq(analises.clienteId, id))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  const [ultimoLote] = await db
    .select({ id: lotes.id })
    .from(lotes)
    .where(eq(lotes.clienteId, id))
    .orderBy(desc(lotes.criadoEm))
    .limit(1);
  const direcoesLote = ultimoLote
    ? await db.select({ id: direcoes.id, status: direcoes.status }).from(direcoes).where(eq(direcoes.loteId, ultimoLote.id))
    : [];
  const versoes = direcoesLote.length
    ? await db
        .select({ direcaoId: roteiros.direcaoId, versao: roteiros.versao, status: roteiros.status })
        .from(roteiros)
        .where(inArray(roteiros.direcaoId, direcoesLote.map((d) => d.id)))
    : [];
  // Só a versão mais nova de cada roteiro conta.
  const atuais = new Map<string, { versao: number; status: string }>();
  for (const v of versoes) {
    const a = atuais.get(v.direcaoId);
    if (!a || v.versao > a.versao) atuais.set(v.direcaoId, v);
  }
  const aRevisar = [...atuais.values()].filter((r) => r.status === "a_revisar").length;
  const aprovadosRot = [...atuais.values()].filter((r) => r.status === "aprovado").length;

  const listaExec = await db
    .select({ tipo: execucoes.tipo, status: execucoes.status, custoUsd: execucoes.custoUsd })
    .from(execucoes)
    .where(eq(execucoes.clienteId, id));
  const custoTotal = listaExec.reduce((s, e) => s + e.custoUsd, 0);
  const telasRodando = new Set(listaExec.filter((e) => e.status === "rodando").map((e) => TELA_DO_TIPO[e.tipo]));

  const base = `/clientes/${id}`;
  const aprovadasDir = direcoesLote.filter((d) => d.status === "aprovada").length;
  const itens: ItemMenu[] = [
    { href: base, nome: "Cliente", estado: "" },
    { href: `${base}/pesquisa`, nome: "Pesquisa", estado: totalEvidencias ? `${totalEvidencias} evid.` : "vazia" },
    { href: `${base}/analise`, nome: "Análise", estado: ultimaAnalise ? dataHora(ultimaAnalise.criadoEm.toISOString()).slice(0, 5) : "não feita" },
    { href: `${base}/criativos`, nome: "Criativos", estado: direcoesLote.length ? `${aprovadasDir}/${direcoesLote.length} aprov.` : "nenhum" },
    {
      href: `${base}/roteiros`,
      nome: "Roteiros",
      estado: atuais.size ? (aRevisar ? `${aRevisar} a revisar` : `${aprovadosRot}/${atuais.size} aprov.`) : "nenhum",
    },
    { href: `${base}/execucoes`, nome: "Execuções", estado: formatarUsd(custoTotal) },
  ].map((i) => ({ ...i, rodando: telasRodando.has(i.href.split("/")[3]) || (i.nome === "Execuções" && telasRodando.size > 0) }));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <AvatarCliente nome={cliente.nome} url={urlFoto(cliente.id, cliente.foto)} />
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-tight">{cliente.nome}</p>
          {cliente.site && <p className="truncate text-sm text-zinc-500">{cliente.site}</p>}
        </div>
      </div>
      <MenuCliente itens={itens} />
    </div>
  );
}

async function Avisos({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const rodando = await execucoesRodando(id);
  return rodando.map((e) => (
    <AvisoExecucao
      key={e.id}
      id={e.id}
      titulo={TITULO_TIPO[e.tipo] ?? e.tipo}
      custoInicial={e.custoUsd}
      tetoUsd={(e.parametros as { tetoUsd?: number } | null)?.tetoUsd ?? null}
      href={`/clientes/${id}/execucoes`}
    />
  ));
}
