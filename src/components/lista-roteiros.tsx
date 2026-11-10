"use client";

import { useState, useTransition, type ReactNode } from "react";
import { avaliarRoteiro, reescreverRoteiro } from "@/app/acoes-criativos";
import { dataHora } from "@/lib/formato";

export type RoteiroTela = {
  id: string;
  versao: number;
  modo: string;
  texto: string;
  checagem: { regra: string; ok: boolean; detalhe: string }[];
  instrucao: string | null;
  status: string;
  motivo: string | null;
  custoUsd: number;
  criadoEm: string;
};

export type ItemRoteiros = {
  direcaoId: string;
  ordem: number;
  formato: string;
  duracao: string | null;
  inicioGancho: string;
  versoes: RoteiroTela[]; // mais nova primeiro
};

const STATUS: Record<string, { nome: string; cor: string }> = {
  a_revisar: { nome: "a revisar", cor: "bg-zinc-100 text-zinc-700" },
  aprovado: { nome: "aprovado", cor: "bg-emerald-100 text-emerald-800" },
  reprovado: { nome: "reprovado", cor: "bg-red-100 text-red-700" },
};

// Mostra o texto no formato de entrega: rótulos em negrito, ---, blocos de notas.
function TextoRoteiro({ texto }: { texto: string }) {
  const [falado, notas = ""] = texto.split("\n---\n");
  const render = (t: string) =>
    t.split("\n").map((linha, i): ReactNode => {
      const rotulo = linha.match(/^\*\*(.+)\*\*$/);
      if (rotulo) return <p key={i} className="mt-3 font-semibold first:mt-0">{rotulo[1]}</p>;
      if (!linha.trim()) return <div key={i} className="h-2" />;
      return <p key={i}>{linha}</p>;
    });
  return (
    <div className="space-y-2">
      <div className="rounded-md bg-zinc-50 p-3 leading-6 text-zinc-900">{render(falado)}</div>
      {notas && (
        <details className="text-zinc-700">
          <summary className="cursor-pointer text-sky-700">Direção de cena, legenda e notas</summary>
          <div className="mt-2 rounded-md border border-zinc-100 p-3 text-xs leading-5">{render(notas)}</div>
        </details>
      )}
    </div>
  );
}

export function ListaRoteiros({ itens, formatos }: { itens: ItemRoteiros[]; formatos: Record<string, string> }) {
  return (
    <ol className="space-y-3">
      {itens.map((item) => (
        <CartaoRoteiro key={item.direcaoId} item={item} formatos={formatos} />
      ))}
    </ol>
  );
}

