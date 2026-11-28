"use client";

import { useState, useTransition } from "react";

export type LinhaRanking = {
  pagina: string;
  paginaId: string | null;
  anuncios: number;
  termos: number;
  maiorTempoNoAr: number | null;
  videos: number;
  exemplo: string | null;
  totalAtivos: number | null;
  totalExato: boolean;
  doCliente: boolean;
};

// Ranking da descoberta de anunciantes. Você marca quem é do nicho e manda buscar os anúncios deles pela página
// (código da página, sem depender do nome exato).
export function RankingAnunciantes({
  linhas,
  cabecalho,
  medido,
  totalTermos,
  maxSelecao,
  custoPorAnunciante,
  tetoUsd,
  desabilitado,
  motivoDesabilitado,
  acao,
}: {
  linhas: LinhaRanking[];
  cabecalho: string;
  medido: boolean;
  totalTermos: number;
  maxSelecao: number;
  custoPorAnunciante: number;
  tetoUsd: number;
  desabilitado: boolean;
  motivoDesabilitado?: string;
  acao: (paginas: { nome: string; paginaId: string }[]) => Promise<void>;
}) {
  const [marcados, setMarcados] = useState<string[]>([]);
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const [verTodos, setVerTodos] = useState(false);
  const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;

  const visiveis = verTodos ? linhas : linhas.slice(0, 20);
  const escolhidos = linhas.filter((l) => l.paginaId && marcados.includes(l.paginaId));
  const alternar = (id: string) =>
    setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : m.length >= maxSelecao ? m : [...m, id]));

  return (
    <div className="space-y-2">
      <p className="text-xs text-zinc-500">{cabecalho}</p>
      <ol className="divide-y divide-zinc-100 rounded-md border border-zinc-200 text-sm">
        {visiveis.map((l, i) => {
          const marcado = Boolean(l.paginaId && marcados.includes(l.paginaId));
          const biblioteca = l.paginaId
            ? `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&view_all_page_id=${l.paginaId}`
            : `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&search_type=keyword_unordered&q=${encodeURIComponent(l.pagina)}`;
          return (
            <li key={`${l.paginaId ?? l.pagina}-${i}`} className={`px-3 py-2 ${marcado ? "bg-sky-50" : ""}`}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <input
                  type="checkbox"
                  aria-label={`Marcar ${l.pagina}`}
                  disabled={!l.paginaId || (!marcado && marcados.length >= maxSelecao)}
                  checked={marcado}
                  onChange={() => l.paginaId && alternar(l.paginaId)}
                  className="translate-y-0.5"
                />
                <span className="w-5 text-right text-zinc-400">{i + 1}</span>
                <a href={biblioteca} target="_blank" rel="noreferrer" className="font-medium text-sky-700 hover:underline">
                  {l.pagina}
                </a>
                {l.doCliente && <span className="text-xs text-zinc-500">(o cliente)</span>}
                {l.totalAtivos !== null && (
                  <strong className="text-zinc-900">
                    {l.totalExato ? "" : "~"}
                    {l.totalAtivos} {l.totalAtivos === 1 ? "anúncio ativo" : "anúncios ativos"}
                  </strong>
                )}
                <span className="text-zinc-600">
                  {[
                    `em ${l.termos} de ${totalTermos} ${totalTermos === 1 ? "termo" : "termos"}`,
                    `${l.anuncios} entre os mais vistos`,
                    l.videos > 0 ? `${l.videos} em vídeo` : null,
                    l.maiorTempoNoAr !== null ? `o mais antigo há ${l.maiorTempoNoAr} dias` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              {l.exemplo && (
                <details className="ml-14 mt-1">
                  <summary className="cursor-pointer text-xs text-zinc-500">Ver um anúncio</summary>
                  <p className="mt-1 whitespace-pre-line text-xs text-zinc-600">{l.exemplo}</p>
                </details>
              )}
            </li>
          );
        })}
      </ol>
      {linhas.length > 20 && !verTodos && (
        <button onClick={() => setVerTodos(true)} className="text-xs text-sky-700 hover:underline">
          Ver mais {linhas.length - 20} páginas {medido ? "(não medidas)" : ""}
        </button>
      )}

      {desabilitado ? (
        <div className="space-y-1">
          <button disabled className="rounded-full bg-zinc-300 px-4 py-2 text-sm text-zinc-600">
            Buscar anúncios dos marcados
          </button>
          {motivoDesabilitado && <p className="text-sm text-amber-700">{motivoDesabilitado}</p>}
        </div>
      ) : !confirmando ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            disabled={escolhidos.length === 0}
            onClick={() => setConfirmando(true)}
            className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-40"
          >
            Buscar anúncios dos marcados ({escolhidos.length})
          </button>
          <span className="text-xs text-zinc-500">Marque quem é do nicho, até {maxSelecao}.</span>
        </div>
      ) : (
        <div className="max-w-xl space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm">
          <p className="text-zinc-600">{escolhidos.map((e) => e.pagina).join(", ")}</p>
          <p className="font-semibold text-amber-700">Esta execução gasta crédito da Apify.</p>
          <p className="text-zinc-600">
            Estimativa: <strong>cerca de {usd(escolhidos.length * custoPorAnunciante)}</strong> ({escolhidos.length}{" "}
            páginas, até 30 anúncios ativos no Brasil cada, os mais vistos primeiro). Teto: {usd(tetoUsd)}. Os anúncios
            viram evidência.
          </p>
          {erro && <p className="text-red-700">{erro}</p>}
          <div className="flex gap-2">
            <button
              disabled={pendente}
              onClick={() =>
                iniciar(async () => {
                  try {
                    setErro(null);
                    await acao(escolhidos.map((e) => ({ nome: e.pagina, paginaId: e.paginaId as string })));
                    setConfirmando(false);
                    setMarcados([]);
                  } catch (e) {
                    setErro(e instanceof Error ? e.message : String(e));
                  }
                })
              }
              className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
            >
              {pendente ? "Iniciando..." : "Confirmar e rodar"}
            </button>
            <button
              disabled={pendente}
              onClick={() => setConfirmando(false)}
              className="rounded-full border border-zinc-200 px-4 py-2 text-zinc-900 hover:bg-zinc-100"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
