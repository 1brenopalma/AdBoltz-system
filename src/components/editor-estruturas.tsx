"use client";

import { useState, useTransition } from "react";
import { definirEstruturaAtiva, salvarEstrutura } from "@/app/acoes-criativos";

type Parte = { rotulo: string; instrucao: string };
export type EstruturaTela = { id: string; nome: string; descricao: string; partes: Parte[]; ativa: boolean };

// Biblioteca de estruturas de vídeo: cada uma lista as partes depois dos 3 ganchos, com a instrução de cada parte.
export function EditorEstruturas({ itens }: { itens: EstruturaTela[] }) {
  const [nova, setNova] = useState(false);
  return (
    <div className="space-y-2 text-sm">
      {itens.map((e, i) => (
        <CartaoEstrutura key={e.id} inicial={e} padrao={i === 0} />
      ))}
      {nova ? (
        <CartaoEstrutura
          inicial={{ id: "", nome: "", descricao: "", partes: [{ rotulo: "", instrucao: "" }], ativa: true }}
          aoTerminar={() => setNova(false)}
        />
      ) : (
        <button
          onClick={() => setNova(true)}
          className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50"
        >
          Nova estrutura
        </button>
      )}
    </div>
  );
}

function CartaoEstrutura({
  inicial,
  padrao,
  aoTerminar,
}: {
  inicial: EstruturaTela;
  padrao?: boolean;
  aoTerminar?: () => void;
}) {
  const ehNova = !inicial.id;
  const [aberto, setAberto] = useState(ehNova);
  const [nome, setNome] = useState(inicial.nome);
  const [descricao, setDescricao] = useState(inicial.descricao);
  const [partes, setPartes] = useState<Parte[]>(inicial.partes);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const mudar = (i: number, campo: keyof Parte, valor: string) =>
    setPartes((l) => l.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)));
  const mover = (i: number, d: -1 | 1) =>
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

  return (
    <div className={`rounded-lg border bg-white ${inicial.ativa ? "border-zinc-200" : "border-dashed border-zinc-300 opacity-70"}`}>
      {!ehNova && (
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className="flex w-full flex-wrap items-center gap-2 px-4 py-2.5 text-left hover:bg-zinc-50"
        >
          <span className={`inline-block w-3 text-zinc-400 transition-transform ${aberto ? "rotate-90" : ""}`}>▸</span>
          <span className="font-medium">{inicial.nome}</span>
          {padrao && <span className="rounded bg-zinc-100 px-1.5 text-xs text-zinc-600">padrão</span>}
          {!inicial.ativa && <span className="rounded bg-zinc-100 px-1.5 text-xs text-zinc-600">arquivada</span>}
          <span className="ml-auto text-xs text-zinc-500">
            HOOK 1-3 · {inicial.partes.map((p) => p.rotulo).join(" · ")}
          </span>
        </button>
      )}
      {aberto && (
        <div className={`space-y-3 px-4 pb-4 ${ehNova ? "pt-4" : "border-t border-zinc-100 pt-3"}`}>
          <label className="block space-y-1">
            <span className="text-zinc-600">Nome</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} className="w-full rounded-md border border-zinc-300 px-3 py-1.5" />
          </label>
          <label className="block space-y-1">
            <span className="text-zinc-600">Quando usar</span>
            <textarea
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              rows={2}
              className="w-full rounded-md border border-zinc-300 px-3 py-1.5"
            />
          </label>
          <div className="space-y-2">
            <p className="text-zinc-600">
              Partes depois dos 3 ganchos, em ordem. O rótulo aparece no roteiro em negrito; a instrução diz ao Claude
              como escrever a parte.
            </p>
            {partes.map((p, i) => (
              <div key={i} className="grid gap-2 rounded-md border border-zinc-100 bg-zinc-50 p-2 sm:grid-cols-[11rem_1fr_auto]">
                <input
                  value={p.rotulo}
                  onChange={(e) => mudar(i, "rotulo", e.target.value)}
                  placeholder="RÓTULO"
                  className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 font-medium uppercase"
                />
                <textarea
                  value={p.instrucao}
                  onChange={(e) => mudar(i, "instrucao", e.target.value)}
                  rows={2}
                  placeholder="Como escrever esta parte"
                  className="rounded-md border border-zinc-300 bg-white px-2 py-1.5"
                />
                <span className="flex items-start gap-2 text-zinc-500">
                  <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} className="hover:text-zinc-900 disabled:opacity-30" aria-label="Subir">
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => mover(i, 1)}
                    disabled={i === partes.length - 1}
                    className="hover:text-zinc-900 disabled:opacity-30"
                    aria-label="Descer"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => setPartes((l) => l.filter((_, j) => j !== i))}
                    className="text-red-700 hover:underline"
                  >
                    Tirar
                  </button>
                </span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setPartes((l) => [...l, { rotulo: "", instrucao: "" }])}
              className="text-sky-700 hover:underline"
            >
              Adicionar parte
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              disabled={pendente}
              onClick={() => rodar(() => salvarEstrutura(inicial.id || null, { nome, descricao, partes }), "Salvo.")}
              className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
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
                  rodar(
                    () => definirEstruturaAtiva(inicial.id, !inicial.ativa),
                    inicial.ativa ? "Arquivada: não aparece mais para novos lotes." : "Reativada.",
                  )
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
