"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { excluirExecucao, pararExecucao } from "@/app/actions";
import { dataHora, hora } from "@/lib/formato";

type Evento = {
  id: number;
  tipo: string;
  texto: string;
  url: string | null;
  criadoEm: string;
};

export type ResumoExecucao = {
  id: string;
  titulo: string;
  status: string;
  modelo: string | null;
  custoUsd: number;
  tetoUsd: number | null;
  buscasPorCategoria: number | null;
  iniciadoEm: string;
  concluidoEm: string | null;
  buscas: number;
  leituras: number;
  tokensEntrada: number;
  tokensSaida: number;
  tokensCacheEscrita: number;
  tokensCacheLeitura: number;
  resumo: string | null;
  erro: string | null;
  commit: string | null;
  alteradosSemCommit: string[];
  totalAlteradosSemCommit: number;
  servidorVelho: string[];
};

const ROTULO: Record<string, { nome: string; cor: string }> = {
  inicio: { nome: "Início", cor: "bg-zinc-100 text-zinc-700" },
  etapa: { nome: "Etapa", cor: "bg-zinc-800 text-white" },
  nota: { nome: "Claude", cor: "bg-violet-100 text-violet-800" },
  busca: { nome: "Busca", cor: "bg-sky-100 text-sky-800" },
  resultado: { nome: "Resultados", cor: "bg-sky-50 text-sky-700" },
  leitura: { nome: "Abrindo", cor: "bg-indigo-100 text-indigo-800" },
  pagina: { nome: "Página lida", cor: "bg-indigo-50 text-indigo-700" },
  evidencia: { nome: "Trecho salvo", cor: "bg-emerald-100 text-emerald-800" },
  aviso: { nome: "Aviso", cor: "bg-amber-100 text-amber-800" },
  erro: { nome: "Erro", cor: "bg-red-100 text-red-800" },
  fim: { nome: "Fim", cor: "bg-zinc-800 text-white" },
};

const STATUS: Record<string, { nome: string; cor: string }> = {
  rodando: { nome: "Em andamento", cor: "bg-sky-100 text-sky-800" },
  concluida: { nome: "Concluída", cor: "bg-emerald-100 text-emerald-800" },
  erro: { nome: "Parou com erro", cor: "bg-red-100 text-red-800" },
  interrompida: { nome: "Interrompida", cor: "bg-amber-100 text-amber-800" },
};

function usd(v: number) {
  return `US$ ${v.toFixed(2).replace(".", ",")}`;
}

function duracao(inicio: string, fim: string | null, agora: number) {
  const ms = (fim ? new Date(fim).getTime() : agora) - new Date(inicio).getTime();
  const s = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(s / 60);
  return min > 0 ? `${min} min ${s % 60} s` : `${s} s`;
}


// O que a execução gerou e pode ser excluído junto com ela.
export type Vinculados = { trechos: number; analises: number };

