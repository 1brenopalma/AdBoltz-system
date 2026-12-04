"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";

// Peças para organizar o conteúdo de dentro de um painel (as pastas da tela Estudo): números no topo,
// abas para separar o que já existe do que dá para fazer, cartões internos e a explicação recolhida.

// Fileira de números: o resumo da etapa em poucos valores.
export function Numeros({ itens }: { itens: { rotulo: string; valor: ReactNode; alerta?: boolean }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {itens.map((n) => (
        <div key={n.rotulo} className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
          <dd className={`text-xl leading-tight font-semibold ${n.alerta ? "text-amber-700" : "text-zinc-900"}`}>{n.valor}</dd>
          <dt className="mt-0.5 text-xs text-zinc-500">{n.rotulo}</dt>
        </div>
      ))}
    </dl>
  );
}

// Abas dentro do painel: um seletor em faixa e o conteúdo da aba escolhida. As outras abas não são montadas.
// `inicial`: a aba que começa aberta (padrão: a primeira). Uma aba com `chave` também abre pelo endereço:
// "#cliente:regras" abre o painel "cliente" já na aba de chave "regras"; na página do cliente, "#aba:regras" (D76).
export function Abas({ abas, inicial = 0 }: { abas: { nome: string; chave?: string; contagem?: number; conteudo: ReactNode }[]; inicial?: number }) {
  // O endereço é lido pelo useSyncExternalStore: no servidor ele não existe, e ler direto no useState quebrava a
  // hidratação numa página inteira (D76). A aba clicada vale acima do endereço.
  const [clicada, setAtual] = useState<number | null>(null);
  const pedida = useSyncExternalStore(ouvirEndereco, () => decodeURIComponent(window.location.hash).split(":")[1] ?? "", () => "");
  const doEndereco = pedida ? abas.findIndex((a) => a.chave === pedida) : -1;
  const atual = clicada ?? (doEndereco >= 0 ? doEndereco : inicial);
  const indice = Math.min(atual, abas.length - 1);
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex flex-wrap gap-1 rounded-full border border-zinc-200 bg-zinc-50 p-1">
        {abas.map((a, i) => (
          <button
            key={a.nome}
            type="button"
            role="tab"
            aria-selected={i === indice}
            onClick={() => setAtual(i)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition-colors ${
              i === indice ? "bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            {a.nome}
            {a.contagem !== undefined && <span className="rounded-full bg-zinc-100 px-2 text-xs text-zinc-500">{a.contagem}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="space-y-4">
        {abas[indice]?.conteudo}
      </div>
    </div>
  );
}

function ouvirEndereco(aviso: () => void) {
  window.addEventListener("hashchange", aviso);
  return () => window.removeEventListener("hashchange", aviso);
}

// Cartão interno: um bloco do painel com título, uma linha de apoio e, à direita, um selo ou valor.
export function Cartao({ titulo, apoio, lado, children }: { titulo?: string; apoio?: ReactNode; lado?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
      {(titulo || lado) && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {titulo && <h3 className="font-semibold text-zinc-900">{titulo}</h3>}
            {apoio && <p className="mt-0.5 text-sm text-zinc-500">{apoio}</p>}
          </div>
          {lado}
        </div>
      )}
      {children}
    </section>
  );
}

// O "como funciona" de um painel: um ícone de interrogação ao lado do título. Passar o mouse (ou focar, ou tocar)
// abre uma caixinha com a explicação.
export function Ajuda({ children }: { children: ReactNode }) {
  return (
    <span className="group/ajuda relative inline-flex shrink-0">
      <button
        type="button"
        aria-label="Como funciona"
        className="flex h-5 w-5 cursor-help items-center justify-center rounded-full border border-zinc-300 text-[11px] leading-none font-semibold text-zinc-500 hover:border-zinc-400 hover:text-zinc-900 focus-visible:border-zinc-400 focus-visible:text-zinc-900"
      >
        ?
      </button>
      <span
        role="tooltip"
        className="invisible absolute top-full left-0 z-(--camada-lista) w-80 max-w-[80vw] pt-2 opacity-0 transition-opacity duration-150 group-focus-within/ajuda:visible group-focus-within/ajuda:opacity-100 group-hover/ajuda:visible group-hover/ajuda:opacity-100 motion-reduce:transition-none"
      >
        <span className="block space-y-2 rounded-xl border border-zinc-200 bg-white p-3 text-sm leading-6 font-normal whitespace-normal text-zinc-600 shadow-xl [&_p]:block">
          <span className="block font-medium text-zinc-900">Como funciona</span>
          {children}
        </span>
      </span>
    </span>
  );
}
