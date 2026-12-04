// TELA DE PROVA TEMPORÁRIA (2026-12-03, item 6 do lote de ajustes): o selo atual e o proposto lado a lado, para o
// Breno aprovar antes de o estilo novo ir para o componente Selo (src/components/bloco.tsx). Apagar depois.
import type { ReactNode } from "react";
import { Selo, type Tom } from "@/components/bloco";

type TomNovo = "verde" | "amarelo" | "cinza" | "roxo" | "azul" | "vermelho";

// Fundo: a cor 500 a 15% sobre o fundo (no escuro, a escala invertida dá um tom escuro translúcido; no claro, um tom bem
// claro). Texto e ícone: a 700 (no escuro, clara e viva; no claro, escura). Sem borda.
const TOM_NOVO: Record<TomNovo, string> = {
  verde: "bg-emerald-500/15 text-emerald-700",
  amarelo: "bg-amber-500/15 text-amber-700",
  cinza: "bg-zinc-500/15 text-zinc-700",
  roxo: "bg-violet-500/15 text-violet-700",
  azul: "bg-sky-500/15 text-sky-700",
  vermelho: "bg-red-500/15 text-red-700",
};

const tracos = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

// Família dos ícones de selo de hoje (16 px, traço 1,6), com os novos.
const ICONE: Record<string, ReactNode> = {
  forte: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="m5.5 8.2 1.8 1.8 3.3-3.8" />
    </>
  ),
  medio: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 2a6 6 0 0 1 0 12Z" fill="currentColor" stroke="none" />
    </>
  ),
  fraco: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M5.5 8h5" />
    </>
  ),
  hipotese: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M6.3 6.4a1.8 1.8 0 1 1 2.5 1.6c-.5.2-.8.6-.8 1.1v.3M8 11.2v.1" />
    </>
  ),
  proposta: (
    <>
      <path d="M7 2.5c.4 2.9 1.5 4 4.4 4.4-2.9.4-4 1.5-4.4 4.4-.4-2.9-1.5-4-4.4-4.4 2.9-.4 4-1.5 4.4-4.4Z" />
      <path d="M12 10.3c.2 1.1.6 1.5 1.7 1.7-1.1.2-1.5.6-1.7 1.7-.2-1.1-.6-1.5-1.7-1.7 1.1-.2 1.5-.6 1.7-1.7Z" />
    </>
  ),
  rodando: <circle cx="8" cy="8" r="6" strokeDasharray="2.6 2.6" />,
  feito: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="m5.5 8.2 1.8 1.8 3.3-3.8" />
    </>
  ),
  erro: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="m6 6 4 4M10 6l-4 4" />
    </>
  ),
  moeda: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5v7M10 6.2c-.4-.6-1.1-.9-2-.9-1.1 0-1.9.6-1.9 1.4 0 1.9 4 1 4 2.9 0 .8-.9 1.4-2.1 1.4-.9 0-1.7-.4-2.1-1" />
    </>
  ),
  atencao: (
    <>
      <path d="M8 2.5 14 13H2L8 2.5Z" />
      <path d="M8 6.8v2.8M8 11.3v.1" />
    </>
  ),
  afazer: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.8V8l2 1.6" />
    </>
  ),
};

function SeloNovo({ tom, icone, children }: { tom: TomNovo; icone?: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs leading-none font-medium whitespace-nowrap ${TOM_NOVO[tom]}`}>
      {icone && (
        <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 shrink-0 ${icone === "rodando" ? "motion-safe:animate-spin motion-safe:[animation-duration:3s]" : ""}`} {...tracos} aria-hidden>
          {ICONE[icone]}
        </svg>
      )}
      {children}
    </span>
  );
}

// O selo de hoje, como aparece na tela (proposta e hipótese são feitos à mão hoje, fora do componente).
type Linha = { nome: string; atual: ReactNode; tom: TomNovo; icone?: string; texto: string };
const atualMao = (cls: string, t: string) => <span className={`rounded-full px-2 py-1 text-xs leading-none font-medium ${cls}`}>{t}</span>;
const atual = (tom: Tom, t: string, icone?: "moeda" | "feito" | "rodando" | "atencao" | "afazer") => (
  <Selo tom={tom} icone={icone}>
    {t}
  </Selo>
);

