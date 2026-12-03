"use client";

import { useState, useTransition } from "react";
import { sincronizarObsidianAcao } from "@/app/acoes-obsidian";
import { dataHora } from "@/lib/formato";

type Resultado = { em: string; notas: number; criadas: number; atualizadas: number; removidas: number; avisos: string[] };

// Base de roteiros no Obsidian (D34): a pasta do cofre e o botão que lê as notas e atualiza as referências.
export function PainelObsidian({ pasta, sugerida, ultima }: { pasta: string | null; sugerida: string; ultima: Resultado | null }) {
  const [caminho, setCaminho] = useState(pasta ?? sugerida);
  const [resultado, setResultado] = useState<Resultado | null>(ultima);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const rodar = () =>
    iniciar(async () => {
      try {
        setErro(null);
        setResultado(await sincronizarObsidianAcao(caminho));
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    });
  return (
    <div className="space-y-2 rounded-lg border border-zinc-200 bg-white p-4">
      <p className="font-medium">Base de roteiros no Obsidian</p>
      <p className="text-zinc-600">
        Cada nota da pasta é um roteiro de referência: você escreve e organiza no Obsidian e clica em sincronizar. Pastas: Vídeo/, Estático/Único/ e Estático/Carrossel/ dizem a mídia; dentro delas, a pasta é o formato. Nas notas, o sistema só grava a linha adboltz_id, que reconhece o roteiro mesmo se você mover ou renomear a nota.
        {!pasta &&
          " Informe abaixo a pasta dos roteiros e sincronize. Se a pasta não existir, ela é criada com um modelo de nota e as instruções. No Obsidian, use “Abrir pasta como cofre” nessa mesma pasta."}
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          value={caminho}
          onChange={(e) => setCaminho(e.target.value)}
          aria-label="Pasta do cofre"
          className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs"
        />
        <button
          disabled={pendente || !caminho.trim()}
          onClick={rodar}
          className="rounded-full bg-acao px-3 py-1.5 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
        >
          {pendente ? "Lendo..." : "Sincronizar"}
        </button>
      </div>
      {erro && <p className="text-red-700">{erro}</p>}
      {resultado && (
        <div className="space-y-1 text-xs text-zinc-600">
          <p>
            Última sincronização em {dataHora(resultado.em)}: {resultado.notas} {resultado.notas === 1 ? "nota lida" : "notas lidas"}, {resultado.criadas} novas,{" "}
            {resultado.atualizadas} atualizadas, {resultado.removidas} removidas.
          </p>
          {resultado.avisos.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-amber-800">
              {resultado.avisos.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-xs text-zinc-500">Sincronizar não custa nada: as notas são lidas aqui no computador.</p>
    </div>
  );
}
