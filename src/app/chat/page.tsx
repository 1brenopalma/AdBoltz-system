import { Suspense } from "react";
import { ConteudoChat } from "./conteudo";

// Chat com o Claude (D33): conversa nova.
export default function PaginaChat() {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Carregando...</p>}>
      <ConteudoChat conversaId={null} />
    </Suspense>
  );
}
