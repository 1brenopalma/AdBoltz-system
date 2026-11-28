"use client";

import { useState, useTransition } from "react";
import type { ResultadoConexao } from "@/app/acoes-desempenho";

// Testa a ligação com a conta de anúncios na Meta (só leitura, sem custo) e mostra o resultado.
export function BotaoTestarMeta({
  desabilitado,
  motivoDesabilitado,
  acao,
}: {
  desabilitado?: boolean;
  motivoDesabilitado?: string;
  acao: () => Promise<ResultadoConexao>;
}) {
  const [pendente, iniciar] = useTransition();
  const [resultado, setResultado] = useState<ResultadoConexao | null>(null);

  return (
    <div className="space-y-2">
      <button
        disabled={desabilitado || pendente}
        onClick={() =>
          iniciar(async () => {
            try {
              setResultado(await acao());
            } catch (e) {
              setResultado({ ok: false, erro: e instanceof Error ? e.message : "Erro inesperado." });
            }
          })
        }
        className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:bg-zinc-300 disabled:text-zinc-600"
      >
        {pendente ? "Testando..." : "Testar conexão e buscar campanhas"}
      </button>
      {desabilitado && motivoDesabilitado && <p className="text-sm text-amber-700">{motivoDesabilitado}</p>}
      {resultado?.ok === true && (
        <p className="text-sm text-emerald-700">
          Conectado à conta “{resultado.conta}”: {resultado.campanhas} campanhas ({resultado.ativas} ativas).
        </p>
      )}
      {resultado?.ok === false && <p className="max-w-2xl text-sm text-red-700">{resultado.erro}</p>}
    </div>
  );
}
