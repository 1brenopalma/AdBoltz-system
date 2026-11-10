"use client";

import { useState, useTransition } from "react";

type Estimativa = { quantidade: number; imediatoMax: number; loteMax: number };

// Escolhe o modo (fila da API ou imediato), mostra o custo máximo de cada um e confirma.
export function FormEscrita({
  tetoUsd,
  desabilitado,
  motivoDesabilitado,
  estimar,
  acao,
}: {
  tetoUsd: number;
  desabilitado: boolean;
  motivoDesabilitado?: string;
  estimar: () => Promise<Estimativa>;
  acao: (modo: "imediato" | "lote") => Promise<void>;
}) {
  const [aberto, setAberto] = useState(false);
  const [est, setEst] = useState<Estimativa | null>(null);
  const [modo, setModo] = useState<"imediato" | "lote">("lote");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;

  if (desabilitado) {
    return (
      <div className="space-y-1">
        <button disabled className="rounded-md bg-zinc-300 px-4 py-2 text-sm text-zinc-600">
          Escrever roteiros
        </button>
        {motivoDesabilitado && <p className="text-sm text-amber-700">{motivoDesabilitado}</p>}
      </div>
    );
  }

  if (!aberto) {
    return (
      <button
        onClick={() => {
          setAberto(true);
          iniciar(async () => setEst(await estimar()));
        }}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
      >
        Escrever roteiros das direções aprovadas
      </button>
    );
  }

  const loteCabe = est ? est.loteMax <= tetoUsd : true;
  return (
    <div className="max-w-2xl space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
      {!est ? (
        <p className="text-amber-900">Calculando...</p>
      ) : est.quantidade === 0 ? (
        <p className="text-amber-900">Nenhuma direção aprovada sem roteiro. Aprove direções primeiro.</p>
      ) : (
        <>
          <p className="font-medium text-amber-900">{est.quantidade} roteiro(s) a escrever. Escolha o modo:</p>
          <label className={`flex gap-2 ${loteCabe ? "" : "opacity-50"}`}>
            <input type="radio" disabled={!loteCabe} checked={modo === "lote"} onChange={() => setModo("lote")} />
            <span>
              <strong>Na fila da API</strong>, no máximo {usd(est.loteMax)}. Metade do preço da escrita; normalmente fica
              pronto em minutos, pode levar até 1 hora. Você acompanha a fila aqui.
              {!loteCabe && " Passa do teto de US$ 1: aprove menos direções de uma vez."}
            </span>
          </label>
          <label className="flex gap-2">
            <input type="radio" checked={modo === "imediato"} onChange={() => setModo("imediato")} />
            <span>
              <strong>Imediato</strong>, no máximo {usd(est.imediatoMax)}, ao vivo, um roteiro por vez.
              {est.imediatoMax > tetoUsd &&
                ` Para no teto de ${usd(tetoUsd)}: os que não couberem ficam para outra execução.`}
            </span>
          </label>
          <p className="text-amber-900">
            Cada roteiro passa pela checagem de regras (uma chamada curta ao Claude), já incluída no valor. O máximo
            supõe as respostas mais longas possíveis; o normal é bem menos.
          </p>
        </>
      )}
      {erro && <p className="text-red-700">{erro}</p>}
      <div className="flex gap-2">
        <button
          disabled={pendente || !est || est.quantidade === 0}
          onClick={() =>
            iniciar(async () => {
              try {
                setErro(null);
                await acao(modo);
                setAberto(false);
              } catch (e) {
                setErro(e instanceof Error ? e.message : String(e));
              }
            })
          }
          className="rounded-md bg-amber-700 px-4 py-2 font-medium text-white hover:bg-amber-800 disabled:opacity-50"
        >
          {pendente ? "Aguarde..." : "Confirmar e escrever"}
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
