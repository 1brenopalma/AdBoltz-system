"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { AvatarPersona } from "@/components/avatar-persona";
import { LinhaApoioPersona } from "@/components/apoio-persona";
import { Pago, Selo } from "@/components/bloco";
import { Lista } from "@/components/lista";
import { SINAIS_COMPRA, TIPOS_MOTIVACAO, type ApoioPersona } from "@/lib/apoio-persona";

// Painel do cliente (D76): personas em cartões, dores, desejos e objeções em três colunas e as reclamações nos alertas.
// Clicar num cartão abre a gaveta lateral para editar, com as evidências que sustentam o item.

export type EvidenciaLigada = { codigo: string | null; url: string; titulo: string | null; trecho: string; fonte: string };
export type PersonaPainel = {
  id: string;
  nome: string;
  quem: string;
  quer: string;
  trava: string;
  forca: string;
  consciencia: string;
  ativa: boolean;
  editada: boolean;
  original: { nome: string; quem: string; quer: string; trava: string; forca: string; consciencia: string; motivacao?: string; gatilho?: string } | null;
  motivacao: string | null;
  tipoMotivacao: string | null;
  gatilho: string | null;
  sinalCompra: string | null;
  apoio: ApoioPersona;
  hipotese: boolean;
  evidencias: EvidenciaLigada[];
  // Falas de compra, uso ou intenção explícita (D68, P4).
  evidenciasCompra: EvidenciaLigada[];
  conceitos: number;
  proposta?: boolean;
};
export type ItemPainel = {
  id: string;
  tipo: "dor" | "desejo" | "objecao" | "reclamacao";
  titulo: string;
  explicacao: string;
  forca: string;
  comoResponder: string | null;
  editado: boolean;
  original: { titulo?: string; explicacao?: string; forca?: string; comoResponder?: string } | null;
  conceitos: number;
  evidencias: EvidenciaLigada[];
};
type Arquivado = { id: string; nome: string; forca: string; quando: string };

type Acoes = {
  salvarPersona: (id: string, form: FormData) => Promise<void>;
  criarPersona: (form: FormData) => Promise<void>;
  ativarPersona: (id: string, ativa: boolean) => Promise<void>;
  arquivarPersona: (id: string) => Promise<void>;
  reativarPersona: (id: string) => Promise<void>;
  excluirPersona: (id: string) => Promise<void>;
  substituirPersonas: () => Promise<void>;
  refazerPersonas: () => Promise<void>;
  salvarItem: (id: string, form: FormData) => Promise<void>;
  criarItem: (tipo: ItemPainel["tipo"], form: FormData) => Promise<void>;
  arquivarItem: (id: string) => Promise<void>;
  reativarItem: (id: string) => Promise<void>;
  excluirItem: (id: string) => Promise<void>;
  substituirItens: () => Promise<void>;
};

const FORCA: Record<string, { nome: string; tom: "verde" | "cinza" }> = {
  alta: { nome: "força alta", tom: "verde" },
  media: { nome: "força média", tom: "cinza" },
  baixa: { nome: "força baixa", tom: "cinza" },
};
const NOME_TIPO: Record<ItemPainel["tipo"], { um: string; novo: string; artigo: "a" | "o" }> = {
  dor: { um: "dor", novo: "Nova dor", artigo: "a" },
  desejo: { um: "desejo", novo: "Novo desejo", artigo: "o" },
  objecao: { um: "objeção", novo: "Nova objeção", artigo: "a" },
  reclamacao: { um: "reclamação", novo: "Nova reclamação", artigo: "a" },
};
const COLUNAS: { tipo: ItemPainel["tipo"]; titulo: string; apoio: string }[] = [
  { tipo: "dor", titulo: "Dores", apoio: "O que incomoda e trava a compra" },
  { tipo: "desejo", titulo: "Desejos", apoio: "O que a pessoa quer viver ou ter" },
  { tipo: "objecao", titulo: "Objeções", apoio: "O que faz desistir na hora de fechar" },
];
const FILTROS = [
  { chave: "todas", nome: "Todas" },
  { chave: "alta", nome: "Força alta" },
  { chave: "hipotese", nome: "Hipóteses" },
  { chave: "proposta", nome: "Propostas" },
] as const;
type Filtro = (typeof FILTROS)[number]["chave"];

