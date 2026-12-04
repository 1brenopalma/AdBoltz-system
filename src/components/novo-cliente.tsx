"use client";

import { useEffect, useRef, useState } from "react";
import { criarCliente } from "@/app/actions";
import { DICA_PUBLICO, ROTULO_PUBLICO } from "@/lib/cliente-campos";

const campo = "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm";

// Botão "Novo cliente" da tela Clientes: abre o cadastro numa janela sobre a tela (D76). Salvar leva ao Painel do
// cliente novo, onde começa a montagem do estudo.
export function NovoCliente() {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAberto(false);
    };
    document.addEventListener("keydown", aoTeclar);
    const rolagem = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    caixa.current?.querySelector("input")?.focus();
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.documentElement.style.overflow = rolagem;
    };
  }, [aberto]);

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-haspopup="dialog"
        className="flex items-center gap-2 rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110"
      >
        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <path d="M8 3v10M3 8h10" />
        </svg>
        Novo cliente
      </button>
      {aberto && (
        <div
          className="fixed inset-0 z-(--camada-painel) flex items-start justify-center overflow-y-auto bg-[rgb(8_8_10/0.6)] p-3 backdrop-blur-md sm:p-8"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setAberto(false);
          }}
        >
          <div
            ref={caixa}
            role="dialog"
            aria-modal="true"
            aria-label="Novo cliente"
            className="w-full max-w-xl rounded-3xl border border-zinc-200 bg-white shadow-2xl"
          >
            <header className="flex items-center gap-3 border-b border-zinc-200 px-5 py-4 sm:px-6">
              <h2 className="min-w-0 flex-1 text-lg leading-tight font-semibold text-zinc-900">Novo cliente</h2>
              <button
                type="button"
                onClick={() => setAberto(false)}
                aria-label="Fechar"
                title="Fechar (Esc)"
                className="rounded-full border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
              >
                <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                  <path d="m4 4 8 8M12 4l-8 8" />
                </svg>
              </button>
            </header>
            <form action={criarCliente} className="space-y-3 px-5 py-5 sm:px-6">
              <label className="block space-y-1">
                <span className="text-sm font-medium">Nome *</span>
                <input name="nome" required className={campo} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Site</span>
                <input name="site" placeholder="https://..." className={campo} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">O que vende</span>
                <textarea name="descricao" rows={3} className={campo} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Concorrentes que você já conhece</span>
                <textarea name="concorrentes" rows={3} placeholder="Um por linha" className={campo} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">{ROTULO_PUBLICO}</span>
                <span className="block text-xs text-zinc-500">{DICA_PUBLICO}</span>
                <textarea name="publico" rows={2} className={campo} />
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAberto(false)}
                  className="rounded-full border border-zinc-200 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
                >
                  Cancelar
                </button>
                <button className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110">Cadastrar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
