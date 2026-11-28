import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { metaCampanhas, metaMetricas } from "@/db/schema";
import { salvarContaMeta, testarConexaoMeta } from "@/app/acoes-desempenho";
import { CabecalhoTela, Carregando, Secao } from "@/components/bloco";
import { BotaoTestarMeta } from "@/components/botao-testar-meta";
import { GraficoDiario, type Marca } from "@/components/grafico-diario";
import { carregarCliente, SEM_META, situacao } from "@/lib/cliente-dados";
import { exemplo, periodo, resumir, TIPOS, type Numeros, type Resumo, type TipoResultado } from "@/lib/desempenho";
import { dataHora, diaMes, dinheiro, dinheiroCurto, numero, percentual } from "@/lib/formato";
import { STATUS_CONTA } from "@/lib/meta-ads";

const PERIODOS = [7, 14, 30] as const;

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

// Desempenho: dashboard das campanhas do cliente na Meta (Marketing API, só leitura) e a ligação da conta.
export default function PaginaDesempenho({ params, searchParams }: PageProps<"/clientes/[id]/desempenho">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { id } = await params;
  const pedido = Number((await searchParams).dias);
  const dias = (PERIODOS as readonly number[]).includes(pedido) ? pedido : 14;
  const db = await getDb();
  const cliente = await carregarCliente(id);
  const { temMeta } = await situacao(id);
  const info = cliente.metaConta as InfoConta | null;
  const moeda = info?.moeda ?? "BRL";

  const conta = cliente.metaContaId;
  const campanhasReais = conta
    ? await db
        .select()
        .from(metaCampanhas)
        .where(and(eq(metaCampanhas.clienteId, id), eq(metaCampanhas.contaId, conta)))
        .orderBy(desc(metaCampanhas.criadaNaMeta))
    : [];
  const linhasReais = conta
    ? await db
        .select()
        .from(metaMetricas)
        .where(and(eq(metaMetricas.clienteId, id), eq(metaMetricas.contaId, conta), gte(metaMetricas.data, periodo(dias).inicioAnterior)))
        .orderBy(asc(metaMetricas.data))
    : [];
  // Sem números da Meta ainda: mostra o exemplo, sempre avisado.
  const ehExemplo = linhasReais.length === 0;
  const fonte = ehExemplo ? exemplo(id, cliente.nome) : { campanhas: campanhasReais, linhas: linhasReais };
  const r = resumir(fonte.linhas, fonte.campanhas, dias);

  return (
    <>
      <CabecalhoTela titulo="Desempenho">
        Os números das campanhas do cliente na Meta, por dia e por anúncio. Cada campanha conta o próprio resultado (lead,
        conversa ou compra), e tipos diferentes nunca se somam.
      </CabecalhoTela>

      {ehExemplo && (
        <div className="flex gap-3 rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm">
          <svg viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <circle cx="10" cy="10" r="8" />
            <path d="M10 9v5M10 6.2v.1" strokeLinecap="round" />
          </svg>
          <p className="text-zinc-700">
            <strong className="font-semibold text-zinc-900">Números de exemplo, inventados.</strong> Os reais aparecem aqui
            quando a conta de anúncios estiver ligada e sincronizada (seção “Conta de anúncios”, no fim da página).
          </p>
        </div>
      )}

      <div className="space-y-4">
        <Filtros clienteId={id} dias={dias} r={r} />
        <Indicadores r={r} moeda={moeda} dias={dias} />
        <Graficos r={r} moeda={moeda} />
        <TabelaCampanhas r={r} moeda={moeda} />
        <TabelaAnuncios r={r} moeda={moeda} />
      </div>

      <Secao
        titulo="Conta de anúncios"
        estado={info ? `${info.nome}, conferida em ${dataHora(new Date(info.conferidaEm))}` : (conta ?? "não ligada")}
      >
        <form action={salvarContaMeta.bind(null, id)} className="flex max-w-xl flex-wrap items-end gap-2">
          <label className="block min-w-64 flex-1 space-y-1">
            <span className="text-sm font-medium">Número da conta de anúncios</span>
            <input
              name="conta"
              defaultValue={conta ?? ""}
              placeholder="act_1234567890"
              className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
            />
          </label>
          <button className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50">Salvar</button>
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
              {info.moeda}, {info.fuso}
            </dd>
            <dt className="text-zinc-500">Campanhas</dt>
            <dd>
              {campanhasReais.length} ({campanhasReais.filter((c) => c.status === "ACTIVE").length} ativas)
            </dd>
          </dl>
        )}
        <BotaoTestarMeta
          desabilitado={!temMeta || !conta}
          motivoDesabilitado={!temMeta ? SEM_META : "Informe e salve o número da conta antes."}
          acao={testarConexaoMeta.bind(null, id)}
        />
      </Secao>
    </>
  );
}

