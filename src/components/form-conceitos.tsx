"use client";

import { formatoServeMidia } from "@/lib/formatos-iniciais";
import { Lista } from "@/components/lista";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Pago, SeloForca, SeloHipotese } from "@/components/bloco";
import type { PedidoLote as Pedido } from "@/lib/conceitos";
import type { ApoioPersona } from "@/lib/apoio-persona";
import { AvatarPersona } from "@/components/avatar-persona";
import { IconeAlerta, IconeChat } from "@/components/icones";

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
  // Personas ativas do cliente, com a contagem de evidências por fonte (D68), e o endereço para editá-las no Painel.
  personas?: {
    id: string;
    produtoId: string | null;
    nome: string;
    nomeFicticio?: string | null;
    avatarUrl?: string | null;
    evidencias?: number;
    forca: string;
    consciencia: string;
    apoio: ApoioPersona;
    hipotese: boolean;
    // D79: dores, desejos e objeções ligados; 0 = não entra no lote; nulo = a regra não se aplica.
    itens?: number | null;
  }[];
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
  // Personas marcadas para o lote (D76, 2026-12-03): começa com todas; as que não combinam com o produto em foco
  // ficam guardadas, mas não vão. Todas marcadas = nulo no pedido (todas as ativas, como antes).
  // D79: persona sem dor, desejo ou objeção ligada aparece avisada e não pode ser marcada.
  const [marcadas, setMarcadas] = useState<string[]>(() => (personas ?? []).filter((p) => p.itens !== 0).map((p) => p.id));
  const elegiveis = doFoco.filter((p) => p.itens !== 0);
  const marcadasDoFoco = elegiveis.filter((p) => marcadas.includes(p.id));
  const todasMarcadas = marcadasDoFoco.length === elegiveis.length;
  const semPersona = doFoco.length > 0 && marcadasDoFoco.length === 0 && !personaFixaId;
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
    personasIds: personaFixaId || todasMarcadas ? null : marcadasDoFoco.map((p) => p.id),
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
  }, [campanhaId, personaFixaId, produtoFocoId, desabilitado, marcadasDoFoco.map((p) => p.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps -- só a oferta, a persona fixa, o produto em foco e as personas marcadas mudam o texto do pedido de forma relevante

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
        <EscolhaPersonas
          personas={doFoco}
          marcadas={marcadas}
          fixaId={personaFixaId}
          editar={editarPersonas}
          alternar={(id) => setMarcadas((m) => alternar(m, id))}
          todas={(sim) => setMarcadas((m) => (sim ? [...new Set([...m, ...elegiveis.map((p) => p.id)])] : m.filter((id) => !doFoco.some((p) => p.id === id))))}
          fixar={(id) => {
            setMaximo(null);
            setPersonaFixaId(id);
            if (id) setMarcadas((m) => (m.includes(id) ? m : [...m, id]));
          }}
        />
      )}

      <div className="grid gap-5 sm:grid-cols-2">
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
          <span className="block text-xs leading-5 text-zinc-500">Vai direto para a escrita: vira o primeiro gancho de cada roteiro, palavra por palavra. Os conceitos variam motivo, ângulo e cena.</span>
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
          disabled={pendente || maximo === null || fmts.length === 0 || semPersona}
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
            : semPersona
            ? "Marque pelo menos uma persona."
            : "Uma chamada ao Claude, com o método, a análise e os anúncios dos concorrentes. Nenhum roteiro é escrito antes de você aprovar os conceitos."}
        </p>
      </div>
    </div>
  );
}

type PersonaDoForm = NonNullable<Parameters<typeof FormConceitos>[0]["personas"]>[number];

