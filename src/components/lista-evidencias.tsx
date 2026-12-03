"use client";

import { useState } from "react";

export type EvidenciaResumo = {
  id: string;
  fonte: string;
  url: string;
  titulo: string | null;
  trecho: string;
  verificado: boolean;
  observacao: string | null;
  // Só anúncios da Meta: usado para ordenar do mais antigo no ar para o mais novo.
  diasNoAr?: number | null;
};

// Lista compacta: categorias recolhíveis, trecho em 2 linhas (clique abre inteiro),
// e cada categoria com altura máxima e rolagem própria.
// `abertas`: começa com as categorias abertas (o Painel usa ao buscar ou filtrar, D76).
export function ListaEvidencias({
  itens,
  nomes,
  abertas: abertasDeInicio = false,
}: {
  itens: EvidenciaResumo[];
  nomes: Record<string, string>;
  abertas?: boolean;
}) {
  const grupos = new Map<string, EvidenciaResumo[]>();
  for (const item of itens) {
    const lista = grupos.get(item.fonte) ?? [];
    lista.push(item);
    grupos.set(item.fonte, lista);
  }
  for (const lista of grupos.values()) {
    if (lista.some((i) => i.diasNoAr != null)) lista.sort((a, b) => (b.diasNoAr ?? -1) - (a.diasNoAr ?? -1));
  }
  const ordem = [
    ...Object.keys(nomes).filter((f) => grupos.has(f)),
    ...[...grupos.keys()].filter((f) => !(f in nomes)),
  ];
  const verificadas = itens.filter((i) => i.verificado).length;

  const [abertas, setAbertas] = useState<Set<string>>(() => new Set(abertasDeInicio ? ordem : []));
  const [trechosAbertos, setTrechosAbertos] = useState<Set<string>>(new Set());

  const alternar = (conjunto: Set<string>, chave: string) => {
    const novo = new Set(conjunto);
    if (novo.has(chave)) novo.delete(chave);
    else novo.add(chave);
    return novo;
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-zinc-600">
          {verificadas} de {itens.length} trechos verificados na página de origem.
        </span>
        <span className="ml-auto flex gap-3">
          <button onClick={() => setAbertas(new Set(ordem))} className="text-sky-700 hover:underline">
            Expandir todas
          </button>
          <button onClick={() => setAbertas(new Set())} className="text-sky-700 hover:underline">
            Recolher todas
          </button>
        </span>
      </div>

      <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
        {ordem.map((fonte) => {
          const lista = grupos.get(fonte)!;
          const aberta = abertas.has(fonte);
          const ok = lista.filter((i) => i.verificado).length;
          return (
            <div key={fonte}>
              <button
                onClick={() => setAbertas((a) => alternar(a, fonte))}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-zinc-50"
                aria-expanded={aberta}
              >
                <span className={`inline-block w-3 text-zinc-400 transition-transform ${aberta ? "rotate-90" : ""}`}>
                  ▸
                </span>
                <span className="font-medium">{nomes[fonte] ?? fonte}</span>
                <span className="text-zinc-500">
                  {lista.length} {lista.length === 1 ? "trecho" : "trechos"} · {ok} verificados
                </span>
              </button>

              {aberta && (
                <ul className="max-h-96 divide-y divide-zinc-100 overflow-y-auto border-t border-zinc-100">
                  {lista.map((ev) => {
                    const trechoAberto = trechosAbertos.has(ev.id);
                    return (
                      <li key={ev.id} className="px-4 py-2 text-sm">
                        <div className="flex items-center gap-2">
                          <span
                            title={ev.verificado ? "Trecho encontrado na página lida" : "Trecho não conferido na página"}
                            className={`h-2 w-2 shrink-0 rounded-full ${ev.verificado ? "bg-emerald-500" : "bg-zinc-300"}`}
                          />
                          <a
                            href={ev.url}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate font-medium text-sky-700 hover:underline"
                          >
                            {ev.titulo || ev.url}
                          </a>
                          {ev.observacao && (
                            <span className="hidden truncate text-zinc-500 sm:inline">· {ev.observacao}</span>
                          )}
                        </div>
                        <button
                          onClick={() => setTrechosAbertos((t) => alternar(t, ev.id))}
                          className={`mt-1 block w-full border-l-2 border-zinc-200 pl-3 text-left text-zinc-700 ${trechoAberto ? "" : "line-clamp-2"}`}
                          title={trechoAberto ? "Clique para encurtar" : "Clique para ver o trecho inteiro"}
                        >
                          {ev.trecho}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-zinc-500">
        Bolinha verde: trecho conferido na página lida. Cinza: não conferido.
      </p>
    </div>
  );
}
