"use client";

import { Fragment, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { excluirConversa } from "@/app/acoes-chat";
import type { Confirmacao, EventoChat, MensagemTela, ParteTela } from "@/lib/chat-modelos";

type ConversaItem = { id: string; titulo: string; custoUsd: number };
type Atual = { id: string; titulo: string; modelo: string; clienteId: string | null; custoUsd: number };
type Modelo = { id: string; nome: string; nota: string };

// A resposta em andamento, mostrada depois das mensagens já guardadas. `base` é quantas mensagens a tela tinha
// quando ela começou: quando a página recarrega com as mensagens novas, este rascunho deixa de aparecer sozinho.
type Vivo = {
  base: number;
  usuario: { texto: string; anexos: string[] } | null;
  partes: ParteTela[];
  confirmacao: Confirmacao[];
  aviso: string | null;
  erro: string | null;
};

const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
const ACEITOS = ".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.gif";

// Tela do chat (D33): lista de conversas à esquerda; à direita, as mensagens e o campo de envio com modelo,
// cliente em foco e anexos. A resposta chega em tempo real pela rota /api/chat.
export function TelaChat({
  conversas,
  clientes,
  modelos,
  temChave,
  atual,
  mensagens,
  confirmacao,
}: {
  conversas: ConversaItem[];
  clientes: { id: string; nome: string }[];
  modelos: Modelo[];
  temChave: boolean;
  atual: Atual | null;
  mensagens: MensagemTela[];
  confirmacao: Confirmacao[];
}) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [modelo, setModelo] = useState(atual?.modelo ?? modelos[0].id);
  const [clienteId, setClienteId] = useState(atual?.clienteId ?? "");
  const [enviando, setEnviando] = useState(false);
  const [vivo, setVivo] = useState<Vivo | null>(null);
  const [custo, setCusto] = useState<number | null>(null);
  const [excluindo, iniciarExclusao] = useTransition();
  const controle = useRef<AbortController | null>(null);
  const fim = useRef<HTMLDivElement>(null);
  const campoArquivo = useRef<HTMLInputElement>(null);

  const aoVivo = vivo && vivo.base === mensagens.length ? vivo : null;
  const aConfirmar = aoVivo ? aoVivo.confirmacao : confirmacao;
  const custoAtual = custo ?? atual?.custoUsd ?? 0;

  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end" });
  }, [mensagens.length, vivo]);

  const aplicar = (e: EventoChat, conversa: { id: string | null }) => {
    if (e.t === "conversa") conversa.id = e.id;
    else if (e.t === "custo") setCusto(e.total);
    else
      setVivo((v) => {
        if (!v) return v;
        if (e.t === "texto") {
          const ultima = v.partes.at(-1);
          const partes: ParteTela[] =
            ultima?.tipo === "texto" ? [...v.partes.slice(0, -1), { tipo: "texto", texto: ultima.texto + e.d }] : [...v.partes, { tipo: "texto", texto: e.d }];
          return { ...v, partes };
        }
        if (e.t === "ferramenta") {
          if (v.partes.some((p) => p.tipo === "ferramenta" && p.id === e.id)) return v;
          return { ...v, partes: [...v.partes, { tipo: "ferramenta", id: e.id, rotulo: e.rotulo, estado: "pendente" }] };
        }
        if (e.t === "resultado") {
          return {
            ...v,
            partes: v.partes.map((p) => (p.tipo === "ferramenta" && p.id === e.id ? { ...p, estado: e.ok ? "ok" : "erro", detalhe: e.detalhe } : p)),
          };
        }
        if (e.t === "confirmar") return { ...v, confirmacao: e.itens };
        if (e.t === "aviso") return { ...v, aviso: e.m };
        if (e.t === "erro") return { ...v, erro: e.m };
        return v;
      });
  };

  const enviar = async (decisao?: "confirmar" | "cancelar") => {
    if (enviando) return;
    if (!decisao && !texto.trim() && arquivos.length === 0) return;
    const form = new FormData();
    if (atual) form.set("conversaId", atual.id);
    form.set("modelo", modelo);
    form.set("clienteId", clienteId);
    if (decisao) form.set("decisao", decisao);
    else {
      form.set("texto", texto);
      for (const a of arquivos) form.append("arquivo", a);
    }
    setVivo({
      base: mensagens.length,
      usuario: decisao ? null : { texto: texto.trim(), anexos: arquivos.map((a) => a.name) },
      partes: [],
      confirmacao: [],
      aviso: null,
      erro: null,
    });
    setEnviando(true);
    if (!decisao) {
      setTexto("");
      setArquivos([]);
    }
    const conversa = { id: atual?.id ?? null };
    controle.current = new AbortController();
    try {
      const resp = await fetch("/api/chat", { method: "POST", body: form, signal: controle.current.signal });
      if (!resp.ok || !resp.body) throw new Error("O servidor não respondeu.");
      const leitor = resp.body.getReader();
      const decodificador = new TextDecoder();
      let resto = "";
      for (;;) {
        const { value, done } = await leitor.read();
        if (done) break;
        resto += decodificador.decode(value, { stream: true });
        const linhas = resto.split("\n");
        resto = linhas.pop() ?? "";
        for (const linha of linhas) if (linha.trim()) aplicar(JSON.parse(linha) as EventoChat, conversa);
      }
    } catch (erro) {
      const parado = controle.current?.signal.aborted;
      setVivo((v) => (v ? { ...v, aviso: parado ? "Resposta parada por você." : v.aviso, erro: parado ? v.erro : erro instanceof Error ? erro.message : "Falha no envio." } : v));
    } finally {
      controle.current = null;
      setEnviando(false);
      // Conversa nova ganha endereço próprio; conversa aberta recarrega as mensagens guardadas.
      if (!atual && conversa.id) router.replace(`/chat/${conversa.id}`);
      else router.refresh();
    }
  };

  const escolherArquivos = (lista: FileList | null) => {
    if (!lista) return;
    setArquivos((atuais) => [...atuais, ...Array.from(lista)].slice(0, 10));
    if (campoArquivo.current) campoArquivo.current.value = "";
  };

  const vazio = mensagens.length === 0 && !aoVivo;

  return (
    <div className="flex h-[calc(100vh-4rem)] gap-4 text-sm">
      {/* Conversas */}
      <aside className="flex w-56 shrink-0 flex-col rounded-lg border border-zinc-200 bg-white max-lg:hidden">
        <div className="p-2">
          <Link href="/chat" className="block rounded-lg bg-acao px-3 py-2 text-center font-medium text-sobre-acao hover:brightness-110">
            Nova conversa
          </Link>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
          {conversas.length === 0 && <p className="px-2 py-1 text-zinc-500">Nenhuma conversa ainda.</p>}
          {conversas.map((c) => (
            <Link
              key={c.id}
              href={`/chat/${c.id}`}
              title={c.titulo}
              className={`block truncate rounded-md px-2.5 py-1.5 ${c.id === atual?.id ? "bg-zinc-100 font-medium text-zinc-900" : "text-zinc-600 hover:bg-zinc-50"}`}
            >
              {c.titulo}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Conversa */}
      <section className="flex min-w-0 flex-1 flex-col rounded-lg border border-zinc-200 bg-white">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-zinc-100 px-4 py-2.5">
          <h1 className="min-w-0 flex-1 truncate font-display text-lg font-semibold">{atual?.titulo ?? "Nova conversa"}</h1>
          <Link href="/chat" className="rounded-md border border-zinc-300 px-2.5 py-1 text-zinc-700 hover:bg-zinc-50 lg:hidden">
            Nova
          </Link>
          <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-medium tabular-nums text-amber-800" title="Custo estimado das chamadas ao Claude nesta conversa">
            {usd(custoAtual)}
          </span>
          {atual && (
            <button
              type="button"
              disabled={excluindo || enviando}
              onClick={() => {
                if (window.confirm("Excluir esta conversa e os anexos dela? O que ela criou no sistema continua.")) iniciarExclusao(() => excluirConversa(atual.id));
              }}
              className="text-xs text-zinc-500 hover:text-red-700 disabled:opacity-50"
            >
              Excluir
            </button>
          )}
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          <div className="mx-auto max-w-3xl space-y-4">
            {vazio && (
              <div className="space-y-3 py-8 text-zinc-600">
                <p className="font-display text-xl font-semibold text-zinc-900">O que vamos fazer?</p>
                <p>
                  Este chat lê e opera o sistema: clientes, evidências, análise, pautas, roteiros, formatos e método. Peça um roteiro,
                  mande um arquivo, pergunte sobre um cliente ou peça para rodar uma etapa.
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>“Escreve um roteiro no formato Clone para a persona 2 do cliente em foco.”</li>
                  <li>“Guarda este roteiro anexado como referência do formato Depoimento.”</li>
                  <li>“O que o público mais reclama dos concorrentes deste cliente?”</li>
                </ul>
                <p className="text-xs text-zinc-500">
                  Cada mensagem é uma chamada paga ao Claude; o custo acumulado aparece no topo. Coletas, análise, direção e escrita pelo
                  fluxo do sistema pedem a sua confirmação, com a estimativa, antes de rodar.
                </p>
              </div>
            )}

            {mensagens.map((m) => (
              <Mensagem key={m.id} papel={m.papel} partes={m.partes} />
            ))}

            {aoVivo?.usuario && (
              <Mensagem
                papel="user"
                partes={[
                  ...aoVivo.usuario.anexos.map((nome): ParteTela => ({ tipo: "anexo", nome })),
                  ...(aoVivo.usuario.texto ? [{ tipo: "texto", texto: aoVivo.usuario.texto } as ParteTela] : []),
                ]}
              />
            )}
            {aoVivo && aoVivo.partes.length > 0 && <Mensagem papel="assistant" partes={aoVivo.partes} />}
            {enviando && <p className="animate-pulso text-sky-700">{aoVivo?.partes.length ? "Trabalhando..." : "Pensando..."}</p>}
            {aoVivo?.aviso && <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">{aoVivo.aviso}</p>}
            {aoVivo?.erro && <p className="rounded-md bg-red-50 px-3 py-2 text-red-800">{aoVivo.erro}</p>}

            {!enviando && aConfirmar.length > 0 && (
              <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                <p className="font-medium text-amber-950">{aConfirmar.length === 1 ? "Esta ação gasta dinheiro. Confirma?" : "Estas ações gastam dinheiro. Confirma?"}</p>
                <ul className="space-y-1 text-amber-950">
                  {aConfirmar.map((c) => (
                    <li key={c.id}>
                      <span className="font-medium">{c.rotulo}.</span> {c.estimativa}
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <button onClick={() => enviar("confirmar")} className="rounded-lg bg-acao px-3 py-1.5 font-medium text-sobre-acao hover:brightness-110">
                    Confirmar e rodar
                  </button>
                  <button onClick={() => enviar("cancelar")} className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-zinc-700 hover:bg-zinc-50">
                    Não rodar
                  </button>
                </div>
                <p className="text-xs text-amber-900">Se você mandar outra mensagem sem confirmar, a ação não roda.</p>
              </div>
            )}
            <div ref={fim} />
          </div>
        </div>

        {/* Envio */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void enviar();
          }}
          className="border-t border-zinc-100 p-3"
        >
          <div className="mx-auto max-w-3xl space-y-2">
            {!temChave && <p className="text-red-700">Falta a chave ANTHROPIC_API_KEY no arquivo .env.local (veja o README).</p>}
            {arquivos.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {arquivos.map((a, i) => (
                  <span key={`${a.name}-${i}`} className="flex items-center gap-1 rounded bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700">
                    {a.name}
                    <button type="button" onClick={() => setArquivos((l) => l.filter((_, j) => j !== i))} aria-label={`Tirar ${a.name}`} className="text-zinc-400 hover:text-red-700">
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void enviar();
                }
              }}
              rows={3}
              placeholder="Escreva o pedido. Enter envia, Shift+Enter quebra a linha."
              className="w-full resize-none rounded-md border border-zinc-300 bg-white px-3 py-2"
            />
            <div className="flex flex-wrap items-center gap-2">
              <input ref={campoArquivo} type="file" multiple accept={ACEITOS} onChange={(e) => escolherArquivos(e.target.files)} className="hidden" />
              <button
                type="button"
                onClick={() => campoArquivo.current?.click()}
                className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-zinc-700 hover:bg-zinc-50"
                title="PDF, DOCX, TXT, MD, CSV ou imagem (até 10 arquivos)"
              >
                Anexar
              </button>
              <select
                value={modelo}
                onChange={(e) => setModelo(e.target.value)}
                className="rounded-md border border-zinc-300 bg-white px-2 py-1.5"
                title={modelos.find((m) => m.id === modelo)?.nota}
                aria-label="Modelo"
              >
                {modelos.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome} ({m.nota})
                  </option>
                ))}
              </select>
              <select value={clienteId} onChange={(e) => setClienteId(e.target.value)} className="max-w-48 rounded-md border border-zinc-300 bg-white px-2 py-1.5" aria-label="Cliente em foco">
                <option value="">Sem cliente em foco</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
              <span className="flex-1" />
              {enviando ? (
                <button type="button" onClick={() => controle.current?.abort()} className="rounded-md border border-zinc-300 bg-white px-4 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50">
                  Parar
                </button>
              ) : (
                <button
                  disabled={!temChave || (!texto.trim() && arquivos.length === 0)}
                  className="rounded-md bg-sky-600 px-4 py-1.5 font-medium text-white hover:bg-sky-700 disabled:opacity-40"
                >
                  Enviar
                </button>
              )}
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}

function Mensagem({ papel, partes }: { papel: "user" | "assistant"; partes: ParteTela[] }) {
  const [copiado, setCopiado] = useState(false);
  const texto = partes
    .filter((p): p is Extract<ParteTela, { tipo: "texto" }> => p.tipo === "texto")
    .map((p) => p.texto)
    .join("\n\n");
  if (papel === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] space-y-1.5 rounded-lg bg-zinc-100 px-3 py-2">
          {partes.map((p, i) =>
            p.tipo === "anexo" ? (
              <span key={i} className="mr-1.5 inline-block rounded bg-white px-2 py-0.5 text-xs text-zinc-600">
                Anexo: {p.nome}
              </span>
            ) : p.tipo === "texto" ? (
              <p key={i} className="whitespace-pre-wrap">
                {p.texto}
              </p>
            ) : null,
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {partes.map((p, i) =>
        p.tipo === "texto" ? (
          <Markdown key={i} texto={p.texto} />
        ) : p.tipo === "ferramenta" ? (
          <p
            key={i}
            title={p.detalhe}
            className={`flex items-center gap-2 text-xs ${p.estado === "erro" ? "text-red-700" : p.estado === "pendente" ? "text-sky-700" : "text-zinc-500"}`}
          >
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${p.estado === "erro" ? "bg-red-600" : p.estado === "pendente" ? "animate-pulso bg-sky-600" : "bg-zinc-400"}`} />
            {p.rotulo}
            {p.estado === "erro" && p.detalhe ? `: ${p.detalhe}` : ""}
          </p>
        ) : null,
      )}
      {texto && (
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(texto).then(() => {
              setCopiado(true);
              setTimeout(() => setCopiado(false), 1500);
            });
          }}
          className="text-xs text-zinc-400 hover:text-zinc-700"
        >
          {copiado ? "Copiado" : "Copiar"}
        </button>
      )}
    </div>
  );
}

// Negrito e código dentro de uma linha.
function emLinha(texto: string): ReactNode[] {
  return texto.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((pedaco, i) => {
    if (pedaco.startsWith("**") && pedaco.endsWith("**") && pedaco.length > 4) return <strong key={i}>{pedaco.slice(2, -2)}</strong>;
    if (pedaco.startsWith("`") && pedaco.endsWith("`") && pedaco.length > 2) {
      return (
        <code key={i} className="rounded bg-zinc-100 px-1 font-mono text-[0.85em]">
          {pedaco.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={i}>{pedaco}</Fragment>;
  });
}

// Markdown simples, o bastante para as respostas do chat: títulos, listas, negrito, código e linha divisória.
function Markdown({ texto }: { texto: string }) {
  const blocos: ReactNode[] = [];
  const linhas = texto.replace(/\r\n/g, "\n").split("\n");
  let paragrafo: string[] = [];
  let lista: { ordenada: boolean; itens: string[] } | null = null;
  const fecharParagrafo = () => {
    if (paragrafo.length) {
      blocos.push(
        <p key={blocos.length} className="whitespace-pre-wrap leading-relaxed">
          {emLinha(paragrafo.join("\n"))}
        </p>,
      );
    }
    paragrafo = [];
  };
  const fecharLista = () => {
    if (lista) {
      const Tag = lista.ordenada ? "ol" : "ul";
      blocos.push(
        <Tag key={blocos.length} className={`space-y-1 pl-5 ${lista.ordenada ? "list-decimal" : "list-disc"}`}>
          {lista.itens.map((item, i) => (
            <li key={i}>{emLinha(item)}</li>
          ))}
        </Tag>,
      );
    }
    lista = null;
  };
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    if (linha.trim().startsWith("```")) {
      fecharParagrafo();
      fecharLista();
      const codigo: string[] = [];
      for (i++; i < linhas.length && !linhas[i].trim().startsWith("```"); i++) codigo.push(linhas[i]);
      blocos.push(
        <pre key={blocos.length} className="overflow-x-auto rounded-md bg-zinc-100 p-3 font-mono text-xs">
          {codigo.join("\n")}
        </pre>,
      );
      continue;
    }
    const titulo = linha.match(/^(#{1,4})\s+(.*)$/);
    const item = linha.match(/^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/);
    if (titulo) {
      fecharParagrafo();
      fecharLista();
      blocos.push(
        <p key={blocos.length} className={`font-display font-semibold ${titulo[1].length <= 2 ? "pt-1 text-base" : ""}`}>
          {emLinha(titulo[2])}
        </p>,
      );
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(linha)) {
      fecharParagrafo();
      fecharLista();
      blocos.push(<hr key={blocos.length} className="border-zinc-200" />);
    } else if (item) {
      fecharParagrafo();
      const ordenada = Boolean(item[2]);
      if (lista && lista.ordenada !== ordenada) fecharLista();
      lista ??= { ordenada, itens: [] };
      lista.itens.push(item[3]);
    } else if (!linha.trim()) {
      fecharParagrafo();
      fecharLista();
    } else {
      fecharLista();
      paragrafo.push(linha);
    }
  }
  fecharParagrafo();
  fecharLista();
  return <div className="space-y-2">{blocos}</div>;
}
