"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pago } from "@/components/bloco";

const NATUREZAS = {
  interno: { nome: "Material do cliente", dica: "Ex.: Call de onboarding, 05/11" },
  publico: { nome: "Falas do público", dica: "Ex.: Reviews do Google, exportação de 20/11" },
} as const;

// Envia um material do cliente ou falas do público (arquivo ou texto colado) para a rota local
// /api/clientes/[id]/materiais. Material de campanha só é guardado. Nos outros, a extração das evidências (paga)
// começa sozinha depois de guardar (D45): com `extracao`, o formulário mostra o custo máximo antes.
export function FormMaterial({
  clienteId,
  campanhaId,
  dica,
  extracao,
}: {
  clienteId: string;
  campanhaId?: string;
  dica?: string;
  extracao?: { fixoUsd: number; porCaractereUsd: number; caracteresMaximos: number };
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [modo, setModo] = useState<"arquivo" | "texto">("arquivo");
  const [natureza, setNatureza] = useState<keyof typeof NATUREZAS>("interno");
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Tamanho do que vai ser enviado, para a conta do custo máximo. null = ainda não dá para saber.
  const [caracteres, setCaracteres] = useState<number | null>(null);
  const [pendente, iniciar] = useTransition();
  const extrai = Boolean(extracao) && !campanhaId;
  const maximoUsd = extracao
    ? extracao.fixoUsd + extracao.porCaractereUsd * Math.min(extracao.caracteresMaximos, caracteres ?? extracao.caracteresMaximos)
    : 0;
  const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;

  const enviar = (dados: FormData) =>
    iniciar(async () => {
      setErro(null);
      setAviso(null);
      if (campanhaId) dados.set("campanhaId", campanhaId);
      else dados.set("natureza", natureza);
      if (modo === "arquivo") dados.delete("texto");
      else dados.delete("arquivo");
      const resp = await fetch(`/api/clientes/${clienteId}/materiais`, { method: "POST", body: dados });
      if (!resp.ok) {
        const corpo = (await resp.json().catch(() => ({}))) as { erro?: string };
        setErro(corpo.erro ?? "Não foi possível guardar o material.");
        return;
      }
      const corpo = (await resp.json().catch(() => ({}))) as { aviso?: string | null };
      setAviso(corpo.aviso ?? null);
      setCaracteres(null);
      form.current?.reset();
      router.refresh();
    });

  const aba = (m: typeof modo, rotulo: string) => (
    <button
      type="button"
      onClick={() => {
        setModo(m);
        setCaracteres(null);
      }}
      className={`rounded-full px-3 py-1 ${modo === m ? "bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-600 hover:bg-zinc-100"}`}
    >
      {rotulo}
    </button>
  );

  return (
    <form ref={form} action={enviar} className="max-w-xl space-y-3 rounded-lg border border-zinc-200 p-3 text-sm">
      <div className="flex gap-1">
        {aba("arquivo", "Arquivo")}
        {aba("texto", "Colar texto")}
      </div>
      {!campanhaId && (
        <fieldset className="space-y-1">
          <legend className="font-medium">Tipo</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {(Object.keys(NATUREZAS) as (keyof typeof NATUREZAS)[]).map((k) => (
              <label key={k} className="flex items-center gap-1">
                <input type="radio" checked={natureza === k} onChange={() => setNatureza(k)} />
                {NATUREZAS[k].nome}
              </label>
            ))}
          </div>
          {natureza === "publico" && (
            <span className="block text-xs text-zinc-500">
              Reviews, depoimentos, comentários ou conversas com clientes. Na extração, cada fala entra como fala do
              público, que é o que mais pesa na análise.
            </span>
          )}
        </fieldset>
      )}
      <label className="block space-y-1">
        <span className="font-medium">O que é</span>
        <input
          name="descricao"
          placeholder={dica ?? NATUREZAS[natureza].dica}
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2"
        />
      </label>
      {modo === "arquivo" ? (
        <label className="block space-y-1">
          <span className="font-medium">Arquivo</span>
          <input
            name="arquivo"
            type="file"
            accept=".pdf,.docx,.txt,.md,.csv"
            required
            // Em TXT, MD e CSV o texto não passa do tamanho do arquivo. Em PDF e DOCX não dá para saber antes de ler.
            onChange={(e) => {
              const f = e.target.files?.[0];
              setCaracteres(f && /\.(txt|md|csv)$/i.test(f.name) ? f.size : null);
            }}
            className="block w-full text-sm"
          />
          <span className="block text-xs text-zinc-500">
            PDF, DOCX, TXT, MD ou CSV, até 10 MB. Gravação de áudio ou vídeo: suba a transcrição que o Meet, o Zoom ou o
            tl;dv geram. Planilha de reviews: exporte em CSV.
          </span>
        </label>
      ) : (
        <label className="block space-y-1">
          <span className="font-medium">Texto</span>
          <textarea
            name="texto"
            rows={6}
            required
            onChange={(e) => setCaracteres(e.target.value.length)}
            className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2"
          />
        </label>
      )}
      {erro && <p className="text-red-700">{erro}</p>}
      {aviso && <p className="text-amber-700">{aviso}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          disabled={pendente}
          className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
        >
          {pendente ? "Lendo..." : extrai ? "Guardar e extrair evidências" : "Guardar material"}
        </button>
        {extrai && <Pago rotulo={`no máximo ${usd(maximoUsd)}`} />}
      </div>
      <p className="text-xs text-zinc-500">
        {extrai
          ? "Guardar não custa nada. A extração das evidências começa sozinha em seguida e é paga (API do Claude): o máximo considera a resposta mais longa possível; o normal é bem menos. Você pode parar a qualquer momento."
          : "Guardar não custa nada: o texto é lido aqui no computador."}
      </p>
    </form>
  );
}

// Exclui o material e as evidências tiradas dele.
export function BotaoExcluirMaterial({ clienteId, materialId, evidencias }: { clienteId: string; materialId: string; evidencias: number }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  return (
    <span className="text-sm">
      <button
        type="button"
        disabled={pendente}
        onClick={() => {
          const aviso = evidencias
            ? `Excluir o material e as ${evidencias} evidências tiradas dele?`
            : "Excluir este material?";
          if (!window.confirm(aviso)) return;
          iniciar(async () => {
            setErro(null);
            const resp = await fetch(`/api/clientes/${clienteId}/materiais/${materialId}`, { method: "DELETE" });
            if (!resp.ok) {
              const corpo = (await resp.json().catch(() => ({}))) as { erro?: string };
              setErro(corpo.erro ?? "Não foi possível excluir.");
              return;
            }
            router.refresh();
          });
        }}
        className="text-zinc-600 hover:underline disabled:opacity-50"
      >
        {pendente ? "Excluindo..." : "Excluir"}
      </button>
      {erro && <span className="ml-2 text-red-700">{erro}</span>}
    </span>
  );
}
