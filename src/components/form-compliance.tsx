"use client";

import { useState, useTransition } from "react";

// Compliance do cliente (D24): texto livre, sem versões. Vazio = sem regra de compliance.
export function FormCompliance({ texto, acao }: { texto: string; acao: (form: FormData) => Promise<void> }) {
  const [valor, setValor] = useState(texto);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const mudou = valor.trim() !== texto.trim();

  return (
    <div className="space-y-2 text-sm">
      <p className="text-zinc-600">
        Só se o cliente precisar: política da Meta para a categoria dele, conselho de classe (OAB, CFM...), termos
        proibidos, avisos obrigatórios. Entra na criação de conceitos e na escrita, e a checagem de cada roteiro confere. Vazio,
        nada de compliance é cobrado.
      </p>
      <textarea
        value={valor}
        onChange={(e) => {
          setValor(e.target.value);
          setMsg(null);
        }}
        rows={6}
        placeholder="Uma regra por linha."
        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 font-mono text-xs leading-5"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          disabled={!mudou || pendente}
          onClick={() =>
            iniciar(async () => {
              const form = new FormData();
              form.set("texto", valor);
              try {
                await acao(form);
                setMsg(valor.trim() ? "Compliance salvo." : "Compliance removido.");
              } catch (e) {
                setMsg(e instanceof Error ? e.message : String(e));
              }
            })
          }
          className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-40"
        >
          {pendente ? "Salvando..." : "Salvar compliance"}
        </button>
        {mudou && (
          <button onClick={() => setValor(texto)} className="text-zinc-600 hover:underline">
            Desfazer mudanças
          </button>
        )}
      </div>
      {msg && <p className="text-zinc-700">{msg}</p>}
    </div>
  );
}
