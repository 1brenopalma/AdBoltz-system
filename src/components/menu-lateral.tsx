"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AvatarCliente } from "@/components/avatar-cliente";
import {
  IconeAvatares,
  IconeClientes,
  IconeCopy,
  IconeDesempenho,
  IconeEstrelaIA,
  IconeEstudo,
  IconeExecucoes,
  IconeFormatos,
  IconeLua,
  IconeMetodo,
  IconeRecolher,
  IconeSol,
  IconeTrocar,
} from "@/components/icones";

export type ClienteMenu = { id: string; nome: string; foto: string | null };

// Preferências do menu guardadas no navegador (só conveniência: sem elas, o menu abre normal).
const CHAVE_RECOLHIDO = "adboltz:menu-recolhido";
const CHAVE_CLIENTE = "adboltz:ultimo-cliente";
// Tema (D35, D39): o escuro é o padrão; "claro" tira a classe "dark" do <html>. O script do layout lê a mesma
// chave antes da primeira pintura.
const CHAVE_TEMA = "adboltz:tema";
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

// Telas de cada cliente, na ordem do menu.
const DO_CLIENTE = [
  { pedaco: "painel", nome: "Painel", Icone: IconeEstudo },
  { pedaco: "copy", nome: "Copy", Icone: IconeCopy },
  { pedaco: "desempenho", nome: "Desempenho", Icone: IconeDesempenho },
  { pedaco: "execucoes", nome: "Execuções", Icone: IconeExecucoes },
] as const;

// Telas da agência, que não dependem do cliente.
const DA_AGENCIA = [
  { href: "/clientes", nome: "Clientes", Icone: IconeClientes },
  { href: "/formatos", nome: "Formatos", Icone: IconeFormatos },
  { href: "/metodo", nome: "Método", Icone: IconeMetodo },
  { href: "/avatares", nome: "Avatares", Icone: IconeAvatares },
] as const;

// Altura de um item mais o espaço até o próximo: é o passo do marcador que desliza.
const PASSO = 42;

