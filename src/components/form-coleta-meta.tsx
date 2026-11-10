"use client";

import { useState, useTransition } from "react";

// Lista editável de anunciantes + estimativa + confirmação antes de gastar.
export function FormColetaMeta({
  sugeridos,
  custoPorAnunciante,
  maxAnunciantes,
  tetoUsd,
  desabilitado,
  motivoDesabilitado,
  acao,
}: {
  sugeridos: string[];
  custoPorAnunciante: number;
  maxAnunciantes: number;
  tetoUsd: number;
  desabilitado: boolean;
  motivoDesabilitado?: string;
  acao: (anunciantes: string[]) => Promise<void>;
}) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState(sugeridos.join("\n"));
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const lista = texto
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, maxAnunciantes);
  const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;

  if (desabilitado) {
    return (
      <div className="space-y-1">
        <button disabled className="rounded-md bg-zinc-300 px-4 py-2 text-sm text-zinc-600">
          Buscar anúncios dos concorrentes
        </button>
        {motivoDesabilitado && <p className="text-sm text-amber-700">{motivoDesabilitado}</p>}
      </div>
    );
  }

  if (!aberto) {
    return (
      <button
        onClick={() => setAberto(true)}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
      >
        Buscar anúncios dos concorrentes
      </button>
    );
  }

  return (
    <div className="max-w-xl space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
      <label className="block space-y-1">
        <span className="font-medium text-amber-900">
          Anunciantes para buscar (um por linha, até {maxAnunciantes}). Use o nome como aparece no Facebook.
        </span>
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={Math.min(10, Math.max(4, lista.length + 1))}
          className="w-full rounded-md border border-amber-300 bg-white px-3 py-2"
        />
      </label>
      <p className="font-semibold text-amber-900">Esta execução gasta crédito da Apify.</p>
      <p className="text-amber-900">
        Estimativa: <strong>cerca de {usd(lista.length * custoPorAnunciante)}</strong> ({lista.length} anunciantes, até
        30 anúncios ativos no Brasil cada). Teto: {usd(tetoUsd)}. Sem transcrição de vídeo nesta etapa.
      </p>
      {erro && <p className="text-red-700">{erro}</p>}
      <div className="flex gap-2">
        <button
          disabled={pendente || lista.length === 0}
          onClick={() =>
            iniciar(async () => {
              try {
                setErro(null);
                await acao(lista);
                setAberto(false);
              } catch (e) {
                setErro(e instanceof Error ? e.message : String(e));
              }
            })
          }
          className="rounded-md bg-amber-700 px-4 py-2 font-medium text-white hover:bg-amber-800 disabled:opacity-50"
        >
          {pendente ? "Iniciando..." : "Confirmar e rodar"}
        </button>
        <button
          disabled={pendente}
          onClick={() => setAberto(false)}
          className="rounded-md border border-zinc-300 bg-white px-4 py-2 hover:bg-zinc-50"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
