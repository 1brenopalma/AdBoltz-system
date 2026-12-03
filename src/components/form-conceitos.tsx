"use client";

import { formatoServeMidia } from "@/lib/formatos-iniciais";
import { Lista } from "@/components/lista";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Pago } from "@/components/bloco";
import type { PedidoLote as Pedido } from "@/lib/conceitos";
import type { ApoioPersona } from "@/lib/apoio-persona";
import { LinhaApoioPersona } from "@/components/apoio-persona";

const NOME_FORCA: Record<string, string> = { alta: "forte", media: "média", baixa: "fraca" };

const ROTULO = "text-sm font-medium text-zinc-900";

// Pedido do lote de conceitos: quantidade, oferta, mídias, formatos de anúncio, durações e observação.
// O custo máximo aparece ao lado do botão, antes de rodar.
export function FormConceitos({
  midias,
  formatosAnuncio,
  duracoes,
  campanhas,
  desabilitado,
  motivoDesabilitado,
  estimar,
  acao,
  personas,
  editarPersonas,
  produtos = [],
  produtoFoco = null,
}: {
  midias: Record<string, string>;
  // Formatos de anúncio ativos; midia = video | estatico | ambos.
  formatosAnuncio: { id: string; nome: string; midia: string }[];
  duracoes: readonly string[];
  campanhas: { id: string; nome: string }[];
  desabilitado: boolean;
  motivoDesabilitado?: string;
  estimar: (p: Pedido) => Promise<number | null>;
  acao: (p: Pedido) => Promise<void>;
  // Personas ativas do cliente, com a contagem de evidências por fonte (D68), e o endereço para editá-las no Estudo.
  personas?: { id: string; produtoId: string | null; nome: string; nomeFicticio?: string | null; forca: string; consciencia: string; apoio: ApoioPersona; hipotese: boolean }[];
  editarPersonas?: string;
  // Produtos ativos da ficha e o produto em foco do Painel, que vem escolhido (D76, fatia 5).
  produtos?: { id: string; nome: string }[];
  produtoFoco?: string | null;
}) {
  const [quantidade, setQuantidade] = useState(8);
  // Conceitos de exploração (D66): padrão de 2 em 10, até metade do lote. Nulo = segue o padrão da quantidade.
  const [exploracaoEscolhida, setExploracaoEscolhida] = useState<number | null>(null);
  const exploracao = Math.min(Math.floor(quantidade / 2), exploracaoEscolhida ?? Math.round(quantidade / 5));
  const [fmts, setFmts] = useState<Pedido["midias"]>(Object.keys(midias) as Pedido["midias"]);
  // Formatos de anúncio marcados; começa com todos.
  const [fas, setFas] = useState<string[]>(formatosAnuncio.map((f) => f.id));
  const [durs, setDurs] = useState<string[]>([...duracoes]);
  const [observacao, setObservacao] = useState("");
  const [campanhaId, setCampanhaId] = useState("");
  // Persona e gancho fixos (D71, item 4): opcionais; com algum deles, o lote não tem exploração.
  const [personaFixaId, setPersonaFixaId] = useState("");
  const [ganchoFixo, setGanchoFixo] = useState("");
  const fixo = Boolean(personaFixaId || ganchoFixo.trim());
  // Produto em foco (D76, fatia 5): só as personas e os motivos que combinam com ele; vazio = todos os produtos.
  const [produtoFocoId, setProdutoFocoId] = useState(produtos.some((p) => p.id === produtoFoco) ? (produtoFoco ?? "") : "");
  const doFoco = (personas ?? []).filter((p) => !produtoFocoId || !p.produtoId || p.produtoId === produtoFocoId);
  const deOutroProduto = (personas ?? []).length - doFoco.length;
  const [maximo, setMaximo] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
  const pedido = (): Pedido => ({
    quantidade,
    exploracao: fixo ? 0 : exploracao,
    personaFixaId: personaFixaId || null,
    ganchoFixo: ganchoFixo.trim() || null,
    produtoFocoId: produtoFocoId || null,
    midias: fmts,
    formatosAnuncio: fas,
    duracoes: durs,
    campanhaId: campanhaId || null,
    observacao,
  });
  const temVideo = fmts.some((f) => f.startsWith("video"));
  // Só aparecem os formatos que servem a alguma mídia marcada (carrossel é mídia própria, D76).
  const formatosVisiveis = formatosAnuncio.filter((f) => fmts.some((m) => formatoServeMidia(f.midia, m)));
  const marcadosVisiveis = formatosVisiveis.filter((f) => fas.includes(f.id)).length;
  const alternar = <T extends string>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

  // A estimativa do custo máximo não custa nada: é calculada ao abrir e ao trocar a oferta.
  useEffect(() => {
    if (desabilitado) return;
    let vivo = true;
    estimar(pedido())
      .then((v) => vivo && setMaximo(v))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [campanhaId, personaFixaId, produtoFocoId, desabilitado]); // eslint-disable-line react-hooks/exhaustive-deps -- só a oferta, a persona fixa e o produto em foco mudam o texto do pedido de forma relevante

  if (desabilitado) {
    return (
      <div className="space-y-1">
        <button disabled className="rounded-full bg-zinc-200 px-4 py-2 text-sm text-zinc-500">
          Criar conceitos
        </button>
        {motivoDesabilitado && <p className="text-sm text-amber-700">{motivoDesabilitado}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-5 text-sm">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="quantidade-conceitos" className={ROTULO}>
              Quantidade de conceitos
            </label>
            <span className="font-display text-2xl leading-none font-semibold text-zinc-900 tabular-nums">{quantidade}</span>
          </div>
          <input
            id="quantidade-conceitos"
            type="range"
            min={1}
            max={10}
            step={1}
            value={quantidade}
            onChange={(e) => setQuantidade(Number(e.target.value))}
            className="h-2 w-full cursor-pointer accent-acao"
          />
          <div className="flex justify-between text-xs text-zinc-400">
            <span>1</span>
            <span>Cada conceito aprovado vira um roteiro</span>
            <span>10</span>
          </div>
          {fixo ? (
            <p className="pt-1 text-xs leading-5 text-zinc-500">Com persona ou gancho fixos, o lote não tem conceitos de exploração: vale o seu pedido.</p>
          ) : (
          <label className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-zinc-700">Conceitos de exploração</span>
            <input
              type="number"
              min={0}
              max={Math.floor(quantidade / 2)}
              value={exploracao}
              onChange={(e) => setExploracaoEscolhida(Math.max(0, Number(e.target.value) || 0))}
              aria-label="Conceitos de exploração"
              className="w-16 rounded-lg border border-zinc-300 bg-white px-2 py-1 tabular-nums"
            />
            <span className="basis-full text-xs leading-5 text-zinc-500">
              Testam dores de força média que ainda não tiveram conceito neste cliente, para o resultado na Meta dizer se elas também vendem.
              Os outros seguem as dores fortes.
            </span>
          </label>
          )}
        </div>

        <label className="block space-y-2">
          <span className={ROTULO}>Oferta</span>
          <Lista
            value={campanhaId}
            onChange={(v) => {
              setMaximo(null);
              setCampanhaId(v);
            }}
            opcoes={[{ valor: "", nome: "Oferta padrão" }, ...campanhas.map((c) => ({ valor: c.id, nome: `Campanha: ${c.nome}` }))]}
          />
          {campanhas.length === 0 && <span className="block text-xs text-zinc-400">Para outra oferta, crie uma campanha personalizada antes.</span>}
        </label>
      </div>

      {produtos.length > 0 && (
        <label className="block space-y-2">
          <span className={ROTULO}>Produto em foco</span>
          <Lista
            value={produtoFocoId}
            onChange={(v) => {
              setMaximo(null);
              setProdutoFocoId(v);
              const p = (personas ?? []).find((x) => x.id === personaFixaId);
              if (p?.produtoId && v && p.produtoId !== v) setPersonaFixaId("");
            }}
            opcoes={[{ valor: "", nome: "Todos os produtos" }, ...produtos.map((p) => ({ valor: p.id, nome: p.nome }))]}
          />
          <span className="block text-xs leading-5 text-zinc-500">
            {produtoFocoId
              ? `Todos os conceitos vendem este produto. ${deOutroProduto ? `${deOutroProduto} persona(s) ligada(s) a outro produto ficam fora, com os motivos delas.` : "Nenhuma persona ativa é de outro produto."} Dores, desejos e objeções valem para todos.`
              : "Cada conceito escolhe o produto da ficha que atende o motivo."}
            {produtoFoco && produtoFocoId !== produtoFoco ? " Diferente do produto em foco do Painel." : ""}
          </span>
        </label>
      )}

      <fieldset className="space-y-2">
        <legend className={ROTULO}>Mídias</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(midias).map(([k, nome]) => (
            <Chip key={k} marcado={fmts.includes(k as Pedido["midias"][number])} aoClicar={() => setFmts((l) => alternar(l, k as Pedido["midias"][number]))}>
              {nome}
            </Chip>
          ))}
        </div>
      </fieldset>

      {temVideo && (
        <fieldset className="space-y-2">
          <legend className={ROTULO}>Duração dos vídeos</legend>
          <div className="flex flex-wrap gap-2">
            {duracoes.map((d) => (
              <Chip key={d} marcado={durs.includes(d)} aoClicar={() => setDurs((l) => alternar(l, d))}>
                {d}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}

      <details className="group/formatos rounded-xl border border-zinc-200">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2.5 hover:bg-zinc-100/60 [&::-webkit-details-marker]:hidden">
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform group-open/formatos:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="font-medium text-zinc-900">Formatos de anúncio</span>
          <span className="text-zinc-500">
            {marcadosVisiveis === formatosVisiveis.length || marcadosVisiveis === 0
              ? `todos os ${formatosVisiveis.length} valem`
              : `${marcadosVisiveis} de ${formatosVisiveis.length} marcados`}
          </span>
        </summary>
        <div className="space-y-3 border-t border-zinc-200 px-3 py-3">
          <p className="text-zinc-500">O Claude sugere um formato por conceito, entre os marcados. Quem escolhe é você, na revisão.</p>
          <div className="flex gap-3">
            <button type="button" onClick={() => setFas(formatosAnuncio.map((f) => f.id))} className="text-sky-700 hover:underline">
              Marcar todos
            </button>
            <button type="button" onClick={() => setFas([])} className="text-sky-700 hover:underline">
              Desmarcar todos
            </button>
          </div>
          {formatosVisiveis.length === 0 ? (
            <p className="text-amber-700">Nenhum formato cadastrado serve às mídias marcadas. Cadastre na tela Formatos.</p>
          ) : (
            <div className="grid max-h-56 gap-x-4 gap-y-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {formatosVisiveis.map((f) => (
                <label key={f.id} className="flex cursor-pointer items-center gap-2 text-zinc-700">
                  <input type="checkbox" className="accent-acao" checked={fas.includes(f.id)} onChange={() => setFas((l) => alternar(l, f.id))} />
                  {f.nome}
                </label>
              ))}
            </div>
          )}
          {marcadosVisiveis === 0 && formatosVisiveis.length > 0 && <p className="text-zinc-500">Nenhum marcado: valem todos.</p>}
        </div>
      </details>

      {doFoco.length > 0 && (
        <details className="group/personas rounded-xl border border-zinc-200">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2.5 hover:bg-zinc-100/60 [&::-webkit-details-marker]:hidden">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform group-open/personas:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="font-medium text-zinc-900">Personas ativas</span>
            <span className="text-zinc-500">
              {doFoco.length} {doFoco.length === 1 ? "persona" : "personas"}
              {doFoco.some((p) => p.apoio.nadaDoCliente) ? `, ${doFoco.filter((p) => p.apoio.nadaDoCliente).length} sem nada do cliente` : ""}
            </span>
          </summary>
          <ul className="space-y-2.5 border-t border-zinc-200 px-3 py-3">
            {editarPersonas && (
              <li>
                <a href={editarPersonas} className="text-sky-700 hover:underline">
                  Editar, renomear ou desativar no Painel
                </a>
              </li>
            )}
            {doFoco.map((p) => (
              <li key={p.nome} className="space-y-0.5">
                <p className="text-zinc-800">
                  <span className="text-zinc-500">{NOME_FORCA[p.forca] ?? p.forca} · </span>
                  {p.nomeFicticio ? `${p.nomeFicticio} · ${p.nome}` : p.nome}
                  <span className="text-zinc-500"> · {p.consciencia}</span>
                </p>
                <LinhaApoioPersona apoio={p.apoio} hipotese={p.hipotese} />
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block space-y-2">
          <span className={ROTULO}>
            Persona fixa <span className="font-normal text-zinc-400">(opcional)</span>
          </span>
          <Lista
            value={personaFixaId}
            onChange={(v) => {
              setMaximo(null);
              setPersonaFixaId(v);
            }}
            opcoes={[
              { valor: "", nome: "Nenhuma: o lote escolhe" },
              ...doFoco.map((p) => ({ valor: p.id, nome: `${p.nomeFicticio ? `${p.nomeFicticio} · ` : ""}${p.nome}${p.hipotese ? " (hipótese)" : ""}` })),
            ]}
          />
          <span className="block text-xs leading-5 text-zinc-500">Todos os conceitos falam com ela, qualquer que seja a força.</span>
        </label>
        <label className="block space-y-2">
          <span className={ROTULO}>
            Gancho fixo <span className="font-normal text-zinc-400">(opcional)</span>
          </span>
          <input
            value={ganchoFixo}
            onChange={(e) => setGanchoFixo(e.target.value)}
            maxLength={300}
            placeholder="A frase falada que abre todos os conceitos"
            className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2"
          />
          <span className="block text-xs leading-5 text-zinc-500">Vira o primeiro gancho de cada roteiro, palavra por palavra. Os conceitos variam motivo, estrutura e situação.</span>
        </label>
      </div>

      <label className="block space-y-2">
        <span className={ROTULO}>
          Observação para este lote <span className="font-normal text-zinc-400">(opcional)</span>
        </span>
        <textarea
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          rows={2}
          placeholder="Ex.: foco em quem já conhece o problema e está comparando opções"
          className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2"
        />
      </label>

      {erro && <p className="rounded-xl bg-red-100 px-3 py-2 text-red-700">{erro}</p>}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-zinc-200 pt-4">
        <button
          disabled={pendente || maximo === null || fmts.length === 0}
          onClick={() =>
            iniciar(async () => {
              try {
                setErro(null);
                await acao(pedido());
              } catch (e) {
                setErro(e instanceof Error ? e.message : String(e));
              }
            })
          }
          className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
        >
          {pendente ? "Aguarde..." : `Criar ${quantidade} ${quantidade === 1 ? "conceito" : "conceitos"}`}
        </button>
        <Pago rotulo={maximo === null ? "calculando o custo..." : `no máximo ${usd(maximo)}`} />
        <p className="min-w-0 flex-1 basis-64 text-xs leading-5 text-zinc-500">
          {fmts.length === 0
            ? "Marque pelo menos uma mídia."
            : "Uma chamada ao Claude, com o método, a análise e os anúncios dos concorrentes. Nenhum roteiro é escrito antes de você aprovar os conceitos."}
        </p>
      </div>
    </div>
  );
}

// Opção de marcar e desmarcar, em forma de etiqueta.
function Chip({ marcado, aoClicar, children }: { marcado: boolean; aoClicar: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={marcado}
      onClick={aoClicar}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 transition-colors ${
        marcado ? "border-zinc-400 bg-zinc-100 font-medium text-zinc-900" : "border-zinc-200 text-zinc-500 hover:border-zinc-300 hover:text-zinc-900"
      }`}
    >
      <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 ${marcado ? "text-acao" : "text-zinc-300"}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        {marcado ? <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" /> : <circle cx="8" cy="8" r="5" />}
      </svg>
      {children}
    </button>
  );
}
