import { Suspense } from "react";
import { ConteudoChat } from "../conteudo";

// Chat com o Claude (D33): uma conversa guardada.
export default function PaginaConversa({ params }: PageProps<"/chat/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Carregando...</p>}>
      <Conversa params={params} />
    </Suspense>
  );
}

async function Conversa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ConteudoChat conversaId={id} />;
}
