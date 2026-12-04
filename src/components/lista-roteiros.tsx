"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { avaliarRoteiro, excluirRoteiro, reescreverRoteiro } from "@/app/acoes-criativos";
import { BotaoExcluir } from "@/components/botao-excluir";
import { Pago, Selo, type IconeSelo, type Tom } from "@/components/bloco";
import { dataHora } from "@/lib/formato";

export type RoteiroTela = {
  id: string;
  versao: number;
  modo: string;
  texto: string;
  checagem: { regra: string; ok: boolean; detalhe: string; aviso?: boolean }[];
  instrucao: string | null;
  status: string;
  motivo: string | null;
  custoUsd: number;
  criadoEm: string;
  // Nome sugerido do anúncio de cada gancho (D62): código mais etiquetas. Vazio se o cliente não tem sigla.
  nomesAnuncio: string[];
};

export type ItemRoteiros = {
  conceitoId: string;
  ordem: number;
  midia: string;
  duracao: string | null;
  inicioGancho: string;
  // Título do documento (o ângulo do conceito). Sem ele, usa o início do gancho.
  titulo?: string;
  // Propriedades mostradas no topo do documento: lote, formato, persona, motivo...
  propriedades?: { rotulo: string; valor: string }[];
  versoes: RoteiroTela[]; // mais nova primeiro
};

const STATUS: Record<string, { nome: string; tom: Tom; icone?: IconeSelo }> = {
  a_revisar: { nome: "a revisar", tom: "ambar", icone: "atencao" },
  aprovado: { nome: "aprovado", tom: "verde", icone: "feito" },
  reprovado: { nome: "reprovado", tom: "vermelho", icone: "erro" },
};
const MODO: Record<string, string> = { lote: "escrita na fila", chat: "escrito no chat" };

