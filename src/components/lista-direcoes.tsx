"use client";

import { useState, useTransition, type ReactNode } from "react";
import {
  aceitarSugestoesDeFormato,
  aprovarPropostas,
  definirStatusDirecao,
  editarDirecao,
  escolherFormato,
  excluirPauta,
} from "@/app/acoes-criativos";
import { Selo, type Tom } from "@/components/bloco";
import { BotaoExcluir } from "@/components/botao-excluir";

export type DirecaoTela = {
  id: string;
  ordem: number;
  formato: string;
  duracao: string | null;
  publico: string;
  consciencia: string;
  angulo: string;
  tipoGancho: string;
  inicioGancho: string;
  promessa: string;
  evidencias: string[];
  porque: string;
  status: string;
  editada: boolean;
  estruturaId: string | null;
  persona: string | null;
  // A dor que a pauta ataca, a força dela na análise e quantas falas do público a sustentam (nulos em pautas antigas).
  dor: string | null;
  forcaDor: string | null;
  falasPublico: number | null;
  // Formato escolhido por você (nulo = ainda não escolheu).
  formatoAnuncioId: string | null;
  // O que o Claude sugeriu, e até duas alternativas.
  formatoSugeridoId: string | null;
  formatosAlternativos: string[];
};

const STATUS: Record<string, { nome: string; tom: Tom; icone?: "feito" | "atencao" }> = {
  proposta: { nome: "a decidir", tom: "ambar", icone: "atencao" },
  aprovada: { nome: "aprovada", tom: "verde", icone: "feito" },
  descartada: { nome: "descartada", tom: "cinza" },
};
// Força da dor na análise (D38). A cor é a intensidade da dor, pedida pelo Breno: forte vermelha, média amarela, fraca cinza.
const FORCA: Record<string, { nome: string; tom: Tom }> = {
  alta: { nome: "dor forte", tom: "vermelho" },
  media: { nome: "dor média", tom: "ambar" },
  baixa: { nome: "dor fraca", tom: "cinza" },
};

const BOTAO = "rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100 disabled:opacity-50";
const CAMPO = "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2";

