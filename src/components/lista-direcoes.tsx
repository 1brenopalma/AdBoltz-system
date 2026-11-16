"use client";

import { useState, useTransition } from "react";
import {
  aprovarPropostas,
  definirStatusDirecao,
  editarDirecao,
} from "@/app/acoes-criativos";

export type DirecaoTela = {
  id: string;
  ordem: number;
  formato: string;
  duracao: string | null;
  publico: string;
  consciencia: string;
  angulo: string;
  tipoGancho: string;
  inicioGancho: string;
  promessa: string;
  evidencias: string[];
  porque: string;
  status: string;
  editada: boolean;
  estruturaId: string | null;
};

const COR_STATUS: Record<string, string> = {
  proposta: "bg-zinc-100 text-zinc-700",
  aprovada: "bg-emerald-100 text-emerald-800",
  descartada: "bg-red-100 text-red-700",
};
const NOME_STATUS: Record<string, string> = {
  proposta: "a revisar",
  aprovada: "aprovada",
  descartada: "descartada",
};
// Quantas direções aparecem antes do fade; o resto abre no botão.
const VISIVEIS = 2;

export function ListaDirecoes({
  loteId,
  itens,
  formatos,
  niveis,
  estruturas,
}: {
  loteId: string;
  itens: DirecaoTela[];
  formatos: Record<string, string>;
  niveis: readonly string[];
  // A primeira é a padrão (vale para vídeo sem estrutura escolhida).
  estruturas: { id: string; nome: string; ativa: boolean }[];
}) {
  const nomeEstrutura = (id: string | null) =>
    (estruturas.find((e) => e.id === id) ?? estruturas[0])?.nome ?? "";
  const [editando, setEditando] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);
  const escondidas = Math.max(0, itens.length - VISIVEIS);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const aprovadas = itens.filter((d) => d.status === "aprovada").length;
  const propostas = itens.filter((d) => d.status === "proposta").length;
  const rodar = (f: () => Promise<void>) =>
    iniciar(async () => {
      try {
        setErro(null);
        await f();
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    });

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-zinc-600">
          {aprovadas} aprovadas, {propostas} a revisar,{" "}
          {itens.length - aprovadas - propostas} descartadas.
        </span>
        {propostas > 0 && (
          <button
            disabled={pendente}
            onClick={() => rodar(() => aprovarPropostas(loteId))}
            className="ml-auto rounded-md border border-emerald-300 bg-white px-3 py-1.5 font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
          >
            Aprovar as {propostas} a revisar
          </button>
        )}
      </div>
      {erro && <p className="text-red-700">{erro}</p>}

      <ol className="space-y-2">
        {(todas ? itens : itens.slice(0, VISIVEIS)).map(cartao)}
      </ol>
      {escondidas > 0 && !todas && (
        <div className="relative">
          {/* Prévia da próxima direção, cortada e sumindo no fade. */}
          <ol
            aria-hidden
            className="pointer-events-none max-h-24 overflow-hidden select-none"
            style={{
              maskImage:
                "linear-gradient(to bottom, black 0, transparent 100%)",
            }}
          >
            {cartao(itens[VISIVEIS])}
          </ol>
          <button
            onClick={() => setTodas(true)}
            className="absolute inset-x-0 bottom-0 mx-auto w-fit rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 shadow-sm hover:bg-zinc-50"
          >
            Mostrar mais {escondidas}{" "}
            {escondidas === 1 ? "direção" : "direções"}
          </button>
        </div>
      )}
      {todas && itens.length > VISIVEIS && (
        <button
          onClick={() => setTodas(false)}
          className="text-zinc-600 hover:underline"
        >
          Mostrar só as {VISIVEIS} primeiras
        </button>
      )}
    </div>
  );

  function cartao(d: DirecaoTela) {
    return (
      <li
        key={d.id}
        className={`rounded-lg border bg-white p-3 ${d.status === "descartada" ? "border-zinc-200 opacity-60" : "border-zinc-200"}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-zinc-400">#{d.ordem}</span>
          <span className="font-medium">
            {formatos[d.formato] ?? d.formato}
            {d.duracao ? ` · ${d.duracao}` : ""}
          </span>
          <span
            className={`rounded px-1.5 text-xs ${COR_STATUS[d.status] ?? ""}`}
          >
            {NOME_STATUS[d.status] ?? d.status}
          </span>
          {d.editada && (
            <span className="rounded bg-sky-50 px-1.5 text-xs text-sky-700">
              editada por você
            </span>
          )}
          <span className="ml-auto flex gap-2">
            {d.status !== "aprovada" && (
              <button
                disabled={pendente}
                onClick={() =>
                  rodar(() => definirStatusDirecao(d.id, "aprovada"))
                }
                className="text-emerald-700 hover:underline"
              >
                Aprovar
              </button>
            )}
            {d.status !== "descartada" && (
              <button
                disabled={pendente}
                onClick={() =>
                  rodar(() => definirStatusDirecao(d.id, "descartada"))
                }
                className="text-red-700 hover:underline"
              >
                Descartar
              </button>
            )}
            {d.status !== "proposta" && (
              <button
                disabled={pendente}
                onClick={() =>
                  rodar(() => definirStatusDirecao(d.id, "proposta"))
                }
                className="text-zinc-600 hover:underline"
              >
                Voltar para revisão
              </button>
            )}
            <button
              onClick={() => setEditando(editando === d.id ? null : d.id)}
              className="text-sky-700 hover:underline"
            >
              {editando === d.id ? "Fechar edição" : "Editar"}
            </button>
          </span>
        </div>

        {editando !== d.id ? (
          <div className="mt-2 space-y-1">
            <p className="text-base font-medium text-zinc-900">
              “{d.inicioGancho}...”
            </p>
            <dl className="grid gap-x-3 gap-y-0.5 sm:grid-cols-[110px_1fr]">
              <dt className="text-zinc-500">Público</dt>
              <dd>
                {d.publico}{" "}
                <span className="text-zinc-500">({d.consciencia})</span>
              </dd>
              <dt className="text-zinc-500">Ângulo</dt>
              <dd>{d.angulo}</dd>
              <dt className="text-zinc-500">Gancho</dt>
              <dd>{d.tipoGancho}</dd>
              <dt className="text-zinc-500">Promessa</dt>
              <dd>{d.promessa}</dd>
              {d.formato.startsWith("video") && (
                <>
                  <dt className="text-zinc-500">Estrutura</dt>
                  <dd>{nomeEstrutura(d.estruturaId)}</dd>
                </>
              )}
              <dt className="text-zinc-500">Por quê</dt>
              <dd className="text-zinc-600">
                {d.porque}{" "}
                <span className="text-xs text-sky-700">
                  {d.evidencias.join(" ")}
                </span>
              </dd>
            </dl>
          </div>
        ) : (
          <form
            className="mt-3 grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              rodar(async () => {
                await editarDirecao(d.id, form);
                setEditando(null);
              });
            }}
          >
            <Campo
              nome="inicioGancho"
              rotulo="Primeiras palavras do gancho"
              valor={d.inicioGancho}
            />
            <Campo nome="publico" rotulo="Público" valor={d.publico} />
            <label className="block space-y-1">
              <span className="text-zinc-600">Nível de consciência</span>
              <select
                name="consciencia"
                defaultValue={d.consciencia}
                className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5"
              >
                {niveis.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <Campo nome="angulo" rotulo="Ângulo" valor={d.angulo} />
            <Campo
              nome="tipoGancho"
              rotulo="Tipo de gancho"
              valor={d.tipoGancho}
            />
            <Campo nome="promessa" rotulo="Promessa" valor={d.promessa} />
            {d.formato.startsWith("video") && (
              <label className="block space-y-1">
                <span className="text-zinc-600">Estrutura do vídeo</span>
                <select
                  name="estruturaId"
                  defaultValue={d.estruturaId ?? estruturas[0]?.id}
                  className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5"
                >
                  {estruturas
                    .filter((e) => e.ativa || e.id === d.estruturaId)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nome}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {d.duracao !== null && (
              <Campo nome="duracao" rotulo="Duração" valor={d.duracao} />
            )}
            <div>
              <button
                disabled={pendente}
                className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
              >
                Salvar edição
              </button>
            </div>
          </form>
        )}
      </li>
    );
  }
}

function Campo({
  nome,
  rotulo,
  valor,
}: {
  nome: string;
  rotulo: string;
  valor: string;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-zinc-600">{rotulo}</span>
      <input
        name={nome}
        defaultValue={valor}
        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5"
      />
    </label>
  );
}
