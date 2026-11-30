"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { pararExecucao } from "@/app/actions";

// Faixa na página do cliente enquanto uma execução roda: último passo, custo, Parar e link para o detalhe.
// Quando a execução termina, atualiza a página para mostrar o resultado.
export function AvisoExecucao({
  id,
  titulo,
  custoInicial,
  tetoUsd,
  href,
}: {
  id: string;
  titulo: string;
  custoInicial: number;
  tetoUsd: number | null;
  href: string;
}) {
  const router = useRouter();
  const [custo, setCusto] = useState(custoInicial);
  const [passo, setPasso] = useState<string | null>(null);
  const [parando, setParando] = useState(false);
  const ultimoId = useRef(0);
  const ultimaAtualizacao = useRef(0);

  useEffect(() => {
    let ativo = true;
    const buscar = async () => {
      const resp = await fetch(`/api/execucoes/${id}?depois=${ultimoId.current}`, { cache: "no-store" });
      if (!resp.ok || !ativo) return;
      const dados: {
        execucao: { status: string; custoUsd: number };
        eventos: { id: number; tipo: string; texto: string }[];
      } = await resp.json();
      if (dados.eventos.length > 0) {
        ultimoId.current = dados.eventos[dados.eventos.length - 1].id;
        setPasso(dados.eventos[dados.eventos.length - 1].texto);
        // Trechos novos: atualiza a página no máximo a cada 8 segundos.
        // Conceito novo (criação de conceitos, D57): atualiza na hora, para ele aparecer na pasta.
        const conceitoNovo = dados.eventos.some((e) => e.tipo === "conceito");
        if (conceitoNovo || (dados.eventos.some((e) => e.tipo === "evidencia") && Date.now() - ultimaAtualizacao.current > 8000)) {
          ultimaAtualizacao.current = Date.now();
          router.refresh();
        }
      }
      setCusto(dados.execucao.custoUsd);
      if (dados.execucao.status !== "rodando") {
        // Terminou: para de consultar e atualiza a página uma vez.
        ativo = false;
        clearInterval(consulta);
        router.refresh();
      }
    };
    const t = setTimeout(buscar, 0);
    const consulta = setInterval(buscar, 2000);
    return () => {
      ativo = false;
      clearTimeout(t);
      clearInterval(consulta);
    };
  }, [id, router]);

  const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
  return (
    <div className="sticky top-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm shadow-sm">
      <span className="relative flex h-2.5 w-2.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-sky-600" />
      </span>
      <span className="font-medium text-sky-950">{titulo}</span>
      <span className="text-sky-800">
        {usd(custo)}
        {tetoUsd !== null && ` de ${usd(tetoUsd)}`}
      </span>
      {passo && <span className="min-w-0 flex-1 basis-full truncate text-zinc-600 sm:basis-auto">{passo}</span>}
      <span className="ml-auto flex gap-3">
        <button
          disabled={parando}
          onClick={async () => {
            setParando(true);
            await pararExecucao(id);
            router.refresh();
          }}
          className="text-red-700 hover:underline disabled:opacity-50"
        >
          {parando ? "Parando..." : "Parar"}
        </button>
        <Link href={href} className="font-medium text-sky-700 hover:underline">
          Acompanhar passo a passo
        </Link>
      </span>
    </div>
  );
}
