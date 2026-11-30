"use client";

import { useState, useTransition } from "react";
import { Lista } from "@/components/lista";
import { LinhaApoioPersona } from "@/components/apoio-persona";
import type { ApoioPersona } from "@/lib/apoio-persona";

// Personas do cliente, editáveis (D68, P2). A criação de conceitos usa as ativas, na versão editada.

const FORCA: Record<string, { nome: string; cor: string }> = {
  alta: { nome: "forte", cor: "bg-red-100 text-red-800" },
  media: { nome: "média", cor: "bg-amber-100 text-amber-800" },
  baixa: { nome: "fraca", cor: "bg-zinc-100 text-zinc-600" },
};

export type EvidenciaDaPersona = { codigo: string | null; url: string; titulo: string | null; trecho: string };

export type PersonaNaTela = {
  id: string;
  nome: string;
  quem: string;
  quer: string;
  trava: string;
  forca: string;
  consciencia: string;
  ativa: boolean;
  editada: boolean;
  original: { nome: string; quem: string; quer: string; trava: string; forca: string; consciencia: string } | null;
  apoio: ApoioPersona;
  evidencias: EvidenciaDaPersona[];
};

type Acoes = {
  salvar: (id: string, form: FormData) => Promise<void>;
  ativar: (id: string, ativa: boolean) => Promise<void>;
  reativar: (id: string) => Promise<void>;
  substituir: () => Promise<void>;
};

