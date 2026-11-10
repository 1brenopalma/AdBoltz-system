"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

// Trocar ou remover a foto do cliente. O arquivo vai para a rota local /api/clientes/[id]/foto.
export function FormFoto({ clienteId, temFoto }: { clienteId: string; temFoto: boolean }) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const enviar = (metodo: "POST" | "DELETE", arquivo?: File) =>
    iniciar(async () => {
      setErro(null);
      const corpo = new FormData();
      if (arquivo) corpo.set("foto", arquivo);
      const resp = await fetch(`/api/clientes/${clienteId}/foto`, { method: metodo, body: arquivo ? corpo : undefined });
      if (!resp.ok) {
        const dados = (await resp.json().catch(() => ({}))) as { erro?: string };
        setErro(dados.erro ?? "Não foi possível salvar a foto.");
        return;
      }
      router.refresh();
    });

  return (
    <div className="space-y-1 text-sm">
      <input
        ref={entrada}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          e.target.value = "";
          if (arquivo) enviar("POST", arquivo);
        }}
      />
      <div className="flex gap-3">
        <button
          type="button"
          disabled={pendente}
          onClick={() => entrada.current?.click()}
          className="text-sky-700 hover:underline disabled:opacity-50"
        >
          {pendente ? "Salvando..." : temFoto ? "Trocar foto" : "Colocar foto"}
        </button>
        {temFoto && (
          <button
            type="button"
            disabled={pendente}
            onClick={() => enviar("DELETE")}
            className="text-zinc-600 hover:underline disabled:opacity-50"
          >
            Remover
          </button>
        )}
      </div>
      <p className="text-xs text-zinc-500">PNG, JPG, WEBP ou GIF, até 3 MB.</p>
      {erro && <p className="text-red-700">{erro}</p>}
    </div>
  );
}