function CartaoRoteiro({ item, formatos }: { item: ItemRoteiros; formatos: Record<string, string> }) {
  const atual = item.versoes[0];
  const [aberto, setAberto] = useState(false);
  const [acao, setAcao] = useState<null | "reprovar" | "reescrever">(null);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pendente, iniciar] = useTransition();
  const rodar = (f: () => Promise<void>) =>
    iniciar(async () => {
      try {
        setErro(null);
        await f();
        setAcao(null);
        setTexto("");
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    });

  const cabecalho = (
    <span className="flex flex-wrap items-center gap-2">
      <span className={`inline-block w-3 text-zinc-400 transition-transform ${aberto ? "rotate-90" : ""}`}>▸</span>
      <span className="font-mono text-xs text-zinc-400">#{item.ordem}</span>
      <span className="font-medium">
        {formatos[item.formato] ?? item.formato}
        {item.duracao ? ` · ${item.duracao}` : ""}
      </span>
      <span className="text-zinc-600">“{item.inicioGancho}...”</span>
    </span>
  );

  if (!atual) {
    return (
      <li className="rounded-lg border border-dashed border-zinc-300 bg-white px-4 py-2.5 text-sm text-zinc-500">
        {cabecalho} <span className="ml-2">sem roteiro ainda</span>
      </li>
    );
  }

  const falhas = atual.checagem.filter((c) => !c.ok);
  const st = STATUS[atual.status] ?? { nome: atual.status, cor: "" };

  return (
    <li className="rounded-lg border border-zinc-200 bg-white text-sm">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        className="flex w-full flex-wrap items-center gap-2 px-4 py-2.5 text-left hover:bg-zinc-50"
      >
        {cabecalho}
        <span className="ml-auto flex items-center gap-2">
          <span className="text-xs text-zinc-500">v{atual.versao}</span>
          <span className={`rounded px-1.5 text-xs ${falhas.length ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>
            {falhas.length ? `${falhas.length} regra(s) a conferir` : "regras ok"}
          </span>
          <span className={`rounded px-1.5 text-xs ${st.cor}`}>{st.nome}</span>
        </span>
      </button>

      {aberto && (
        <div className="space-y-3 border-t border-zinc-100 px-4 pb-4 pt-3">
          <TextoRoteiro texto={atual.texto} />

          <div>
            <p className="font-medium">Checagem de regras</p>
            <ul className="mt-1 space-y-0.5">
              {atual.checagem.map((c, i) => (
                <li key={i} className="flex gap-2">
                  <span className={c.ok ? "text-emerald-600" : "text-amber-600"}>{c.ok ? "✓" : "!"}</span>
                  <span>
                    <span className={c.ok ? "text-zinc-700" : "font-medium text-amber-900"}>{c.regra}</span>
                    {!c.ok && <span className="text-zinc-600">: {c.detalhe}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-xs text-zinc-500">
            Versão {atual.versao}, {atual.modo === "lote" ? "escrita na fila" : "escrita imediata"}, {dataHora(atual.criadoEm)}, custo US${" "}
            {atual.custoUsd.toFixed(2).replace(".", ",")}.
            {atual.instrucao && ` Ajuste pedido: ${atual.instrucao}`}
          </p>
          {atual.motivo && (
            <p className={atual.status === "reprovado" ? "text-red-700" : "text-zinc-700"}>Motivo: {atual.motivo}</p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(atual.texto);
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2000);
              }}
              className="text-sky-700 hover:underline"
            >
              {copiado ? "Copiado" : "Copiar texto"}
            </button>
            {atual.status !== "aprovado" && (
              <button disabled={pendente} onClick={() => rodar(() => avaliarRoteiro(atual.id, "aprovado", ""))} className="text-emerald-700 hover:underline">
                Aprovar
              </button>
            )}
            {atual.status !== "reprovado" && (
              <button onClick={() => setAcao(acao === "reprovar" ? null : "reprovar")} className="text-red-700 hover:underline">
                Reprovar
              </button>
            )}
            <button
              onClick={() => {
                setAcao(acao === "reescrever" ? null : "reescrever");
                setTexto(atual.motivo ?? "");
              }}
              className="text-sky-700 hover:underline"
            >
              Reescrever
            </button>
            {atual.status !== "a_revisar" && (
              <button disabled={pendente} onClick={() => rodar(() => avaliarRoteiro(atual.id, "a_revisar", ""))} className="text-zinc-600 hover:underline">
                Voltar para revisão
              </button>
            )}
          </div>

          {acao && (
            <div className="space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-3">
              <p className="font-medium">
                {acao === "reprovar"
                  ? "Por que reprova? O motivo fica guardado e vira aprendizado."
                  : "O que mudar nesta nova versão? (gasta crédito: uma escrita imediata, cerca de US$ 0,10 a 0,25)"}
              </p>
              <textarea
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                rows={3}
                className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2"
              />
              <button
                disabled={pendente}
                onClick={() =>
                  rodar(() =>
                    acao === "reprovar" ? avaliarRoteiro(atual.id, "reprovado", texto) : reescreverRoteiro(item.direcaoId, texto),
                  )
                }
                className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
              >
                {acao === "reprovar" ? "Reprovar" : "Confirmar e reescrever"}
              </button>
            </div>
          )}
          {erro && <p className="text-red-700">{erro}</p>}

          {item.versoes.length > 1 && (
            <details>
              <summary className="cursor-pointer text-zinc-600">Versões anteriores ({item.versoes.length - 1})</summary>
              <ul className="mt-2 space-y-2">
                {item.versoes.slice(1).map((v) => (
                  <li key={v.id} className="rounded-md border border-zinc-100 p-2">
                    <p className="text-xs text-zinc-500">
                      Versão {v.versao} · {STATUS[v.status]?.nome ?? v.status}
                      {v.motivo ? ` · Motivo: ${v.motivo}` : ""}
                    </p>
                    <TextoRoteiro texto={v.texto} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </li>
  );
}