// Menu lateral da plataforma: logo, o Chat (a home, D56), as telas do cliente (Estudo, Copy, Desempenho,
// Execuções), as da agência (Clientes, Formatos, Método, Avatares) e, embaixo, o tema e o seletor de cliente. Recolhido, mostra só os ícones.
// O item atual é marcado por uma faixa que desliza de um item para o outro.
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
  const [busca, setBusca] = useState("");
  // A lista do seletor abre num portal no body, na camada das listas (D77): dentro do menu (sticky) ela ficava presa à
  // camada dele e passava por trás das pastas de vidro e dos cartões. A posição vem do botão.
  const botaoSeletor = useRef<HTMLButtonElement>(null);
  const caixaLista = useRef<HTMLDivElement>(null);
  const [posicao, setPosicao] = useState<{ left: number; bottom: number; width: number } | null>(null);
  const alternarLista = () => {
    if (listaAberta) {
      setListaAberta(false);
      return;
    }
    const r = botaoSeletor.current?.getBoundingClientRect();
    if (!r) return;
    setPosicao({ left: r.left, bottom: window.innerHeight - r.top + 8, width: recolhido ? 256 : Math.max(r.width, 224) });
    setListaAberta(true);
  };
  useEffect(() => {
    if (!listaAberta) return;
    const fechar = () => setListaAberta(false);
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (!caixaLista.current?.contains(alvo) && !botaoSeletor.current?.contains(alvo)) fechar();
    };
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    window.addEventListener("resize", fechar);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
      window.removeEventListener("resize", fechar);
    };
  }, [listaAberta]);
  const escuro = useGuardado(CHAVE_TEMA) !== "claro";

  useEffect(() => {
    document.documentElement.classList.toggle("dark", escuro);
  }, [escuro]);

  // Cliente da URL; fora das telas de cliente, o último usado.
  const daUrl = caminho.match(/^\/clientes\/([0-9a-f-]{36})/)?.[1] ?? null;
  const clienteId = daUrl ?? (clientes.some((c) => c.id === guardado) ? guardado : null);
  const cliente = clientes.find((c) => c.id === clienteId) ?? null;
  // Sem seção (/clientes/<id>) é a página do cliente (D76): marca "Clientes", não uma tela do cliente.
  const secaoAtual = caminho.split("/")[3] ?? "";

  useEffect(() => {
    if (daUrl && ler(CHAVE_CLIENTE) !== daUrl) gravar(CHAVE_CLIENTE, daUrl);
  }, [daUrl]);

  const urlFoto = (c: ClienteMenu) => (c.foto ? `/api/clientes/${c.id}/foto?v=${encodeURIComponent(c.foto)}` : null);
  const ativoCliente = daUrl ? DO_CLIENTE.findIndex((s) => s.pedaco === secaoAtual) : -1;
  const ativoAgencia = daUrl && secaoAtual ? -1 : DA_AGENCIA.findIndex((s) => caminho.startsWith(s.href));
  const noChat = caminho === "/" || caminho.startsWith("/chat");
  const visiveis = clientes.filter((c) => c.nome.toLowerCase().includes(busca.trim().toLowerCase()));
  const largura = recolhido ? "w-[4.5rem]" : "w-64 max-md:w-[4.5rem]";
  const soIcone = recolhido ? "justify-center" : "max-md:justify-center";

  return (
    <aside className={`${largura} sticky top-0 z-(--camada-menu) flex h-screen shrink-0 flex-col border-r border-zinc-200 bg-white transition-[width] duration-200 motion-reduce:transition-none`}>
      <div className={`flex items-center px-4 pt-5 pb-4 ${recolhido ? "justify-center" : "justify-between max-md:justify-center"}`}>
        {!recolhido && <span className="max-md:hidden">{logo}</span>}
        {!estreita && (
          <button
            type="button"
            onClick={() => gravar(CHAVE_RECOLHIDO, recolhido ? "0" : "1")}
            className="rounded-full border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 max-md:hidden"
            aria-label={recolhido ? "Abrir menu" : "Recolher menu"}
            title={recolhido ? "Abrir menu" : "Recolher menu"}
          >
            <IconeRecolher className="h-4 w-4" virado={recolhido} />
          </button>
        )}
      </div>

      <nav className="flex flex-1 flex-col overflow-y-auto px-3 pb-3">
        {/* O chat é a home do sistema (D56): primeiro item, acima das telas do cliente. */}
        <Grupo ativo={noChat ? 0 : -1}>
          <Item href="/chat" ativo={noChat} nome="Chat" icone={<IconeEstrelaIA />} soIcone={soIcone} recolhido={recolhido} />
        </Grupo>

        <div className="mx-1 my-4 border-t border-zinc-200" />
        {!recolhido && <p className="truncate px-3 pb-1.5 text-xs text-zinc-400 max-md:hidden">{cliente ? cliente.nome : "Escolha um cliente"}</p>}
        <Grupo ativo={ativoCliente}>
          {DO_CLIENTE.map(({ pedaco, nome, Icone }, i) => (
            <Item
              key={pedaco}
              href={cliente ? `/clientes/${cliente.id}/${pedaco}` : null}
              ativo={i === ativoCliente}
              nome={nome}
              icone={<Icone />}
              soIcone={soIcone}
              recolhido={recolhido}
            />
          ))}
        </Grupo>

        <div className="mx-1 my-4 border-t border-zinc-200" />
        {!recolhido && <p className="px-3 pb-1.5 text-xs text-zinc-400 max-md:hidden">Agência</p>}
        <Grupo ativo={ativoAgencia}>
          {DA_AGENCIA.map(({ href, nome, Icone }, i) => (
            <Item key={href} href={href} ativo={i === ativoAgencia} nome={nome} icone={<Icone />} soIcone={soIcone} recolhido={recolhido} />
          ))}
        </Grupo>
      </nav>

      <div className="space-y-2 px-3 pb-4">
        <button
          type="button"
          onClick={() => gravar(CHAVE_TEMA, escuro ? "claro" : "escuro")}
          title={escuro ? "Usar o modo claro" : "Usar o modo escuro"}
          className={`flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 ${soIcone}`}
        >
          {escuro ? <IconeSol className="h-[18px] w-[18px]" /> : <IconeLua className="h-[18px] w-[18px]" />}
          {!recolhido && <span className="max-md:hidden">{escuro ? "Modo claro" : "Modo escuro"}</span>}
        </button>

        {/* Seletor de cliente: fica embaixo e a lista abre para cima. */}
        <div className="relative">
          {listaAberta &&
            posicao &&
            createPortal(
            <div
              ref={caixaLista}
              style={{ left: posicao.left, bottom: posicao.bottom, width: posicao.width }}
              className="fixed z-(--camada-lista) overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl"
            >
              {clientes.length > 6 && (
                <input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar cliente"
                  autoFocus
                  className="w-full border-b border-zinc-200 bg-transparent px-3 py-2 text-sm placeholder:text-zinc-400"
                />
              )}
              <div className="max-h-72 overflow-y-auto py-1">
                {visiveis.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setListaAberta(false);
                      setBusca("");
                      gravar(CHAVE_CLIENTE, c.id);
                      // Na página do cliente, troca para a página do outro; numa tela do cliente, para a mesma tela.
                      const destino = daUrl && secaoAtual === "" ? "" : DO_CLIENTE.some((s) => s.pedaco === secaoAtual) && daUrl ? secaoAtual : "painel";
                      router.push(`/clientes/${c.id}${destino ? `/${destino}` : ""}`);
                    }}
                    className={`flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-sm hover:bg-zinc-100 ${c.id === clienteId ? "font-medium text-zinc-900" : "text-zinc-700"}`}
                  >
                    <AvatarCliente nome={c.nome} url={urlFoto(c)} tamanho="p" />
                    <span className="truncate">{c.nome}</span>
                  </button>
                ))}
                {visiveis.length === 0 && <p className="px-3 py-2 text-sm text-zinc-500">Nenhum cliente com esse nome.</p>}
              </div>
              <Link
                href="/clientes"
                onClick={() => setListaAberta(false)}
                className="block border-t border-zinc-200 px-3 py-2 text-sm text-sky-700 hover:bg-zinc-100"
              >
                Todos os clientes e novo cliente
              </Link>
            </div>,
              document.body,
            )}
          <button
            ref={botaoSeletor}
            type="button"
            onClick={alternarLista}
            aria-expanded={listaAberta}
            title={cliente?.nome ?? "Escolher cliente"}
            className={`flex w-full items-center gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-2 text-left hover:border-zinc-300 ${recolhido ? "justify-center border-transparent bg-transparent p-1" : "max-md:justify-center max-md:border-transparent max-md:bg-transparent max-md:p-1"}`}
          >
            {cliente ? (
              <AvatarCliente nome={cliente.nome} url={urlFoto(cliente)} tamanho="p" />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-zinc-300 text-zinc-400">
                <IconeClientes className="h-4 w-4" />
              </span>
            )}
            {!recolhido && (
              <>
                <span className="min-w-0 flex-1 max-md:hidden">
                  <span className="block truncate text-sm font-medium text-zinc-900">{cliente?.nome ?? "Escolher cliente"}</span>
                  <span className="block truncate text-xs text-zinc-500">{cliente ? "Trocar de cliente" : `${clientes.length} cadastrados`}</span>
                </span>
                <span className="text-zinc-400 max-md:hidden">
                  <IconeTrocar />
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}

// Um grupo de itens com o marcador do item atual. O marcador é um só por grupo e desliza até o item ativo;
// quando o item ativo está no outro grupo, ele some.
function Grupo({ ativo, children }: { ativo: number; children: ReactNode }) {
  return (
    <div className="relative flex flex-col gap-0.5">
      <span
        aria-hidden
        style={{ transform: `translateY(${Math.max(ativo, 0) * PASSO}px)` }}
        className={`pointer-events-none absolute inset-x-0 top-0 h-10 rounded-lg bg-gradient-to-r from-zinc-100 from-40% to-acao/40 transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none ${ativo < 0 ? "opacity-0" : "opacity-100"}`}
      >
        <span className="absolute inset-y-1.5 right-0 w-[3px] rounded-full bg-acao shadow-[0_0_12px_var(--color-acao)]" />
      </span>
      {children}
    </div>
  );
}

function Item({
  href,
  ativo,
  nome,
  icone,
  soIcone,
  recolhido,
}: {
  href: string | null;
  ativo: boolean;
  nome: string;
  icone: ReactNode;
  soIcone: string;
  recolhido: boolean;
}) {
  const classe = `relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors ${soIcone}`;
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
      className={`${classe} ${ativo ? "font-medium text-zinc-900" : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"}`}
    >
      {icone}
      {!recolhido && <span className="max-md:hidden">{nome}</span>}
    </Link>
  );
}
