"use client";

import { useState, useTransition } from "react";

// Botão discreto de excluir, em texto cinza. Pede confirmação dizendo o que será apagado; não tem desfazer.
export function BotaoExcluir({
  rotulo,
  confirmacao,
  acao,
  depois,
}: {
  rotulo: string;
  // A pergunta da confirmação: o que vai ser apagado.
  confirmacao: string;
  acao: () => Promise<void>;
  // Chamado depois de excluir (ex.: fechar o documento aberto).
  depois?: () => void;
}) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pendente}
        onClick={() => {
          if (!window.confirm(`${confirmacao}\n\nNão dá para desfazer.`)) return;
          iniciar(async () => {
            try {
              setErro(null);
              await acao();
              depois?.();
            } catch (e) {
              setErro(e instanceof Error ? e.message : String(e));
            }
          });
        }}
        className="text-sm text-zinc-500 underline-offset-2 hover:text-red-700 hover:underline disabled:opacity-50"
      >
        {pendente ? "Excluindo..." : rotulo}
      </button>
      {erro && <span className="text-sm text-red-700">{erro}</span>}
    </span>
  );
}
