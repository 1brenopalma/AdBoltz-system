import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { AvisoExecucao } from "@/components/aviso-execucao";
import { AvatarCliente, urlFoto } from "@/components/avatar-cliente";
import { carregarCliente, execucoesRodando } from "@/lib/cliente-dados";
import { TITULO_TIPO } from "@/lib/execucao-tela";

// Telas do cliente (Estudo, Copy, Execuções): nome e foto no topo e a faixa ao vivo enquanto algo roda.
// A navegação entre as telas fica no menu lateral da plataforma.
export default function LayoutCliente({ children, params }: LayoutProps<"/clientes/[id]">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<div className="h-11" />}>
        <Topo params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function Topo({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const cliente = await carregarCliente(id);
  const rodando = await execucoesRodando(id);
  return (
    <>
      <div className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3">
        <Link href={`/clientes/${id}`} title="Cadastro do cliente" className="shrink-0 rounded-lg">
          <AvatarCliente nome={cliente.nome} url={urlFoto(cliente.id, cliente.foto)} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={`/clientes/${id}`} className="font-display block text-xl leading-tight font-semibold text-zinc-900 hover:text-sky-700">
            {cliente.nome}
          </Link>
          {cliente.site && (
            <a
              href={cliente.site}
              target="_blank"
              rel="noreferrer"
              className="block truncate text-sm text-zinc-500 hover:text-sky-700"
            >
              {cliente.site.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
            </a>
          )}
        </div>
      </div>
      {rodando.map((e) => (
        <AvisoExecucao
          key={e.id}
          id={e.id}
          titulo={TITULO_TIPO[e.tipo] ?? e.tipo}
          custoInicial={e.custoUsd}
          tetoUsd={(e.parametros as { tetoUsd?: number } | null)?.tetoUsd ?? null}
          href={`/clientes/${id}/execucoes`}
        />
      ))}
    </>
  );
}
