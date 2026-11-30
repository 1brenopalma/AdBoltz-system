"use client";

import { useState, useTransition } from "react";
import { definirEstruturaAtiva, salvarEstrutura } from "@/app/acoes-criativos";

type Parte = { rotulo: string; instrucao: string };
export type EstruturaTela = {
  id: string;
  nome: string;
  descricao: string;
  partes: Parte[];
  formatosEquivalentes: string[];
  ativa: boolean;
};
// Formatos com forma própria (não usam a estrutura do conceito): os que podem ser equivalentes a uma estrutura.
export type FormatoProprio = { id: string; nome: string };

// Biblioteca de estruturas narrativas (D63): a criação de conceitos escolhe uma por conceito. Nos formatos que são
// só um jeito de gravar, o roteiro segue as partes dela; nos formatos com forma própria, vale o esqueleto do formato.
export function EditorEstruturas({ itens, formatosProprios }: { itens: EstruturaTela[]; formatosProprios: FormatoProprio[] }) {
  const [novo, setNovo] = useState(false);
  const ativas = itens.filter((e) => e.ativa);
  const arquivadas = itens.filter((e) => !e.ativa);
  const [verArquivadas, setVerArquivadas] = useState(false);
  return (
    <section className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
      <div>
        <h2 className="text-lg font-semibold text-zinc-900">Estruturas narrativas</h2>
        <p className="mt-1 text-zinc-600">
          A criação de conceitos escolhe uma estrutura para cada conceito, e você pode trocar no cartão. Nos formatos marcados com “usa a estrutura
          do conceito”, o roteiro segue as partes da estrutura. Nos formatos com forma própria, vale o esqueleto do formato; os equivalentes de
          cada estrutura não geram aviso. Toda estrutura termina em CTA.
        </p>
      </div>
      <div className="space-y-1">
        {ativas.map((e) => (
          <CartaoEstrutura key={e.id} inicial={e} formatosProprios={formatosProprios} />
        ))}
      </div>
      {arquivadas.length > 0 && (
        <div className="space-y-1">
          <button type="button" onClick={() => setVerArquivadas((v) => !v)} className="text-zinc-500 hover:text-zinc-900">
            {verArquivadas ? "Esconder" : "Ver"} as {arquivadas.length} arquivadas (conceitos antigos ainda apontam para elas)
          </button>
          {verArquivadas && arquivadas.map((e) => <CartaoEstrutura key={e.id} inicial={e} formatosProprios={formatosProprios} />)}
        </div>
      )}
      {novo ? (
        <CartaoEstrutura
          inicial={{ id: "", nome: "", descricao: "", partes: [{ rotulo: "CTA", instrucao: "" }], formatosEquivalentes: [], ativa: true }}
          formatosProprios={formatosProprios}
          aoTerminar={() => setNovo(false)}
        />
      ) : (
        <button onClick={() => setNovo(true)} className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50">
          Nova estrutura
        </button>
      )}
    </section>
  );
}

