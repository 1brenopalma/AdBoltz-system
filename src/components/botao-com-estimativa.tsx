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
        <button disabled className="rounded-full bg-zinc-300 px-4 py-2 text-sm text-zinc-600">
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
        className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110"
      >
        {rotulo}
      </button>
    );
  }

  // Aberta, a caixa ocupa uma linha própria quando está numa fileira flex: o invólucro tem largura total (basis-full) e a
  // caixa, o limite de leitura por dentro (com o limite no próprio item, o navegador a punha ao lado dos botões). No
  // topo do Painel ela abria ao lado do produto em foco e desmontava o cabeçalho.
  return (
    <div data-estimativa className="w-full basis-full">
    <div className="max-w-2xl space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
      <p className="text-sm font-semibold text-amber-700">Esta execução gasta crédito da API.</p>
      <p className="text-sm text-zinc-600">
        Estimativa: <strong>{estimativa}</strong>
      </p>
      <p className="text-sm text-zinc-600">{detalhe}</p>
      {erro && <p className="text-sm text-red-700">{erro}</p>}
      <div className="flex flex-wrap gap-2">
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
          className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
        >
          {pendente ? "Iniciando..." : "Confirmar e rodar"}
        </button>
        <button
          disabled={pendente}
          onClick={() => setAberto(false)}
          className="rounded-full border border-zinc-300 px-4 py-2 text-sm hover:bg-white"
        >
          Cancelar
        </button>
      </div>
    </div>
    </div>
  );
}