// As pautas de um lote, uma por linha, todas fechadas. Abrir uma mostra o gancho, a dor, a escolha do formato
// e os botões de decisão.
export function ListaDirecoes({
  loteId,
  itens,
  midias,
  niveis,
  formatosAnuncio,
  personas,
}: {
  loteId: string;
  itens: DirecaoTela[];
  midias: Record<string, string>;
  // Todos os formatos de anúncio (os arquivados só aparecem se a direção já aponta para eles).
  // partes: os rótulos do esqueleto do formato (as partes do vídeo depois dos 3 ganchos).
  formatosAnuncio: { id: string; nome: string; midia: string; ativa: boolean; partes: string[] }[];
  // Nomes das personas da análise do lote (vazio em análise antiga).
  personas: string[];
  niveis: readonly string[];
}) {
  const nomeFormato = (id: string | null) => formatosAnuncio.find((f) => f.id === id)?.nome ?? null;
  const serve = (f: { midia: string }, midia: string) =>
    f.midia === "ambos" || (midia.startsWith("video") ? f.midia === "video" : f.midia === "estatico");
  const [aberta, setAberta] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  // Pautas ainda sem formato, havendo formato ativo que sirva à mídia.
  const precisaDeFormato = (d: DirecaoTela) =>
    !d.formatoAnuncioId && d.status !== "descartada" && formatosAnuncio.some((f) => f.ativa && serve(f, d.formato));
  const semFormato = itens.filter(precisaDeFormato).length;
  const comSugestao = itens.filter((d) => precisaDeFormato(d) && d.formatoSugeridoId).length;
  const aprovadas = itens.filter((d) => d.status === "aprovada").length;
  const propostas = itens.filter((d) => d.status === "proposta").length;
  const rodar = (f: () => Promise<void>) =>
    iniciar(async () => {
      try {
        setErro(null);
        await f();
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    });

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-zinc-500">
          {aprovadas} aprovadas, {propostas} a decidir, {itens.length - aprovadas - propostas} descartadas
          {semFormato > 0 ? `, ${semFormato} sem formato escolhido` : ""}.
        </span>
        {comSugestao > 0 && (
          <button disabled={pendente} onClick={() => rodar(() => aceitarSugestoesDeFormato(loteId))} className={BOTAO}>
            Aceitar as {comSugestao} sugestões de formato
          </button>
        )}
        {propostas > 0 && (
          <button
            disabled={pendente}
            onClick={() => rodar(() => aprovarPropostas(loteId))}
            className="rounded-lg bg-acao px-3 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
          >
            Aprovar as {propostas} a decidir
          </button>
        )}
      </div>
      {erro && <p className="rounded-xl bg-red-100 px-3 py-2 text-red-700">{erro}</p>}

      <ol className="space-y-2">{itens.map(cartao)}</ol>
    </div>
  );

  function cartao(d: DirecaoTela) {
    const estaAberta = aberta === d.id;
    const st = STATUS[d.status] ?? { nome: d.status, tom: "cinza" as Tom };
    const forca = d.forcaDor ? FORCA[d.forcaDor] : null;
    const formato = nomeFormato(d.formatoAnuncioId);
    const midia = `${midias[d.formato] ?? d.formato}${d.duracao ? ` · ${d.duracao}` : ""}`;
    return (
      <li key={d.id} className={`rounded-xl border bg-white ${estaAberta ? "border-zinc-300" : "border-zinc-200"} ${d.status === "descartada" ? "opacity-60" : ""}`}>
        {/* Linha fechada: uma linha só, com o ângulo resumido. Decidir é dentro da pauta aberta. */}
        <button
          type="button"
          aria-expanded={estaAberta}
          onClick={() => {
            setAberta(estaAberta ? null : d.id);
            setEditando(null);
          }}
          className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-3 text-left hover:bg-zinc-100/60"
        >
          <svg viewBox="0 0 16 16" className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform motion-reduce:transition-none ${estaAberta ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="shrink-0 font-mono text-xs text-zinc-400">#{d.ordem}</span>
          <span className="min-w-0 flex-1 truncate font-medium text-zinc-900">{d.angulo}</span>
          <span className="flex shrink-0 items-center gap-2">
            {/* A força da dor aparece sempre: pauta anterior à regra da dor (D38) não tem a dor registrada. */}
            {forca ? <Selo tom={forca.tom}>{forca.nome}</Selo> : <Selo tom="cinza">dor não registrada</Selo>}
            {/* "A decidir" é o estado padrão: já aparece na linha do lote. Só aprovada e descartada ganham selo. */}
            {d.status !== "proposta" && (
              <Selo tom={st.tom} icone={st.icone}>
                {st.nome}
              </Selo>
            )}
          </span>
        </button>

        {estaAberta && (
          <div className="space-y-4 border-t border-zinc-200 px-4 py-4">
            {editando === d.id ? (
              formularioDeEdicao(d)
            ) : (
              <>
                <p className="text-zinc-500">{[formato, midia].filter(Boolean).join(" · ")}</p>
                <p className="text-base leading-7 font-medium text-zinc-900">{d.angulo}</p>
                <blockquote className="border-l-2 border-acao pl-3 leading-7 text-zinc-900">“{d.inicioGancho}...”</blockquote>

                {!d.dor && (
                  <Parte rotulo="Dor que a pauta ataca">
                    <p className="text-zinc-500">
                      Não registrada: esta pauta foi criada antes de o sistema guardar a dor e a força dela. As pautas dos próximos lotes
                      trazem os dois.
                    </p>
                  </Parte>
                )}
                {d.dor && (
                  <Parte rotulo="Dor que a pauta ataca">
                    <p className="text-zinc-900">{d.dor}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-zinc-500">
                      {forca && <Selo tom={forca.tom}>{forca.nome}</Selo>}
                      {d.falasPublico != null &&
                        (d.falasPublico === 0 ? "nenhuma fala do público sustenta" : d.falasPublico === 1 ? "1 fala do público sustenta" : `${d.falasPublico} falas do público sustentam`)}
                    </p>
                  </Parte>
                )}

                {d.status !== "descartada" && seletorDeFormato(d)}

                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {d.persona && <Dado rotulo="Persona">{d.persona}</Dado>}
                  <Dado rotulo="Público">
                    {d.publico} <span className="text-zinc-500">({d.consciencia})</span>
                  </Dado>
                  <Dado rotulo="Tipo de gancho">{d.tipoGancho}</Dado>
                  <Dado rotulo="Promessa">{d.promessa}</Dado>
                  {d.formato.startsWith("video") && (formatosAnuncio.find((f) => f.id === d.formatoAnuncioId)?.partes.length ?? 0) > 0 && (
                    <Dado rotulo="Partes do vídeo" largo>
                      3 ganchos · {formatosAnuncio.find((f) => f.id === d.formatoAnuncioId)!.partes.join(" · ")}
                    </Dado>
                  )}
                  <Dado rotulo="Por que esta pauta" largo>
                    {d.porque} <span className="text-xs text-sky-700">{d.evidencias.join(" ")}</span>
                  </Dado>
                </dl>
                {d.editada && <p className="text-xs text-zinc-500">Editada por você.</p>}

                <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-4">
                  {d.status !== "aprovada" && (
                    <button
                      disabled={pendente}
                      onClick={() => rodar(() => definirStatusDirecao(d.id, "aprovada"))}
                      className="rounded-lg bg-acao px-4 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
                    >
                      Aprovar
                    </button>
                  )}
                  <button onClick={() => setEditando(d.id)} className={BOTAO}>
                    Editar
                  </button>
                  {d.status !== "descartada" && (
                    <button disabled={pendente} onClick={() => rodar(() => definirStatusDirecao(d.id, "descartada"))} className={BOTAO}>
                      Descartar
                    </button>
                  )}
                  {d.status !== "proposta" && (
                    <button disabled={pendente} onClick={() => rodar(() => definirStatusDirecao(d.id, "proposta"))} className={BOTAO}>
                      Voltar para decisão
                    </button>
                  )}
                  <span className="ml-auto">
                    <BotaoExcluir
                      rotulo="Excluir pauta"
                      confirmacao={`Excluir a pauta #${d.ordem}? Os roteiros dela também são apagados.`}
                      acao={() => excluirPauta(d.id)}
                    />
                  </span>
                </div>
              </>
            )}
          </div>
        )}
      </li>
    );
  }

  // Escolha do formato: a sugestão do Claude, as alternativas e o resto da lista. Quem decide é você (D30).
  function seletorDeFormato(d: DirecaoTela) {
    const disponiveis = formatosAnuncio.filter((f) => f.ativa && serve(f, d.formato));
    if (disponiveis.length === 0 && !d.formatoAnuncioId) return null;
    const escolhido = nomeFormato(d.formatoAnuncioId);
    const sugerido = nomeFormato(d.formatoSugeridoId);
    if (escolhido) {
      return (
        <Parte rotulo="Formato do anúncio">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-zinc-900">{escolhido}</span>
            {sugerido && <span className="text-zinc-500">{sugerido === escolhido ? "sugestão aceita" : `você trocou (a sugestão era ${sugerido})`}</span>}
            {d.status !== "aprovada" && (
              <button type="button" disabled={pendente} onClick={() => rodar(() => escolherFormato(d.id, null))} className="ml-auto text-sky-700 hover:underline">
                Trocar formato
              </button>
            )}
          </p>
        </Parte>
      );
    }
    const alternativas = d.formatosAlternativos.filter((id) => id !== d.formatoSugeridoId && nomeFormato(id));
    const jaMostrados = new Set([d.formatoSugeridoId, ...alternativas]);
    return (
      <Parte rotulo="Escolha o formato do anúncio" destaque>
        <div className="flex flex-wrap items-center gap-2">
          {sugerido && d.formatoSugeridoId && (
            <BotaoFormato nome={sugerido} marca="sugerido" principal desabilitado={pendente} aoClicar={() => rodar(() => escolherFormato(d.id, d.formatoSugeridoId))} />
          )}
          {alternativas.map((id) => (
            <BotaoFormato key={id} nome={nomeFormato(id) ?? ""} marca="alternativa" desabilitado={pendente} aoClicar={() => rodar(() => escolherFormato(d.id, id))} />
          ))}
          <select
            value=""
            disabled={pendente}
            onChange={(e) => {
              const id = e.target.value;
              if (id) rodar(() => escolherFormato(d.id, id));
            }}
            className="rounded-lg border border-zinc-300 bg-zinc-50 px-2 py-1.5 text-zinc-700"
          >
            <option value="">Outro formato...</option>
            {disponiveis
              .filter((f) => !jaMostrados.has(f.id))
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
          </select>
        </div>
        <p className="mt-2 text-xs text-zinc-500">Sem formato escolhido a pauta não é aprovada.</p>
      </Parte>
    );
  }

  function formularioDeEdicao(d: DirecaoTela) {
    return (
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          rodar(async () => {
            await editarDirecao(d.id, form);
            setEditando(null);
          });
        }}
      >
        <Campo nome="inicioGancho" rotulo="Primeiras palavras do gancho" valor={d.inicioGancho} largo />
        <Campo nome="angulo" rotulo="Ângulo" valor={d.angulo} largo />
        {(personas.length > 0 || d.persona) && (
          <label className="block space-y-1">
            <span className="text-zinc-500">Persona</span>
            <select name="persona" defaultValue={d.persona ?? ""} className={CAMPO}>
              <option value="">Sem persona</option>
              {[...new Set([...(d.persona ? [d.persona] : []), ...personas])].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        )}
        <Campo nome="publico" rotulo="Público" valor={d.publico} />
        <label className="block space-y-1">
          <span className="text-zinc-500">Formato do anúncio</span>
          <select name="formatoAnuncioId" defaultValue={d.formatoAnuncioId ?? ""} className={CAMPO}>
            <option value="">Sem formato definido</option>
            {formatosAnuncio
              .filter((f) => f.id === d.formatoAnuncioId || (f.ativa && serve(f, d.formato)))
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-zinc-500">Nível de consciência</span>
          <select name="consciencia" defaultValue={d.consciencia} className={CAMPO}>
            {niveis.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <Campo nome="tipoGancho" rotulo="Tipo de gancho" valor={d.tipoGancho} />
        {d.duracao !== null && <Campo nome="duracao" rotulo="Duração" valor={d.duracao} />}
        <Campo nome="promessa" rotulo="Promessa" valor={d.promessa} largo />
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button disabled={pendente} className="rounded-lg bg-acao px-4 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
            {pendente ? "Salvando..." : "Salvar edição"}
          </button>
          <button type="button" onClick={() => setEditando(null)} className={BOTAO}>
            Cancelar
          </button>
        </div>
      </form>
    );
  }
}

// Um bloco com rótulo dentro da pauta aberta. `destaque`: pede uma escolha sua (borda azul).
function Parte({ rotulo, destaque, children }: { rotulo: string; destaque?: boolean; children: ReactNode }) {
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${destaque ? "border-sky-300 bg-sky-50" : "border-zinc-200 bg-zinc-50"}`}>
      <p className={`mb-1 text-xs font-medium ${destaque ? "text-sky-700" : "text-zinc-500"}`}>{rotulo}</p>
      {children}
    </div>
  );
}

function Dado({ rotulo, largo, children }: { rotulo: string; largo?: boolean; children: ReactNode }) {
  return (
    <div className={largo ? "sm:col-span-2" : ""}>
      <dt className="text-xs text-zinc-500">{rotulo}</dt>
      <dd className="mt-0.5 leading-6 text-zinc-900">{children}</dd>
    </div>
  );
}

function BotaoFormato({
  nome,
  marca,
  principal,
  desabilitado,
  aoClicar,
}: {
  nome: string;
  marca?: string;
  principal?: boolean;
  desabilitado: boolean;
  aoClicar: () => void;
}) {
  return (
    <button
      type="button"
      disabled={desabilitado}
      onClick={aoClicar}
      className={`rounded-lg px-3 py-1.5 disabled:opacity-50 ${principal ? "bg-acao font-medium text-sobre-acao hover:brightness-110" : "border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100"}`}
    >
      {nome}
      {marca && <span className="ml-1.5 text-xs font-normal opacity-70">{marca}</span>}
    </button>
  );
}

function Campo({ nome, rotulo, valor, largo }: { nome: string; rotulo: string; valor: string; largo?: boolean }) {
  return (
    <label className={`block space-y-1 ${largo ? "sm:col-span-2" : ""}`}>
      <span className="text-zinc-500">{rotulo}</span>
      <input name={nome} defaultValue={valor} className={CAMPO} />
    </label>
  );
}
