"use client";

import { useState, type ReactNode } from "react";
import type { AnaliseGuardada } from "@/lib/analise";
import { dataHora } from "@/lib/formato";
import { apoioDaPersona } from "@/lib/apoio-persona";
import { LinhaApoioPersona } from "@/components/apoio-persona";

// fonte: para contar de onde vem cada persona (D68).
type Ev = { url: string; titulo: string | null; trecho: string; fonte?: string };

const FORCA: Record<string, { nome: string; cor: string }> = {
  alta: { nome: "forte", cor: "bg-red-100 text-red-800" },
  media: { nome: "média", cor: "bg-amber-100 text-amber-800" },
  baixa: { nome: "fraca", cor: "bg-zinc-100 text-zinc-600" },
};

type Fontes = { codigos: Record<string, string>; evidencias: Record<string, Ev> };

function Ref({ codigo, fontes }: { codigo: string; fontes: Fontes }) {
  const id = fontes.codigos[codigo.trim()];
  const ev = id ? fontes.evidencias[id] : undefined;
  if (!ev) return <span className="rounded-full bg-zinc-100 px-2 text-xs text-zinc-400">{codigo}</span>;
  return (
    <a
      href={ev.url}
      target="_blank"
      rel="noreferrer"
      title={`${ev.titulo ?? ev.url}

${ev.trecho.slice(0, 400)}`}
      className="rounded-full bg-sky-50 px-2 text-xs text-sky-700 hover:bg-sky-100"
    >
      {codigo}
    </a>
  );
}

function Refs({ codigos, fontes }: { codigos: string[]; fontes: Fontes }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {codigos.map((c) => (
        <Ref key={c} codigo={c} fontes={fontes} />
      ))}
    </span>
  );
}

function Secao({
  titulo,
  qtd,
  aberta,
  aoAlternar,
  children,
}: {
  titulo: string;
  qtd?: number;
  aberta: boolean;
  aoAlternar: () => void;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        onClick={aoAlternar}
        aria-expanded={aberta}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-zinc-50"
      >
        <span className={`inline-block w-3 text-zinc-400 transition-transform ${aberta ? "rotate-90" : ""}`}>▸</span>
        <span className="font-medium">{titulo}</span>
        {qtd !== undefined && <span className="text-zinc-500">{qtd}</span>}
      </button>
      {aberta && <div className="max-h-[28rem] overflow-y-auto border-t border-zinc-100 px-4 py-3 text-sm">{children}</div>}
    </div>
  );
}

