"use client";

import { useState, useTransition } from "react";
import { Lista } from "@/components/lista";
import { Pago } from "@/components/bloco";
import { LinhaApoioPersona } from "@/components/apoio-persona";
import type { PedidoAoCliente } from "@/lib/onboarding";
import { SINAIS_COMPRA as SINAIS, TIPOS_MOTIVACAO as TIPOS, type ApoioPersona } from "@/lib/apoio-persona";

// Nomes da tela dos tipos de motivação e dos sinais de compra (D68, P4).
const TIPOS_MOTIVACAO: Record<string, string> = TIPOS;
const SINAIS_COMPRA: Record<string, string> = SINAIS;

// Personas do cliente, editáveis (D68, P2). A criação de conceitos usa as ativas, na versão editada.

const FORCA: Record<string, { nome: string; cor: string }> = {
  alta: { nome: "forte", cor: "bg-red-100 text-red-800" },
  media: { nome: "média", cor: "bg-amber-100 text-amber-800" },
  baixa: { nome: "fraca", cor: "bg-zinc-100 text-zinc-600" },
};

export type EvidenciaDaPersona = { codigo: string | null; url: string; titulo: string | null; trecho: string };

export type PersonaNaTela = {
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
  evidencias: EvidenciaDaPersona[];
  // Falas de compra, uso ou intenção explícita (P4).
  evidenciasCompra: EvidenciaDaPersona[];
};

type Acoes = {
  salvar: (id: string, form: FormData) => Promise<void>;
  ativar: (id: string, ativa: boolean) => Promise<void>;
  reativar: (id: string) => Promise<void>;
  substituir: () => Promise<void>;
  refazer: () => Promise<void>;
};