const LINHAS: Linha[] = [
  { nome: "Força alta", atual: atual("verde", "força alta"), tom: "verde", icone: "forte", texto: "força alta" },
  { nome: "Força média", atual: atual("cinza", "força média"), tom: "amarelo", icone: "medio", texto: "força média" },
  { nome: "Força baixa", atual: atual("cinza", "força baixa"), tom: "cinza", icone: "fraco", texto: "força baixa" },
  { nome: "Hipótese", atual: atual("ambar", "hipótese"), tom: "amarelo", icone: "hipotese", texto: "hipótese" },
  { nome: "Proposta", atual: atualMao("bg-violet-100 text-violet-700", "proposta"), tom: "roxo", icone: "proposta", texto: "proposta" },
  { nome: "Rodando", atual: atual("azul", "Rodando agora", "rodando"), tom: "azul", icone: "rodando", texto: "Rodando agora" },
  { nome: "Concluída", atual: atual("verde", "Concluída", "feito"), tom: "verde", icone: "feito", texto: "Concluída" },
  { nome: "Erro", atual: atual("vermelho", "erro"), tom: "vermelho", icone: "erro", texto: "erro" },
  { nome: "Custo", atual: atual("ambar", "no máximo US$ 0,38", "moeda"), tom: "amarelo", icone: "moeda", texto: "no máximo US$ 0,38" },
  { nome: "Pede atenção", atual: atual("ambar", "Pede atenção", "atencao"), tom: "amarelo", icone: "atencao", texto: "Pede atenção" },
  { nome: "A fazer", atual: atual("cinza", "A fazer", "afazer"), tom: "cinza", icone: "afazer", texto: "A fazer" },
  { nome: "Demais (neutro)", atual: atual("cinza", "do público do cliente"), tom: "cinza", texto: "do público do cliente" },
  { nome: "Demais (neutro)", atual: atual("cinza", "desativada"), tom: "cinza", texto: "desativada" },
];

export default function ProvaSelos() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold text-zinc-900">Prova dos selos</h1>
        <p className="text-sm text-zinc-500">Selo de hoje à esquerda, proposto à direita. Fundo da cor a 15%, sem borda; texto e ícone na mesma cor.</p>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-zinc-500">
            <th className="py-2 font-medium">Selo</th>
            <th className="py-2 font-medium">Hoje</th>
            <th className="py-2 font-medium">Proposto</th>
            <th className="py-2 font-medium">Cor e ícone</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200">
          {LINHAS.map((l, n) => (
            <tr key={n}>
              <td className="py-2.5 text-zinc-700">{l.nome}</td>
              <td className="py-2.5">{l.atual}</td>
              <td className="py-2.5">
                <SeloNovo tom={l.tom} icone={l.icone}>
                  {l.texto}
                </SeloNovo>
              </td>
              <td className="py-2.5 text-xs text-zinc-500">
                {l.tom}
                {l.icone ? ` · ${l.icone}` : " · sem ícone"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-zinc-900">No rodapé do cartão de persona</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-2xl border border-zinc-200 bg-white p-3.5">
            <p className="text-xs text-zinc-500">Hoje</p>
            <div className="flex flex-wrap gap-1.5">
              {atual("cinza", "força baixa")}
              {atual("ambar", "hipótese")}
              {atualMao("bg-violet-100 text-violet-700", "proposta")}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {atual("verde", "força alta")}
              {atual("cinza", "força média")}
              {atual("cinza", "do público do cliente")}
            </div>
          </div>
          <div className="space-y-2 rounded-2xl border border-zinc-200 bg-white p-3.5">
            <p className="text-xs text-zinc-500">Proposto</p>
            <div className="flex flex-wrap gap-1.5">
              <SeloNovo tom="cinza" icone="fraco">força baixa</SeloNovo>
              <SeloNovo tom="amarelo" icone="hipotese">hipótese</SeloNovo>
              <SeloNovo tom="roxo" icone="proposta">proposta</SeloNovo>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <SeloNovo tom="verde" icone="forte">força alta</SeloNovo>
              <SeloNovo tom="amarelo" icone="medio">força média</SeloNovo>
              <SeloNovo tom="cinza">do público do cliente</SeloNovo>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
