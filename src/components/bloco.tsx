import type { ReactNode } from "react";

// Título e explicação curta de cada tela do cliente.
export function CabecalhoTela({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <header className="space-y-1">
      <h1 className="text-xl font-semibold">{titulo}</h1>
      {children && <p className="max-w-3xl text-sm text-zinc-600">{children}</p>}
    </header>
  );
}

// Cartão de uma etapa: título, estado (à direita) e conteúdo.
export function Bloco({
  titulo,
  estado,
  children,
}: {
  titulo: string;
  estado?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{titulo}</h2>
        {estado && <span className="text-sm text-zinc-500">{estado}</span>}
      </div>
      {children}
    </section>
  );
}

export function Carregando() {
  return <p className="text-sm text-zinc-500">Carregando...</p>;
}

// Seção recolhível de uma tela (começa fechada): título, estado à direita e conteúdo.
export function Secao({ titulo, estado, children }: { titulo: string; estado?: ReactNode; children: ReactNode }) {
  return (
    <details className="group/secao rounded-lg border border-zinc-200 bg-white">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-3 hover:bg-zinc-50 [&::-webkit-details-marker]:hidden">
        <span className="inline-block w-3 text-zinc-400 transition-transform group-open/secao:rotate-90">▸</span>
        <h2 className="font-semibold">{titulo}</h2>
        {estado && <span className="ml-auto text-sm text-zinc-500">{estado}</span>}
      </summary>
      <div className="space-y-3 border-t border-zinc-100 px-4 py-4">{children}</div>
    </details>
  );
}
