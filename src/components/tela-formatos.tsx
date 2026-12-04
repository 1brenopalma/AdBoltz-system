"use client";

import { nomeComMidia } from "@/lib/formatos-iniciais";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CartaoFormato, type FormatoTela } from "@/components/editor-formatos";
import { CartaoReferencia, type ReferenciaTela } from "@/components/editor-referencias";
import { RefazerFicha } from "@/components/refazer-ficha";
import { Selo } from "@/components/bloco";

const MIDIAS: Record<string, string> = { video: "Vídeo", estatico: "Estático", carrossel: "Carrossel", ambos: "Vídeo e estático" };
const FILTROS = {
  todos: "Todos",
  comRoteiros: "Com roteiros",
  semRoteiros: "Sem roteiros",
  video: "Vídeo",
  estatico: "Estático",
  carrossel: "Carrossel",
  arquivados: "Arquivados",
} as const;
type Filtro = keyof typeof FILTROS;

// Tela Formatos: cada formato com os roteiros de referência dele (subir, colar, editar) e a configuração
// (como executar e esqueleto). No topo, os roteiros gerais, que servem a qualquer formato.
export function TelaFormatos({
  formatos,
  referencias,
  porRoteiro,
}: {
  formatos: FormatoTela[];
  referencias: ReferenciaTela[];
  porRoteiro: number;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busca, setBusca] = useState("");
  const [novo, setNovo] = useState(false);
  const doFormato = (id: string | null) => referencias.filter((r) => r.formatoAnuncioId === id);
  // Nome igual em mídias diferentes são formatos diferentes (D76): a lista mostra a mídia nesses casos.
  const opcoes = formatos.filter((f) => f.ativa).map((f) => ({ id: f.id, nome: nomeComMidia(f, formatos) }));
  const ativos = formatos.filter((f) => f.ativa);
  const comRoteiros = ativos.filter((f) => doFormato(f.id).some((r) => r.ativa)).length;
  const visiveis = formatos.filter((f) => {
    if (busca.trim() && !f.nome.toLowerCase().includes(busca.trim().toLowerCase())) return false;
    if (filtro === "arquivados") return !f.ativa;
    if (!f.ativa) return false;
    if (filtro === "comRoteiros") return doFormato(f.id).length > 0;
    if (filtro === "semRoteiros") return doFormato(f.id).length === 0;
    if (filtro === "video" || filtro === "estatico" || filtro === "carrossel") return f.midia === filtro || f.midia === "ambos";
    return true;
  });

  return (
    <div className="space-y-4 text-sm">
      <p className="text-zinc-500">
        {ativos.length} formatos ativos, {comRoteiros} com roteiro de referência, {referencias.filter((r) => r.ativa).length} roteiros
        no total. Cada roteiro escrito recebe até {porRoteiro} referências: primeiro as do mesmo formato, depois as gerais.
      </p>

      <Linha
        nome="Gerais (servem a qualquer formato)"
        marca="sem formato"
        quantidade={doFormato(null).length}
        descricao="Roteiros bons que não se encaixam num formato da lista. Entram em qualquer roteiro que ainda tenha vaga de referência."
      >
        <Roteiros formatoId={null} itens={doFormato(null)} opcoes={opcoes} />
      </Linha>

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
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar formato"
          className="ml-auto w-48 rounded-md border border-zinc-300 bg-white px-3 py-1"
        />
      </div>

      <div className="space-y-1">
        {visiveis.map((f) => (
          <Linha
            key={f.id}
            nome={f.nome}
            marca={MIDIAS[f.midia] ?? f.midia}
            quantidade={doFormato(f.id).length}
            exemplares={doFormato(f.id).filter((r) => r.ativa && r.exemplar).length}
            esqueleto={f.partes.map((p) => (p.opcional ? `(${p.rotulo}, opcional)` : p.rotulo))}
            arquivado={!f.ativa}
            provisorio={f.ativa && doFormato(f.id).filter((r) => r.ativa).length < 3}
            descricao={f.comoExecutar}
          >
            {f.ficha && (
              <details className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
                <summary className="cursor-pointer font-medium">Ficha de padrões do formato</summary>
                <p className="mt-2 text-xs text-zinc-500">
                  O que os roteiros de referência deste formato têm em comum. Entra em todo roteiro escrito nele. Para mudar, edite a nota
                  “_Ficha do formato” na pasta do formato no Obsidian e sincronize.
                </p>
                <pre className="mt-2 font-sans text-sm whitespace-pre-wrap text-zinc-700">{f.ficha}</pre>
              </details>
            )}
            {(f.roteirosObsidian ?? 0) >= 2 && <RefazerFicha formatoId={f.id} ultima={f.curadoria ?? null} />}
            <Roteiros formatoId={f.id} itens={doFormato(f.id)} opcoes={opcoes} />
            <div className="space-y-2 border-t border-zinc-100 pt-3">
              <p className="font-medium">Configuração do formato</p>
              <CartaoFormato inicial={f} />
            </div>
          </Linha>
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

function Linha({
  nome,
  marca,
  quantidade,
  exemplares = 0,
  esqueleto,
  arquivado,
  provisorio,
  descricao,
  children,
}: {
  nome: string;
  marca: string;
  quantidade: number;
  // Roteiros exemplares ativos (D78): os únicos que entram no pedido "corrido".
  exemplares?: number;
  esqueleto?: string[];
  arquivado?: boolean;
  // Menos de 3 roteiros de referência ativos (D74): esqueleto e ficha ainda são rascunho.
  provisorio?: boolean;
  descricao: string;
  children: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className={`rounded-lg border bg-white ${arquivado ? "border-dashed border-zinc-300 opacity-70" : "border-zinc-200"}`}>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="flex w-full flex-wrap items-center gap-2 px-4 py-2.5 text-left hover:bg-zinc-50"
      >
        <span className={`inline-block w-3 text-zinc-400 transition-transform ${aberto ? "rotate-90" : ""}`}>▸</span>
        <span className="font-medium">{nome}</span>
        <Selo tom="cinza">{marca}</Selo>
        {arquivado && <Selo tom="cinza">arquivado</Selo>}
        {provisorio && (
          <Selo tom="ambar" icone="atencao" title="Menos de 3 roteiros de referência: o esqueleto e a ficha ainda são rascunho">
            provisório
          </Selo>
        )}
        <span className={`ml-auto text-xs ${quantidade ? "font-medium text-zinc-900" : "text-zinc-400"}`}>
          {quantidade === 0 ? "sem roteiros" : quantidade === 1 ? "1 roteiro" : `${quantidade} roteiros`}
          {exemplares > 0 && <span className="font-normal text-zinc-500">{` · ${exemplares} ${exemplares === 1 ? "exemplar" : "exemplares"}`}</span>}
        </span>
      </button>
      {aberto && (
        <div className="space-y-3 border-t border-zinc-100 px-4 py-3">
          <p className="text-zinc-600">{descricao}</p>
          {esqueleto && esqueleto.length > 0 && (
            <p className="text-xs text-zinc-500">Partes do vídeo: 3 ganchos · {esqueleto.join(" · ")}</p>
          )}
          {children}
        </div>
      )}
    </div>
  );
}

// Os roteiros de um formato: subir arquivos, colar um texto e editar os que já existem.
function Roteiros({ formatoId, itens, opcoes }: { formatoId: string | null; itens: ReferenciaTela[]; opcoes: { id: string; nome: string }[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [modo, setModo] = useState<"arquivo" | "texto" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  const enviar = (dados: FormData) =>
    iniciar(async () => {
      setMsg(null);
      if (formatoId) dados.set("formatoAnuncioId", formatoId);
      if (modo === "arquivo") dados.delete("texto");
      else dados.delete("arquivo");
      const resp = await fetch("/api/referencias", { method: "POST", body: dados });
      const corpo = (await resp.json().catch(() => ({}))) as { criadas?: number; erros?: string[]; erro?: string };
      const erros = corpo.erro ? [corpo.erro] : corpo.erros ?? [];
      const criadas = corpo.criadas ?? 0;
      setMsg({
        ok: criadas > 0 && erros.length === 0,
        texto: [criadas ? `${criadas} ${criadas === 1 ? "roteiro guardado" : "roteiros guardados"}.` : "", ...erros].filter(Boolean).join(" "),
      });
      if (criadas) {
        form.current?.reset();
        setModo(null);
        router.refresh();
      }
    });

  return (
    <div className="space-y-2">
      <p className="font-medium">Roteiros de referência</p>
      {itens.length === 0 && <p className="text-zinc-500">Nenhum roteiro neste formato ainda.</p>}
      {itens.map((r) => (
        <CartaoReferencia key={r.id} inicial={r} formatos={opcoes} />
      ))}
      {modo === null ? (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setModo("arquivo")}
            className="rounded-full bg-acao px-3 py-1.5 font-medium text-sobre-acao hover:brightness-110"
          >
            Subir roteiros
          </button>
          <button
            onClick={() => setModo("texto")}
            className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Colar um roteiro
          </button>
        </div>
      ) : (
        <form ref={form} action={enviar} className="max-w-2xl space-y-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
          {modo === "arquivo" ? (
            <label className="block space-y-1">
              <span className="font-medium">Arquivos (pode marcar vários)</span>
              <input name="arquivo" type="file" multiple accept=".pdf,.docx,.txt,.md" required className="block w-full text-sm" />
              <span className="block text-xs text-zinc-500">
                PDF, DOCX, TXT ou MD. Um roteiro por arquivo, com o nome do arquivo como título. Para vários roteiros num
                arquivo só, comece cada um com uma linha “ROTEIRO:” (antes dela, se quiser, “POR QUE É BOM: ...”).
              </span>
            </label>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="font-medium">Nome (para você achar depois)</span>
                <input name="titulo" className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5" />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Roteiro (o texto que foi ao ar)</span>
                <textarea name="texto" rows={10} required className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs" />
              </label>
            </>
          )}
          <label className="block space-y-1">
            <span className="font-medium">O que {modo === "arquivo" ? "estes roteiros têm" : "este roteiro tem"} de bom (opcional, mas ajuda muito)</span>
            <input
              name="porque"
              placeholder="Ex.: prende no conflito, frases curtas, o produto só entra no fim"
              className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5"
            />
          </label>
          <div className="flex gap-2">
            <button disabled={pendente} className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
              {pendente ? "Lendo..." : "Guardar"}
            </button>
            <button type="button" disabled={pendente} onClick={() => setModo(null)} className="rounded-full border border-zinc-300 bg-white px-4 py-2 hover:bg-white">
              Cancelar
            </button>
          </div>
          <p className="text-xs text-zinc-500">Guardar não custa nada: o texto é lido aqui no computador.</p>
        </form>
      )}
      {msg && <p className={msg.ok ? "text-emerald-700" : "text-red-700"}>{msg.texto}</p>}
    </div>
  );
}