export function EditorPersonas({
  personas,
  arquivadas,
  pendencia,
  niveis,
  acoes,
}: {
  personas: PersonaNaTela[];
  arquivadas: { id: string; nome: string; forca: string; arquivadaEm: string }[];
  pendencia: { novas: number; editadas: number; criadoEm: string } | null;
  niveis: readonly string[];
  acoes: Acoes;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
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
    <div className="space-y-3">
      {pendencia && (
        <div className="space-y-2 rounded-xl bg-amber-100 px-3 py-2.5 text-amber-900">
          <p>
            A análise de {pendencia.criadoEm} trouxe {pendencia.novas} personas novas.
            {pendencia.editadas > 0
              ? ` Você editou ${pendencia.editadas} das atuais, por isso elas não foram trocadas.`
              : " As atuais ainda não foram trocadas."}{" "}
            Ao substituir, as atuais vão para Arquivadas e podem ser reativadas.
          </p>
          <button
            disabled={pendente}
            onClick={() => rodar(acoes.substituir)}
            className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
          >
            Substituir pelas novas
          </button>
        </div>
      )}
      {erro && <p className="rounded-xl bg-red-100 px-3 py-2 text-red-700">{erro}</p>}
      {personas.length === 0 ? (
        <p className="text-zinc-500">Nenhuma persona. Elas saem da análise.</p>
      ) : (
        <ol className="space-y-4">
          {personas.map((p) => (
            <ItemPersona key={p.id} p={p} niveis={niveis} pendente={pendente} rodar={rodar} acoes={acoes} />
          ))}
        </ol>
      )}
      <p className="text-xs text-zinc-500">
        A criação de conceitos usa só as ativas, na versão editada. Conceitos antigos guardam o nome que a persona tinha.
      </p>
      {arquivadas.length > 0 && (
        <details className="rounded-xl border border-zinc-200">
          <summary className="cursor-pointer px-3 py-2 text-zinc-700">Arquivadas ({arquivadas.length})</summary>
          <ul className="space-y-1.5 border-t border-zinc-200 px-3 py-2">
            {arquivadas.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 text-xs ${FORCA[a.forca]?.cor ?? ""}`}>{FORCA[a.forca]?.nome ?? a.forca}</span>
                <span>{a.nome}</span>
                <span className="text-xs text-zinc-500">arquivada em {a.arquivadaEm}</span>
                <button disabled={pendente} onClick={() => rodar(() => acoes.reativar(a.id))} className="text-sm text-sky-700 hover:underline disabled:opacity-50">
                  Reativar
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ItemPersona({
  p,
  niveis,
  pendente,
  rodar,
  acoes,
}: {
  p: PersonaNaTela;
  niveis: readonly string[];
  pendente: boolean;
  rodar: (f: () => Promise<void>) => void;
  acoes: Acoes;
}) {
  const [editando, setEditando] = useState(false);

  if (editando) {
    return (
      <li>
        <form
          action={(form) =>
            rodar(async () => {
              await acoes.salvar(p.id, form);
              setEditando(false);
            })
          }
          className="space-y-2 rounded-xl border border-zinc-200 p-3"
        >
          <Campo rotulo="Nome" name="nome" valor={p.nome} />
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs text-zinc-500">Força</span>
              <Lista name="forca" defaultValue={p.forca} opcoes={Object.entries(FORCA).map(([valor, f]) => ({ valor, nome: f.nome }))} />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-zinc-500">Nível de consciência</span>
              <Lista name="consciencia" defaultValue={p.consciencia} opcoes={niveis.map((n) => ({ valor: n, nome: n }))} />
            </label>
          </div>
          <Campo rotulo="Quem é" name="quem" valor={p.quem} linhas={2} />
          <Campo rotulo="O que quer" name="quer" valor={p.quer} linhas={2} />
          <Campo rotulo="O que trava" name="trava" valor={p.trava} linhas={2} />
          <div className="flex gap-3 pt-1">
            <button disabled={pendente} className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
              {pendente ? "Salvando..." : "Salvar"}
            </button>
            <button type="button" onClick={() => setEditando(false)} className="text-sm text-zinc-600 hover:underline">
              Cancelar
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className={p.ativa ? "" : "opacity-60"}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 text-xs ${FORCA[p.forca]?.cor ?? ""}`}>{FORCA[p.forca]?.nome ?? p.forca}</span>
        <span className="font-medium">{p.nome}</span>
        <span className="text-xs text-zinc-500">{p.consciencia}</span>
        {p.editada && <span className="rounded-full bg-sky-50 px-2 text-xs text-sky-700">editada por você</span>}
        {!p.ativa && <span className="rounded-full bg-zinc-100 px-2 text-xs text-zinc-600">desativada</span>}
        <span className="ml-auto flex gap-3 text-sm">
          <button onClick={() => setEditando(true)} className="text-sky-700 hover:underline">
            Editar
          </button>
          <button disabled={pendente} onClick={() => rodar(() => acoes.ativar(p.id, !p.ativa))} className="text-sky-700 hover:underline disabled:opacity-50">
            {p.ativa ? "Desativar" : "Ativar"}
          </button>
        </span>
      </div>
      <LinhaApoioPersona apoio={p.apoio} />
      {p.evidencias.length > 0 && (
        <span className="mt-1 inline-flex flex-wrap gap-1">
          {p.evidencias.map((e, i) => (
            <a
              key={i}
              href={e.url}
              target="_blank"
              rel="noreferrer"
              title={`${e.titulo ?? e.url}\n\n${e.trecho.slice(0, 400)}`}
              className="rounded-full bg-sky-50 px-2 text-xs text-sky-700 hover:bg-sky-100"
            >
              {e.codigo ?? "fora da análise atual"}
            </a>
          ))}
        </span>
      )}
      <p className="text-zinc-600">{p.quem}</p>
      <dl className="mt-1 grid gap-x-4 sm:grid-cols-[60px_1fr]">
        <dt className="text-zinc-500">Quer</dt>
        <dd>{p.quer}</dd>
        <dt className="text-zinc-500">Trava</dt>
        <dd>{p.trava}</dd>
      </dl>
      {p.editada && p.original && (
        <details className="mt-1 text-xs text-zinc-500">
          <summary className="cursor-pointer">Como veio da análise</summary>
          <p className="mt-1">
            <span className="font-medium">{p.original.nome}</span> · {FORCA[p.original.forca]?.nome ?? p.original.forca} · {p.original.consciencia}
          </p>
          <p>{p.original.quem}</p>
          <p>Quer: {p.original.quer}</p>
          <p>Trava: {p.original.trava}</p>
        </details>
      )}
    </li>
  );
}

function Campo({ rotulo, name, valor, linhas }: { rotulo: string; name: string; valor: string; linhas?: number }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-zinc-500">{rotulo}</span>
      {linhas ? (
        <textarea name={name} defaultValue={valor} rows={linhas} className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5" />
      ) : (
        <input name={name} defaultValue={valor} className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5" />
      )}
    </label>
  );
}