type Aberto =
  | { tipo: "persona"; id: string }
  | { tipo: "item"; id: string }
  | { tipo: "nova-persona" }
  | { tipo: "novo-item"; de: ItemPainel["tipo"] }
  | null;

const NOME_FONTE: Record<string, string> = {
  publico: "fala do público",
  material: "material do cliente",
  site_cliente: "site do cliente",
  concorrente: "concorrente",
  anuncio_meta: "anúncio",
  noticia: "notícia",
  mercado: "mercado",
};

function usos(n: number, feminino: boolean) {
  return n === 0 ? (feminino ? "nunca usada" : "nunca usado") : `${n} ${n === 1 ? "conceito" : "conceitos"}`;
}

export function PainelCliente({
  personas,
  personasArquivadas,
  pendenciaPersonas,
  itens,
  itensArquivados,
  pendenciaItens,
  niveis,
  refazer,
  resumo,
  blocos,
  alertas,
  acoes,
}: {
  personas: PersonaPainel[];
  personasArquivadas: Arquivado[];
  pendenciaPersonas: { novas: number; editadas: number; criadoEm: string } | null;
  itens: ItemPainel[];
  itensArquivados: (Arquivado & { tipo: ItemPainel["tipo"] })[];
  pendenciaItens: { editados: number; criadoEm: string } | null;
  niveis: readonly string[];
  refazer: { maximo: number; evidencias: number; desabilitado?: string } | null;
  // Blocos montados no servidor: o resumo da pesquisa (antes dos alertas) e os outros do rodapé (depois).
  resumo: ReactNode;
  blocos: ReactNode;
  // Avisos que entram no cartão de alertas além das reclamações (cliente sem material próprio, por exemplo).
  alertas: ReactNode;
  acoes: Acoes;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [aberto, setAberto] = useState<Aberto>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const rodar = (f: () => Promise<void>, fechar = false) =>
    iniciar(async () => {
      try {
        setErro(null);
        await f();
        if (fechar) setAberto(null);
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    });

  const contagem: Record<Filtro, number> = {
    todas: personas.length,
    alta: personas.filter((p) => p.forca === "alta").length,
    hipotese: personas.filter((p) => p.hipotese).length,
    proposta: personas.filter((p) => p.proposta).length,
  };
  const visiveis = personas.filter((p) =>
    filtro === "alta" ? p.forca === "alta" : filtro === "hipotese" ? p.hipotese : filtro === "proposta" ? p.proposta : true,
  );
  const reclamacoes = itens.filter((i) => i.tipo === "reclamacao");
  const persona = aberto?.tipo === "persona" ? personas.find((p) => p.id === aberto.id) : undefined;
  const item = aberto?.tipo === "item" ? itens.find((i) => i.id === aberto.id) : undefined;

  return (
    <div className="space-y-8">
      {erro && !aberto && <p className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-700">{erro}</p>}

      <section className="space-y-4" aria-labelledby="titulo-publico">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="titulo-publico" className="font-display text-2xl font-semibold text-zinc-900">
            Público{" "}
            <span className="text-base font-normal text-zinc-500">
              {personas.filter((p) => p.ativa).length} ativas{contagem.proposta ? ` · ${contagem.proposta} propostas` : ""}
            </span>
          </h2>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar personas">
            {FILTROS.map((f) => (
              <button
                key={f.chave}
                type="button"
                aria-pressed={filtro === f.chave}
                onClick={() => setFiltro(f.chave)}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
                  filtro === f.chave ? "bg-zinc-900 font-medium text-white" : "border border-zinc-200 text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {f.nome} <span className={filtro === f.chave ? "text-zinc-300" : "text-zinc-400"}>{contagem[f.chave]}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAberto({ tipo: "nova-persona" })}
              className="rounded-full border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
            >
              + Nova persona
            </button>
          </div>
        </div>

        {pendenciaPersonas && (
          <Pendencia
            texto={`A análise de ${pendenciaPersonas.criadoEm} trouxe ${pendenciaPersonas.novas} personas novas.${pendenciaPersonas.editadas > 0 ? ` Você editou ${pendenciaPersonas.editadas} das atuais, por isso elas não foram trocadas.` : ""} Ao substituir, as atuais vão para as arquivadas e podem ser reativadas.`}
            botao="Substituir pelas novas"
            pendente={pendente}
            acao={() => rodar(acoes.substituirPersonas)}
          />
        )}

        {visiveis.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-500">
            {personas.length === 0 ? "Nenhuma persona ainda. Elas saem da análise, que roda no fim da coleta." : "Nenhuma persona neste filtro."}
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visiveis.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setAberto({ tipo: "persona", id: p.id })}
                  className={`flex h-full min-h-48 w-full flex-col gap-3 rounded-2xl border bg-white p-4 text-left transition-colors hover:border-sky-300 ${
                    aberto?.tipo === "persona" && aberto.id === p.id ? "border-sky-500 ring-1 ring-sky-500" : p.proposta ? "border-dashed border-violet-300" : "border-zinc-200"
                  } ${p.ativa ? "" : "opacity-60"}`}
                >
                  <span className="flex items-center gap-3">
                    <AvatarPersona id={p.id} />
                    <span className="flex flex-wrap gap-1.5">
                      <Selo tom={FORCA[p.forca]?.tom ?? "cinza"}>{FORCA[p.forca]?.nome ?? p.forca}</Selo>
                      {p.hipotese && <Selo tom="ambar">hipótese</Selo>}
                      {p.proposta && <span className="rounded-full bg-violet-100 px-2 py-1 text-xs leading-none font-medium text-violet-700">proposta</span>}
                      {!p.ativa && <Selo tom="cinza">desativada</Selo>}
                    </span>
                  </span>
                  <span className="font-semibold leading-snug text-zinc-900">{p.nome}</span>
                  <span className="line-clamp-3 text-sm text-zinc-600">{p.motivacao || p.quem}</span>
                  <span className="mt-auto text-xs text-zinc-500">
                    {p.evidencias.length} {p.evidencias.length === 1 ? "evidência" : "evidências"} · {usos(p.conceitos, true)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-start gap-3">
          {refazer && <RefazerPersonas refazer={refazer} editadas={personas.filter((p) => p.editada).length} pendente={pendente} acao={() => rodar(acoes.refazerPersonas)} />}
          {personasArquivadas.length > 0 && (
            <Arquivados titulo="Personas arquivadas" lista={personasArquivadas} pendente={pendente} reativar={(id) => rodar(() => acoes.reativarPersona(id))} />
          )}
        </div>
      </section>

      <section className="space-y-4" aria-label="Dores, desejos e objeções">
        {pendenciaItens && (
          <Pendencia
            texto={`A análise de ${pendenciaItens.criadoEm} trouxe dores, desejos, objeções e reclamações novas. Você editou ou criou ${pendenciaItens.editados} dos atuais, por isso eles não foram trocados. Ao substituir, os atuais vão para os arquivados e podem ser reativados.`}
            botao="Substituir pelos novos"
            pendente={pendente}
            acao={() => rodar(acoes.substituirItens)}
          />
        )}
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUNAS.map((c) => {
            const daColuna = itens.filter((i) => i.tipo === c.tipo);
            return (
              <div key={c.tipo} className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-zinc-900">
                      {c.titulo} <span className="text-sm font-normal text-zinc-500">{daColuna.length}</span>
                    </h3>
                    <p className="text-xs text-zinc-500">{c.apoio}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAberto({ tipo: "novo-item", de: c.tipo })}
                    aria-label={NOME_TIPO[c.tipo].novo}
                    title={NOME_TIPO[c.tipo].novo}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-zinc-200 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                  >
                    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                      <path d="M8 3v10M3 8h10" />
                    </svg>
                  </button>
                </div>
                {daColuna.length === 0 && <p className="text-sm text-zinc-500">Nenhum ainda.</p>}
                {daColuna.map((i) => (
                  <CartaoItem key={i.id} i={i} ativo={aberto?.tipo === "item" && aberto.id === i.id} abrir={() => setAberto({ tipo: "item", id: i.id })} />
                ))}
              </div>
            );
          })}
        </div>
        {itensArquivados.filter((a) => a.tipo !== "reclamacao").length > 0 && (
          <Arquivados
            titulo="Dores, desejos e objeções arquivados"
            lista={itensArquivados.filter((a) => a.tipo !== "reclamacao").map((a) => ({ ...a, nome: `${NOME_TIPO[a.tipo].um}: ${a.nome}` }))}
            pendente={pendente}
            reativar={(id) => rodar(() => acoes.reativarItem(id))}
          />
        )}
      </section>

      <section className="grid items-start gap-4 lg:grid-cols-3" aria-label="Resumo da pesquisa e alertas">
        {resumo}
        <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 lg:col-span-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-semibold text-zinc-900">Alertas</h3>
              <p className="text-xs text-zinc-500">
                Reclamações públicas contra o cliente: não viram dor do anúncio. Quem pesquisa a marca vê; trate como objeção a responder ou risco
                para conversar com o cliente.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAberto({ tipo: "novo-item", de: "reclamacao" })}
              aria-label="Nova reclamação"
              title="Nova reclamação"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-zinc-200 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            >
              <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <path d="M8 3v10M3 8h10" />
              </svg>
            </button>
          </div>
          {alertas}
          {reclamacoes.length === 0 ? (
            <p className="text-sm text-zinc-500">Nenhuma reclamação contra o cliente nas evidências.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {reclamacoes.map((i) => (
                <CartaoItem key={i.id} i={i} ativo={aberto?.tipo === "item" && aberto.id === i.id} abrir={() => setAberto({ tipo: "item", id: i.id })} />
              ))}
            </div>
          )}
          {itensArquivados.some((a) => a.tipo === "reclamacao") && (
            <Arquivados
              titulo="Reclamações arquivadas"
              lista={itensArquivados.filter((a) => a.tipo === "reclamacao")}
              pendente={pendente}
              reativar={(id) => rodar(() => acoes.reativarItem(id))}
            />
          )}
        </div>
      </section>

      {blocos}

      {aberto && (
        <Gaveta
          titulo={
            persona
              ? "Persona"
              : item
                ? NOME_TIPO[item.tipo].um[0].toUpperCase() + NOME_TIPO[item.tipo].um.slice(1)
                : aberto.tipo === "nova-persona"
                  ? "Nova persona"
                  : aberto.tipo === "novo-item"
                    ? NOME_TIPO[aberto.de].novo
                    : ""
          }
          fechar={() => {
            setAberto(null);
            setErro(null);
          }}
        >
          {erro && <p className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-700">{erro}</p>}
          {persona && (
            <EditarPersona
              key={persona.id}
              p={persona}
              niveis={niveis}
              pendente={pendente}
              salvar={(form) => rodar(() => acoes.salvarPersona(persona.id, form))}
              ativar={() => rodar(() => acoes.ativarPersona(persona.id, !persona.ativa))}
              arquivar={() => rodar(() => acoes.arquivarPersona(persona.id), true)}
              excluir={() => rodar(() => acoes.excluirPersona(persona.id), true)}
            />
          )}
          {item && (
            <EditarItem
              key={item.id}
              i={item}
              pendente={pendente}
              salvar={(form) => rodar(() => acoes.salvarItem(item.id, form))}
              arquivar={() => rodar(() => acoes.arquivarItem(item.id), true)}
              excluir={() => rodar(() => acoes.excluirItem(item.id), true)}
            />
          )}
          {aberto.tipo === "nova-persona" && <NovaPersona niveis={niveis} pendente={pendente} criar={(form) => rodar(() => acoes.criarPersona(form), true)} />}
          {aberto.tipo === "novo-item" && (
            <FormItem key={aberto.de} tipo={aberto.de} pendente={pendente} rotulo="Criar" enviar={(form) => rodar(() => acoes.criarItem(aberto.de, form), true)} />
          )}
          {(aberto.tipo === "persona" && !persona) || (aberto.tipo === "item" && !item) ? <p className="text-sm text-zinc-500">Este item não existe mais.</p> : null}
        </Gaveta>
      )}
    </div>
  );
}

function CartaoItem({ i, ativo, abrir }: { i: ItemPainel; ativo: boolean; abrir: () => void }) {
  return (
    <button
      type="button"
      onClick={abrir}
      className={`flex w-full flex-col gap-2 rounded-xl border bg-zinc-50 p-3 text-left transition-colors hover:border-sky-300 ${ativo ? "border-sky-500 ring-1 ring-sky-500" : "border-zinc-200"}`}
    >
      <span className="text-sm leading-snug font-medium text-zinc-900">{i.titulo}</span>
      <span className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        <Selo tom={FORCA[i.forca]?.tom ?? "cinza"}>{(FORCA[i.forca]?.nome ?? i.forca).replace("força ", "")}</Selo>
        <span>
          {i.evidencias.length} {i.evidencias.length === 1 ? "evidência" : "evidências"}
        </span>
        {i.tipo !== "reclamacao" && <span>· {usos(i.conceitos, NOME_TIPO[i.tipo].artigo === "a")}</span>}
        {i.editado && <span>· editado</span>}
      </span>
    </button>
  );
}

// Gaveta lateral sobre a tela: Esc e o fundo fecham.
function Gaveta({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
    };
    document.addEventListener("keydown", aoTeclar);
    caixa.current?.focus();
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [fechar]);
  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-[rgb(8_8_10/0.45)] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) fechar();
      }}
    >
      <div
        ref={caixa}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        tabIndex={-1}
        className="flex h-full w-full max-w-md flex-col border-l border-zinc-200 bg-white shadow-2xl outline-none"
      >
        <header className="flex items-center gap-3 border-b border-zinc-200 px-5 py-4">
          <h2 className="min-w-0 flex-1 truncate text-sm text-zinc-500">{titulo}</h2>
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            title="Fechar (Esc)"
            className="rounded-full border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>
  );
}

