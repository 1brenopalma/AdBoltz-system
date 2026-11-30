"use client";

import { Lista } from "@/components/lista";
import { useState, useTransition, type ReactNode } from "react";
import {
  aceitarSugestoesDeFormato,
  aprovarConceitos,
  definirStatusConceito,
  editarConceito,
  escolherEstrutura,
  escolherFormato,
  excluirConceito,
} from "@/app/acoes-criativos";
import { Selo, type Tom } from "@/components/bloco";
import { BotaoExcluir } from "@/components/botao-excluir";
import { nomeDoMecanismo } from "@/lib/codigo-anuncio";
import { CHAVES_MECANISMO, MECANISMOS } from "@/lib/mecanismos";
import { CHAVES_FORMA_CTA, FORMAS_CTA, type FormaCta } from "@/lib/formas-cta";

export type ConceitoTela = {
  id: string;
  ordem: number;
  midia: string;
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
  editado: boolean;
  estruturaId: string | null;
  persona: string | null;
  // A dor que o conceito ataca, a força dela na análise e quantas falas do público a sustentam (nulos em conceitos antigos).
  dor: string | null;
  forcaDor: string | null;
  falasPublico: number | null;
  // Formato escolhido por você (nulo = ainda não escolheu).
  formatoAnuncioId: string | null;
  // O que o Claude sugeriu, e até duas alternativas.
  formatoSugeridoId: string | null;
  formatosAlternativos: string[];
  // Campos da D64 (nulos em conceitos anteriores).
  situacao: string | null;
  provaAMostrar: string | null;
  falaQueAbre: string | null;
  falaQueAbreEvidencia: string | null;
  falaVerificada: boolean | null;
  portaVoz: string | null;
  formaCta: string | null;
  exploracao: boolean;
  rotuloPersona: string | null;
  rotuloDor: string | null;
};

// Valor da opção "Sem estrutura" na lista (texto vazio faria a lista mostrar o título no lugar).
const SEM_ESTRUTURA = "sem-estrutura";

const STATUS: Record<string, { nome: string; tom: Tom; icone?: "feito" | "atencao" }> = {
  proposto: { nome: "a decidir", tom: "ambar", icone: "atencao" },
  aprovado: { nome: "aprovado", tom: "verde", icone: "feito" },
  descartado: { nome: "descartado", tom: "cinza" },
};
// Força da dor na análise (D38). A cor é a intensidade da dor, pedida pelo Breno: forte vermelha, média amarela, fraca cinza.
const FORCA: Record<string, { nome: string; tom: Tom }> = {
  alta: { nome: "dor forte", tom: "vermelho" },
  media: { nome: "dor média", tom: "ambar" },
  baixa: { nome: "dor fraca", tom: "cinza" },
};

const BOTAO = "rounded-full border border-zinc-200 px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100 disabled:opacity-50";
const CAMPO = "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2";

