"use client";

import { useState, useTransition } from "react";

// Editor de texto do método (global ou do cliente). Cada salvamento com mudança vira uma versão nova.
export function EditorMetodo({
  texto,
  versao,
  linhas = 24,
  dica,
  acao,
}: {
  texto: string;
  versao: number | null;
  linhas?: number;
  dica?: string;
  acao: (form: FormData) => Promise<void>;
}) {
  const [valor, setValor] = useState(texto);
  const [nota, setNota] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const mudou = valor.trim() !== texto.trim();

  return (
    <div className="space-y-2 text-sm">
      {dica && <p className="text-zinc-600">{dica}</p>}
      <textarea
        value={valor}
        onChange={(e) => {
          setValor(e.target.value);
          setMsg(null);
        }}
        rows={linhas}
        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 font-mono text-xs leading-5"
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          placeholder="O que mudou (opcional)"
          className="min-w-64 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2"
        />
        <button
          disabled={!mudou || pendente}
          onClick={() =>
            iniciar(async () => {
              const form = new FormData();
              form.set("texto", valor);
              form.set("nota", nota);
              try {
                await acao(form);
                setNota("");
                setMsg("Salvo como versão nova.");
              } catch (e) {
                setMsg(e instanceof Error ? e.message : String(e));
              }
            })
          }
          className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-40"
        >
          {pendente ? "Salvando..." : "Salvar versão"}
        </button>
        {mudou && (
          <button onClick={() => setValor(texto)} className="text-zinc-600 hover:underline">
            Desfazer mudanças
          </button>
        )}
        <span className="text-zinc-500">{versao ? `Versão atual: ${versao}` : "Ainda sem versão salva"}</span>
      </div>
      {msg && <p className="text-zinc-700">{msg}</p>}
    </div>
  );
}
