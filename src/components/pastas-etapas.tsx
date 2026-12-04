"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Ajuda } from "@/components/painel";
import { CLASSE_CARTAO_PASTA, LegendaPasta, Pago, Pasta, SeloSituacao, type Etapa, type Situacao } from "@/components/bloco";

// O que abre num painel: uma pasta do Estudo, ou um cartão ou pasta da Copy.
export type ItemPainel = {
  // Vai no fim do endereço (#analise) quando o painel está aberto.
  ancora: string;
  nome: string;
  // Título do painel (o nome é curto; este pode ser mais completo).
  titulo: string;
  situacao?: Situacao;
  pago?: string;
  estado?: ReactNode;
  // O "como funciona": vira o ícone de interrogação ao lado do título.
  ajuda?: ReactNode;
  conteudo: ReactNode;
};

export type EtapaComPainel = Etapa & ItemPainel;

// O painel aberto fica no fim do endereço (#analise): recarregar mantém, o botão "voltar" fecha e um link de
// outra tela pode abrir direto o painel certo.
function assinar(f: () => void) {
  window.addEventListener("hashchange", f);
  return () => window.removeEventListener("hashchange", f);
}
// Só a parte antes de ":" escolhe o painel; o resto escolhe a aba de dentro (ver Abas em painel.tsx).
const doEndereco = () => decodeURIComponent(window.location.hash.slice(1)).split(":")[0];

export function abrirPainel(ancora: string) {
  window.history.pushState(null, "", `#${encodeURIComponent(ancora)}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
export function fecharPainel() {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

// O painel por cima da tela, com o fundo desfocado. Mostra o item cuja âncora está no endereço; um por vez.
// `numerado`: os itens são uma sequência (mostra o número, a situação e os botões de anterior e próxima).
// `largo`: painel mais largo, para conteúdo de leitura e revisão.
export function PainelEtapas({ itens, numerado = true, largo = false }: { itens: ItemPainel[]; numerado?: boolean; largo?: boolean }) {
  const aberta = useSyncExternalStore(assinar, doEndereco, () => "");
  const indice = itens.findIndex((e) => e.ancora === aberta);
  const atual = indice >= 0 ? itens[indice] : null;
  const painel = useRef<HTMLDivElement>(null);

  // Com o painel aberto: Esc fecha, a tela de trás não rola e o foco vai para o painel.
  useEffect(() => {
    if (!atual) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") fecharPainel();
    };
    document.addEventListener("keydown", aoTeclar);
    const rolagem = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    painel.current?.focus();
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.documentElement.style.overflow = rolagem;
    };
  }, [atual?.ancora]); // eslint-disable-line react-hooks/exhaustive-deps -- só ao abrir, fechar ou trocar de painel

  if (!atual) return null;
  return (
    <div
      className="fixed inset-0 z-(--camada-painel) flex items-start justify-center overflow-y-auto bg-[rgb(8_8_10/0.6)] p-3 backdrop-blur-md sm:p-8"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) fecharPainel();
      }}
    >
      <div
        ref={painel}
        role="dialog"
        aria-modal="true"
        aria-label={atual.titulo}
        tabIndex={-1}
        className={`w-full ${largo ? "max-w-5xl" : "max-w-4xl"} rounded-3xl border border-zinc-200 bg-white shadow-2xl outline-none`}
      >
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-200 px-5 py-4 sm:px-6">
          {numerado && (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-sm font-semibold text-zinc-600">
              {indice + 1}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-lg leading-tight font-semibold text-zinc-900">{atual.titulo}</h2>
              {atual.ajuda && <Ajuda>{atual.ajuda}</Ajuda>}
            </div>
            {atual.estado && <p className="truncate text-sm text-zinc-500">{atual.estado}</p>}
          </div>
          {numerado && atual.situacao && <SeloSituacao situacao={atual.situacao} />}
          {atual.pago && <Pago rotulo={atual.pago} />}
          <button
            type="button"
            onClick={fecharPainel}
            aria-label="Fechar"
            title="Fechar (Esc)"
            className="rounded-full border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>
        <div className="space-y-4 px-5 py-5 sm:px-6">{atual.conteudo}</div>
        {numerado && (
          <footer className="flex items-center justify-between gap-2 border-t border-zinc-200 px-5 py-3 sm:px-6">
            <button
              type="button"
              disabled={indice === 0}
              onClick={() => abrirPainel(itens[indice - 1].ancora)}
              className="rounded-full px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:invisible"
            >
              Anterior: {indice > 0 ? itens[indice - 1].nome : ""}
            </button>
            <button
              type="button"
              disabled={indice === itens.length - 1}
              onClick={() => abrirPainel(itens[indice + 1].ancora)}
              className="rounded-full px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:invisible"
            >
              Próxima: {indice < itens.length - 1 ? itens[indice + 1].nome : ""}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}

// Etapas da tela como pastas de tamanho fixo. Clicar numa pasta abre o conteúdo dela no painel.
export function PastasEtapas({ itens }: { itens: EtapaComPainel[] }) {
  return (
    <>
      <nav aria-label="Etapas">
        <ol className="flex flex-wrap gap-3">
          {itens.map((e, i) => (
            <li key={e.ancora}>
              <button type="button" onClick={() => abrirPainel(e.ancora)} aria-haspopup="dialog" className={`${CLASSE_CARTAO_PASTA} cursor-pointer`}>
                <Pasta numero={i + 1} situacao={e.situacao} folhas={e.folhas} />
                <LegendaPasta etapa={e} />
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <PainelEtapas itens={itens} />
    </>
  );
}