// Os conceitos de um lote, um por linha, todos fechados. Abrir um mostra o gancho, a dor, a escolha do formato
// e os botões de decisão.
export function ListaConceitos({
  loteId,
  itens,
  midias,
  niveis,
  formatosAnuncio,
  estruturas,
  personas,
}: {
  loteId: string;
  itens: ConceitoTela[];
  midias: Record<string, string>;
  // Todos os formatos de anúncio (os arquivados só aparecem se o conceito já aponta para eles).
  // partes: os rótulos do esqueleto do formato (as partes do vídeo depois dos 3 ganchos).
  // usaEstrutura: formato que é só um jeito de gravar, que segue a estrutura do conceito (D63).
  // semReferencia: o formato não tem roteiro de referência ativo (nem há gerais): o roteiro sai sem exemplo.
  formatosAnuncio: { id: string; nome: string; midia: string; ativa: boolean; partes: string[]; usaEstrutura: boolean; semReferencia: boolean }[];
  // Estruturas narrativas (as arquivadas só aparecem se o conceito já aponta para elas). equivalentes: ids dos
  // formatos de forma própria que combinam com a estrutura.
  estruturas: { id: string; nome: string; ativa: boolean; partes: string[]; equivalentes: string[] }[];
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
  // Conceitos ainda sem formato, havendo formato ativo que sirva à mídia.
  const precisaDeFormato = (d: ConceitoTela) =>
    !d.formatoAnuncioId && d.status !== "descartado" && formatosAnuncio.some((f) => f.ativa && serve(f, d.midia));
  const semFormato = itens.filter(precisaDeFormato).length;
  const comSugestao = itens.filter((d) => precisaDeFormato(d) && d.formatoSugeridoId).length;
  const aprovados = itens.filter((d) => d.status === "aprovado").length;
  const propostos = itens.filter((d) => d.status === "proposto").length;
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
          {aprovados} aprovados, {propostos} a decidir, {itens.length - aprovados - propostos} descartados
          {semFormato > 0 ? `, ${semFormato} sem formato escolhido` : ""}.
        </span>
        {comSugestao > 0 && (
          <button disabled={pendente} onClick={() => rodar(() => aceitarSugestoesDeFormato(loteId))} className={BOTAO}>
            Aceitar as {comSugestao} sugestões de formato
          </button>
        )}
        {propostos > 0 && (
          <button
            disabled={pendente}
            onClick={() => rodar(() => aprovarConceitos(loteId))}
            className="rounded-full bg-acao px-3 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
          >
            Aprovar os {propostos} a decidir
          </button>
        )}
      </div>
      {erro && <p className="rounded-xl bg-red-100 px-3 py-2 text-red-700">{erro}</p>}

      <ol className="space-y-2">{itens.map(cartao)}</ol>
    </div>
  );

  function cartao(d: ConceitoTela) {
    const estaAberta = aberta === d.id;
    const st = STATUS[d.status] ?? { nome: d.status, tom: "cinza" as Tom };
    const forca = d.forcaDor ? FORCA[d.forcaDor] : null;
    const formato = nomeFormato(d.formatoAnuncioId);
    const midia = `${midias[d.midia] ?? d.midia}${d.duracao ? ` · ${d.duracao}` : ""}`;
    return (
      <li key={d.id} className={`rounded-xl border bg-white ${estaAberta ? "border-zinc-300" : "border-zinc-200"} ${d.status === "descartado" ? "opacity-60" : ""}`}>
        {/* Linha fechada: uma linha só, com o ângulo resumido. Decidir é dentro do conceito aberto. */}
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
            {/* A força da dor aparece sempre: conceito anterior à regra da dor (D38) não tem a dor registrada. */}
            {forca ? <Selo tom={forca.tom}>{forca.nome}</Selo> : <Selo tom="cinza">dor não registrada</Selo>}
            {/* Conceito de exploração (D66): testa uma dor de força média que ainda não tinha conceito no cliente. */}
            {d.exploracao && <Selo tom="azul">exploração</Selo>}
            {/* "A decidir" é o estado padrão: já aparece na linha do lote. Só aprovado e descartado ganham selo. */}
            {d.status !== "proposto" && (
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
                  <Parte rotulo="Dor que o conceito ataca">
                    <p className="text-zinc-500">
                      Não registrada: este conceito foi criado antes de o sistema guardar a dor e a força dela. Os conceitos dos próximos lotes
                      trazem os dois.
                    </p>
                  </Parte>
                )}
                {d.dor && (
                  <Parte rotulo="Dor que o conceito ataca">
                    <p className="text-zinc-900">{d.dor}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-zinc-500">
                      {forca && <Selo tom={forca.tom}>{forca.nome}</Selo>}
                      {d.falasPublico != null &&
                        (d.falasPublico === 0 ? "nenhuma fala do público sustenta" : d.falasPublico === 1 ? "1 fala do público sustenta" : `${d.falasPublico} falas do público sustentam`)}
                    </p>
                  </Parte>
                )}

                {d.midia.startsWith("video") && d.status !== "descartado" && seletorDeEstrutura(d)}
                {d.status !== "descartado" && seletorDeFormato(d)}

                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {d.persona && <Dado rotulo="Persona">{d.persona}</Dado>}
                  <Dado rotulo="Público">
                    {d.publico} <span className="text-zinc-500">({d.consciencia})</span>
                  </Dado>
                  <Dado rotulo="Mecanismo do gancho">{nomeDoMecanismo(d.tipoGancho) ?? d.tipoGancho}</Dado>
                  <Dado rotulo="Promessa">{d.promessa}</Dado>
                  {d.situacao && (
                    <Dado rotulo="Situação que a persona vive" largo>
                      {d.situacao}
                    </Dado>
                  )}
                  {d.provaAMostrar && (
                    <Dado rotulo="O que se vê ou se prova" largo>
                      {d.provaAMostrar}
                    </Dado>
                  )}
                  {d.falaQueAbre && (
                    <Dado rotulo="Fala do público que abre" largo>
                      “{d.falaQueAbre}”{d.falaQueAbreEvidencia && <span className="ml-1 text-xs text-sky-700">{d.falaQueAbreEvidencia}</span>}
                      {d.falaVerificada === false && (
                        <span className="mt-1 block rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                          Não encontrada no trecho da evidência citada: o redator usa como inspiração, não como citação.
                        </span>
                      )}
                    </Dado>
                  )}
                  {d.portaVoz && <Dado rotulo="Quem fala">{d.portaVoz}</Dado>}
                  {d.formaCta && <Dado rotulo="Forma do CTA">{FORMAS_CTA[d.formaCta as FormaCta]?.nome ?? d.formaCta}</Dado>}
                  {d.midia.startsWith("video") && partesDoVideo(d).length > 0 && (
                    <Dado rotulo="Partes do vídeo" largo>
                      3 ganchos · {partesDoVideo(d).join(" · ")}
                    </Dado>
                  )}
                  <Dado rotulo="Por que este conceito" largo>
                    {d.porque} <span className="text-xs text-sky-700">{d.evidencias.join(" ")}</span>
                  </Dado>
                </dl>
                {d.editado && <p className="text-xs text-zinc-500">Editado por você.</p>}

                <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-4">
                  {d.status !== "aprovado" && (
                    <button
                      disabled={pendente}
                      onClick={() => rodar(() => definirStatusConceito(d.id, "aprovado"))}
                      className="rounded-full bg-acao px-4 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
                    >
                      Aprovar
                    </button>
                  )}
                  <button onClick={() => setEditando(d.id)} className={BOTAO}>
                    Editar
                  </button>
                  {d.status !== "descartado" && (
                    <button disabled={pendente} onClick={() => rodar(() => definirStatusConceito(d.id, "descartado"))} className={BOTAO}>
                      Descartar
                    </button>
                  )}
                  {d.status !== "proposto" && (
                    <button disabled={pendente} onClick={() => rodar(() => definirStatusConceito(d.id, "proposto"))} className={BOTAO}>
                      Voltar para decisão
                    </button>
                  )}
                  <span className="ml-auto">
                    <BotaoExcluir
                      rotulo="Excluir conceito"
                      confirmacao={`Excluir o conceito #${d.ordem}? Os roteiros dele também são apagados.`}
                      acao={() => excluirConceito(d.id)}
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
  // As partes do vídeo, pela mesma regra da escrita (partesDoRoteiro em src/lib/estrutura.ts, D63).
  function partesDoVideo(d: ConceitoTela): string[] {
    const formato = formatosAnuncio.find((f) => f.id === d.formatoAnuncioId);
    const estrutura = estruturas.find((e) => e.id === d.estruturaId);
    if (formato?.usaEstrutura && estrutura) return estrutura.partes;
    if (formato?.partes.length) return formato.partes;
    return estrutura?.partes ?? [];
  }

  // Estrutura narrativa: o Claude escolhe, você pode trocar (não é obrigatório). Formato de forma própria que não é
  // equivalente à estrutura ganha aviso: o roteiro segue o esqueleto do formato.
  function seletorDeEstrutura(d: ConceitoTela) {
    const estrutura = estruturas.find((e) => e.id === d.estruturaId);
    const formato = formatosAnuncio.find((f) => f.id === d.formatoAnuncioId);
    const diferente = Boolean(formato && estrutura && !formato.usaEstrutura && !estrutura.equivalentes.includes(formato.id));
    const opcoes = [
      ...estruturas.filter((e) => e.ativa || e.id === d.estruturaId).map((e) => ({ valor: e.id, nome: e.ativa ? e.nome : `${e.nome} (arquivada)` })),
      { valor: SEM_ESTRUTURA, nome: "Sem estrutura" },
    ];
    return (
      <Parte rotulo="Estrutura narrativa">
        <div className="flex flex-wrap items-center gap-2">
          <Lista
            estilo="pilula"
            disabled={pendente}
            value={d.estruturaId ?? SEM_ESTRUTURA}
            onChange={(id) => rodar(() => escolherEstrutura(d.id, id && id !== SEM_ESTRUTURA ? id : null))}
            opcoes={opcoes}
          />
          {estrutura && <span className="text-zinc-500">{estrutura.partes.join(" · ")}</span>}
        </div>
        {diferente && (
          <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
            {formato!.nome} tem forma própria; a estrutura do conceito não vale aqui. O roteiro segue as partes do formato.
          </p>
        )}
        {!estrutura && <p className="mt-2 text-xs text-zinc-500">Sem estrutura, o roteiro segue o esqueleto do formato.</p>}
      </Parte>
    );
  }

  function seletorDeFormato(d: ConceitoTela) {
    const disponiveis = formatosAnuncio.filter((f) => f.ativa && serve(f, d.midia));
    if (disponiveis.length === 0 && !d.formatoAnuncioId) return null;
    const escolhido = nomeFormato(d.formatoAnuncioId);
    const sugerido = nomeFormato(d.formatoSugeridoId);
    if (escolhido) {
      return (
        <Parte rotulo="Formato do anúncio">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-zinc-900">{escolhido}</span>
            {sugerido && <span className="text-zinc-500">{sugerido === escolhido ? "sugestão aceita" : `você trocou (a sugestão era ${sugerido})`}</span>}
            {formatosAnuncio.find((f) => f.id === d.formatoAnuncioId)?.semReferencia && (
              <span className="basis-full rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                Este formato não tem roteiro de referência; o roteiro sai sem exemplo.
              </span>
            )}
            {d.status !== "aprovado" && (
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
          <Lista
            titulo="Outro formato..."
            estilo="pilula"
            disabled={pendente}
            value=""
            onChange={(id) => {
              if (id) rodar(() => escolherFormato(d.id, id));
            }}
            opcoes={disponiveis.filter((f) => !jaMostrados.has(f.id)).map((f) => ({ valor: f.id, nome: f.nome }))}
          />
        </div>
        <p className="mt-2 text-xs text-zinc-500">Sem formato escolhido o conceito não é aprovado.</p>
      </Parte>
    );
  }

  function formularioDeEdicao(d: ConceitoTela) {
    return (
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          rodar(async () => {
            await editarConceito(d.id, form);
            setEditando(null);
          });
        }}
      >
        <Campo nome="inicioGancho" rotulo="Primeiras palavras do gancho" valor={d.inicioGancho} largo />
        <Campo nome="angulo" rotulo="Ângulo" valor={d.angulo} largo />
        {(personas.length > 0 || d.persona) && (
          <label className="block space-y-1">
            <span className="text-zinc-500">Persona</span>
            <Lista
              name="persona"
              defaultValue={d.persona ?? ""}
              opcoes={[{ valor: "", nome: "Sem persona" }, ...[...new Set([...(d.persona ? [d.persona] : []), ...personas])].map((p) => ({ valor: p, nome: p }))]}
            />
          </label>
        )}
        <Campo nome="publico" rotulo="Público" valor={d.publico} />
        <label className="block space-y-1">
          <span className="text-zinc-500">Formato do anúncio</span>
          <Lista
            name="formatoAnuncioId"
            defaultValue={d.formatoAnuncioId ?? ""}
            opcoes={[
              { valor: "", nome: "Sem formato definido" },
              ...formatosAnuncio.filter((f) => f.id === d.formatoAnuncioId || (f.ativa && serve(f, d.midia))).map((f) => ({ valor: f.id, nome: f.nome })),
            ]}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-zinc-500">Nível de consciência</span>
          <Lista name="consciencia" defaultValue={d.consciencia} opcoes={niveis.map((n) => ({ valor: n, nome: n }))} />
        </label>
        <label className="block space-y-1">
          <span className="text-zinc-500">Mecanismo do gancho</span>
          <Lista
            name="tipoGancho"
            defaultValue={d.tipoGancho}
            opcoes={[
              ...(nomeDoMecanismo(d.tipoGancho) ? [] : [{ valor: d.tipoGancho, nome: d.tipoGancho }]),
              ...CHAVES_MECANISMO.map((k) => ({ valor: k, nome: MECANISMOS[k].nome })),
            ]}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-zinc-500">Forma do CTA</span>
          <Lista
            name="formaCta"
            defaultValue={d.formaCta ?? ""}
            opcoes={[{ valor: "", nome: "Sem forma definida" }, ...CHAVES_FORMA_CTA.map((k) => ({ valor: k, nome: FORMAS_CTA[k].nome }))]}
          />
        </label>
        <Campo nome="situacao" rotulo="Situação que a persona vive" valor={d.situacao ?? ""} largo />
        <Campo nome="provaAMostrar" rotulo="O que se vê ou se prova" valor={d.provaAMostrar ?? ""} largo />
        <Campo nome="falaQueAbre" rotulo="Fala do público que abre" valor={d.falaQueAbre ?? ""} largo />
        <Campo nome="portaVoz" rotulo="Quem fala" valor={d.portaVoz ?? ""} />
        {d.duracao !== null && <Campo nome="duracao" rotulo="Duração" valor={d.duracao} />}
        <Campo nome="promessa" rotulo="Promessa" valor={d.promessa} largo />
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button disabled={pendente} className="rounded-full bg-acao px-4 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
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

// Um bloco com rótulo dentro do conceito aberto. `destaque`: pede uma escolha sua (borda azul).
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
      className={`rounded-full px-3 py-1.5 disabled:opacity-50 ${principal ? "bg-acao font-medium text-sobre-acao hover:brightness-110" : "border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100"}`}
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