// Personas do lote (D76, 2026-12-03): cartões horizontais no visual do Público, com rolagem própria (umas 5 à vista).
// A caixa marca quem entra no lote; "fixar" faz todos os conceitos falarem só com ela (D71), qualquer que seja a força.
// O nome abre a gaveta da persona no Painel numa aba nova, para o formulário não perder o que já foi marcado.
function EscolhaPersonas({
  personas,
  marcadas,
  fixaId,
  editar,
  alternar,
  todas,
  fixar,
}: {
  personas: PersonaDoForm[];
  marcadas: string[];
  fixaId: string;
  editar?: string;
  alternar: (id: string) => void;
  todas: (sim: boolean) => void;
  fixar: (id: string) => void;
}) {
  const quantas = personas.filter((p) => marcadas.includes(p.id) && p.itens !== 0).length;
  const fixa = personas.find((p) => p.id === fixaId);
  const semItens = personas.filter((p) => p.itens === 0).length;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={ROTULO}>Personas do lote</span>
        <span className="text-zinc-500 tabular-nums">
          {fixa ? `fixa: ${fixa.nomeFicticio ?? fixa.nome}` : `${quantas} de ${personas.length - semItens} marcadas`}
        </span>
        <span className="ml-auto flex gap-3 text-xs">
          <button type="button" disabled={Boolean(fixa)} onClick={() => todas(true)} className="text-sky-700 hover:underline disabled:opacity-40">
            marcar todas
          </button>
          <button type="button" disabled={Boolean(fixa)} onClick={() => todas(false)} className="text-sky-700 hover:underline disabled:opacity-40">
            desmarcar todas
          </button>
        </span>
      </div>
      <ul className="max-h-[18.5rem] space-y-1.5 overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-1.5">
        {personas.map((p) => {
          const semItem = p.itens === 0;
          const marcada = marcadas.includes(p.id) && !semItem;
          const ehFixa = p.id === fixaId;
          const apagada = semItem || (fixa ? !ehFixa : !marcada);
          return (
            <li
              key={p.id}
              className={`flex items-center gap-3 rounded-xl border bg-white px-3 py-2 transition-colors ${ehFixa ? "border-sky-500" : "border-zinc-200"}`}
            >
              <input
                type="checkbox"
                checked={ehFixa || marcada}
                disabled={Boolean(fixa) || semItem}
                onChange={() => alternar(p.id)}
                aria-label={`Usar ${p.nomeFicticio ?? p.nome} no lote`}
                className="h-4 w-4 shrink-0 cursor-pointer accent-acao disabled:cursor-default"
              />
              <span className={`flex min-w-0 flex-1 items-center gap-3 ${apagada ? "opacity-50" : ""}`}>
                <AvatarPersona id={p.id} src={p.avatarUrl ?? null} tamanho={36} />
                <span className="min-w-0 flex-1">
                  {editar ? (
                    <a
                      href={`${editar}#persona:${p.id}`}
                      target="_blank"
                      rel="noreferrer"
                      title="Abrir a persona no Painel (aba nova)"
                      className="block truncate font-medium text-zinc-900 hover:underline"
                    >
                      {p.nomeFicticio ?? p.nome}
                    </a>
                  ) : (
                    <span className="block truncate font-medium text-zinc-900">{p.nomeFicticio ?? p.nome}</span>
                  )}
                  {semItem ? (
                    <span className="flex items-center gap-1 text-xs text-zinc-600">
                      <IconeAlerta className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      <span className="truncate">Sem dor, desejo ou objeção ligada: ligue no Painel para ela entrar no lote</span>
                    </span>
                  ) : (
                    <span className="block truncate text-xs text-zinc-500">{p.nomeFicticio ? p.nome : p.consciencia}</span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1.5 max-sm:hidden">
                  <SeloForca forca={p.forca} />
                  {p.hipotese && <SeloHipotese />}
                </span>
                <span
                  className="inline-flex w-10 shrink-0 items-center justify-end gap-1 text-xs text-zinc-500 tabular-nums"
                  title={`${p.evidencias ?? 0} evidências ligadas, ${p.apoio.publico} do público`}
                >
                  <IconeChat className="h-3.5 w-3.5" />
                  {p.evidencias ?? 0}
                </span>
              </span>
              <button
                type="button"
                disabled={semItem}
                onClick={() => fixar(ehFixa ? "" : p.id)}
                aria-pressed={ehFixa}
                title={ehFixa ? "Soltar: o lote volta a escolher entre as marcadas" : "Fixar: todos os conceitos falam só com ela, qualquer que seja a força"}
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                  ehFixa ? "bg-acao text-sobre-acao" : "border border-zinc-200 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                } disabled:opacity-40`}
              >
                {ehFixa ? "fixa" : "fixar"}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-xs leading-5 text-zinc-500">
        {fixa
          ? "Persona fixa: todos os conceitos falam com ela, qualquer que seja a força, e o lote não tem exploração."
          : "Só as marcadas entram no lote, com as dores, desejos e objeções ligados a cada uma. \"fixar\" faz todos os conceitos falarem com uma só."}
      </p>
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
