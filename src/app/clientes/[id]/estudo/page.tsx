import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Carregando } from "@/components/bloco";

// O Estudo virou o Painel (D76). O endereço antigo continua valendo e leva ao novo (o # vai junto no navegador).
export default function PaginaEstudo({ params }: PageProps<"/clientes/[id]/estudo">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Redirecionar params={params} />
    </Suspense>
  );
}

async function Redirecionar({ params }: { params: Promise<{ id: string }> }): Promise<null> {
  const { id } = await params;
  redirect(`/clientes/${id}/painel`);
}