const CLASSE_CAMPO = "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900";

function Campo({ rotulo, name, valor = "", linhas, obrigatorio }: { rotulo: string; name: string; valor?: string; linhas?: number; obrigatorio?: boolean }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-zinc-500">{rotulo}</span>
      {linhas ? (
        <textarea name={name} defaultValue={valor} rows={linhas} className={CLASSE_CAMPO} />
      ) : (
        <input name={name} defaultValue={valor} required={obrigatorio} className={CLASSE_CAMPO} />
      )}
    </label>
  );
}

function EscolhaForca({ valor }: { valor: string }) {
  const [atual, setAtual] = useState(valor);
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs text-zinc-500">Força</legend>
      <input type="hidden" name="forca" value={atual} />
      <div className="flex gap-2">
        {(["alta", "media", "baixa"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={atual === f}
            onClick={() => setAtual(f)}
            className={`rounded-full px-3.5 py-1.5 text-sm ${atual === f ? "bg-zinc-900 font-medium text-white" : "border border-zinc-200 text-zinc-600 hover:bg-zinc-100"}`}
          >
            {f === "alta" ? "Alta" : f === "media" ? "Média" : "Baixa"}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Botoes({
  pendente,
  rotulo = "Salvar",
  arquivar,
  excluir,
  usado,
  extra,
}: {
  pendente: boolean;
  rotulo?: string;
  arquivar?: () => void;
  excluir?: () => void;
  // Em quantos conceitos o item foi usado: apagar avisa antes e oferece arquivar.
  usado?: { n: number; nome: string };
  extra?: ReactNode;
}) {
  const [confirmando, setConfirmando] = useState(false);
  return (
    <div className="space-y-3 border-t border-zinc-200 pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={pendente} className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
          {pendente ? "Salvando..." : rotulo}
        </button>
        {extra}
        {arquivar && (
          <button type="button" disabled={pendente} onClick={arquivar} className="rounded-full border border-zinc-200 px-4 py-2 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50">
            Arquivar
          </button>
        )}
        {excluir && !confirmando && (
          <button type="button" disabled={pendente} onClick={() => setConfirmando(true)} className="rounded-full border border-red-200 px-4 py-2 text-sm text-red-700 hover:bg-red-100 disabled:opacity-50">
            Apagar
          </button>
        )}
      </div>
      {excluir && confirmando && (
        <div className="space-y-2 rounded-xl bg-red-100 px-3 py-2.5 text-sm text-red-800">
          {usado && usado.n > 0 ? (
            <p>
              {usado.nome} foi usad{usado.nome.startsWith("Esta") ? "a" : "o"} em {usado.n} {usado.n === 1 ? "conceito" : "conceitos"}. Apagar não muda esses conceitos, mas some
              daqui e da contagem, sem desfazer. Arquivar tira da lista e dos motivos e pode ser desfeito.
            </p>
          ) : (
            <p>Apagar não tem desfazer. Arquivar tira da lista e pode ser desfeito.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {arquivar && (
              <button type="button" disabled={pendente} onClick={arquivar} className="rounded-full bg-acao px-3 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
                Arquivar em vez de apagar
              </button>
            )}
            <button type="button" disabled={pendente} onClick={excluir} className="rounded-full border border-red-300 px-3 py-1.5 text-sm text-red-800 hover:bg-red-200 disabled:opacity-50">
              Apagar mesmo assim
            </button>
            <button type="button" onClick={() => setConfirmando(false)} className="rounded-full px-3 py-1.5 text-sm text-red-800 hover:underline">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function EditarPersona({
  p,
  niveis,
  pendente,
  salvar,
  ativar,
  arquivar,
  excluir,
}: {
  p: PersonaPainel;
  niveis: readonly string[];
  pendente: boolean;
  salvar: (form: FormData) => void;
  ativar: () => void;
  arquivar: () => void;
  excluir: () => void;
}) {
  return (
    <>
      <div className="flex items-center gap-3">
        <AvatarPersona id={p.id} tamanho={64} />
        <div className="min-w-0">
          <p className="font-display text-xl leading-tight font-semibold text-zinc-900">{p.nome}</p>
          <p className="text-xs text-zinc-500">
            {usos(p.conceitos, true)}
            {p.editada ? " · editada por você" : ""}
          </p>
        </div>
      </div>
      <LinhaApoioPersona apoio={p.apoio} hipotese={p.hipotese} />
      <form action={salvar} className="space-y-3">
        <Campo rotulo="Nome" name="nome" valor={p.nome} obrigatorio />
        <Campo rotulo="Quem é" name="quem" valor={p.quem} linhas={2} />
        <Campo rotulo="Motivação central" name="motivacao" valor={p.motivacao ?? ""} linhas={2} />
        <Campo rotulo="Gatilho de compra (o que faz comprar agora)" name="gatilho" valor={p.gatilho ?? ""} linhas={2} />
        <Campo rotulo="O que quer" name="quer" valor={p.quer} linhas={2} />
        <Campo rotulo="O que trava a compra" name="trava" valor={p.trava} linhas={2} />
        <EscolhaForca valor={p.forca} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-xs text-zinc-500">Tipo de motivação</span>
            <Lista
              name="tipoMotivacao"
              defaultValue={p.tipoMotivacao ?? ""}
              opcoes={[{ valor: "", nome: "Sem tipo" }, ...Object.entries(TIPOS_MOTIVACAO).map(([valor, nome]) => ({ valor, nome }))]}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-zinc-500">Sinal de compra</span>
            <Lista
              name="sinalCompra"
              defaultValue={p.sinalCompra ?? ""}
              opcoes={[{ valor: "", nome: "Sem sinal" }, ...Object.entries(SINAIS_COMPRA).map(([valor, nome]) => ({ valor, nome }))]}
            />
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-xs text-zinc-500">Nível de consciência</span>
          <Lista name="consciencia" defaultValue={p.consciencia} opcoes={niveis.map((n) => ({ valor: n, nome: n }))} />
        </label>
        <Botoes
          pendente={pendente}
          arquivar={arquivar}
          excluir={excluir}
          usado={{ n: p.conceitos, nome: "Esta persona" }}
          extra={
            <button type="button" disabled={pendente} onClick={ativar} className="rounded-full border border-zinc-200 px-4 py-2 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50">
              {p.ativa ? "Desativar" : "Ativar"}
            </button>
          }
        />
      </form>
      {p.editada && p.original && (
        <details className="text-xs text-zinc-500">
          <summary className="cursor-pointer">Como veio da análise</summary>
          <p className="mt-1 font-medium">{p.original.nome}</p>
          <p>{p.original.quem}</p>
          {p.original.motivacao && <p>Motivação: {p.original.motivacao}</p>}
          <p>Quer: {p.original.quer}</p>
          <p>Trava: {p.original.trava}</p>
        </details>
      )}
      <ListaLigadas titulo="Falas de compra" lista={p.evidenciasCompra} />
      <ListaLigadas titulo="Evidências ligadas" lista={p.evidencias} />
    </>
  );
}

function NovaPersona({ niveis, pendente, criar }: { niveis: readonly string[]; pendente: boolean; criar: (form: FormData) => void }) {
  return (
    <form action={criar} className="space-y-3">
      <p className="text-sm text-zinc-500">
        Nasce sem evidência ligada: força baixa e marcada como hipótese. Para ligar evidências e calcular a força, peça ao chat.
      </p>
      <Campo rotulo="Nome" name="nome" obrigatorio />
      <Campo rotulo="Quem é" name="quem" linhas={2} />
      <Campo rotulo="Motivação central" name="motivacao" linhas={2} />
      <label className="block space-y-1">
        <span className="text-xs text-zinc-500">Tipo de motivação</span>
        <Lista name="tipoMotivacao" defaultValue="" opcoes={[{ valor: "", nome: "Sem tipo" }, ...Object.entries(TIPOS_MOTIVACAO).map(([valor, nome]) => ({ valor, nome }))]} />
      </label>
      <Campo rotulo="Gatilho de compra" name="gatilho" linhas={2} />
      <Campo rotulo="O que quer" name="quer" linhas={2} />
      <Campo rotulo="O que trava a compra" name="trava" linhas={2} />
      <label className="block space-y-1">
        <span className="text-xs text-zinc-500">Nível de consciência</span>
        <Lista name="consciencia" defaultValue={niveis[1]} opcoes={niveis.map((n) => ({ valor: n, nome: n }))} />
      </label>
      <Botoes pendente={pendente} rotulo="Criar" />
    </form>
  );
}

function FormItem({
  tipo,
  i,
  pendente,
  rotulo,
  enviar,
  arquivar,
  excluir,
}: {
  tipo: ItemPainel["tipo"];
  i?: ItemPainel;
  pendente: boolean;
  rotulo: string;
  enviar: (form: FormData) => void;
  arquivar?: () => void;
  excluir?: () => void;
}) {
  const nome = NOME_TIPO[tipo];
  return (
    <form action={enviar} className="space-y-3">
      {!i && <p className="text-sm text-zinc-500">Nasce sem evidência ligada. {tipo === "reclamacao" ? "Reclamação não vira motivo de conceito." : "Entra na lista de motivos dos conceitos se a força for alta ou média."}</p>}
      <Campo rotulo="Título" name="titulo" valor={i?.titulo} obrigatorio />
      <Campo rotulo="O que as evidências mostram" name="explicacao" valor={i?.explicacao} linhas={3} />
      {tipo === "reclamacao" && <Campo rotulo="Como responder (só com fatos do cliente)" name="comoResponder" valor={i?.comoResponder ?? ""} linhas={3} />}
      <EscolhaForca valor={i?.forca ?? "media"} />
      <Botoes
        pendente={pendente}
        rotulo={rotulo}
        arquivar={arquivar}
        excluir={excluir}
        usado={i ? { n: i.conceitos, nome: `Est${nome.artigo === "a" ? "a" : "e"} ${nome.um}` } : undefined}
      />
    </form>
  );
}

function EditarItem({ i, pendente, salvar, arquivar, excluir }: { i: ItemPainel; pendente: boolean; salvar: (form: FormData) => void; arquivar: () => void; excluir: () => void }) {
  return (
    <>
      <p className="text-xs text-zinc-500">
        {i.tipo === "reclamacao" ? "Não vira motivo de conceito." : usos(i.conceitos, NOME_TIPO[i.tipo].artigo === "a")}
        {i.editado ? " · editado por você" : ""}
      </p>
      <FormItem tipo={i.tipo} i={i} pendente={pendente} rotulo="Salvar" enviar={salvar} arquivar={arquivar} excluir={excluir} />
      {i.editado && i.original?.titulo && (
        <details className="text-xs text-zinc-500">
          <summary className="cursor-pointer">Como veio da análise</summary>
          <p className="mt-1 font-medium">{i.original.titulo}</p>
          <p>{i.original.explicacao}</p>
          {i.original.comoResponder && <p>Como responder: {i.original.comoResponder}</p>}
        </details>
      )}
      <ListaLigadas titulo="Evidências que sustentam" lista={i.evidencias} />
    </>
  );
}

function ListaLigadas({ titulo, lista }: { titulo: string; lista: EvidenciaLigada[] }) {
  if (lista.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-xs text-zinc-500">
        {titulo} · {lista.length}
      </h3>
      <ul className="space-y-2">
        {lista.map((e, n) => (
          <li key={n} className="space-y-1 rounded-xl bg-zinc-50 px-3 py-2.5 text-sm">
            <p className="text-zinc-800">“{e.trecho.length > 360 ? `${e.trecho.slice(0, 360)}…` : e.trecho}”</p>
            <p className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              {e.codigo && <span className="rounded-full bg-zinc-100 px-2">{e.codigo}</span>}
              <span>{NOME_FONTE[e.fonte] ?? e.fonte}</span>
              <a href={e.url} target="_blank" rel="noreferrer" className="truncate text-sky-700 hover:underline">
                {e.titulo || "abrir a fonte"}
              </a>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Pendencia({ texto, botao, pendente, acao }: { texto: string; botao: string; pendente: boolean; acao: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-100 px-3 py-2.5 text-sm text-amber-900">
      <p className="min-w-0 flex-1 basis-80">{texto}</p>
      <button disabled={pendente} onClick={acao} className="rounded-full bg-acao px-3 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
        {botao}
      </button>
    </div>
  );
}

function Arquivados({ titulo, lista, pendente, reativar }: { titulo: string; lista: Arquivado[]; pendente: boolean; reativar: (id: string) => void }) {
  return (
    <details className="rounded-xl border border-zinc-200 text-sm">
      <summary className="cursor-pointer px-3 py-2 text-zinc-600 hover:text-zinc-900">
        {titulo} ({lista.length})
      </summary>
      <ul className="space-y-1.5 border-t border-zinc-200 px-3 py-2">
        {lista.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2">
            <span>{a.nome}</span>
            <span className="text-xs text-zinc-500">
              {FORCA[a.forca]?.nome ?? a.forca} · arquivado em {a.quando}
            </span>
            <button disabled={pendente} onClick={() => reativar(a.id)} className="text-sky-700 hover:underline disabled:opacity-50">
              Reativar
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

// "Refazer personas" (D68, P3): pago, com confirmação que diz o custo máximo e o que acontece com as atuais.
function RefazerPersonas({
  refazer,
  editadas,
  pendente,
  acao,
}: {
  refazer: { maximo: number; evidencias: number; desabilitado?: string };
  editadas: number;
  pendente: boolean;
  acao: () => void;
}) {
  const [confirmando, setConfirmando] = useState(false);
  return (
    <details className="rounded-xl border border-zinc-200 text-sm">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-zinc-600 hover:text-zinc-900">
        Refazer as personas pela pesquisa <Pago rotulo={`no máximo US$ ${refazer.maximo.toFixed(2).replace(".", ",")}`} />
      </summary>
      <div className="space-y-2 border-t border-zinc-200 px-3 py-2.5">
        <p className="text-xs text-zinc-500">
          {refazer.desabilitado ??
            `Uma chamada ao Claude, só das personas. Lê as dores, desejos, objeções e reclamações atuais e ${refazer.evidencias} evidências de público, material e site do cliente. As personas atuais vão para as arquivadas${editadas ? `, inclusive as ${editadas} que você editou` : ""}.`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={pendente || Boolean(refazer.desabilitado)}
            onClick={() => (confirmando ? (acao(), setConfirmando(false)) : setConfirmando(true))}
            className="rounded-full bg-acao px-3 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
          >
            {confirmando ? "Confirmar e refazer" : "Refazer personas"}
          </button>
          {confirmando && (
            <button onClick={() => setConfirmando(false)} className="text-sm text-zinc-600 hover:underline">
              Cancelar
            </button>
          )}
        </div>
      </div>
    </details>
  );
}
