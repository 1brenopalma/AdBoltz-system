"use client";

import { formatoDeImagem } from "@/lib/formatos-iniciais";
import { Lista } from "@/components/lista";
import { useState, useTransition } from "react";
import { definirFormatoAnuncioAtivo, salvarFormatoAnuncio } from "@/app/acoes-criativos";
import type { UltimaCuradoria } from "@/components/refazer-ficha";

type Parte = { rotulo: string; instrucao: string; opcional?: boolean };
export type FormatoTela = {
  // Ficha de padrões vinda do Obsidian (só leitura aqui).
  ficha?: string | null;
  id: string;
  numero: number | null;
  nome: string;
  midia: string;
  comoExecutar: string;
  // Esqueleto: as partes do vídeo depois dos 3 ganchos (vazio só em formato de estático).
  partes: Parte[];
  // true = só um jeito de gravar: o roteiro usa as partes da estrutura do conceito (D63).
  usaEstrutura: boolean;
  // Como são os 3 ganchos (D73): mecanismos | mesma_pergunta.
  ganchos: string;
  ativa: boolean;
  // Roteiros de vídeo do formato no Obsidian e a última "Refazer a ficha" (só na tela Formatos).
  roteirosObsidian?: number;
  curadoria?: UltimaCuradoria;
};

const GANCHOS: Record<string, string> = {
  mecanismos: "3 mecanismos diferentes (padrão)",
  mesma_pergunta: "3 jeitos da mesma pergunta",
};

const MIDIAS: Record<string, string> = { video: "Vídeo", estatico: "Estático", carrossel: "Carrossel", ambos: "Vídeo e estático" };
const FILTROS = { todos: "Todos", video: "Vídeo", estatico: "Estático", carrossel: "Carrossel", arquivados: "Arquivados" } as const;
type Filtro = keyof typeof FILTROS;

// Biblioteca de formatos de anúncio: nome, mídia em que serve e como executar (o texto que o Claude lê).
export function EditorFormatos({ itens }: { itens: FormatoTela[] }) {
  const [novo, setNovo] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const visiveis = itens.filter((f) =>
    filtro === "arquivados"
      ? !f.ativa
      : filtro === "todos"
        ? true
        : f.ativa && (f.midia === filtro || f.midia === "ambos"),
  );
  const ativos = itens.filter((f) => f.ativa);
  const conta = (m: string) => ativos.filter((f) => f.midia === m || f.midia === "ambos").length;

  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-1">
        {(Object.keys(FILTROS) as Filtro[]).map((k) => (
          <button
            key={k}
            onClick={() => setFiltro(k)}
            className={`rounded-full px-3 py-1 ${filtro === k ? "bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-600 hover:bg-zinc-100"}`}
          >
            {FILTROS[k]}
          </button>
        ))}
        <span className="ml-2 text-zinc-500">
          {ativos.length} ativos: {conta("video")} servem a vídeo, {conta("estatico")} a estático.{" "}
          {ativos.filter((f) => f.usaEstrutura).length} usam a estrutura do conceito, {ativos.filter((f) => !f.usaEstrutura && f.partes.length > 0).length} têm forma própria.
        </span>
      </div>
      {conta("estatico") === 0 && (
        <p className="rounded bg-amber-50 p-2 text-amber-900">
          Nenhum formato de estático cadastrado: os criativos estáticos e carrosséis saem sem formato definido.
        </p>
      )}
      <div className="max-h-[32rem] space-y-1 overflow-y-auto pr-1">
        {visiveis.map((f) => (
          <CartaoFormato key={f.id} inicial={f} />
        ))}
        {visiveis.length === 0 && <p className="text-zinc-500">Nenhum formato neste filtro.</p>}
      </div>
      {novo ? (
        <CartaoFormato
          inicial={{ id: "", numero: null, nome: "", midia: "video", comoExecutar: "", partes: [], usaEstrutura: true, ganchos: "mecanismos", ativa: true }}
          aoTerminar={() => setNovo(false)}
        />
      ) : (
        <button
          onClick={() => setNovo(true)}
          className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50"
        >
          Novo formato
        </button>
      )}
    </div>
  );
}

