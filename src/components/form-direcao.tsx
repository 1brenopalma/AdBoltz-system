"use client";

import { useState, useTransition } from "react";

import type { PedidoLote as Pedido } from "@/lib/direcao";

// Pedido do lote: quantidade, formatos, durações e observação. Mostra o custo máximo antes de rodar.
export function FormDirecao({
  formatos,
  duracoes,
  estruturas,
  campanhas,
  desabilitado,
  motivoDesabilitado,
  estimar,
  acao,
}: {
  formatos: Record<string, string>;
  duracoes: readonly string[];
  estruturas: { id: string; nome: string; descricao: string }[];
  campanhas: { id: string; nome: string }[];
  desabilitado: boolean;
  motivoDesabilitado?: string;
  estimar: (p: Pedido) => Promise<number | null>;
  acao: (p: Pedido) => Promise<void>;
}) {
  const [aberto, setAberto] = useState(false);
  const [quantidade, setQuantidade] = useState(8);
  const [fmts, setFmts] = useState<Pedido["formatos"]>(Object.keys(formatos) as Pedido["formatos"]);
  const [durs, setDurs] = useState<string[]>([...duracoes]);
  const [ests, setEsts] = useState<string[]>(estruturas.map((e) => e.id));
  const [observacao, setObservacao] = useState("");
  const [campanhaId, setCampanhaId] = useState("");
  const [maximo, setMaximo] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
  const pedido = (): Pedido => ({
    quantidade,
    formatos: fmts,
    duracoes: durs,
    estruturas: ests,
    campanhaId: campanhaId || null,
    observacao,
  });
  const temVideo = fmts.some((f) => f.startsWith("video"));
  const alternar = <T extends string>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

  if (desabilitado) {
    return (
      <div className="space-y-1">
        <button disabled className="rounded-md bg-zinc-300 px-4 py-2 text-sm text-zinc-600">
          Propor direções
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
          iniciar(async () => setMaximo(await estimar(pedido())));
        }}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
      >
        Propor direções
      </button>
    );
  }

  return (
    <div className="max-w-2xl space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <span className="font-medium text-amber-900">Quantidade</span>
          <select
            value={quantidade}
            onChange={(e) => setQuantidade(Number(e.target.value))}
            className="rounded-md border border-amber-300 bg-white px-2 py-1"
          >
            {[6, 7, 8, 9, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {campanhas.length > 0 && (
          <label className="flex items-center gap-2">
            <span className="font-medium text-amber-900">Campanha</span>
            <select
              value={campanhaId}
              onChange={(e) => {
                setCampanhaId(e.target.value);
                const id = e.target.value || null;
                iniciar(async () => setMaximo(await estimar({ ...pedido(), campanhaId: id })));
              }}
              className="rounded-md border border-amber-300 bg-white px-2 py-1"
            >
              <option value="">Sem campanha (base)</option>
              {campanhas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-1 font-medium text-amber-900">Formatos</legend>
        {Object.entries(formatos).map(([k, nome]) => (
          <label key={k} className="flex items-center gap-1">
            <input type="checkbox" checked={fmts.includes(k as Pedido["formatos"][number])} onChange={() => setFmts((l) => alternar(l, k as Pedido["formatos"][number]))} />
            {nome}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-1 font-medium text-amber-900">Durações dos vídeos</legend>
        {duracoes.map((d) => (
          <label key={d} className="flex items-center gap-1">
            <input type="checkbox" checked={durs.includes(d)} onChange={() => setDurs((l) => alternar(l, d))} />
            {d}
          </label>
        ))}
      </fieldset>
      {temVideo && (
        <fieldset className="space-y-1">
          <legend className="mb-1 font-medium text-amber-900">
            Estruturas dos vídeos{" "}
            <span className="font-normal text-amber-800">(o Claude distribui entre as marcadas; você troca na revisão)</span>
          </legend>
          {estruturas.map((e) => (
            <label key={e.id} className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={ests.includes(e.id)}
                onChange={() => setEsts((l) => (l.includes(e.id) && l.length === 1 ? l : alternar(l, e.id)))}
              />
              <span>
                <span className="font-medium">{e.nome}</span>
                {e.descricao && <span className="text-amber-800">. {e.descricao}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <label className="block space-y-1">
        <span className="font-medium text-amber-900">Observação para este lote (opcional)</span>
        <textarea
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          rows={2}
          placeholder="Ex.: foco em quem já conhece o problema e está comparando opções"
          className="w-full rounded-md border border-amber-300 bg-white px-3 py-2"
        />
      </label>
      <p className="font-semibold text-amber-900">Esta execução gasta crédito da API.</p>
      <p className="text-amber-900">
        Custo: <strong>{maximo === null ? "calculando..." : `no máximo ${usd(maximo)}`}</strong>. Uma chamada ao Claude
        com o método, a análise e os anúncios dos concorrentes. Você aprova cada direção antes de qualquer texto.
      </p>
      {erro && <p className="text-red-700">{erro}</p>}
      <div className="flex gap-2">
        <button
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              try {
                setErro(null);
                await acao(pedido());
                setAberto(false);
              } catch (e) {
                setErro(e instanceof Error ? e.message : String(e));
              }
            })
          }
          className="rounded-md bg-amber-700 px-4 py-2 font-medium text-white hover:bg-amber-800 disabled:opacity-50"
        >
          {pendente ? "Aguarde..." : "Confirmar e rodar"}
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
