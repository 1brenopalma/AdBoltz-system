"use client";

import { useState, useTransition } from "react";

// Antes de qualquer execução paga: mostra a estimativa e só roda depois do "confirmar".
export function BotaoComEstimativa({
  rotulo,
  estimativa,
  detalhe,
  desabilitado,
  motivoDesabilitado,
  acao,
}: {
  rotulo: string;
  estimativa: string;
  detalhe: string;
  desabilitado?: boolean;
  motivoDesabilitado?: string;
  acao: () => Promise<void>;
}) {
  const [aberto, setAberto] = useState(false);
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  if (desabilitado) {
    return (
      <div className="space-y-1">
        <button disabled className="rounded-md bg-zinc-300 px-4 py-2 text-sm text-zinc-600">
          {rotulo}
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
        {rotulo}
      </button>
    );
  }

  return (
    <div className="max-w-xl space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
      <p className="text-sm font-semibold text-amber-900">Esta execução gasta crédito da API.</p>
      <p className="text-sm text-amber-900">
        Estimativa: <strong>{estimativa}</strong>
      </p>
      <p className="text-sm text-amber-900">{detalhe}</p>
      {erro && <p className="text-sm text-red-700">{erro}</p>}
      <div className="flex gap-2">
        <button
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              try {
                setErro(null);
                await acao();
                setAberto(false);
              } catch (e) {
                setErro(e instanceof Error ? e.message : String(e));
              }
            })
          }
          className="rounded-md bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50"
        >
          {pendente ? "Iniciando..." : "Confirmar e rodar"}
        </button>
        <button
          disabled={pendente}
          onClick={() => setAberto(false)}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm hover:bg-white"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
