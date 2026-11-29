import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { clientes } from "@/db/schema";
import { criarCliente } from "@/app/actions";
import { AvatarCliente, urlFoto } from "@/components/avatar-cliente";

const campo = "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

// Lista de clientes e cadastro de cliente novo. Era a home até a D56; a home agora é o chat.
export default function PaginaClientes() {
  return (
    <div className="grid gap-10 md:grid-cols-[1fr_380px]">
      <section>
        <h1 className="mb-4 text-xl font-semibold">Clientes</h1>
        <Suspense fallback={<p className="text-sm text-zinc-500">Carregando...</p>}>
          <ListaClientes />
        </Suspense>
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-4 font-semibold">Novo cliente</h2>
        <form action={criarCliente} className="space-y-3">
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
            <span className="text-sm font-medium">Público que você imagina</span>
            <textarea name="publico" rows={2} className={campo} />
          </label>
          <button className="w-full rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110">
            Cadastrar
          </button>
        </form>
      </section>
    </div>
  );
}

async function ListaClientes() {
  await connection();
  const db = await getDb();
  const lista = await db.select().from(clientes).orderBy(desc(clientes.criadoEm));

  if (lista.length === 0) {
    return <p className="text-sm text-zinc-500">Nenhum cliente ainda. Cadastre o primeiro ao lado.</p>;
  }

  return (
    <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
      {lista.map((c) => (
        <li key={c.id}>
          <Link href={`/clientes/${c.id}/estudo`} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50">
            <AvatarCliente nome={c.nome} url={urlFoto(c.id, c.foto)} />
            <span className="min-w-0">
              <span className="block font-medium">{c.nome}</span>
              {c.site && <span className="block truncate text-sm text-zinc-500">{c.site}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
