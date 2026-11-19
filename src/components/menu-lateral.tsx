"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AvatarCliente } from "@/components/avatar-cliente";
import { IconeClientes, IconeCopy, IconeDesempenho, IconeEstudo, IconeExecucoes, IconeMetodo, IconeRecolher, IconeSeta } from "@/components/icones";

export type ClienteMenu = { id: string; nome: string; foto: string | null };

// Preferências do menu guardadas no navegador (só conveniência: sem elas, o menu abre normal).
const CHAVE_RECOLHIDO = "adboltz:menu-recolhido";
const CHAVE_CLIENTE = "adboltz:ultimo-cliente";
const ouvintes = new Set<() => void>();
function ler(chave: string): string | null {
  try {
    return window.localStorage.getItem(chave);
  } catch {
    return null;
  }
}
function gravar(chave: string, valor: string) {
  try {
    window.localStorage.setItem(chave, valor);
  } catch {
    // sem armazenamento: segue sem lembrar
  }
  ouvintes.forEach((f) => f());
}
function useGuardado(chave: string): string | null {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => ler(chave),
    () => null,
  );
}

// Seções de cada cliente, na ordem do menu.
const SECOES = [
  { pedaco: "estudo", nome: "Estudo", Icone: IconeEstudo },
  { pedaco: "copy", nome: "Copy", Icone: IconeCopy },
  { pedaco: "desempenho", nome: "Desempenho", Icone: IconeDesempenho },
  { pedaco: "execucoes", nome: "Execuções", Icone: IconeExecucoes },
] as const;

