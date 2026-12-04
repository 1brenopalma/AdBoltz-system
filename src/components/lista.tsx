"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { IconeSeta } from "@/components/icones";

// Lista de escolha do sistema (D55): o botão mostra o que está escolhido e abre um cartão com as opções, cada
// uma com nome e, se houver, uma nota embaixo. Substitui o <select> do navegador em todas as telas, para as
// listas terem a mesma cara nos dois temas. Lista nova em qualquer tela usa este componente, não <select>.
//
// Funciona dos dois jeitos de um <select>:
// - controlada: `value` e `onChange`;
// - dentro de um <form>: `name` e `defaultValue` (o valor vai num campo escondido).
// `titulo`: texto fixo no botão, para lista que dispara uma ação em vez de guardar uma escolha ("Outro formato...").
// O cartão é desenhado direto no <body>, em posição fixa: assim não é cortado por painel com rolagem e abre
// para cima quando falta espaço embaixo.

export type OpcaoLista = { valor: string; nome: string; nota?: string };

const ESTILOS = {
  // Campo de formulário, da largura do lugar.
  campo: "w-full justify-between rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-zinc-900 hover:border-zinc-400",
  // Pílula com borda (topo do chat, ações).
  pilula: "rounded-full border border-zinc-200 bg-white/60 py-1.5 pl-3.5 pr-2.5 font-medium text-zinc-800 hover:bg-zinc-100",
  // Sem borda, dentro de outra caixa (campo de pedido do chat).
  solta: "rounded-full py-1.5 pl-3 pr-2 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900",
};

export function Lista({
  opcoes,
  value,
  defaultValue,
  onChange,
  name,
  rotulo,
  titulo,
  estilo = "campo",
  disabled = false,
  className = "",
}: {
  opcoes: OpcaoLista[];
  value?: string;
  defaultValue?: string;
  onChange?: (valor: string) => void;
  name?: string;
  rotulo?: string;
  titulo?: string;
  estilo?: keyof typeof ESTILOS;
  disabled?: boolean;
  className?: string;
}) {
  const [interno, setInterno] = useState(defaultValue ?? opcoes[0]?.valor ?? "");
  const atual = value ?? interno;
  const [aberto, setAberto] = useState(false);
  const [marcado, setMarcado] = useState(0);
  const [lugar, setLugar] = useState<CSSProperties>({});
  const botao = useRef<HTMLButtonElement>(null);
  const cartao = useRef<HTMLUListElement>(null);
  const id = useId();

  const escolhida = opcoes.find((o) => o.valor === atual);

  const abrir = () => {
    const r = botao.current?.getBoundingClientRect();
    if (!r) return;
    const largura = Math.max(r.width, 224);
    const embaixo = window.innerHeight - r.bottom;
    const paraCima = embaixo < 260 && r.top > embaixo;
    setLugar({
      left: Math.max(8, Math.min(r.left, window.innerWidth - largura - 8)),
      width: largura,
      maxHeight: Math.max(160, Math.min(360, (paraCima ? r.top : embaixo) - 16)),
      ...(paraCima ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
    });
    setMarcado(Math.max(0, opcoes.findIndex((o) => o.valor === atual)));
    setAberto(true);
  };

  const escolher = (valor: string) => {
    setAberto(false);
    if (value === undefined) setInterno(valor);
    onChange?.(valor);
    botao.current?.focus();
  };

  // Aberta: fecha com clique fora, com a tela mudando de tamanho ou com a página rolando por trás.
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (!botao.current?.contains(alvo) && !cartao.current?.contains(alvo)) setAberto(false);
    };
    const rolou = (e: Event) => {
      if (!cartao.current?.contains(e.target as Node)) setAberto(false);
    };
    const fechar = () => setAberto(false);
    document.addEventListener("mousedown", fora);
    window.addEventListener("resize", fechar);
    window.addEventListener("scroll", rolou, true);
    return () => {
      document.removeEventListener("mousedown", fora);
      window.removeEventListener("resize", fechar);
      window.removeEventListener("scroll", rolou, true);
    };
  }, [aberto]);

  // A opção marcada pelo teclado fica sempre à vista.
  useEffect(() => {
    if (aberto) cartao.current?.children[marcado]?.scrollIntoView({ block: "nearest" });
  }, [aberto, marcado]);

  const tecla = (e: React.KeyboardEvent) => {
    if (!aberto) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        abrir();
      }
      return;
    }
    if (e.key === "Escape" || e.key === "Tab") setAberto(false);
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setMarcado((m) => Math.min(opcoes.length - 1, m + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setMarcado((m) => Math.max(0, m - 1));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (opcoes[marcado]) escolher(opcoes[marcado].valor);
    }
  };

  return (
    <>
      {name && <input type="hidden" name={name} value={atual} />}
      <button
        ref={botao}
        type="button"
        disabled={disabled}
        onClick={() => (aberto ? setAberto(false) : abrir())}
        onKeyDown={tecla}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        aria-label={rotulo}
        className={`flex min-w-0 items-center gap-1.5 text-left disabled:cursor-not-allowed disabled:opacity-50 ${ESTILOS[estilo]} ${className}`}
      >
        <span className="min-w-0 truncate">{titulo ?? escolhida?.nome ?? atual}</span>
        <IconeSeta className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${aberto ? "rotate-180" : ""}`} />
      </button>
      {aberto &&
        createPortal(
          <ul
            ref={cartao}
            id={id}
            role="listbox"
            style={lugar}
            className="fixed z-(--camada-lista) animate-entrar overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-1.5 text-sm text-zinc-900 shadow-xl shadow-zinc-950/20 [animation-duration:0.18s]"
          >
            {opcoes.map((o, i) => {
              const escolhidaAqui = !titulo && o.valor === atual;
              return (
                <li key={o.valor} role="option" aria-selected={escolhidaAqui}>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => escolher(o.valor)}
                    onMouseEnter={() => setMarcado(i)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${i === marcado ? "bg-zinc-100" : ""}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={`block ${o.nota ? "font-medium" : ""} text-zinc-900`}>{o.nome}</span>
                      {o.nota && <span className="block text-xs text-zinc-500">{o.nota}</span>}
                    </span>
                    {escolhidaAqui && <span className="size-1.5 shrink-0 rounded-full bg-acao" />}
                  </button>
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}
