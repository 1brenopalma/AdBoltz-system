"use client";

import { useState, useTransition } from "react";
import { salvarSigla } from "@/app/actions";

// Sigla do cliente no código do anúncio (D62, ex.: UOL em UOL-L3-C07-v2-H1). Depois do primeiro roteiro ela trava:
// trocar exige confirmação, e a sigla antiga continua valendo na leitura dos nomes de anúncio que já estão no ar.
export function FormSigla({ clienteId, sigla, travada, anteriores }: { clienteId: string; sigla: string | null; travada: boolean; anteriores: string[] }) {
  const [texto, setTexto] = useState(sigla ?? "");
  const [trocando, setTrocando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const editavel = !travada || trocando;

  const salvar = () => {
    if (travada && !window.confirm(`Trocar a sigla ${sigla} por ${texto.toUpperCase()}? Os códigos novos usam a nova. Anúncios já no ar com ${sigla} continuam sendo reconhecidos.`)) return;
    setErro(null);
    iniciar(async () => {
      const r = await salvarSigla(clienteId, texto, travada);
      if (r.erro) setErro(r.erro);
      else {
        setTexto(r.sigla ?? texto);
        setTrocando(false);
      }
    });
  };

  return (
    <div className="space-y-2 rounded-xl border border-zinc-200 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-zinc-900">Sigla nos anúncios</span>
        {editavel ? (
          <>
            <input
              value={texto}
              onChange={(e) => setTexto(e.target.value.toUpperCase())}
              maxLength={5}
              placeholder="Ex.: UOL"
              aria-label="Sigla do cliente"
              className="w-24 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 font-mono uppercase"
            />
            <button
              type="button"
              disabled={pendente || !texto.trim()}
              onClick={salvar}
              className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
            >
              {pendente ? "Salvando..." : "Salvar sigla"}
            </button>
            {trocando && (
              <button
                type="button"
                onClick={() => {
                  setTrocando(false);
                  setTexto(sigla ?? "");
                }}
                className="text-zinc-500 hover:text-zinc-900"
              >
                Cancelar
              </button>
            )}
          </>
        ) : (
          <>
            <code className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-zinc-900">{sigla}</code>
            <button type="button" onClick={() => setTrocando(true)} className="text-sky-700 hover:underline">
              Trocar sigla
            </button>
          </>
        )}
      </div>
      <p className="text-xs text-zinc-500">
        {travada
          ? "Travada: este cliente já tem roteiros com código. Trocar não muda os nomes já gerados; a sigla antiga continua reconhecida."
          : "De 2 a 5 letras ou números, única entre os clientes. Vai no começo do código de cada anúncio (ex.: UOL-L1-C03-v1-H1)."}
        {anteriores.length > 0 && ` Siglas anteriores: ${anteriores.join(", ")}.`}
      </p>
      {erro && <p className="text-red-700">{erro}</p>}
    </div>
  );
}
