import { Suspense } from "react";
import { connection } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { metaCampanhas } from "@/db/schema";
import { salvarContaMeta, testarConexaoMeta } from "@/app/acoes-desempenho";
import { CabecalhoTela, Carregando, Secao } from "@/components/bloco";
import { BotaoTestarMeta } from "@/components/botao-testar-meta";
import { carregarCliente, SEM_META, situacao } from "@/lib/cliente-dados";
import { dataHora } from "@/lib/formato";
import { STATUS_CONTA } from "@/lib/meta-ads";

const OBJETIVO: Record<string, string> = {
  OUTCOME_LEADS: "Leads",
  OUTCOME_SALES: "Vendas",
  OUTCOME_ENGAGEMENT: "Engajamento",
  OUTCOME_TRAFFIC: "Tráfego",
  OUTCOME_AWARENESS: "Reconhecimento",
  OUTCOME_APP_PROMOTION: "Promoção de app",
};

const STATUS_CAMPANHA: Record<string, string> = {
  ACTIVE: "Ativa",
  PAUSED: "Pausada",
  ARCHIVED: "Arquivada",
  DELETED: "Excluída",
  IN_PROCESS: "Em processamento",
  WITH_ISSUES: "Com problemas",
};

type InfoConta = { nome: string; moeda: string; fuso: string; status: number; conferidaEm: string };

// Desempenho: acompanhamento das campanhas do cliente na Meta (Marketing API, só leitura).
export default function PaginaDesempenho({ params }: PageProps<"/clientes/[id]/desempenho">) {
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
  const cliente = await carregarCliente(id);
  const { temMeta } = await situacao(id);
  const info = cliente.metaConta as InfoConta | null;
  const campanhas = cliente.metaContaId
    ? await db
        .select()
        .from(metaCampanhas)
        .where(and(eq(metaCampanhas.clienteId, id), eq(metaCampanhas.contaId, cliente.metaContaId)))
        .orderBy(desc(metaCampanhas.criadaNaMeta))
    : [];
  const ativas = campanhas.filter((c) => c.status === "ACTIVE");

  return (
    <>
      <CabecalhoTela titulo="Desempenho">
        As campanhas do cliente na Meta, lidas direto do Gerenciador de Anúncios (só leitura, sem custo). A conta precisa
        estar compartilhada com o Business Manager da AdBoltz.
      </CabecalhoTela>

      <div className="space-y-2">
        <Secao
          titulo="Conta de anúncios"
          estado={info ? `${info.nome} · conferida em ${dataHora(new Date(info.conferidaEm))}` : cliente.metaContaId ?? "não ligada"}
        >
          <form action={salvarContaMeta.bind(null, id)} className="flex max-w-xl flex-wrap items-end gap-2">
            <label className="block min-w-64 flex-1 space-y-1">
              <span className="text-sm font-medium">Número da conta de anúncios</span>
              <input
                name="conta"
                defaultValue={cliente.metaContaId ?? ""}
                placeholder="act_1234567890"
                className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
              />
            </label>
            <button className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50">Salvar</button>
          </form>
          <p className="text-xs text-zinc-500">
            Está no Gerenciador de Anúncios, no seletor de contas, ou no link (act=...). Pode colar o link inteiro.
          </p>
          {info && (
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[160px_1fr]">
              <dt className="text-zinc-500">Nome na Meta</dt>
              <dd>{info.nome}</dd>
              <dt className="text-zinc-500">Situação</dt>
              <dd className={info.status === 1 ? "" : "text-amber-700"}>{STATUS_CONTA[info.status] ?? `código ${info.status}`}</dd>
              <dt className="text-zinc-500">Moeda e fuso</dt>
              <dd>
                {info.moeda} · {info.fuso}
              </dd>
            </dl>
          )}
          <BotaoTestarMeta
            desabilitado={!temMeta || !cliente.metaContaId}
            motivoDesabilitado={!temMeta ? SEM_META : "Informe e salve o número da conta antes."}
            acao={testarConexaoMeta.bind(null, id)}
          />
        </Secao>

        <Secao titulo="Campanhas na Meta" estado={`${campanhas.length} campanhas · ${ativas.length} ativas`}>
          {campanhas.length === 0 ? (
            <p className="text-sm text-zinc-500">Nenhuma campanha buscada ainda. Teste a conexão acima.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-zinc-500">
                  <tr className="border-b border-zinc-200">
                    <th className="py-2 pr-4 font-medium">Campanha</th>
                    <th className="py-2 pr-4 font-medium">Objetivo</th>
                    <th className="py-2 pr-4 font-medium">Situação</th>
                    <th className="py-2 font-medium">Criada em</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {campanhas.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 pr-4">{c.nome}</td>
                      <td className="py-2 pr-4 text-zinc-600">{c.objetivo ? OBJETIVO[c.objetivo] ?? c.objetivo : "—"}</td>
                      <td className={`py-2 pr-4 ${c.status === "ACTIVE" ? "text-emerald-700" : "text-zinc-500"}`}>
                        {c.status ? STATUS_CAMPANHA[c.status] ?? c.status : "—"}
                      </td>
                      <td className="py-2 text-zinc-500">{c.criadaNaMeta ? dataHora(c.criadaNaMeta).slice(0, 10) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-zinc-500">Os números (gasto, resultados, custo por resultado) entram na próxima etapa.</p>
        </Secao>
      </div>
    </>
  );
}
