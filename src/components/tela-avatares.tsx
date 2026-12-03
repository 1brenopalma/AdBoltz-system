"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lista } from "@/components/lista";
import { ESTILOS, FAIXAS_IDADE, GENEROS } from "@/lib/avatar-tipos";

type AvatarTela = { id: string; url: string; genero: string | null; faixaIdade: string | null; estilo: string | null; usos: number };
type Campo = "genero" | "faixaIdade" | "estilo";

const ETIQUETAS: { campo: Campo; rotulo: string; valores: Record<string, string>; vazio: string }[] = [
  { campo: "genero", rotulo: "Gênero", valores: GENEROS, vazio: "Qualquer gênero" },
  { campo: "faixaIdade", rotulo: "Faixa de idade", valores: FAIXAS_IDADE, vazio: "Qualquer idade" },
  { campo: "estilo", rotulo: "Estilo", valores: ESTILOS, vazio: "Qualquer estilo" },
];

// Tela Avatares (D76): subir várias imagens de uma vez, pôr as etiquetas (salvas ao escolher) e apagar.
export function TelaAvatares({
  avatares,
  semAvatar,
  acoes,
}: {
  avatares: AvatarTela[];
  semAvatar: number;
  acoes: {
    salvarEtiqueta: (id: string, campo: Campo, valor: string) => Promise<void>;
    excluir: (id: string) => Promise<void>;
    darAvatares: () => Promise<string>;
  };
}) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [apagando, setApagando] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const rodar = (f: () => Promise<unknown>) =>
    iniciar(async () => {
      try {
        setErro(null);
        setInfo(null);
        const r = await f();
        if (typeof r === "string") setInfo(r);
        router.refresh();
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    });
  const enviar = (arquivos: FileList | null) => {
    if (!arquivos?.length) return;
    const form = new FormData();
    for (const a of Array.from(arquivos)) form.append("arquivo", a);
    rodar(async () => {
      const r = await fetch("/api/avatares", { method: "POST", body: form });
      const corpo = (await r.json()) as { erro?: string; recebidos?: number };
      if (!r.ok) throw new Error(corpo.erro ?? "Não deu para guardar as imagens.");
      if (entrada.current) entrada.current.value = "";
      return `${corpo.recebidos} ${corpo.recebidos === 1 ? "imagem guardada" : "imagens guardadas"}. Ponha as etiquetas de cada uma.`;
    });
  };
  const semEtiqueta = avatares.filter((a) => !a.genero && !a.faixaIdade && !a.estilo).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-4">
        <label className={`rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110 ${pendente ? "pointer-events-none opacity-50" : "cursor-pointer"}`}>
          {pendente ? "Aguarde..." : "Subir imagens"}
          <input ref={entrada} type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" onChange={(e) => enviar(e.target.files)} />
        </label>
        <p className="min-w-0 flex-1 basis-64 text-sm text-zinc-500">
          PNG, JPG ou WEBP, até 3 MB cada, várias de uma vez. Quadradas, com o rosto no centro: aparecem recortadas em círculo. Sem custo.
        </p>
        {semAvatar > 0 && avatares.length > 0 && (
          <button
            type="button"
            disabled={pendente}
            onClick={() => rodar(acoes.darAvatares)}
            className="rounded-full border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
          >
            Dar avatar e nome às {semAvatar} personas sem
          </button>
        )}
      </div>

      {erro && <p className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-700">{erro}</p>}
      {info && <p className="rounded-xl bg-sky-100 px-3 py-2 text-sm text-sky-800">{info}</p>}
      {semEtiqueta > 0 && (
        <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-800">
          {semEtiqueta} {semEtiqueta === 1 ? "avatar sem etiqueta" : "avatares sem etiqueta"}: sem elas, a escolha não sabe para quem serve e só evita repetir.
        </p>
      )}

      {avatares.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 px-4 py-10 text-center text-sm text-zinc-500">
          Nenhum avatar ainda. As personas usam o desenho montado pelo id.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {avatares.map((a, n) => (
            <li key={a.id} className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- imagem local servida pela rota do sistema */}
                <img src={a.url} alt={`Avatar ${n + 1}`} className="h-16 w-16 shrink-0 rounded-full border border-zinc-200 object-cover" />
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-zinc-900">Avatar {n + 1}</p>
                  <p className="text-zinc-500">{a.usos === 0 ? "nenhuma persona" : `${a.usos} ${a.usos === 1 ? "persona" : "personas"}`}</p>
                </div>
              </div>
              {ETIQUETAS.map((e) => (
                <label key={e.campo} className="block space-y-1">
                  <span className="text-xs text-zinc-500">{e.rotulo}</span>
                  <Lista
                    value={a[e.campo] ?? ""}
                    onChange={(v) => rodar(() => acoes.salvarEtiqueta(a.id, e.campo, v))}
                    opcoes={[{ valor: "", nome: e.vazio }, ...Object.entries(e.valores).map(([valor, nome]) => ({ valor, nome }))]}
                  />
                </label>
              ))}
              <div className="mt-auto border-t border-zinc-200 pt-3 text-sm">
                {apagando === a.id ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-zinc-600">
                      Apagar a imagem{a.usos ? ` (${a.usos} ${a.usos === 1 ? "persona volta" : "personas voltam"} ao desenho)` : ""}?
                    </span>
                    <button type="button" disabled={pendente} onClick={() => rodar(() => acoes.excluir(a.id))} className="rounded-full bg-red-600 px-3 py-1 text-white hover:brightness-110 disabled:opacity-50">
                      Apagar
                    </button>
                    <button type="button" onClick={() => setApagando(null)} className="rounded-full border border-zinc-200 px-3 py-1 hover:bg-zinc-100">
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setApagando(a.id)} className="text-zinc-500 hover:text-red-700">
                    Apagar
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
