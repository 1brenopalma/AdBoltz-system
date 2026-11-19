import type { ReactNode } from "react";

// Situação de uma etapa: concluída, rodando agora, pedindo atenção (ex.: análise mais velha que as evidências)
// ou ainda por fazer. É o que pinta o número da seção e o trilho de etapas.
export type Situacao = "feito" | "rodando" | "atencao" | "afazer";

// Título e explicação curta de cada tela do cliente.
export function CabecalhoTela({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <header className="space-y-1.5">
      <h1 className="text-3xl font-bold text-zinc-900">{titulo}</h1>
      {children && <p className="max-w-3xl text-sm leading-6 text-zinc-600">{children}</p>}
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
        <h2 className="text-lg font-semibold">{titulo}</h2>
        {estado && <span className="text-sm text-zinc-500">{estado}</span>}
      </div>
      {children}
    </section>
  );
}

export function Carregando() {
  return <p className="text-sm text-zinc-500">Carregando...</p>;
}

const MARCA: Record<Situacao, string> = {
  feito: "border-emerald-600 bg-emerald-600 text-white",
  rodando: "border-sky-600 bg-sky-600 text-white motion-safe:animate-pulso",
  atencao: "border-amber-500 bg-amber-50 text-amber-800",
  afazer: "border-zinc-300 bg-white text-zinc-500",
};

const NOME_SITUACAO: Record<Situacao, string> = {
  feito: "concluída",
  rodando: "rodando agora",
  atencao: "pede atenção",
  afazer: "a fazer",
};

function Check() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Círculo da etapa: o número, ou um visto quando concluída.
function MarcaEtapa({ numero, situacao, tamanho = "p" }: { numero: number; situacao: Situacao; tamanho?: "p" | "g" }) {
  const medida = tamanho === "g" ? "h-7 w-7 text-sm" : "h-6 w-6 text-xs";
  return (
    <span
      className={`relative z-10 flex ${medida} shrink-0 items-center justify-center rounded-full border-2 font-semibold ${MARCA[situacao]}`}
      title={NOME_SITUACAO[situacao]}
    >
      {situacao === "feito" ? <Check /> : numero}
    </span>
  );
}

// Marca de custo: aparece em toda seção que tem ação paga, sempre igual.
export function Pago({ rotulo = "pago" }: { rotulo?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <circle cx="8" cy="8" r="6" />
        <path d="M8 4.5v7M10 6.2c-.4-.6-1.1-.9-2-.9-1.1 0-1.9.6-1.9 1.4 0 1.9 4 1 4 2.9 0 .8-.9 1.4-2.1 1.4-.9 0-1.7-.4-2.1-1" strokeLinecap="round" />
      </svg>
      {rotulo}
    </span>
  );
}

// Seção recolhível de uma tela (começa fechada): título, estado à direita e conteúdo.
// Numa sequência de etapas, passe `numero` e `situacao`: o número vira o círculo colorido do trilho.
export function Secao({
  titulo,
  estado,
  numero,
  situacao = "afazer",
  pago,
  ancora,
  children,
}: {
  titulo: string;
  estado?: ReactNode;
  numero?: number;
  situacao?: Situacao;
  pago?: string;
  ancora?: string;
  children: ReactNode;
}) {
  return (
    <details id={ancora} className="group/secao scroll-mt-6 rounded-lg border border-zinc-200 bg-white open:border-zinc-300">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg px-4 py-3.5 hover:bg-zinc-50 [&::-webkit-details-marker]:hidden">
        {numero !== undefined && <MarcaEtapa numero={numero} situacao={situacao} />}
        {/* No celular o estado desce para baixo do título; no computador fica à direita. */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-[17px] font-semibold text-zinc-900">{titulo}</h2>
          {pago && <Pago rotulo={pago} />}
          {estado && <span className="w-full text-sm text-zinc-500 sm:ml-auto sm:w-auto">{estado}</span>}
        </span>
        <svg
          viewBox="0 0 16 16"
          className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-open/secao:rotate-90 motion-reduce:transition-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden
        >
          <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="space-y-3 border-t border-zinc-100 px-4 py-4">{children}</div>
    </details>
  );
}

export type Etapa = { nome: string; detalhe: string; situacao: Situacao; ancora: string };

// Trilho de etapas no topo da tela: onde o cliente está na sequência. Cada etapa leva à sua seção.
export function Trilho({ etapas }: { etapas: Etapa[] }) {
  return (
    <nav aria-label="Etapas" className="overflow-x-auto rounded-lg border border-zinc-200 bg-white px-4 py-4">
      <ol className="flex min-w-max gap-0">
        {etapas.map((e, i) => {
          return (
            <li key={e.ancora} className="relative min-w-32 flex-1 pr-3">
              {i < etapas.length - 1 && (
                // Linha até a próxima etapa: verde quando esta já foi concluída.
                <span
                  aria-hidden
                  className={`absolute top-3.5 right-0 left-7 h-0.5 ${e.situacao === "feito" ? "bg-emerald-600" : "bg-zinc-200"}`}
                />
              )}
              <a href={`#${e.ancora}`} className="group/etapa flex flex-col items-start gap-2 rounded-md outline-offset-4">
                <MarcaEtapa numero={i + 1} situacao={e.situacao} tamanho="g" />
                <span className="space-y-0.5">
                  <span className="block text-sm font-medium text-zinc-900 group-hover/etapa:text-sky-700">{e.nome}</span>
                  <span className={`block text-xs ${e.situacao === "atencao" ? "text-amber-700" : e.situacao === "rodando" ? "text-sky-700" : "text-zinc-500"}`}>
                    {e.detalhe}
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