export function CartaoFormato({ inicial, aoTerminar }: { inicial: FormatoTela; aoTerminar?: () => void }) {
  const ehNovo = !inicial.id;
  const [aberto, setAberto] = useState(ehNovo);
  const [nome, setNome] = useState(inicial.nome);
  const [midia, setMidia] = useState(inicial.midia);
  const [comoExecutar, setComoExecutar] = useState(inicial.comoExecutar);
  const [partes, setPartes] = useState<Parte[]>(inicial.partes);
  const [usaEstrutura, setUsaEstrutura] = useState(inicial.usaEstrutura);
  const [ganchos, setGanchos] = useState(inicial.ganchos);
  const mudarParte = (i: number, campo: keyof Parte, valor: string) =>
    setPartes((l) => l.map((x, j) => (j === i ? { ...x, [campo]: valor } : x)));
  const moverParte = (i: number, d: -1 | 1) =>
    setPartes((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const n = [...l];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const rodar = (f: () => Promise<void>, ok: string) =>
    iniciar(async () => {
      try {
        setMsg(null);
        await f();
        setMsg(ok);
        if (ehNovo) aoTerminar?.();
      } catch (e) {
        setMsg(e instanceof Error ? e.message : String(e));
      }
    });

  return (
    <div className={`rounded-lg border bg-white ${inicial.ativa ? "border-zinc-200" : "border-dashed border-zinc-300 opacity-70"}`}>
      {!ehNovo && (
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className="flex w-full flex-wrap items-center gap-2 px-4 py-2 text-left hover:bg-zinc-50"
        >
          <span className={`inline-block w-3 text-zinc-400 transition-transform ${aberto ? "rotate-90" : ""}`}>▸</span>
          <span className="font-medium">{inicial.nome}</span>
          <span className="rounded-full bg-zinc-100 px-2 text-xs text-zinc-600">{MIDIAS[inicial.midia] ?? inicial.midia}</span>
          {inicial.usaEstrutura ? (
            <span className="text-xs text-zinc-500">usa a estrutura do conceito</span>
          ) : (
            inicial.partes.length > 0 && <span className="text-xs text-zinc-500">3 ganchos · {inicial.partes.map((x) => (x.opcional ? `(${x.rotulo})` : x.rotulo)).join(" · ")}</span>
          )}
          {inicial.ganchos === "mesma_pergunta" && <span className="text-xs text-zinc-500">ganchos: a mesma pergunta</span>}
          {!inicial.ativa && <span className="rounded-full bg-zinc-100 px-2 text-xs text-zinc-600">arquivado</span>}
          {!aberto && <span className="ml-auto max-w-[55%] truncate text-xs text-zinc-500">{inicial.comoExecutar}</span>}
        </button>
      )}
      {aberto && (
        <div className={`space-y-3 px-4 pb-4 ${ehNovo ? "pt-4" : "border-t border-zinc-100 pt-3"}`}>
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
            <label className="block space-y-1">
              <span className="text-zinc-600">Nome</span>
              <input value={nome} onChange={(e) => setNome(e.target.value)} className="w-full rounded-md border border-zinc-300 px-3 py-1.5" />
            </label>
            <label className="block space-y-1">
              <span className="text-zinc-600">Serve para</span>
              <Lista value={midia} onChange={setMidia} opcoes={Object.entries(MIDIAS).map(([k, v]) => ({ valor: k, nome: v }))} />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-zinc-600">Como executar</span>
            <textarea
              value={comoExecutar}
              onChange={(e) => setComoExecutar(e.target.value)}
              rows={3}
              className="w-full rounded-md border border-zinc-300 px-3 py-1.5"
            />
          </label>
          {!formatoDeImagem(midia) && (
            <label className="block space-y-1">
              <span className="text-zinc-600">Como são os ganchos</span>
              <Lista value={ganchos} onChange={setGanchos} opcoes={Object.entries(GANCHOS).map(([k, v]) => ({ valor: k, nome: v }))} />
              <span className="block text-xs text-zinc-500">
                {ganchos === "mesma_pergunta"
                  ? "Os 3 ganchos são a mesma pergunta do público dita de 3 jeitos, e o corpo começa pela resposta. A checagem não cobra mecanismos diferentes."
                  : "Cada gancho com um mecanismo diferente, para o teste dizer qual prende."}
              </span>
            </label>
          )}
          {!formatoDeImagem(midia) && (
            <label className="flex items-start gap-2 rounded-md border border-zinc-200 bg-zinc-50 p-2">
              <input type="checkbox" checked={usaEstrutura} onChange={(e) => setUsaEstrutura(e.target.checked)} className="mt-1" />
              <span>
                <span className="font-medium text-zinc-900">Usa a estrutura do conceito</span>
                <span className="block text-zinc-600">
                  Marque nos formatos que são só um jeito de gravar (Falando para câmera, UGC...): o roteiro segue as partes da estrutura que o conceito
                  escolheu. Desmarcado, o formato tem forma própria e vale o esqueleto abaixo.
                </span>
              </span>
            </label>
          )}
          <div className="space-y-2">
            <p className="text-zinc-600">
              {usaEstrutura
                ? "Esqueleto de reserva: vale só para conceitos sem estrutura (os anteriores às estruturas). O rótulo aparece no roteiro em negrito; a instrução diz ao Claude como escrever a parte."
                : "Esqueleto do vídeo neste formato: as partes depois dos 3 ganchos, em ordem. O rótulo aparece no roteiro em negrito; a instrução diz ao Claude como escrever a parte."}
            </p>
            {partes.map((x, i) => (
              <div key={i} className="grid gap-2 rounded-md border border-zinc-100 bg-zinc-50 p-2 sm:grid-cols-[11rem_1fr_auto]">
                <input
                  value={x.rotulo}
                  onChange={(e) => mudarParte(i, "rotulo", e.target.value)}
                  placeholder="RÓTULO"
                  className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 font-medium uppercase"
                />
                <textarea
                  value={x.instrucao}
                  onChange={(e) => mudarParte(i, "instrucao", e.target.value)}
                  rows={2}
                  placeholder="Como escrever esta parte"
                  className="rounded-md border border-zinc-300 bg-white px-2 py-1.5"
                />
                <span className="flex items-start gap-2 text-zinc-500">
                  {i < partes.length - 1 && (
                    <label className="flex items-center gap-1" title="O redator escreve esta parte só se o conceito pedir">
                      <input
                        type="checkbox"
                        checked={Boolean(x.opcional)}
                        onChange={(e) => setPartes((l) => l.map((y, j) => (j === i ? { ...y, opcional: e.target.checked } : y)))}
                      />
                      opcional
                    </label>
                  )}
                  <button type="button" onClick={() => moverParte(i, -1)} disabled={i === 0} className="hover:text-zinc-900 disabled:opacity-30" aria-label="Subir">
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => moverParte(i, 1)}
                    disabled={i === partes.length - 1}
                    className="hover:text-zinc-900 disabled:opacity-30"
                    aria-label="Descer"
                  >
                    ↓
                  </button>
                  <button type="button" onClick={() => setPartes((l) => l.filter((_, j) => j !== i))} className="text-red-700 hover:underline">
                    Tirar
                  </button>
                </span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setPartes((l) => [...l, { rotulo: "", instrucao: "" }])}
              className="text-sky-700 hover:underline"
            >
              Adicionar parte
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              disabled={pendente}
              onClick={() => rodar(() => salvarFormatoAnuncio(inicial.id || null, { nome, midia, comoExecutar, partes, usaEstrutura: !formatoDeImagem(midia) && usaEstrutura, ganchos }), "Salvo.")}
              className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
            >
              {pendente ? "Salvando..." : ehNovo ? "Criar formato" : "Salvar"}
            </button>
            {ehNovo ? (
              <button onClick={aoTerminar} className="text-zinc-600 hover:underline">
                Cancelar
              </button>
            ) : (
              <button
                disabled={pendente}
                onClick={() =>
                  rodar(
                    () => definirFormatoAnuncioAtivo(inicial.id, !inicial.ativa),
                    inicial.ativa ? "Arquivado: não aparece mais para novos lotes." : "Reativado.",
                  )
                }
                className="text-zinc-600 hover:underline"
              >
                {inicial.ativa ? "Arquivar" : "Reativar"}
              </button>
            )}
            {msg && <span className="text-zinc-700">{msg}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
