"use client";

import { useState, useTransition } from "react";
import { Lista } from "@/components/lista";

// Produto em foco do Painel (D76): um dos produtos da ficha, ou todos. Guardado no cliente; guia o "Sugerir personas"
// e a criação de conceitos.
export function ProdutoFoco({
  produtos,
  atual,
  definir,
}: {
  produtos: { id: string; nome: string }[];
  atual: string | null;
  definir: (produtoId: string | null) => Promise<void>;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  if (produtos.length === 0) {
    return <span className="rounded-full border border-dashed border-zinc-300 px-3.5 py-1.5 text-sm text-zinc-500">Sem produto na ficha</span>;
  }
  return (
    <span className="flex items-center gap-2">
      <Lista
        estilo="pilula"
        rotulo="Produto em foco"
        value={atual ?? ""}
        disabled={pendente}
        onChange={(v) =>
          iniciar(async () => {
            try {
              setErro(null);
              await definir(v || null);
            } catch (e) {
              setErro(e instanceof Error ? e.message : String(e));
            }
          })
        }
        opcoes={[{ valor: "", nome: "Produto em foco: todos" }, ...produtos.map((p) => ({ valor: p.id, nome: `Produto em foco: ${p.nome}` }))]}
      />
      {erro && <span className="text-sm text-red-700">{erro}</span>}
    </span>
  );
}
