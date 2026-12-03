"use client";

import { useState } from "react";
import { ListaEvidencias, type EvidenciaResumo } from "@/components/lista-evidencias";

// "Evidências (N)" do Painel (D76): busca no texto e filtro por fonte por cima da lista agrupada.
export function BuscaEvidencias({ itens, nomes }: { itens: EvidenciaResumo[]; nomes: Record<string, string> }) {
  const [busca, setBusca] = useState("");
  const [fonte, setFonte] = useState<string | null>(null);
  const fontes = [...Object.keys(nomes).filter((f) => itens.some((i) => i.fonte === f)), ...[...new Set(itens.map((i) => i.fonte))].filter((f) => !(f in nomes))];
  const termo = busca.trim().toLowerCase();
  const visiveis = itens.filter(
    (i) => (!fonte || i.fonte === fonte) && (!termo || `${i.trecho} ${i.titulo ?? ""} ${i.observacao ?? ""}`.toLowerCase().includes(termo)),
  );
  const pilula = (ativa: boolean) =>
    `rounded-full px-3 py-1.5 text-sm transition-colors ${ativa ? "bg-zinc-900 font-medium text-white" : "border border-zinc-200 text-zinc-600 hover:bg-zinc-100"}`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar nas evidências"
          aria-label="Buscar nas evidências"
          className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm sm:w-72"
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por fonte">
          <button type="button" aria-pressed={!fonte} onClick={() => setFonte(null)} className={pilula(!fonte)}>
            Todas
          </button>
          {fontes.map((f) => (
            <button key={f} type="button" aria-pressed={fonte === f} onClick={() => setFonte(fonte === f ? null : f)} className={pilula(fonte === f)}>
              {(nomes[f] ?? f).replace(/ \(.*\)$/, "")} <span className={fonte === f ? "text-zinc-300" : "text-zinc-400"}>{itens.filter((i) => i.fonte === f).length}</span>
            </button>
          ))}
        </div>
      </div>
      {visiveis.length === 0 ? <p className="text-sm text-zinc-500">Nenhuma evidência com esse filtro.</p> : <ListaEvidencias key={termo || fonte ? `filtro:${termo}:${fonte}` : "tudo"} itens={visiveis} nomes={nomes} abertas={Boolean(termo || fonte)} />}
    </div>
  );
}