export function PainelExecucao({ inicial, vinculados }: { inicial: ResumoExecucao; vinculados: Vinculados }) {
  const router = useRouter();
  const [status, setStatus] = useState(inicial.status);
  const [custo, setCusto] = useState(inicial.custoUsd);
  const [concluidoEm, setConcluidoEm] = useState(inicial.concluidoEm);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [mostrarPassos, setMostrarPassos] = useState(inicial.status === "rodando");
  const [agora, setAgora] = useState(() => Date.now());
  const [parando, setParando] = useState(false);
  const [expandido, setExpandido] = useState(false);
  // Começa sempre fechada (só a linha de título), mesmo rodando, até clicar.
  const [aberto, setAberto] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erroExclusao, setErroExclusao] = useState<string | null>(null);
  const temDados = vinculados.trechos > 0 || vinculados.analises > 0;

  const excluir = async (levarDados: boolean) => {
    try {
      setExcluindo(true);
      await excluirExecucao(inicial.id, levarDados);
    } catch (e) {
      setErroExclusao(e instanceof Error ? e.message : String(e));
      setExcluindo(false);
    }
  };
  const ultimoId = useRef(0);
  const ultimaAtualizacaoDaPagina = useRef(0);
  const rodando = status === "rodando";

  const buscar = useCallback(async () => {
    const resp = await fetch(`/api/execucoes/${inicial.id}?depois=${ultimoId.current}`, { cache: "no-store" });
    if (!resp.ok) return;
    const dados: {
      execucao: { status: string; custoUsd: number; concluidoEm: string | null };
      eventos: Evento[];
    } = await resp.json();
    if (dados.eventos.length > 0) {
      ultimoId.current = dados.eventos[dados.eventos.length - 1].id;
      setEventos((anteriores) => [...anteriores, ...dados.eventos]);
      // Trechos novos: atualiza a lista de evidências da página, no máximo a cada 8 segundos.
      // Conceito novo (criação de conceitos, D57): atualiza na hora, para ele aparecer na pasta.
      const conceitoNovo = dados.eventos.some((e) => e.tipo === "conceito");
      if (conceitoNovo || (dados.eventos.some((e) => e.tipo === "evidencia") && Date.now() - ultimaAtualizacaoDaPagina.current > 8000)) {
        ultimaAtualizacaoDaPagina.current = Date.now();
        router.refresh();
      }
    }
    setCusto(dados.execucao.custoUsd);
    setConcluidoEm(dados.execucao.concluidoEm);
    setCarregado(true);
    setStatus((anterior) => {
      if (anterior === "rodando" && dados.execucao.status !== "rodando") router.refresh();
      return dados.execucao.status;
    });
  }, [inicial.id, router]);

  // Enquanto roda: consulta os eventos novos a cada 1,5 s e atualiza o relógio.
  useEffect(() => {
    if (!rodando) return;
    const primeira = setTimeout(buscar, 0);
    const consulta = setInterval(buscar, 1500);
    const relogio = setInterval(() => setAgora(Date.now()), 1000);
    return () => {
      clearTimeout(primeira);
      clearInterval(consulta);
      clearInterval(relogio);
    };
  }, [rodando, buscar]);

  // Execução já terminada: carrega o passo a passo só quando abrir.
  useEffect(() => {
    if (!rodando && mostrarPassos && !carregado) {
      const t = setTimeout(buscar, 0);
      return () => clearTimeout(t);
    }
  }, [rodando, mostrarPassos, carregado, buscar]);

  const contar = (tipo: string) => eventos.filter((e) => e.tipo === tipo).length;
  const trechos = contar("evidencia");
  const verificados = eventos.filter((e) => e.tipo === "evidencia" && e.texto.startsWith("Trecho salvo e verificado")).length;
  const atual = [...eventos].reverse().find((e) => ["nota", "busca", "leitura", "pagina", "evidencia", "conceito", "aviso"].includes(e.tipo));
  const indiceEtapa = eventos.map((e) => e.tipo).lastIndexOf("etapa");
  const etapa = indiceEtapa >= 0 ? eventos[indiceEtapa] : null;
  const buscasNaEtapa = indiceEtapa >= 0 ? eventos.slice(indiceEtapa).filter((e) => e.tipo === "busca").length : 0;
  const teto = inicial.tetoUsd;
  // Só a coleta tem buscas por etapa; a análise é uma chamada única.
  const ehColeta = inicial.buscasPorCategoria !== null;
  const fracao = teto ? Math.min(1, custo / teto) : 0;
  const st = STATUS[status] ?? { nome: status, cor: "bg-zinc-100 text-zinc-700" };

  return (
    <div className={`rounded-lg border bg-white text-sm ${rodando ? "border-sky-300 shadow-sm" : "border-zinc-200"}`}>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="flex w-full flex-wrap items-center gap-3 px-4 py-2.5 text-left enabled:hover:bg-zinc-50"
      >
        <span className={`inline-block w-3 text-zinc-400 transition-transform ${aberto ? "rotate-90" : ""}`}>▸</span>
        {rodando && <span className="h-3 w-3 animate-pulse rounded-full bg-sky-500" aria-hidden />}
        <span className="font-medium">{inicial.titulo}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.cor}`}>{st.nome}</span>
        {/* A duração de uma execução rodando muda entre o servidor e o navegador: aviso de hidratação ignorado aqui. */}
        <span className="text-zinc-500" suppressHydrationWarning>
          {dataHora(inicial.iniciadoEm)} · {duracao(inicial.iniciadoEm, concluidoEm, agora)}
        </span>
        {inicial.commit && (
          <span className="font-mono text-xs text-zinc-500" title="Commit do código quando a execução começou">
            {inicial.commit}
          </span>
        )}
        {inicial.servidorVelho.length > 0 && (
          <span
            className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800"
            title={`Mudou no disco depois da carga: ${inicial.servidorVelho.join(", ")}`}
          >
            servidor com código velho
          </span>
        )}
        {inicial.totalAlteradosSemCommit > 0 && (
          <span
            className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
            title={inicial.alteradosSemCommit.join("\n")}
          >
            {inicial.totalAlteradosSemCommit} {inicial.totalAlteradosSemCommit === 1 ? "arquivo alterado" : "arquivos alterados"} sem commit
          </span>
        )}
        <span className="ml-auto font-medium">{usd(custo)}</span>
      </button>

      {aberto && (
      <div className="border-t border-zinc-100 px-4 pb-4">
      {rodando && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-medium">
              {etapa ? etapa.texto : ehColeta ? "Começando..." : inicial.titulo}
              {etapa && inicial.buscasPorCategoria !== null && (
                <span className="ml-2 font-normal text-zinc-500">
                  {buscasNaEtapa} de {inicial.buscasPorCategoria} buscas nesta etapa
                </span>
              )}
            </p>
            <button
              disabled={parando}
              onClick={async () => {
                setParando(true);
                await pararExecucao(inicial.id);
              }}
              className="ml-auto rounded-full border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {parando ? "Parando..." : "Parar"}
            </button>
          </div>
          <div className="rounded-md bg-sky-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-sky-700">Agora</p>
            <p className="mt-1 text-zinc-800">{atual ? atual.texto : "Preparando a primeira chamada ao Claude..."}</p>
          </div>

          {ehColeta && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Contador rotulo="Buscas" valor={contar("busca")} />
              <Contador rotulo="Páginas lidas" valor={contar("pagina")} />
              <Contador rotulo="Trechos salvos" valor={trechos} />
              <Contador rotulo="Verificados" valor={verificados} />
            </div>
          )}

          {teto !== null && (
            <div>
              <div className="flex justify-between text-xs text-zinc-600">
                <span>
                  Custo até agora: {usd(custo)} de {usd(teto)} (teto)
                </span>
                <span>atualiza a cada resposta do Claude</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded bg-zinc-200">
                <div
                  className={`h-full ${fracao > 0.85 ? "bg-amber-500" : "bg-sky-500"}`}
                  style={{ width: `${Math.round(fracao * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {!rodando && (
        <div className="mt-2 space-y-2">
          <p className="text-zinc-600">
            {ehColeta && `${inicial.buscas} buscas, ${inicial.leituras} páginas lidas. `}Tokens: {inicial.tokensEntrada.toLocaleString("pt-BR")} entrada,{" "}
            {inicial.tokensCacheLeitura.toLocaleString("pt-BR")} do cache, {inicial.tokensCacheEscrita.toLocaleString("pt-BR")} gravados no cache,{" "}
            {inicial.tokensSaida.toLocaleString("pt-BR")} saída. Modelo {inicial.modelo}.
            {inicial.commit && ` Código no commit ${inicial.commit}.`}
          </p>
          {inicial.erro && <p className="text-red-700">{inicial.erro}</p>}
          {inicial.resumo && <p className="whitespace-pre-line text-zinc-700">{inicial.resumo}</p>}
        </div>
      )}

      <div className="mt-4">
        <div className="flex gap-4">
          <button onClick={() => setMostrarPassos((v) => !v)} className="text-sky-700 hover:underline">
            {mostrarPassos ? "Esconder passo a passo" : "Ver passo a passo"}
          </button>
          {mostrarPassos && (
            <button onClick={() => setExpandido((v) => !v)} className="text-sky-700 hover:underline">
              {expandido ? "Reduzir" : "Expandir"}
            </button>
          )}
        </div>
        {mostrarPassos && (
          // Altura fixa (8 linhas) para não crescer enquanto chegam eventos; fade em cima e embaixo.
          // Expandido: mais alto e com o texto inteiro de cada evento.
          <ol
            className={`mt-2 space-y-1 overflow-y-auto rounded-md border border-zinc-100 bg-zinc-50 px-2 py-4 ${expandido ? "h-[36rem]" : "h-56"}`}
            style={{
              maskImage: "linear-gradient(to bottom, transparent 0, black 1.25rem, black calc(100% - 1.25rem), transparent 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 0, black 1.25rem, black calc(100% - 1.25rem), transparent 100%)",
            }}
          >
            {!carregado && !rodando && <li className="text-zinc-500">Carregando...</li>}
            {carregado && eventos.length === 0 && (
              <li className="text-zinc-500">Sem passo a passo registrado (execuções antigas não guardavam).</li>
            )}
            {[...eventos].reverse().map((e) => {
              const r = ROTULO[e.tipo] ?? { nome: e.tipo, cor: "bg-zinc-100 text-zinc-700" };
              return (
                <li key={e.id} className="flex gap-2">
                  <span className="shrink-0 font-mono text-xs leading-5 text-zinc-400">{hora(e.criadoEm)}</span>
                  <span className={`h-5 shrink-0 rounded-full px-2 text-xs leading-5 ${r.cor}`}>{r.nome}</span>
                  <span className={`min-w-0 text-zinc-800 ${expandido ? "break-words" : "truncate"}`}>
                    {e.tipo === "leitura" && e.url ? (
                      <a href={e.url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">
                        {e.texto}
                      </a>
                    ) : (
                      <>
                        {e.texto}
                        {e.url && (
                          <>
                            {" "}
                            <a href={e.url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">
                              abrir
                            </a>
                          </>
                        )}
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {!rodando && (
        <div className="mt-4 border-t border-zinc-100 pt-3">
          {!confirmandoExclusao ? (
            <button onClick={() => setConfirmandoExclusao(true)} className="text-red-700 hover:underline">
              Excluir execução
            </button>
          ) : (
            <div className="space-y-2 rounded-md border border-red-200 bg-red-50 p-3">
              <p className="font-medium text-red-900">Excluir esta execução? Não dá para desfazer.</p>
              <p className="text-red-900">
                Some o registro, o passo a passo e o custo dela do total da página (a fatura real continua na Claude
                Console).
                {vinculados.trechos > 0 && ` Ela gerou ${vinculados.trechos} trechos de evidência.`}
                {vinculados.analises > 0 && " Ela gerou uma análise."}
              </p>
              {erroExclusao && <p className="text-red-700">{erroExclusao}</p>}
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={excluindo}
                  onClick={() => excluir(false)}
                  className="rounded-full border border-red-300 bg-white px-3 py-1.5 font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  {temDados ? "Excluir só o registro" : "Excluir"}
                </button>
                {temDados && (
                  <button
                    disabled={excluindo}
                    onClick={() => excluir(true)}
                    className="rounded-full bg-red-700 px-3 py-1.5 font-medium text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    {vinculados.trechos > 0
                      ? `Excluir registro e os ${vinculados.trechos} trechos`
                      : "Excluir registro e a análise"}
                  </button>
                )}
                <button
                  disabled={excluindo}
                  onClick={() => setConfirmandoExclusao(false)}
                  className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 hover:bg-zinc-50"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      </div>
      )}
    </div>
  );
}

function Contador({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="rounded-md border border-zinc-200 p-2 text-center">
      <p className="text-xl font-semibold tabular-nums">{valor}</p>
      <p className="text-xs text-zinc-500">{rotulo}</p>
    </div>
  );
}
