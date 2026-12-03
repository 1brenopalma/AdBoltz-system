import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes, produtos } from "@/db/schema";
import { AvatarCliente, urlFoto } from "@/components/avatar-cliente";
import { CabecalhoTela, Carregando } from "@/components/bloco";
import { NovoCliente } from "@/components/novo-cliente";

// Tela Clientes (D76): os clientes em cartões e o botão "Novo cliente", que abre o cadastro numa janela. Clicar num
// cartão abre a página do cliente (Dados, Produto, Regras, Arquivos). Era a home até a D56; a home agora é o chat.
export default function PaginaClientes() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <CabecalhoTela titulo="Clientes" />
        <NovoCliente />
      </div>
      <Suspense fallback={<Carregando />}>
        <ListaClientes />
      </Suspense>
    </div>
  );
}

async function ListaClientes() {
  await connection();
  const db = await getDb();
  const lista = await db.select().from(clientes).orderBy(desc(clientes.criadoEm));
  // Produto principal: o primeiro produto ativo da ficha, pela ordem.
  const ativos = await db
    .select({ clienteId: produtos.clienteId, nome: produtos.nome })
    .from(produtos)
    .where(eq(produtos.ativo, true))
    .orderBy(asc(produtos.ordem), asc(produtos.criadoEm));
  const principal = new Map<string, string>();
  const quantos = new Map<string, number>();
  for (const p of ativos) {
    if (!principal.has(p.clienteId)) principal.set(p.clienteId, p.nome);
    quantos.set(p.clienteId, (quantos.get(p.clienteId) ?? 0) + 1);
  }

  if (lista.length === 0) {
    return <p className="text-sm text-zinc-500">Nenhum cliente ainda. Use “Novo cliente” para cadastrar o primeiro.</p>;
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {lista.map((c) => {
        const produto = principal.get(c.id);
        const outros = (quantos.get(c.id) ?? 0) - 1;
        return (
          <li key={c.id}>
            <Link
              href={`/clientes/${c.id}`}
              className="flex h-full flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5 transition-colors hover:border-sky-300 hover:bg-zinc-50"
            >
              <AvatarCliente nome={c.nome} url={urlFoto(c.id, c.foto)} tamanho="g" />
              <span className="min-w-0 space-y-1">
                <span className="font-display block text-lg leading-tight font-semibold text-zinc-900">{c.nome}</span>
                <span className={`block text-sm ${produto ? "text-zinc-600" : "text-zinc-400"}`}>
                  {produto ? `${produto}${outros > 0 ? ` e mais ${outros}` : ""}` : "Sem produto na ficha"}
                </span>
              </span>
              {c.site && (
                <span className="mt-auto block truncate text-xs text-zinc-500">{c.site.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
