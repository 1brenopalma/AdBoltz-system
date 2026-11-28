"use client";

import { useState, useTransition } from "react";

// Lista editável (anunciantes ou termos) + estimativa + confirmação antes de gastar.
// Serve à coleta por anunciante e à descoberta de anunciantes por tema.
export function FormColetaMeta({
  sugeridos,
  rotuloBotao = "Buscar anúncios dos concorrentes",
  instrucao,
  unidade = "anunciantes",
  exemplo,
  custoExtra = 0,
  notaCusto,
  custoPorAnunciante,
  maxAnunciantes,
  tetoUsd,
  desabilitado,
  motivoDesabilitado,
  acao,
}: {
  sugeridos: string[];
  rotuloBotao?: string;
  instrucao?: string;
  unidade?: string;
  exemplo?: string;
  custoExtra?: number;
  notaCusto?: string;
  custoPorAnunciante: number;
  maxAnunciantes: number;
  tetoUsd: number;
  desabilitado: boolean;
  motivoDesabilitado?: string;
  acao: (anunciantes: string[]) => Promise<void>;
}) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState(sugeridos.join("\n"));
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const lista = texto
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, maxAnunciantes);
  const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;

  if (desabilitado) {
    return (
      <div className="space-y-1">
        <button disabled className="rounded-full bg-zinc-300 px-4 py-2 text-sm text-zinc-600">
          {rotuloBotao}
        </button>
        {motivoDesabilitado && <p className="text-sm text-amber-700">{motivoDesabilitado}</p>}
      </div>
    );
  }

  if (!aberto) {
    return (
      <button
        onClick={() => setAberto(true)}
        className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110"
      >
        {rotuloBotao}
      </button>
    );
  }

  return (
    <div className="max-w-xl space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm">
      <label className="block space-y-1">
        <span className="font-medium text-zinc-900">
          {instrucao ?? `Anunciantes para buscar (um por linha, até ${maxAnunciantes}). Use o nome como aparece no Facebook.`}
        </span>
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={exemplo}
          rows={Math.min(10, Math.max(4, lista.length + 1))}
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2"
        />
      </label>
      <p className="font-semibold text-amber-700">Esta execução gasta crédito da Apify.</p>
      <p className="text-zinc-600">
        Estimativa: <strong>cerca de {usd(lista.length * custoPorAnunciante + custoExtra)}</strong> ({lista.length} {unidade}, até
        30 anúncios ativos no Brasil cada){notaCusto ? ` ${notaCusto}` : ""}. Teto: {usd(tetoUsd)}. Na coleta por anunciante, os vídeos vêm com a fala transcrita.
      </p>
      {erro && <p className="text-red-700">{erro}</p>}
      <div className="flex gap-2">
        <button
          disabled={pendente || lista.length === 0}
          onClick={() =>
            iniciar(async () => {
              try {
                setErro(null);
                await acao(lista);
                setAberto(false);
              } catch (e) {
                setErro(e instanceof Error ? e.message : String(e));
              }
            })
          }
          className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
        >
          {pendente ? "Iniciando..." : "Confirmar e rodar"}
        </button>
        <button
          disabled={pendente}
          onClick={() => setAberto(false)}
          className="rounded-full border border-zinc-200 px-4 py-2 text-zinc-900 hover:bg-zinc-100"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