export function EditorPersonas({
  personas,
  arquivadas,
  pendencia,
  niveis,
  acoes,
  pedirAoCliente,
  refazer,
}: {
  // "Refazer personas" (P3): custo máximo e quantas evidências lê; nulo sem análise. desabilitado: motivo para não rodar.
  refazer: { maximo: number; evidencias: number; desabilitado?: string } | null;
  // Sem material próprio do cliente: o que pedir a ele sobre quem compra (docs/onboarding-cliente.md). Nulo se ele já mandou.
  pedirAoCliente: PedidoAoCliente[] | null;
  personas: PersonaNaTela[];
  arquivadas: { id: string; nome: string; forca: string; arquivadaEm: string }[];
  pendencia: { novas: number; editadas: number; criadoEm: string } | null;
  niveis: readonly string[];
  acoes: Acoes;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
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
    <div className="space-y-3">
      {pendencia && (
        <div className="space-y-2 rounded-xl bg-amber-100 px-3 py-2.5 text-amber-900">
          <p>
            A análise de {pendencia.criadoEm} trouxe {pendencia.novas} personas novas.
            {pendencia.editadas > 0
              ? ` Você editou ${pendencia.editadas} das atuais, por isso elas não foram trocadas.`
              : " As atuais ainda não foram trocadas."}{" "}
            Ao substituir, as atuais vão para Arquivadas e podem ser reativadas.
          </p>
          <button
            disabled={pendente}
            onClick={() => rodar(acoes.substituir)}
            className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
          >
            Substituir pelas novas
          </button>
        </div>
      )}
      {pedirAoCliente && (
        <details className="rounded-xl bg-amber-100 px-3 py-2.5 text-amber-900">
          <summary className="cursor-pointer">
            O cliente não mandou material próprio (call ou briefing): estas personas saem só de fonte pública. Veja o que pedir a ele.
          </summary>
          <div className="mt-2 space-y-3">
            <p className="text-xs">
              Da lista de onboarding (docs/onboarding-cliente.md). O cliente raramente sabe quem é a persona: peça fatos sobre quem já
              comprou. O que ele mandar entra no Estudo, em Arquivos, como material do cliente.
            </p>
            {pedirAoCliente.map((g) => (
              <div key={g.grupo}>
                <p className="font-medium">{g.grupo}</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {g.itens.map((i) => (
                    <li key={i.informacao}>
                      {i.informacao} <span className="text-xs">({i.prioridade.toLowerCase()}: {i.uso.toLowerCase()})</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}
      {erro && <p className="rounded-xl bg-red-100 px-3 py-2 text-red-700">{erro}</p>}
      {personas.length === 0 ? (
        <p className="text-zinc-500">Nenhuma persona. Elas saem da análise.</p>
      ) : (
        <ol className="space-y-4">
          {personas.map((p) => (
            <ItemPersona key={p.id} p={p} niveis={niveis} pendente={pendente} rodar={rodar} acoes={acoes} />
          ))}
        </ol>
      )}
      <p className="text-xs text-zinc-500">
        A criação de conceitos usa só as ativas, na versão editada. Conceitos antigos guardam o nome que a persona tinha.
      </p>
      {refazer && (
        <Refazer
          refazer={refazer}
          editadas={personas.filter((p) => p.editada).length}
          pendente={pendente}
          rodar={rodar}
          acao={acoes.refazer}
        />
      )}
      {arquivadas.length > 0 && (
        <details className="rounded-xl border border-zinc-200">
          <summary className="cursor-pointer px-3 py-2 text-zinc-700">Arquivadas ({arquivadas.length})</summary>
          <ul className="space-y-1.5 border-t border-zinc-200 px-3 py-2">
            {arquivadas.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 text-xs ${FORCA[a.forca]?.cor ?? ""}`}>{FORCA[a.forca]?.nome ?? a.forca}</span>
                <span>{a.nome}</span>
                <span className="text-xs text-zinc-500">arquivada em {a.arquivadaEm}</span>
                <button disabled={pendente} onClick={() => rodar(() => acoes.reativar(a.id))} className="text-sm text-sky-700 hover:underline disabled:opacity-50">
                  Reativar
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// Botão pago com confirmação: diz o custo máximo e o que acontece com as personas atuais.
function Refazer({
  refazer,
  editadas,
  pendente,
  rodar,
  acao,
}: {
  refazer: { maximo: number; evidencias: number; desabilitado?: string };
  editadas: number;
  pendente: boolean;
  rodar: (f: () => Promise<void>) => void;
  acao: () => Promise<void>;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const custo = `no máximo US$ ${refazer.maximo.toFixed(2).replace(".", ",")}`;
  return (
    <div className="space-y-2 rounded-xl border border-zinc-200 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <button
          disabled={pendente || Boolean(refazer.desabilitado)}
          onClick={() => (confirmando ? rodar(async () => { await acao(); setConfirmando(false); }) : setConfirmando(true))}
          className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
        >
          {confirmando ? "Confirmar e refazer" : "Refazer personas"}
        </button>
        <Pago rotulo={custo} />
        {confirmando && (
          <button onClick={() => setConfirmando(false)} className="text-sm text-zinc-600 hover:underline">
            Cancelar
          </button>
        )}
      </div>
      <p className="text-xs text-zinc-500">
        {refazer.desabilitado ??
          `Uma chamada ao Claude, só das personas, com as regras de motivação, sinal e gatilho de compra. Lê os itens da análise e ${refazer.evidencias} evidências de público, material e site do cliente, mais um resumo dos 15 anúncios de concorrentes há mais tempo no ar. As personas atuais vão para Arquivadas${editadas ? `, inclusive as ${editadas} que você editou` : ""}.`}
      </p>
    </div>
  );
}

function ItemPersona({
  p,
  niveis,
  pendente,
  rodar,
  acoes,
}: {
  p: PersonaNaTela;
  niveis: readonly string[];
  pendente: boolean;
  rodar: (f: () => Promise<void>) => void;
  acoes: Acoes;
}) {
  const [editando, setEditando] = useState(false);

  if (editando) {
    return (
      <li>
        <form
          action={(form) =>
            rodar(async () => {
              await acoes.salvar(p.id, form);
              setEditando(false);
            })
          }
          className="space-y-2 rounded-xl border border-zinc-200 p-3"
        >
          <Campo rotulo="Nome" name="nome" valor={p.nome} />
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs text-zinc-500">Força</span>
              <Lista name="forca" defaultValue={p.forca} opcoes={Object.entries(FORCA).map(([valor, f]) => ({ valor, nome: f.nome }))} />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-zinc-500">Nível de consciência</span>
              <Lista name="consciencia" defaultValue={p.consciencia} opcoes={niveis.map((n) => ({ valor: n, nome: n }))} />
            </label>
          </div>
          <Campo rotulo="Quem é" name="quem" valor={p.quem} linhas={2} />
          <Campo rotulo="Motivação central" name="motivacao" valor={p.motivacao ?? ""} linhas={2} />
          <div className="grid gap-2 sm:grid-cols-2">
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
          <Campo rotulo="Gatilho de compra (o que faz comprar agora)" name="gatilho" valor={p.gatilho ?? ""} linhas={2} />
          <Campo rotulo="O que quer" name="quer" valor={p.quer} linhas={2} />
          <Campo rotulo="O que trava" name="trava" valor={p.trava} linhas={2} />
          <div className="flex gap-3 pt-1">
            <button disabled={pendente} className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
              {pendente ? "Salvando..." : "Salvar"}
            </button>
            <button type="button" onClick={() => setEditando(false)} className="text-sm text-zinc-600 hover:underline">
              Cancelar
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className={p.ativa ? "" : "opacity-60"}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 text-xs ${FORCA[p.forca]?.cor ?? ""}`}>{FORCA[p.forca]?.nome ?? p.forca}</span>
        <span className="font-medium">{p.nome}</span>
        <span className="text-xs text-zinc-500">{p.consciencia}</span>
        {p.editada && <span className="rounded-full bg-sky-50 px-2 text-xs text-sky-700">editada por você</span>}
        {!p.ativa && <span className="rounded-full bg-zinc-100 px-2 text-xs text-zinc-600">desativada</span>}
        <span className="ml-auto flex gap-3 text-sm">
          <button onClick={() => setEditando(true)} className="text-sky-700 hover:underline">
            Editar
          </button>
          <button disabled={pendente} onClick={() => rodar(() => acoes.ativar(p.id, !p.ativa))} className="text-sky-700 hover:underline disabled:opacity-50">
            {p.ativa ? "Desativar" : "Ativar"}
          </button>
        </span>
      </div>
      <LinhaApoioPersona apoio={p.apoio} hipotese={p.hipotese} />
      {p.evidencias.length > 0 && (
        <span className="mt-1 inline-flex flex-wrap gap-1">
          {p.evidencias.map((e, i) => (
            <Chip key={i} e={e} />
          ))}
        </span>
      )}
      <p className="text-zinc-600">{p.quem}</p>
      <dl className="mt-1 grid gap-x-4 sm:grid-cols-[90px_1fr]">
        {p.motivacao && (
          <>
            <dt className="text-zinc-500">Motivação</dt>
            <dd>
              {p.motivacao}
              {p.tipoMotivacao && <span className="text-zinc-500"> ({TIPOS_MOTIVACAO[p.tipoMotivacao] ?? p.tipoMotivacao})</span>}
            </dd>
          </>
        )}
        {p.gatilho && (
          <>
            <dt className="text-zinc-500">Gatilho</dt>
            <dd>{p.gatilho}</dd>
          </>
        )}
        <dt className="text-zinc-500">Quer</dt>
        <dd>{p.quer}</dd>
        <dt className="text-zinc-500">Trava</dt>
        <dd>{p.trava}</dd>
        {p.sinalCompra && (
          <>
            <dt className="text-zinc-500">Compra</dt>
            <dd className="flex flex-wrap items-center gap-1">
              {SINAIS_COMPRA[p.sinalCompra] ?? p.sinalCompra}
              {p.evidenciasCompra.map((e, i) => (
                <Chip key={i} e={e} />
              ))}
            </dd>
          </>
        )}
      </dl>
      {p.editada && p.original && (
        <details className="mt-1 text-xs text-zinc-500">
          <summary className="cursor-pointer">Como veio da análise</summary>
          <p className="mt-1">
            <span className="font-medium">{p.original.nome}</span> · {FORCA[p.original.forca]?.nome ?? p.original.forca} · {p.original.consciencia}
          </p>
          <p>{p.original.quem}</p>
          <p>Quer: {p.original.quer}</p>
          <p>Trava: {p.original.trava}</p>
        </details>
      )}
    </li>
  );
}

function Chip({ e }: { e: EvidenciaDaPersona }) {
  return (
    <a
      href={e.url}
      target="_blank"
      rel="noreferrer"
      title={`${e.titulo ?? e.url}\n\n${e.trecho.slice(0, 400)}`}
      className="rounded-full bg-sky-50 px-2 text-xs text-sky-700 hover:bg-sky-100"
    >
      {e.codigo ?? "fora da análise atual"}
    </a>
  );
}

function Campo({ rotulo, name, valor, linhas }: { rotulo: string; name: string; valor: string; linhas?: number }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-zinc-500">{rotulo}</span>
      {linhas ? (
        <textarea name={name} defaultValue={valor} rows={linhas} className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5" />
      ) : (
        <input name={name} defaultValue={valor} className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5" />
      )}
    </label>
  );
}