function ListaItens({ itens, fontes }: { itens: AnaliseGuardada["dores"]; fontes: Fontes }) {
  if (itens.length === 0) return <p className="text-zinc-500">Nada encontrado nas evidências.</p>;
  return (
    <ol className="space-y-2">
      {itens.map((d, i) => (
        <li key={i}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 text-xs ${FORCA[d.forca]?.cor ?? ""}`}>{FORCA[d.forca]?.nome ?? d.forca}</span>
            <span className="font-medium">{d.titulo}</span>
            <Refs codigos={d.evidencias} fontes={fontes} />
          </div>
          <p className="text-zinc-600">{d.explicacao}</p>
        </li>
      ))}
    </ol>
  );
}

export function VisaoAnalise({
  analise,
  evidencias,
  criadoEm,
}: {
  analise: AnaliseGuardada;
  // id da evidência -> dados para mostrar ao passar o mouse e abrir a fonte
  evidencias: Record<string, Ev>;
  criadoEm: string;
}) {
  const secoes = ["personas", "reclamacoes", "cliente", "dores", "desejos", "objecoes", "concorrentes", "saturacao", "frases", "lacunas"];
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  const alternar = (s: string) =>
    setAbertas((a) => {
      const n = new Set(a);
      if (n.has(s)) n.delete(s);
      else n.add(s);
      return n;
    });

  const fontes: Fontes = { codigos: analise.codigos, evidencias };
  const reclamacoes = analise.reclamacoesContraCliente;
  const personas = analise.personas;
  const literais = analise.frases.filter((f) => f.literal).length;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm">
        <p className="text-xs text-zinc-500">
          Análise de {dataHora(criadoEm)}, feita com {analise.totalEvidencias} evidências.
          Passe o mouse num código (E1, E2...) para ver o trecho; clique para abrir a fonte.
        </p>
        <p className="mt-2 whitespace-pre-line text-zinc-800">{analise.resumo}</p>
      </div>

      <div className="flex justify-end gap-3 text-sm">
        <button onClick={() => setAbertas(new Set(secoes))} className="text-sky-700 hover:underline">
          Expandir todas
        </button>
        <button onClick={() => setAbertas(new Set())} className="text-sky-700 hover:underline">
          Recolher todas
        </button>
      </div>

      <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
        {personas === undefined ? (
          <p className="px-4 py-2.5 text-sm text-zinc-500">
            Esta análise é anterior às personas. Refaça a análise para a criação de conceitos poder se espalhar entre
            elas.
          </p>
        ) : (
          <Secao aberta={abertas.has("personas")} aoAlternar={() => alternar("personas")} titulo="Personas" qtd={personas.length}>
            {personas.length === 0 ? (
              <p className="text-zinc-500">As evidências não mostraram grupos diferentes de quem compra.</p>
            ) : (
              <ol className="space-y-3">
                {personas.map((p, i) => (
                  <li key={i}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 text-xs ${FORCA[p.forca]?.cor ?? ""}`}>{FORCA[p.forca]?.nome ?? p.forca}</span>
                      <span className="font-medium">{p.nome}</span>
                      <span className="text-xs text-zinc-500">{p.consciencia}</span>
                      <Refs codigos={p.evidencias} fontes={fontes} />
                    </div>
                    <LinhaApoioPersona apoio={apoioDaPersona(p.evidencias, analise.codigos, (id) => evidencias[id]?.fonte)} />
                    <p className="text-zinc-600">{p.quem}</p>
                    <dl className="mt-1 grid gap-x-4 sm:grid-cols-[60px_1fr]">
                      <dt className="text-zinc-500">Quer</dt>
                      <dd>{p.quer}</dd>
                      <dt className="text-zinc-500">Trava</dt>
                      <dd>{p.trava}</dd>
                    </dl>
                  </li>
                ))}
              </ol>
            )}
          </Secao>
        )}
        {reclamacoes === undefined ? (
          <p className="px-4 py-2.5 text-sm text-zinc-500">
            Esta análise é anterior à separação das reclamações contra o cliente. Refaça a análise para ver essa seção.
          </p>
        ) : (
          <Secao
            aberta={abertas.has("reclamacoes")}
            aoAlternar={() => alternar("reclamacoes")}
            titulo="Alerta: reclamações contra o cliente"
            qtd={reclamacoes.length}
          >
            <p className="mb-2 rounded bg-amber-50 p-2 text-xs text-amber-900">
              Não use como dor no anúncio. Quem pesquisa a marca vê essas reclamações: trate como objeção a responder ou
              como risco para conversar com o cliente.
            </p>
            {reclamacoes.length === 0 ? (
              <p className="text-zinc-500">Nenhuma reclamação contra o cliente nas evidências.</p>
            ) : (
              <ol className="space-y-3">
                {reclamacoes.map((r, i) => (
                  <li key={i}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 text-xs ${FORCA[r.forca]?.cor ?? ""}`}>{FORCA[r.forca]?.nome ?? r.forca}</span>
                      <span className="font-medium">{r.titulo}</span>
                      <Refs codigos={r.evidencias} fontes={fontes} />
                    </div>
                    <p className="text-zinc-600">{r.explicacao}</p>
                    <p className="mt-1 text-zinc-800">
                      <span className="font-medium">Como responder: </span>
                      {r.comoResponder}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Secao>
        )}

        <Secao aberta={abertas.has("cliente")} aoAlternar={() => alternar("cliente")} titulo="O que o cliente promete">
          <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[140px_1fr]">
            <dt className="text-zinc-500">Promessa principal</dt>
            <dd>{analise.cliente.promessaPrincipal}</dd>
            <dt className="text-zinc-500">Oferta</dt>
            <dd>{analise.cliente.oferta}</dd>
            <dt className="text-zinc-500">Provas</dt>
            <dd>
              {analise.cliente.provas.length ? (
                <ul className="list-disc pl-4">
                  {analise.cliente.provas.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              ) : (
                "Nenhuma prova concreta encontrada."
              )}
            </dd>
            <dt className="text-zinc-500">Fontes</dt>
            <dd>
              <Refs codigos={analise.cliente.evidencias} fontes={fontes} />
            </dd>
          </dl>
        </Secao>

        <Secao aberta={abertas.has("dores")} aoAlternar={() => alternar("dores")} titulo="Dores" qtd={analise.dores.length}>
          <ListaItens itens={analise.dores} fontes={fontes} />
        </Secao>
        <Secao aberta={abertas.has("desejos")} aoAlternar={() => alternar("desejos")} titulo="Desejos" qtd={analise.desejos.length}>
          <ListaItens itens={analise.desejos} fontes={fontes} />
        </Secao>
        <Secao aberta={abertas.has("objecoes")} aoAlternar={() => alternar("objecoes")} titulo="Objeções" qtd={analise.objecoes.length}>
          <ListaItens itens={analise.objecoes} fontes={fontes} />
        </Secao>

        <Secao aberta={abertas.has("concorrentes")} aoAlternar={() => alternar("concorrentes")} titulo="Concorrentes" qtd={analise.concorrentes.length}>
          <ul className="space-y-3">
            {analise.concorrentes.map((c, i) => (
              <li key={i}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{c.nome}</span>
                  <Refs codigos={c.evidencias} fontes={fontes} />
                </div>
                <dl className="mt-1 grid gap-x-4 sm:grid-cols-[100px_1fr]">
                  <dt className="text-zinc-500">Promessa</dt>
                  <dd>{c.promessa}</dd>
                  <dt className="text-zinc-500">Oferta</dt>
                  <dd>{c.oferta}</dd>
                  <dt className="text-zinc-500">Preço</dt>
                  <dd>{c.preco}</dd>
                  <dt className="text-zinc-500">Diferencial</dt>
                  <dd>{c.diferencial}</dd>
                </dl>
              </li>
            ))}
          </ul>
        </Secao>

        <Secao aberta={abertas.has("saturacao")} aoAlternar={() => alternar("saturacao")} titulo="Saturação: o que todo mundo já diz" qtd={analise.saturacao.length}>
          <ul className="space-y-2">
            {analise.saturacao.map((s, i) => (
              <li key={i}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{s.mensagem}</span>
                  <Refs codigos={s.evidencias} fontes={fontes} />
                </div>
                {s.quemDiz.length > 0 && <p className="text-zinc-600">Quem diz: {s.quemDiz.join(", ")}</p>}
              </li>
            ))}
          </ul>
        </Secao>

        <Secao aberta={abertas.has("frases")} aoAlternar={() => alternar("frases")} titulo="Frases do público" qtd={analise.frases.length}>
          <p className="mb-2 text-xs text-zinc-500">
            {literais} de {analise.frases.length} conferidas palavra por palavra no trecho citado. Bolinha amarela: não
            conferida, use com cuidado.
          </p>
          <ul className="space-y-2">
            {analise.frases.map((f, i) => (
              <li key={i} className="flex gap-2">
                <span
                  title={f.literal ? "Encontrada no trecho citado" : "Não encontrada palavra por palavra no trecho citado"}
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${f.literal ? "bg-emerald-500" : "bg-amber-400"}`}
                />
                <div>
                  <p className="text-zinc-800">“{f.frase}”</p>
                  <p className="text-xs text-zinc-500">
                    {f.tema}
                    {f.contraCliente && (
                      <span className="ml-1 rounded-full bg-amber-100 px-2 text-amber-800">contra o cliente</span>
                    )}{" "}
                    · <Ref codigo={f.evidencia} fontes={fontes} />
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Secao>

        <Secao aberta={abertas.has("lacunas")} aoAlternar={() => alternar("lacunas")} titulo="Lacunas da pesquisa" qtd={analise.lacunas.length}>
          <ul className="list-disc space-y-1 pl-4">
            {analise.lacunas.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </Secao>
      </div>
    </div>
  );
}
