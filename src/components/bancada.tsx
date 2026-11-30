"use client";

import { CLASSE_CARTAO_PASTA, folhasDe, LegendaPasta, Pago, Pasta } from "@/components/bloco";
import { abrirPainel, PainelEtapas, type ItemPainel } from "@/components/pastas-etapas";

// Um cartão de ação: o que dá para fazer agora.
export type AcaoBancada = ItemPainel & {
  descricao: string;
  icone: keyof typeof ICONE;
  // Linha de baixo do cartão: o estado em poucas palavras. `alerta` pinta de âmbar (algo espera você).
  rodape: string;
  alerta?: boolean;
};

// Uma pasta: o que já está guardado.
export type PastaBancada = ItemPainel & {
  detalhe: string;
  quantidade: number;
  alerta?: boolean;
};

const tracos = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const ICONE = {
  campanha: (
    <>
      <path d="M3 9.5v5l10.5 4V5.5L3 9.5Z" />
      <path d="M13.5 8.5h3a3 3 0 0 1 0 6h-3M6.5 16v3.5h3V17" />
    </>
  ),
  conceitos: (
    <>
      <path d="M12 3.5a6 6 0 0 0-3.5 10.9V16.5h7v-2.1A6 6 0 0 0 12 3.5Z" />
      <path d="M9.5 19.5h5M10.5 16.5v-3l1.5-1.5 1.5 1.5v3" />
    </>
  ),
  roteiros: (
    <>
      <path d="M6.5 3.5h8l4 4v13h-12v-17Z" />
      <path d="M14.5 3.5v4h4M9.5 11.5h6M9.5 14.5h6M9.5 17.5h3.5" />
    </>
  ),
  coletar: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5M10.5 7.5v6M7.5 10.5h6" />
    </>
  ),
  analisar: (
    <>
      <path d="M4 19.5h16M7 16v-5M12 16V6M17 16v-8" />
    </>
  ),
} as const;

// A disposição das telas do cliente (Copy e Estudo): em cima, um cartão por ação; embaixo, as pastas do que está
// guardado. Cartão e pasta abrem o conteúdo no mesmo painel por cima da tela.
export function Bancada({ acoes, pastas, tituloPastas }: { acoes: AcaoBancada[]; pastas: PastaBancada[]; tituloPastas: string }) {
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {acoes.map((a) => (
          <li key={a.ancora}>
            <button
              type="button"
              onClick={() => abrirPainel(a.ancora)}
              aria-haspopup="dialog"
              className="group/acao flex h-full w-full cursor-pointer flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 text-left transition-colors hover:border-zinc-300 hover:bg-zinc-100/60"
            >
              <span className="flex w-full items-start justify-between gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" {...tracos} aria-hidden>
                    {ICONE[a.icone]}
                  </svg>
                </span>
                {a.pago && <Pago rotulo={a.pago} />}
              </span>
              <span className="block space-y-1">
                <span className="block font-semibold text-zinc-900">{a.nome}</span>
                <span className="block text-sm leading-5 text-zinc-500">{a.descricao}</span>
              </span>
              <span className="mt-auto flex w-full items-center justify-between gap-3 pt-1">
                <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-900 transition-colors group-hover/acao:border-zinc-300">
                  Abrir
                </span>
                <span className={`truncate text-xs ${a.alerta ? "text-amber-700" : "text-zinc-500"}`}>{a.rodape}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-zinc-900">{tituloPastas}</h2>
        <ol className="flex flex-wrap gap-3">
          {pastas.map((p) => {
            const situacao = p.alerta ? "atencao" : "afazer";
            return (
              <li key={p.ancora}>
                <button type="button" onClick={() => abrirPainel(p.ancora)} aria-haspopup="dialog" className={`${CLASSE_CARTAO_PASTA} cursor-pointer`}>
                  {/* O círculo da pasta mostra quantos itens ela guarda. */}
                  <Pasta numero={p.quantidade} situacao={situacao} folhas={folhasDe(p.quantidade)} />
                  <LegendaPasta etapa={{ nome: p.nome, detalhe: p.detalhe, situacao, ancora: p.ancora }} />
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <PainelEtapas itens={[...acoes, ...pastas]} numerado={false} largo />
    </>
  );
}
