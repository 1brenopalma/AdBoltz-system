"use client";

import { useState, useTransition } from "react";

type Resumo = {
  total: number;
  aceitas: number;
  formatos: { nome: string; vezes: number }[];
  trocas: { de: string; para: string; vezes: number }[];
};

// O que o sistema aprendeu com os formatos que você escolheu neste cliente (D30).
// É a sua preferência, não o desempenho dos anúncios.
export function PainelAprendizado({ resumo, deOutros, limpar }: { resumo: Resumo; deOutros: number; limpar: () => Promise<void> }) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  return (
    <details className="rounded-lg border border-zinc-200 text-sm">
      <summary className="cursor-pointer px-3 py-2 hover:bg-zinc-50">
        <span className="font-medium">O que ele aprendeu com as suas escolhas de formato</span>{" "}
        <span className="text-zinc-500">
          {resumo.total === 0
            ? "nada ainda neste cliente"
            : `${resumo.total} escolhas neste cliente, ${resumo.aceitas} seguindo a sugestão`}
          {deOutros > 0 ? ` · ${deOutros} de outros clientes também entram, com menos peso` : ""}
        </span>
      </summary>
      <div className="space-y-3 border-t border-zinc-100 px-3 py-3">
        <p className="text-zinc-600">
          Conta cada conceito aprovado com o formato que você escolheu. No lote seguinte, o Claude vê essas escolhas e
          sugere parecido para conceitos parecidos. É a sua preferência, não o resultado dos anúncios: quando os números
          da Meta estiverem ligados aos roteiros, o desempenho deve pesar mais.
        </p>
        {resumo.total === 0 ? (
          <p className="text-zinc-500">Aprove conceitos com formato escolhido para começar.</p>
        ) : (
          <>
            <div>
              <p className="font-medium">Formatos que você mais escolhe</p>
              <ul className="mt-1 flex flex-wrap gap-2">
                {resumo.formatos.map((f) => (
                  <li key={f.nome} className="rounded-full bg-zinc-100 px-2 py-0.5">
                    {f.nome} <span className="text-zinc-500">{f.vezes}x</span>
                  </li>
                ))}
              </ul>
            </div>
            {resumo.trocas.length > 0 && (
              <div>
                <p className="font-medium">Sugestões que você trocou</p>
                <ul className="mt-1 space-y-0.5 text-zinc-700">
                  {resumo.trocas.map((t) => (
                    <li key={`${t.de}>${t.para}`}>
                      {t.de} por {t.para} <span className="text-zinc-500">{t.vezes}x</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button
              disabled={pendente}
              onClick={() => {
                if (!window.confirm("Limpar o aprendizado de formatos deste cliente? Os conceitos e os roteiros ficam; só deixam de servir de exemplo.")) return;
                iniciar(async () => {
                  try {
                    setErro(null);
                    await limpar();
                  } catch (e) {
                    setErro(e instanceof Error ? e.message : String(e));
                  }
                });
              }}
              className="text-zinc-600 hover:underline disabled:opacity-50"
            >
              {pendente ? "Limpando..." : "Limpar o aprendizado deste cliente"}
            </button>
            {erro && <p className="text-red-700">{erro}</p>}
          </>
        )}
      </div>
    </details>
  );
}
