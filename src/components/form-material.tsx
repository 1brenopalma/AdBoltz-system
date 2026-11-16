"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

// Envia um material do cliente (arquivo ou texto colado) para a rota local /api/clientes/[id]/materiais.
// Só lê e guarda o texto: não chama o Claude.
export function FormMaterial({ clienteId, campanhaId, dica }: { clienteId: string; campanhaId?: string; dica?: string }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [modo, setModo] = useState<"arquivo" | "texto">("arquivo");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const enviar = (dados: FormData) =>
    iniciar(async () => {
      setErro(null);
      if (campanhaId) dados.set("campanhaId", campanhaId);
      if (modo === "arquivo") dados.delete("texto");
      else dados.delete("arquivo");
      const resp = await fetch(`/api/clientes/${clienteId}/materiais`, { method: "POST", body: dados });
      if (!resp.ok) {
        const corpo = (await resp.json().catch(() => ({}))) as { erro?: string };
        setErro(corpo.erro ?? "Não foi possível guardar o material.");
        return;
      }
      form.current?.reset();
      router.refresh();
    });

  const aba = (m: typeof modo, rotulo: string) => (
    <button
      type="button"
      onClick={() => setModo(m)}
      className={`rounded-md px-3 py-1 ${modo === m ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}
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
      <label className="block space-y-1">
        <span className="font-medium">O que é</span>
        <input
          name="descricao"
          placeholder={dica ?? "Ex.: Call de onboarding, 05/11"}
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2"
        />
      </label>
      {modo === "arquivo" ? (
        <label className="block space-y-1">
          <span className="font-medium">Arquivo</span>
          <input name="arquivo" type="file" accept=".pdf,.docx,.txt,.md" required className="block w-full text-sm" />
          <span className="block text-xs text-zinc-500">
            PDF, DOCX, TXT ou MD, até 10 MB. Gravação de áudio ou vídeo: suba a transcrição que o Meet, o Zoom ou o tl;dv
            geram.
          </span>
        </label>
      ) : (
        <label className="block space-y-1">
          <span className="font-medium">Texto</span>
          <textarea name="texto" rows={6} required className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2" />
        </label>
      )}
      {erro && <p className="text-red-700">{erro}</p>}
      <button
        disabled={pendente}
        className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
      >
        {pendente ? "Lendo..." : "Guardar material"}
      </button>
      <p className="text-xs text-zinc-500">Guardar não custa nada: o texto é lido aqui no computador.</p>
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