function CartaoEstrutura({ inicial, formatosProprios, aoTerminar }: { inicial: EstruturaTela; formatosProprios: FormatoProprio[]; aoTerminar?: () => void }) {
  const ehNova = !inicial.id;
  const [aberto, setAberto] = useState(ehNova);
  const [nome, setNome] = useState(inicial.nome);
  const [descricao, setDescricao] = useState(inicial.descricao);
  const [partes, setPartes] = useState<Parte[]>(inicial.partes);
  const [equivalentes, setEquivalentes] = useState<string[]>(inicial.formatosEquivalentes);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const mudarParte = (i: number, campo: keyof Parte, valor: string) => setPartes((l) => l.map((x, j) => (j === i ? { ...x, [campo]: valor } : x)));
  const moverParte = (i: number, d: -1 | 1) =>
    setPartes((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const n = [...l];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const rodar = (f: () => Promise<void>, ok: string) =>
    iniciar(async () => {
      try {
        setMsg(null);
        await f();
        setMsg(ok);
        if (ehNova) aoTerminar?.();
      } catch (e) {
        setMsg(e instanceof Error ? e.message : String(e));
      }
    });
  const nomeDoFormato = (id: string) => formatosProprios.find((f) => f.id === id)?.nome;

  return (
    <div className={`rounded-lg border bg-white ${inicial.ativa ? "border-zinc-200" : "border-dashed border-zinc-300 opacity-70"}`}>
      {!ehNova && (
        <button type="button" onClick={() => setAberto((v) => !v)} className="flex w-full flex-wrap items-center gap-2 px-4 py-2 text-left hover:bg-zinc-50">
          <span className={`inline-block w-3 text-zinc-400 transition-transform ${aberto ? "rotate-90" : ""}`}>▸</span>
          <span className="font-medium">{inicial.nome}</span>
          <span className="text-xs text-zinc-500">{inicial.partes.map((x) => x.rotulo).join(" · ")}</span>
          {!inicial.ativa && <span className="rounded-full bg-zinc-100 px-2 text-xs text-zinc-600">arquivada</span>}
          {!aberto && inicial.formatosEquivalentes.length > 0 && (
            <span className="ml-auto max-w-[45%] truncate text-xs text-zinc-500">
              equivale a {inicial.formatosEquivalentes.map(nomeDoFormato).filter(Boolean).join(", ")}
            </span>
          )}
        </button>
      )}
      {aberto && (
        <div className={`space-y-3 px-4 pb-4 ${ehNova ? "pt-4" : "border-t border-zinc-100 pt-3"}`}>
          <label className="block space-y-1">
            <span className="text-zinc-600">Nome</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} className="w-full rounded-lg border border-zinc-300 px-3 py-1.5" />
          </label>
          <label className="block space-y-1">
            <span className="text-zinc-600">Quando usar (o Claude lê para escolher)</span>
            <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={2} className="w-full rounded-lg border border-zinc-300 px-3 py-1.5" />
          </label>
          <div className="space-y-2">
            <p className="text-zinc-600">Partes depois dos 3 ganchos, em ordem. A última é sempre CTA.</p>
            {partes.map((x, i) => (
              <div key={i} className="grid gap-2 rounded-lg border border-zinc-100 bg-zinc-50 p-2 sm:grid-cols-[11rem_1fr_auto]">
                <input
                  value={x.rotulo}
                  onChange={(e) => mudarParte(i, "rotulo", e.target.value)}
                  placeholder="RÓTULO"
                  className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 font-medium uppercase"
                />
                <textarea
                  value={x.instrucao}
                  onChange={(e) => mudarParte(i, "instrucao", e.target.value)}
                  rows={2}
                  placeholder="Como escrever esta parte"
                  className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5"
                />
                <span className="flex items-start gap-2 text-zinc-500">
                  <button type="button" onClick={() => moverParte(i, -1)} disabled={i === 0} className="hover:text-zinc-900 disabled:opacity-30" aria-label="Subir">
                    ↑
                  </button>
                  <button type="button" onClick={() => moverParte(i, 1)} disabled={i === partes.length - 1} className="hover:text-zinc-900 disabled:opacity-30" aria-label="Descer">
                    ↓
                  </button>
                  <button type="button" onClick={() => setPartes((l) => l.filter((_, j) => j !== i))} className="text-red-700 hover:underline">
                    Tirar
                  </button>
                </span>
              </div>
            ))}
            <button type="button" onClick={() => setPartes((l) => [...l.slice(0, -1), { rotulo: "", instrucao: "" }, ...l.slice(-1)])} className="text-sky-700 hover:underline">
              Adicionar parte
            </button>
          </div>
          <div className="space-y-1.5">
            <p className="text-zinc-600">Formatos com forma própria equivalentes a esta estrutura (não geram aviso no cartão do conceito):</p>
            <div className="flex flex-wrap gap-1.5">
              {formatosProprios.map((f) => {
                const marcado = equivalentes.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={marcado}
                    onClick={() => setEquivalentes((l) => (marcado ? l.filter((x) => x !== f.id) : [...l, f.id]))}
                    className={`rounded-full border px-2.5 py-0.5 text-xs ${marcado ? "border-sky-600 bg-sky-50 font-medium text-sky-800" : "border-zinc-300 text-zinc-600 hover:bg-zinc-50"}`}
                  >
                    {f.nome}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              disabled={pendente}
              onClick={() => rodar(() => salvarEstrutura(inicial.id || null, { nome, descricao, partes, formatosEquivalentes: equivalentes }), "Salvo.")}
              className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
            >
              {pendente ? "Salvando..." : ehNova ? "Criar estrutura" : "Salvar"}
            </button>
            {ehNova ? (
              <button onClick={aoTerminar} className="text-zinc-600 hover:underline">
                Cancelar
              </button>
            ) : (
              <button
                disabled={pendente}
                onClick={() =>
                  rodar(() => definirEstruturaAtiva(inicial.id, !inicial.ativa), inicial.ativa ? "Arquivada: a criação de conceitos não usa mais." : "Reativada.")
                }
                className="text-zinc-600 hover:underline"
              >
                {inicial.ativa ? "Arquivar" : "Reativar"}
              </button>
            )}
            {msg && <span className="text-zinc-700">{msg}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