// Os roteiros de um lote, um por linha. Clicar abre o roteiro como documento, por cima da tela.
export function ListaRoteiros({ itens, midias }: { itens: ItemRoteiros[]; midias: Record<string, string> }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const comRoteiro = itens.filter((i) => i.versoes.length > 0);
  const indice = comRoteiro.findIndex((i) => i.conceitoId === aberto);
  const atual = indice >= 0 ? comRoteiro[indice] : null;

  return (
    <>
      <ol className="space-y-2">
        {itens.map((item) => {
          const v = item.versoes[0];
          const midia = `${midias[item.midia] ?? item.midia}${item.duracao ? ` · ${item.duracao}` : ""}`;
          if (!v) {
            return (
              <li key={item.conceitoId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-dashed border-zinc-300 px-4 py-3 text-sm text-zinc-500">
                <span className="font-mono text-xs text-zinc-400">#{item.ordem}</span>
                <span className="min-w-0 flex-1 truncate">{item.titulo ?? `“${item.inicioGancho}...”`}</span>
                <Selo tom="cinza">sem roteiro ainda</Selo>
              </li>
            );
          }
          const falhas = v.checagem.filter((c) => !c.ok).length;
          const st = STATUS[v.status] ?? { nome: v.status, tom: "cinza" as Tom };
          return (
            <li key={item.conceitoId}>
              <button
                type="button"
                onClick={() => setAberto(item.conceitoId)}
                aria-haspopup="dialog"
                className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm transition-colors hover:border-zinc-300 hover:bg-zinc-100/60"
              >
                <span className="font-mono text-xs text-zinc-400">#{item.ordem}</span>
                <span className="min-w-0 flex-1 basis-64">
                  <span className="block truncate font-medium text-zinc-900">{item.titulo ?? `“${item.inicioGancho}...”`}</span>
                  <span className="block truncate text-zinc-500">
                    {midia} · “{item.inicioGancho}...”
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-zinc-500">v{v.versao}</span>
                  {falhas > 0 && (
                    <Selo tom="ambar" icone="atencao">
                      {falhas} {falhas === 1 ? "regra" : "regras"} a conferir
                    </Selo>
                  )}
                  {falhas === 0 && <Selo tom="verde" icone="feito">regras ok</Selo>}
                  {v.status !== "a_revisar" && (
                    <Selo tom={st.tom} icone={st.icone}>
                      {st.nome}
                    </Selo>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {atual && (
        <Documento
          key={atual.conceitoId}
          item={atual}
          midia={`${midias[atual.midia] ?? atual.midia}${atual.duracao ? ` · ${atual.duracao}` : ""}`}
          posicao={indice + 1}
          total={comRoteiro.length}
          anterior={comRoteiro[indice - 1]?.conceitoId ?? null}
          proximo={comRoteiro[indice + 1]?.conceitoId ?? null}
          ir={setAberto}
        />
      )}
    </>
  );
}

// O texto no formato de entrega: os rótulos (**GANCHO 1**) viram títulos pequenos; "---" separa a fala das notas.
function linhas(texto: string): ReactNode[] {
  return texto.split("\n").map((linha, i) => {
    const rotulo = linha.match(/^\*\*(.+)\*\*$/);
    if (rotulo) {
      return (
        <h3 key={i} className="mt-6 text-xs font-semibold tracking-wide text-zinc-500 uppercase first:mt-0">
          {rotulo[1].replace(/^\[(.+)\]$/, "$1")}
        </h3>
      );
    }
    if (!linha.trim()) return <div key={i} className="h-2" />;
    return <p key={i}>{linha}</p>;
  });
}

// O roteiro aberto como documento: propriedades em cima, o texto em largura de leitura e, ao lado, a decisão,
// a checagem de regras e as versões. Fica por cima do painel da pasta.
function Documento({
  item,
  midia,
  posicao,
  total,
  anterior,
  proximo,
  ir,
}: {
  item: ItemRoteiros;
  midia: string;
  posicao: number;
  total: number;
  anterior: string | null;
  proximo: string | null;
  ir: (conceitoId: string | null) => void;
}) {
  const atual = item.versoes[0];
  // Versão em leitura: a atual, ou uma anterior escolhida na lista de versões.
  const [vistaId, setVistaId] = useState(atual.id);
  const vista = item.versoes.find((v) => v.id === vistaId) ?? atual;
  const ehAtual = vista.id === atual.id;
  const [acao, setAcao] = useState<null | "reprovar" | "reescrever">(null);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pendente, iniciar] = useTransition();

  // Esc fecha só o documento (o painel da pasta, por baixo, continua aberto).
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      ir(null);
    };
    document.addEventListener("keydown", aoTeclar, true);
    return () => document.removeEventListener("keydown", aoTeclar, true);
  }, [ir]);

  const rodar = (f: () => Promise<void>, depois?: () => void) =>
    iniciar(async () => {
      try {
        setErro(null);
        await f();
        setAcao(null);
        setTexto("");
        depois?.();
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    });

  const [falado, notas = ""] = vista.texto.split("\n---\n");
  const st = STATUS[vista.status] ?? { nome: vista.status, tom: "cinza" as Tom };
  const falhas = vista.checagem.filter((c) => !c.ok);
  const avisos = vista.checagem.filter((c) => c.ok && c.aviso);
  const certas = vista.checagem.filter((c) => c.ok && !c.aviso);
  const botao = "w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-900 hover:bg-zinc-100 disabled:opacity-50";

  return createPortal(
    <div
      className="fixed inset-0 z-(--camada-documento) flex items-start justify-center overflow-y-auto bg-[rgb(8_8_10/0.7)] p-3 backdrop-blur-md sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) ir(null);
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={item.titulo ?? "Roteiro"} className="w-full max-w-6xl rounded-3xl border border-zinc-200 bg-white shadow-2xl">
        <header className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-5 py-3 sm:px-6">
          <button type="button" onClick={() => ir(null)} className="rounded-full px-2 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900">
            ← Voltar à lista
          </button>
          <span className="ml-auto text-sm text-zinc-500 tabular-nums">
            {posicao} de {total}
          </span>
          <button type="button" disabled={!anterior} onClick={() => ir(anterior)} className="rounded-full border border-zinc-200 px-2.5 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-40">
            Anterior
          </button>
          <button type="button" disabled={!proximo} onClick={() => ir(proximo)} className="rounded-full border border-zinc-200 px-2.5 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-40">
            Próximo
          </button>
        </header>

        <div className="grid lg:grid-cols-[minmax(0,1fr)_21rem]">
          <article className="px-5 py-7 sm:px-10">
            <div className="mx-auto max-w-[68ch] space-y-6">
              <div className="space-y-3">
                <p className="text-sm text-zinc-500">
                  Roteiro #{item.ordem} · {midia}
                </p>
                <h2 className="font-display text-2xl leading-tight font-semibold text-zinc-900">{item.titulo ?? `“${item.inicioGancho}...”`}</h2>
                {item.propriedades && item.propriedades.length > 0 && (
                  <dl className="grid gap-x-6 gap-y-1.5 border-b border-zinc-200 pb-5 text-sm sm:grid-cols-[auto_1fr]">
                    {item.propriedades.map((p) => (
                      <div key={p.rotulo} className="contents">
                        <dt className="text-zinc-500">{p.rotulo}</dt>
                        <dd className="text-zinc-900">{p.valor}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
              {!ehAtual && (
                <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-700">
                  Você está lendo a versão {vista.versao}, que não é a atual.{" "}
                  <button type="button" onClick={() => setVistaId(atual.id)} className="underline">
                    Ver a atual (v{atual.versao})
                  </button>
                </p>
              )}
              <div className="space-y-1 text-[15px] leading-7 text-zinc-900">{linhas(falado)}</div>
              {notas && (
                <details className="rounded-xl border border-zinc-200 px-4 py-3 text-sm">
                  <summary className="cursor-pointer text-zinc-600 hover:text-zinc-900">Direção de cena, legenda e notas</summary>
                  <div className="mt-3 space-y-1 leading-6 text-zinc-700">{linhas(notas)}</div>
                </details>
              )}
            </div>
          </article>

          <aside className="space-y-5 border-t border-zinc-200 bg-zinc-50 px-5 py-6 text-sm lg:rounded-br-3xl lg:border-t-0 lg:border-l">
            <section className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Selo tom={st.tom} icone={st.icone}>
                  {st.nome}
                </Selo>
                <span className="text-zinc-500">versão {vista.versao}</span>
              </div>
              {vista.motivo && <p className={vista.status === "reprovado" ? "text-red-700" : "text-zinc-600"}>Motivo: {vista.motivo}</p>}
              {ehAtual && (
                <div className="space-y-2">
                  {atual.status !== "aprovado" && (
                    <button
                      type="button"
                      disabled={pendente}
                      onClick={() => rodar(() => avaliarRoteiro(atual.id, "aprovado", ""), () => ir(proximo ?? anterior))}
                      className="w-full rounded-full bg-acao px-3 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
                    >
                      {pendente ? "Salvando..." : proximo ? "Aprovar e ir ao próximo" : "Aprovar"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAcao(acao === "reescrever" ? null : "reescrever");
                      setTexto(atual.motivo ?? "");
                    }}
                    className={botao}
                  >
                    Pedir nova versão
                  </button>
                  {atual.status !== "reprovado" && (
                    <button type="button" onClick={() => setAcao(acao === "reprovar" ? null : "reprovar")} className={botao}>
                      Reprovar
                    </button>
                  )}
                  {atual.status !== "a_revisar" && (
                    <button type="button" disabled={pendente} onClick={() => rodar(() => avaliarRoteiro(atual.id, "a_revisar", ""))} className={botao}>
                      Voltar para revisão
                    </button>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(vista.texto);
                  setCopiado(true);
                  setTimeout(() => setCopiado(false), 2000);
                }}
                className={botao}
              >
                {copiado ? "Copiado" : "Copiar texto"}
              </button>
              {acao && (
                <div className="space-y-2 rounded-xl border border-zinc-200 bg-white p-3">
                  <p className="font-medium text-zinc-900">{acao === "reprovar" ? "Por que reprova?" : "O que mudar na nova versão?"}</p>
                  {acao === "reescrever" ? (
                    <p className="flex flex-wrap items-center gap-2 text-zinc-500">
                      <Pago /> uma escrita imediata, cerca de US$ 0,10 a 0,25.
                    </p>
                  ) : (
                    <p className="text-zinc-500">O motivo fica guardado com o roteiro.</p>
                  )}
                  <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2" />
                  <button
                    type="button"
                    disabled={pendente}
                    onClick={() => rodar(() => (acao === "reprovar" ? avaliarRoteiro(atual.id, "reprovado", texto) : reescreverRoteiro(item.conceitoId, texto)))}
                    className="w-full rounded-full bg-acao px-3 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
                  >
                    {pendente ? "Enviando..." : acao === "reprovar" ? "Reprovar" : "Confirmar e reescrever"}
                  </button>
                </div>
              )}
              {erro && <p className="text-red-700">{erro}</p>}
            </section>

            <section className="space-y-2 border-t border-zinc-200 pt-4">
              <h3 className="font-semibold text-zinc-900">Nome do anúncio</h3>
              {vista.nomesAnuncio.length ? (
                <ul className="space-y-1.5">
                  {vista.nomesAnuncio.map((nome) => (
                    <NomeDoAnuncio key={nome} nome={nome} />
                  ))}
                </ul>
              ) : (
                <p className="text-zinc-500">Defina a sigla do cliente na página do cliente (aba Dados) para gerar o código.</p>
              )}
              <p className="text-xs text-zinc-500">Um anúncio por gancho. O código no começo liga o desempenho na Meta a este roteiro.</p>
            </section>

            <section className="space-y-2 border-t border-zinc-200 pt-4">
              <h3 className="font-semibold text-zinc-900">
                Checagem de regras{" "}
                <span className="font-normal text-zinc-500">
                  {falhas.length ? `${falhas.length} a conferir` : "tudo ok"}
                  {avisos.length ? ` · ${avisos.length} ${avisos.length === 1 ? "aviso" : "avisos"}` : ""}
                </span>
              </h3>
              {falhas.length > 0 && (
                <ul className="space-y-2">
                  {falhas.map((c, i) => (
                    <li key={i} className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
                      <span className="font-medium text-amber-700">{c.regra}</span>
                      {c.detalhe && <span className="mt-1 block leading-6 text-zinc-700">{c.detalhe}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {avisos.length > 0 && (
                <ul className="space-y-2">
                  {avisos.map((c, i) => (
                    <li key={i} className="rounded-xl border border-dashed border-zinc-300 px-3 py-2.5">
                      <span className="font-medium text-zinc-900">Aviso: {c.regra.charAt(0).toLowerCase() + c.regra.slice(1)}</span>
                      {c.detalhe && <span className="mt-1 block leading-6 text-zinc-700">{c.detalhe}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {certas.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-zinc-500 hover:text-zinc-900">{certas.length} regras cumpridas</summary>
                  <ul className="mt-2 space-y-1 text-zinc-600">
                    {certas.map((c, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-emerald-600">✓</span>
                        {c.regra}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>

            <section className="space-y-2 border-t border-zinc-200 pt-4">
              <h3 className="font-semibold text-zinc-900">Versões</h3>
              <ul className="space-y-1">
                {item.versoes.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => setVistaId(v.id)}
                      className={`w-full rounded-lg px-3 py-2 text-left ${v.id === vista.id ? "bg-white font-medium text-zinc-900 ring-1 ring-zinc-200" : "text-zinc-600 hover:bg-zinc-100"}`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span>
                          v{v.versao}
                          {v.id === atual.id ? " (atual)" : ""}
                        </span>
                        <span className="text-xs font-normal text-zinc-500">{STATUS[v.status]?.nome ?? v.status}</span>
                      </span>
                      <span className="block text-xs font-normal text-zinc-500">
                        {dataHora(v.criadoEm)}, {MODO[v.modo] ?? "escrita imediata"}, US$ {v.custoUsd.toFixed(2).replace(".", ",")}
                      </span>
                      {v.instrucao && <span className="block text-xs font-normal text-zinc-500">Ajuste pedido: {v.instrucao}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="border-t border-zinc-200 pt-4">
              <BotaoExcluir
                rotulo="Excluir roteiro"
                confirmacao={`Excluir o roteiro #${item.ordem}${item.versoes.length > 1 ? `, com as ${item.versoes.length} versões` : ""}? O conceito continua aprovado e volta a ficar sem roteiro.`}
                acao={() => excluirRoteiro(item.conceitoId)}
                depois={() => ir(null)}
              />
            </section>
          </aside>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Um nome de anúncio com o botão de copiar ao lado.
function NomeDoAnuncio({ nome }: { nome: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <li className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5">
      <code className="min-w-0 flex-1 font-mono text-xs leading-5 break-all text-zinc-800">{nome}</code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard
            .writeText(nome)
            .then(() => {
              setCopiado(true);
              setTimeout(() => setCopiado(false), 1500);
            })
            .catch(() => {});
        }}
        className="shrink-0 rounded-full border border-zinc-300 px-2.5 py-0.5 text-xs text-zinc-700 hover:bg-zinc-100"
      >
        {copiado ? "Copiado" : "Copiar"}
      </button>
    </li>
  );
}
