"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { estadoCuradoria, estimarRefazerFicha, iniciarRefazerFicha } from "@/app/acoes-curadoria";
import { Pago } from "@/components/bloco";
import type { PreviaFicha } from "@/lib/curadoria";

export type UltimaCuradoria = {
  id: string;
  status: string;
  custoUsd: number;
  resumo: string | null;
  erro: string | null;
  concluidoEm: string | null;
} | null;

function usd(v: number) {
  return `US$ ${v.toFixed(2).replace(".", ",")}`;
}

// Botão "Refazer a ficha" de um formato (D73): prévia grátis com o custo máximo, confirmação e a curadoria paga em
// segundo plano; a tela consulta o andamento a cada 3 s e recarrega quando termina.
export function RefazerFicha({ formatoId, ultima }: { formatoId: string; ultima: UltimaCuradoria }) {
  const router = useRouter();
  const [previa, setPrevia] = useState<PreviaFicha | null>(null);
  const [rodandoId, setRodandoId] = useState<string | null>(ultima?.status === "rodando" ? ultima.id : null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  useEffect(() => {
    if (!rodandoId) return;
    const t = setInterval(async () => {
      const e = await estadoCuradoria(rodandoId).catch(() => null);
      if (!e || e.status === "rodando") return;
      setRodandoId(null);
      setMsg(e.status === "concluida" ? `Pronto (${usd(e.custoUsd)}). ${e.resumo ?? ""}` : `Não terminou: ${e.erro ?? e.resumo ?? e.status}`);
      router.refresh();
    }, 3000);
    return () => clearInterval(t);
  }, [rodandoId, router]);

  const rodar = (f: () => Promise<void>) =>
    iniciar(async () => {
      try {
        setMsg(null);
        await f();
      } catch (e) {
        setMsg(e instanceof Error ? e.message : String(e));
      }
    });

  return (
    <div className="space-y-2">
      {rodandoId ? (
        <p className="flex items-center gap-2 text-zinc-700">
          <span className="h-3 w-3 animate-pulse rounded-full bg-sky-500" aria-hidden />
          Refazendo a ficha. Leva cerca de um minuto; a ficha nova aparece aqui ao terminar.
        </p>
      ) : previa ? (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
          <p>
            Refazer a ficha de <span className="font-medium">{previa.formato}</span>: até <span className="font-medium">{usd(previa.tetoUsd)}</span> (API do
            Claude). {previa.anotar ? `Anota ${previa.anotar} roteiro(s) sem anotação e reescreve` : "Reescreve"} a ficha com {previa.roteiros} roteiros
            {previa.existe ? "; a ficha de hoje vai antes para data/copias-obsidian" : ""}. Onde a descrição do formato discordar das referências, a ficha
            segue as referências e aponta a diferença.
          </p>
          <div className="flex gap-3">
            <button
              disabled={pendente}
              onClick={() =>
                rodar(async () => {
                  const { id } = await iniciarRefazerFicha(formatoId);
                  setPrevia(null);
                  setRodandoId(id);
                })
              }
              className="rounded-full bg-acao px-4 py-1.5 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
            >
              Confirmar (até {usd(previa.tetoUsd)})
            </button>
            <button onClick={() => setPrevia(null)} className="text-zinc-600 hover:underline">
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button
            disabled={pendente}
            onClick={() => rodar(async () => setPrevia(await estimarRefazerFicha(formatoId)))}
            className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            {pendente ? "Calculando..." : "Refazer a ficha"}
          </button>
          <Pago />
          {ultima && ultima.status !== "rodando" && !msg && (
            <span className="text-xs text-zinc-500">
              Última: {ultima.status === "concluida" ? `refeita por ${usd(ultima.custoUsd)}` : `não terminou (${ultima.erro ?? ultima.status})`}
              {ultima.concluidoEm ? ` em ${new Date(ultima.concluidoEm).toLocaleString("pt-BR")}` : ""}.
            </span>
          )}
        </div>
      )}
      {msg && <p className="text-zinc-700">{msg}</p>}
    </div>
  );
}