// Menu lateral da plataforma: logo, seletor de cliente, Estudo, Copy, Desempenho e Execuções do cliente, Clientes e Método.
// Recolhido, mostra só os ícones.
export function MenuLateral({ clientes, logo }: { clientes: ClienteMenu[]; logo: ReactNode }) {
  const caminho = usePathname();
  const router = useRouter();
  // Em tela estreita (celular), o menu fica sempre só com os ícones.
  const estreita = useSyncExternalStore(
    (f) => {
      const mq = window.matchMedia("(max-width: 767px)");
      mq.addEventListener("change", f);
      return () => mq.removeEventListener("change", f);
    },
    () => window.matchMedia("(max-width: 767px)").matches,
    () => false,
  );
  const recolhidoGuardado = useGuardado(CHAVE_RECOLHIDO) === "1";
  const recolhido = estreita || recolhidoGuardado;
  const guardado = useGuardado(CHAVE_CLIENTE);
  const [listaAberta, setListaAberta] = useState(false);

  // Cliente da URL; fora das telas de cliente, o último usado.
  const daUrl = caminho.match(/^\/clientes\/([0-9a-f-]{36})/)?.[1] ?? null;
  const clienteId = daUrl ?? (clientes.some((c) => c.id === guardado) ? guardado : null);
  const cliente = clientes.find((c) => c.id === clienteId) ?? null;
  const secaoAtual = caminho.split("/")[3] ?? "estudo";

  useEffect(() => {
    if (daUrl && ler(CHAVE_CLIENTE) !== daUrl) gravar(CHAVE_CLIENTE, daUrl);
  }, [daUrl]);

  const largura = recolhido ? "w-16" : "w-60 max-md:w-16";
  const urlFoto = (c: ClienteMenu) => (c.foto ? `/api/clientes/${c.id}/foto?v=${encodeURIComponent(c.foto)}` : null);

  return (
    <aside
      className={`${largura} sticky top-0 flex h-screen shrink-0 flex-col border-r border-zinc-200 bg-white transition-[width] duration-200`}
    >
      <div className={`flex items-center px-3 pt-4 pb-3 ${recolhido ? "justify-center" : "justify-between max-md:justify-center"}`}>
        {!recolhido && <span className="max-md:hidden">{logo}</span>}
        {!estreita && (
          <button
            type="button"
            onClick={() => gravar(CHAVE_RECOLHIDO, recolhido ? "0" : "1")}
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 max-md:hidden"
            aria-label={recolhido ? "Abrir menu" : "Recolher menu"}
            title={recolhido ? "Abrir menu" : "Recolher menu"}
          >
            <IconeRecolher virado={recolhido} />
          </button>
        )}
      </div>

      {/* Seletor de cliente */}
      <div className="relative px-2 pb-2">
        <button
          type="button"
          onClick={() => {
            if (recolhido && !estreita) gravar(CHAVE_RECOLHIDO, "0");
            setListaAberta((v) => !v);
          }}
          className={`flex w-full items-center gap-2 rounded-md border border-zinc-200 p-1.5 text-left text-sm hover:bg-zinc-50 ${recolhido ? "justify-center border-transparent" : "max-md:justify-center max-md:border-transparent"}`}
          title={cliente?.nome ?? "Escolher cliente"}
        >
          {cliente ? (
            <AvatarCliente nome={cliente.nome} url={urlFoto(cliente)} tamanho="p" />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-dashed border-zinc-300 text-zinc-400">
              <IconeClientes className="h-4 w-4" />
            </span>
          )}
          {!recolhido && (
            <>
              <span className="min-w-0 flex-1 truncate font-medium max-md:hidden">{cliente?.nome ?? "Escolher cliente"}</span>
              <span className="max-md:hidden">
                <IconeSeta />
              </span>
            </>
          )}
        </button>
        {listaAberta && (!recolhido || estreita) && (
          // No celular a lista abre por cima da tela, mais larga que o menu de ícones.
          <div className={`absolute top-full z-20 ${estreita ? "left-2 w-64" : "inset-x-2"} mt-1 max-h-80 overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 shadow-lg`}>
            {clientes.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setListaAberta(false);
                  gravar(CHAVE_CLIENTE, c.id);
                  router.push(`/clientes/${c.id}/${SECOES.some((s) => s.pedaco === secaoAtual) && daUrl ? secaoAtual : "estudo"}`);
                }}
                className={`flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-zinc-50 ${c.id === clienteId ? "font-medium" : ""}`}
              >
                <AvatarCliente nome={c.nome} url={urlFoto(c)} tamanho="p" />
                <span className="truncate">{c.nome}</span>
              </button>
            ))}
            <Link
              href="/"
              onClick={() => setListaAberta(false)}
              className="block border-t border-zinc-100 px-3 py-2 text-sm text-sky-700 hover:bg-zinc-50"
            >
              Todos os clientes e novo cliente
            </Link>
          </div>
        )}
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 px-2">
        {SECOES.map(({ pedaco, nome, Icone }) => (
          <Item
            key={pedaco}
            href={cliente ? `/clientes/${cliente.id}/${pedaco}` : null}
            ativo={Boolean(daUrl) && secaoAtual === pedaco}
            nome={nome}
            icone={<Icone />}
            recolhido={recolhido}
          />
        ))}
        <div className="my-2 border-t border-zinc-100" />
        <Item href="/" ativo={caminho === "/"} nome="Clientes" icone={<IconeClientes />} recolhido={recolhido} />
        <Item href="/metodo" ativo={caminho.startsWith("/metodo")} nome="Método" icone={<IconeMetodo />} recolhido={recolhido} />
      </nav>
    </aside>
  );
}

function Item({
  href,
  ativo,
  nome,
  icone,
  recolhido,
}: {
  href: string | null;
  ativo: boolean;
  nome: string;
  icone: ReactNode;
  recolhido: boolean;
}) {
  const classe = `flex items-center gap-3 rounded-md px-2.5 py-2 text-sm ${recolhido ? "justify-center" : "max-md:justify-center"}`;
  if (!href) {
    return (
      <span className={`${classe} cursor-not-allowed text-zinc-300`} title={`${nome}: escolha um cliente`}>
        {icone}
        {!recolhido && <span className="max-md:hidden">{nome}</span>}
      </span>
    );
  }
  return (
    <Link
      href={href}
      title={nome}
      aria-current={ativo ? "page" : undefined}
      className={`${classe} ${ativo ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
    >
      {icone}
      {!recolhido && <span className="max-md:hidden">{nome}</span>}
    </Link>
  );
}