// ---------- Contas ----------

const ctr = (n: Numeros) => (n.impressoes ? n.cliquesLink / n.impressoes : 0);
const cpm = (n: Numeros) => (n.impressoes ? (n.gasto / n.impressoes) * 1000 : 0);
const custo = (n: Numeros) => (n.resultados ? n.gasto / n.resultados : null);

// Marcas redondas do eixo Y (0 e mais 3 a 5 degraus).
function marcasDe(maximo: number, formatar: (v: number) => string): Marca[] {
  if (maximo <= 0) return [{ valor: 0, texto: formatar(0) }, { valor: 1, texto: formatar(1) }];
  const bruto = maximo / 4;
  const ordem = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * ordem).find((p) => p >= bruto) ?? ordem * 10;
  const marcas: Marca[] = [];
  for (let v = 0; v < maximo + passo; v += passo) marcas.push({ valor: v, texto: formatar(v) });
  return marcas;
}

// ---------- Partes da tela ----------

function Filtros({ clienteId, dias, r }: { clienteId: string; dias: number; r: Resumo }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <nav aria-label="Período" className="inline-flex rounded-full border border-zinc-300 bg-white p-0.5">
        {PERIODOS.map((p) => (
          <Link
            key={p}
            href={`/clientes/${clienteId}/desempenho?dias=${p}`}
            aria-current={p === dias ? "page" : undefined}
            scroll={false}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${p === dias ? "bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-600 hover:bg-zinc-100"}`}
          >
            {p} dias
          </Link>
        ))}
      </nav>
      <p className="text-sm text-zinc-500">
        {diaMes(r.inicio)} a {diaMes(r.fim)}, comparado com os {dias} dias anteriores. Hoje fica de fora: a Meta ainda está
        contando.
      </p>
    </div>
  );
}

// Variação contra o período anterior. `bomQuando`: se subir é bom, ruim ou nenhum dos dois (só informa).
function Variacao({ atual, anterior, bomQuando }: { atual: number | null; anterior: number | null; bomQuando: "sobe" | "desce" | "neutro" }) {
  if (atual === null || !anterior) return <span className="text-xs text-zinc-500">sem comparação</span>;
  const v = (atual - anterior) / anterior;
  if (Math.abs(v) < 0.005) return <span className="text-xs text-zinc-500">igual ao período anterior</span>;
  const sobe = v > 0;
  const bom = bomQuando === "neutro" ? null : (bomQuando === "sobe") === sobe;
  const cor = bom === null ? "text-zinc-600" : bom ? "text-emerald-700" : "text-red-700";
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${cor}`}>
      <svg viewBox="0 0 12 12" className={`h-3 w-3 ${sobe ? "" : "rotate-180"}`} fill="currentColor" aria-hidden>
        <path d="M6 2.5 10 8.5H2Z" />
      </svg>
      {sobe ? "+" : "−"}
      {percentual(Math.abs(v), 0)}
      <span className="font-normal text-zinc-500">vs anterior</span>
    </span>
  );
}

function Cartao({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-lg border border-zinc-200 bg-white p-5 ${className}`}>{children}</section>;
}

function Indicadores({ r, moeda, dias }: { r: Resumo; moeda: string; dias: number }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)]">
      {/* O número que a tela destaca: quanto foi investido no período. */}
      <Cartao>
        <h2 className="text-sm font-medium text-zinc-600">Investimento em {dias} dias</h2>
        <p className="mt-2 font-sans text-4xl font-semibold tracking-tight whitespace-nowrap text-zinc-900 [font-variant-numeric:proportional-nums] sm:text-5xl">
          {dinheiro(r.total.gasto, moeda)}
        </p>
        <div className="mt-1">
          <Variacao atual={r.total.gasto} anterior={r.totalAnterior.gasto} bomQuando="neutro" />
        </div>
        <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-zinc-100 pt-4 text-sm">
          <div>
            <dt className="text-zinc-500">Impressões</dt>
            <dd className="font-medium text-zinc-900">{numero(r.total.impressoes)}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">CTR do link</dt>
            <dd className="font-medium text-zinc-900">{percentual(ctr(r.total), 2)}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">CPM</dt>
            <dd className="font-medium text-zinc-900">{dinheiro(cpm(r.total), moeda)}</dd>
          </div>
        </dl>
      </Cartao>

      {/* Um cartão por tipo de resultado: quantidade e custo de cada um. */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {r.porTipo.length === 0 && (
          <Cartao>
            <p className="text-sm text-zinc-500">Nenhuma campanha com resultado medido no período.</p>
          </Cartao>
        )}
        {r.porTipo.map(({ tipo, atual, anterior }) => {
          const t = TIPOS[tipo];
          const roas = tipo === "compra" && atual.gasto ? atual.receita / atual.gasto : null;
          return (
            <Cartao key={tipo}>
              <h2 className="text-sm font-medium text-zinc-600">
                {t.nome}
                {tipo === r.principal && r.porTipo.length > 1 && <span className="font-normal text-zinc-500"> (maior investimento)</span>}
              </h2>
              <p className="mt-2 text-3xl font-semibold text-zinc-900 [font-variant-numeric:proportional-nums]">{numero(atual.resultados)}</p>
              <Variacao atual={atual.resultados} anterior={anterior.resultados} bomQuando="sobe" />
              <div className="mt-4 border-t border-zinc-100 pt-3">
                <p className="text-sm text-zinc-500">Custo por {t.singular}</p>
                <p className="text-lg font-semibold text-zinc-900">{custo(atual) === null ? "—" : dinheiro(custo(atual)!, moeda)}</p>
                <Variacao atual={custo(atual)} anterior={custo(anterior)} bomQuando="desce" />
              </div>
              {roas !== null && (
                <p className="mt-3 text-sm text-zinc-600">
                  Receita {dinheiro(atual.receita, moeda)}, ROAS {numero(roas, 2)}
                </p>
              )}
            </Cartao>
          );
        })}
      </div>
    </div>
  );
}

function Graficos({ r, moeda }: { r: Resumo; moeda: string }) {
  const principal = r.principal ? TIPOS[r.principal] : null;
  const custos = r.porDia.map((d) => (d.resultados ? d.gastoPrincipal / d.resultados : null));
  const maxGasto = Math.max(0, ...r.porDia.map((d) => d.gasto));
  const maxCusto = Math.max(0, ...custos.map((c) => c ?? 0));
  return (
    <Cartao>
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <h2 className="font-semibold text-zinc-900">Investimento por dia</h2>
          <GraficoDiario
            forma="colunas"
            descricao={`Investimento por dia de ${diaMes(r.inicio)} a ${diaMes(r.fim)}. Os valores estão na tabela abaixo.`}
            marcas={marcasDe(maxGasto, (v) => dinheiroCurto(v, moeda))}
            pontos={r.porDia.map((d) => ({ rotulo: diaMes(d.data), valor: d.gasto, texto: dinheiro(d.gasto, moeda) }))}
          />
        </div>
        <div className="min-w-0 space-y-3">
          <h2 className="font-semibold text-zinc-900">
            {principal ? `Custo por ${principal.singular} por dia` : "Custo por resultado por dia"}
            {principal && r.porTipo.length > 1 && (
              <span className="block text-sm font-normal text-zinc-500">Só as campanhas de {principal.nome.toLowerCase()}.</span>
            )}
          </h2>
          {principal ? (
            <GraficoDiario
              forma="linha"
              descricao={`Custo por ${principal.singular} por dia. Os valores estão na tabela abaixo.`}
              marcas={marcasDe(maxCusto, (v) => dinheiroCurto(v, moeda))}
              pontos={r.porDia.map((d, i) => ({
                rotulo: diaMes(d.data),
                valor: custos[i],
                texto: custos[i] === null ? "sem resultado" : dinheiro(custos[i]!, moeda),
              }))}
            />
          ) : (
            <p className="text-sm text-zinc-500">Sem campanha com resultado medido no período.</p>
          )}
        </div>
      </div>
      <details className="mt-4 border-t border-zinc-100 pt-3">
        <summary className="cursor-pointer text-sm text-sky-700">Ver os números por dia</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-zinc-500">
              <tr className="border-b border-zinc-200">
                <th className="py-2 pr-4 font-medium">Dia</th>
                <th className="py-2 pr-4 text-right font-medium">Investimento</th>
                {principal && <th className="py-2 pr-4 text-right font-medium">{principal.nome}</th>}
                {principal && <th className="py-2 text-right font-medium">Custo por {principal.singular}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {r.porDia.map((d, i) => (
                <tr key={d.data}>
                  <td className="py-1.5 pr-4">{diaMes(d.data)}</td>
                  <td className="py-1.5 pr-4 text-right">{dinheiro(d.gasto, moeda)}</td>
                  {principal && <td className="py-1.5 pr-4 text-right">{numero(d.resultados)}</td>}
                  {principal && <td className="py-1.5 text-right">{custos[i] === null ? "—" : dinheiro(custos[i]!, moeda)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Cartao>
  );
}

const th = "py-2 pr-4 font-medium";
const thNum = "py-2 pr-4 text-right font-medium";
const tdNum = "py-2.5 pr-4 text-right";

function ResultadoCelula({ tipo, numeros, moeda }: { tipo: TipoResultado | null; numeros: Numeros; moeda: string }) {
  if (!tipo) return <td className={`${tdNum} text-zinc-400`} colSpan={2}>sem resultado medido</td>;
  return (
    <>
      <td className={tdNum}>
        {numero(numeros.resultados)} <span className="text-zinc-500">{numeros.resultados === 1 ? TIPOS[tipo].singular : TIPOS[tipo].nome.toLowerCase()}</span>
      </td>
      <td className={tdNum}>{custo(numeros) === null ? "—" : dinheiro(custo(numeros)!, moeda)}</td>
    </>
  );
}

function TabelaCampanhas({ r, moeda }: { r: Resumo; moeda: string }) {
  return (
    <Cartao>
      <h2 className="font-semibold text-zinc-900">Campanhas</h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-zinc-500">
            <tr className="border-b border-zinc-200">
              <th className={th}>Campanha</th>
              <th className={thNum}>Investimento</th>
              <th className={thNum}>Resultados</th>
              <th className={thNum}>Custo por resultado</th>
              <th className={thNum}>CTR do link</th>
              <th className="py-2 font-medium">Situação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {r.campanhas.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 pr-4">
                  <span className="font-medium text-zinc-900">{c.nome}</span>
                  <span className="block text-xs text-zinc-500">{c.objetivo ? (OBJETIVO[c.objetivo] ?? c.objetivo) : "objetivo não informado"}</span>
                </td>
                <td className={tdNum}>{dinheiro(c.numeros.gasto, moeda)}</td>
                <ResultadoCelula tipo={c.tipo} numeros={c.numeros} moeda={moeda} />
                <td className={tdNum}>{percentual(ctr(c.numeros), 2)}</td>
                <td className="py-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className={`h-2 w-2 rounded-full ${c.status === "ACTIVE" ? "bg-emerald-600" : "bg-zinc-300"}`} />
                    {c.status ? (STATUS_CAMPANHA[c.status] ?? c.status) : "—"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Cartao>
  );
}

function TabelaAnuncios({ r, moeda }: { r: Resumo; moeda: string }) {
  // Menor custo por resultado de cada tipo, entre anúncios com pelo menos 3 resultados (evita sorte de 1 lead).
  const melhor = new Map<TipoResultado, string>();
  for (const tipo of Object.keys(TIPOS) as TipoResultado[]) {
    const candidatos = r.anuncios.filter((a) => a.tipo === tipo && a.numeros.resultados >= 3);
    candidatos.sort((a, b) => custo(a.numeros)! - custo(b.numeros)!);
    if (candidatos.length > 1) melhor.set(tipo, candidatos[0].id);
  }
  return (
    <Cartao>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-zinc-900">Anúncios</h2>
        <p className="text-sm text-zinc-500">O código do roteiro vem do nome do anúncio (ex.: UH-L3-R07).</p>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-zinc-500">
            <tr className="border-b border-zinc-200">
              <th className={th}>Roteiro</th>
              <th className={th}>Anúncio</th>
              <th className={thNum}>Investimento</th>
              <th className={thNum}>Resultados</th>
              <th className={thNum}>Custo por resultado</th>
              <th className="py-2 text-right font-medium">CTR do link</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {r.anuncios.map((a) => (
              <tr key={a.id}>
                <td className="py-2.5 pr-4 whitespace-nowrap">
                  {a.codigo ? <span className="font-medium text-zinc-900">{a.codigo}</span> : <span className="text-zinc-400">sem código</span>}
                </td>
                <td className="py-2.5 pr-4">
                  <span className="text-zinc-900">{a.codigo ? a.nome.replace(a.codigo, "").replace(/^\s*[|\-–]\s*/, "") : a.nome}</span>
                  <span className="block text-xs text-zinc-500">{a.campanha}</span>
                  {a.tipo && melhor.get(a.tipo) === a.id && (
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                      <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                        <path d="m2.5 6.5 2.2 2.2L9.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      menor custo por {TIPOS[a.tipo].singular}
                    </span>
                  )}
                </td>
                <td className={tdNum}>{dinheiro(a.numeros.gasto, moeda)}</td>
                <ResultadoCelula tipo={a.tipo} numeros={a.numeros} moeda={moeda} />
                <td className="py-2.5 text-right">{percentual(ctr(a.numeros), 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Cartao>
  );
}
