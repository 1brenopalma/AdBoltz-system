"use client";

import type { ReactNode } from "react";
import { abrirPainel } from "@/components/pastas-etapas";

// Botão que abre um painel da tela pelo endereço (#ancora), como os cartões da Bancada.
export function BotaoAbrirPainel({ ancora, principal = false, children }: { ancora: string; principal?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => abrirPainel(ancora)}
      className={
        principal
          ? "rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110"
          : "rounded-full border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
      }
    >
      {children}
    </button>
  );
}
