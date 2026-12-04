"use client";

import { useState, useTransition } from "react";
import { Selo } from "@/components/bloco";

type Blocos = { comum: string; conceito: string; escrita: string };
type Chave = keyof Blocos;
const ORDEM: Chave[] = ["comum", "conceito", "escrita"];

// Editor do método global em três blocos (D64). Cada bloco vai para um lado: "Vale para os dois" para a criação
// de conceitos e para o roteiro; "Conceito" só para a criação de conceitos; "Escrita" só para o roteiro.
// Salvar com mudança em qualquer bloco cria uma versão nova com os três.
export function EditorMetodoBlocos({
  blocos,
  nomes,
  versao,
  dica,
  acao,
}: {
  blocos: Blocos;
  nomes: Record<Chave, { nome: string; vaiPara: string }>;
  versao: number | null;
  dica?: string;
  acao: (form: FormData) => Promise<void>;
}) {
  const [valor, setValor] = useState<Blocos>(blocos);
  const [nota, setNota] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const mudados = ORDEM.filter((k) => valor[k].trim() !== blocos[k].trim());

  return (
    <div className="space-y-4 text-sm">
      {dica && <p className="text-zinc-600">{dica}</p>}
      {ORDEM.map((k) => (
        <section key={k} className="space-y-1.5 rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="font-semibold text-zinc-900">{nomes[k].nome}</h2>
            <span className="text-zinc-500">vai para {nomes[k].vaiPara}</span>
            {mudados.includes(k) && <Selo tom="ambar" icone="atencao">alterado</Selo>}
          </div>
          <textarea
            value={valor[k]}
            onChange={(e) => {
              setValor((v) => ({ ...v, [k]: e.target.value }));
              setMsg(null);
            }}
            rows={k === "conceito" ? 8 : 18}
            aria-label={nomes[k].nome}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs leading-5"
          />
        </section>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          placeholder="O que mudou (opcional)"
          className="min-w-64 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2"
        />
        <button
          disabled={mudados.length === 0 || pendente}
          onClick={() =>
            iniciar(async () => {
              const form = new FormData();
              for (const k of ORDEM) form.set(k, valor[k]);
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
        {mudados.length > 0 && (
          <button onClick={() => setValor(blocos)} className="text-zinc-600 hover:underline">
            Desfazer mudanças
          </button>
        )}
        <span className="text-zinc-500">{versao ? `Versão atual: ${versao}` : "Ainda sem versão salva"}</span>
      </div>
      {msg && <p className="text-zinc-700">{msg}</p>}
    </div>
  );
}
