"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type ItemMenu = { href: string; nome: string; estado: string; rodando?: boolean };

// Menu lateral do cliente: destaca a tela aberta e mostra o estado de cada etapa.
export function MenuCliente({ itens }: { itens: ItemMenu[] }) {
  const atual = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
      {itens.map((i) => {
        const ativo = atual === i.href;
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={ativo ? "page" : undefined}
            className={`flex shrink-0 items-center justify-between gap-3 rounded-md px-3 py-2 text-sm ${
              ativo ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"
            }`}
          >
            <span className="flex items-center gap-2">
              {i.nome}
              {i.rodando && <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" aria-label="rodando" />}
            </span>
            <span className={`text-xs ${ativo ? "text-zinc-300" : "text-zinc-500"}`}>{i.estado}</span>
          </Link>
        );
      })}
    </nav>
  );
}
