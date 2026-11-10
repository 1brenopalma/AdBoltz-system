import { Suspense } from "react";
import { connection } from "next/server";
import { atualizarCliente } from "@/app/actions";
import { AvatarCliente, urlFoto } from "@/components/avatar-cliente";
import { Bloco, CabecalhoTela, Carregando } from "@/components/bloco";
import { FormFoto } from "@/components/form-foto";
import { carregarCliente } from "@/lib/cliente-dados";

// Tela inicial do cliente: os dados que alimentam a pesquisa e a edição deles.
export default function PaginaCliente({ params }: PageProps<"/clientes/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo params={params} />
    </Suspense>
  );
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const cliente = await carregarCliente(id);

  return (
    <>
      <CabecalhoTela titulo="Dados do cliente">
        Ponto de partida da pesquisa. Siga o menu de cima para baixo: Pesquisa, Análise, Criativos e Roteiros.
      </CabecalhoTela>
      <Bloco titulo={cliente.nome}>
        <div className="flex items-center gap-4">
          <AvatarCliente nome={cliente.nome} url={urlFoto(cliente.id, cliente.foto)} tamanho="g" />
          <FormFoto clienteId={cliente.id} temFoto={Boolean(cliente.foto)} />
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[160px_1fr]">
          <Linha rotulo="Site" valor={cliente.site} />
          <Linha rotulo="O que vende" valor={cliente.descricao} />
          <Linha rotulo="Concorrentes" valor={cliente.concorrentes} />
          <Linha rotulo="Público imaginado" valor={cliente.publico} />
        </dl>
        <details className="border-t border-zinc-100 pt-3">
          <summary className="cursor-pointer text-sm text-sky-700">Editar dados do cliente</summary>
          <form action={atualizarCliente.bind(null, cliente.id)} className="mt-3 max-w-xl space-y-3">
            <Campo nome="nome" rotulo="Nome *" valor={cliente.nome} obrigatorio />
            <Campo nome="site" rotulo="Site" valor={cliente.site} />
            <Campo nome="descricao" rotulo="O que vende" valor={cliente.descricao} multilinha />
            <Campo nome="concorrentes" rotulo="Concorrentes (um por linha)" valor={cliente.concorrentes} multilinha />
            <Campo nome="publico" rotulo="Público imaginado" valor={cliente.publico} multilinha />
            <button className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700">
              Salvar
            </button>
          </form>
        </details>
      </Bloco>
    </>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <>
      <dt className="text-zinc-500">{rotulo}</dt>
      <dd className="whitespace-pre-line">{valor ?? "Não informado"}</dd>
    </>
  );
}

function Campo({
  nome,
  rotulo,
  valor,
  multilinha,
  obrigatorio,
}: {
  nome: string;
  rotulo: string;
  valor: string | null;
  multilinha?: boolean;
  obrigatorio?: boolean;
}) {
  const classe = "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{rotulo}</span>
      {multilinha ? (
        <textarea name={nome} rows={3} defaultValue={valor ?? ""} className={classe} />
      ) : (
        <input name={nome} defaultValue={valor ?? ""} required={obrigatorio} className={classe} />
      )}
    </label>
  );
}
