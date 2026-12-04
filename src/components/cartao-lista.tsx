"use client";

import { useState } from "react";

export type ItemCartaoLista = { chave: string; titulo: string; texto: string };

// Cartão do rodapé do Painel com uma lista curta (D76: Concorrentes, Saturação, Frases do público e Lacunas): os
// `visiveis` primeiros à vista e "Ver mais (N)" no fim; aberto, os outros entram na sequência da lista e o botão vira
// "Ver menos", também no fim. `cortar`: o título de cada item corta em 3 linhas com reticências enquanto fechado (texto
// longo, como nas Lacunas); aberto, mostra inteiro. Na grade, o cartão tem a altura do próprio conteúdo (quem chama
// usa items-start), para o vizinho não esticar quando um abre.
export function CartaoLista({
  titulo,
  apoio,
  itens,
  visiveis = 4,
  cortar = false,
}: {
  titulo: string;
  apoio?: string;
  itens: ItemCartaoLista[];
  visiveis?: number;
  cortar?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const escondidos = Math.max(0, itens.length - visiveis);
  // Com o corte de 3 linhas, um texto longo também pede o botão, mesmo sem item escondido.
  const longo = cortar && itens.slice(0, visiveis).some((i) => i.titulo.length > 160);
  const temBotao = escondidos > 0 || longo;
  const mostrados = aberto ? itens : itens.slice(0, visiveis);
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4">
      <div>
        <h3 className="font-display text-lg font-semibold text-zinc-900">
          {titulo} <span className="text-sm font-normal text-zinc-500">{itens.length}</span>
        </h3>
        {apoio && <p className="text-xs text-zinc-500">{apoio}</p>}
      </div>
      {itens.length === 0 ? (
        <p className="text-sm text-zinc-500">Nada na análise.</p>
      ) : (
        <ul className="space-y-2.5">
          {mostrados.map((i) => (
            <li key={i.chave} className="space-y-0.5">
              <p className={`text-sm leading-snug text-zinc-900 ${cortar && !aberto ? "line-clamp-3" : ""}`} title={cortar && !aberto ? i.titulo : undefined}>
                {i.titulo}
              </p>
              {i.texto && <p className="text-xs text-zinc-500">{i.texto}</p>}
            </li>
          ))}
        </ul>
      )}
      {temBotao && (
        <button
          type="button"
          onClick={() => setAberto(!aberto)}
          aria-expanded={aberto}
          className="self-start rounded-full border border-zinc-300 px-3 py-1 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
        >
          {aberto ? "Ver menos" : escondidos > 0 ? `Ver mais (${escondidos})` : "Ver inteiro"}
        </button>
      )}
    </div>
  );
}
