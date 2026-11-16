import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Carregando } from "@/components/bloco";

// O endereço do cliente abre o Estudo.
export default function PaginaCliente({ params }: PageProps<"/clientes/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Redirecionar params={params} />
    </Suspense>
  );
}

async function Redirecionar({ params }: { params: Promise<{ id: string }> }): Promise<null> {
  const { id } = await params;
  redirect(`/clientes/${id}/estudo`);
}
