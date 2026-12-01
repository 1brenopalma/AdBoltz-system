"use client";

import { Fragment, startTransition, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { excluirConversa, renomearConversa } from "@/app/acoes-chat";
import { IconeChat, IconeClipe, IconeCopiar, IconeCopy, IconeEnviar, IconeFaisca, IconeFeito, IconeLixeira, IconeMais, IconeParar, IconeX } from "@/components/icones";
import { Lista } from "@/components/lista";
import { Orbe } from "@/components/orbe";
import type { Confirmacao, EventoChat, MensagemTela, ParteTela } from "@/lib/chat-modelos";

type ConversaItem = { id: string; titulo: string; custoUsd: number };
type Atual = {
  id: string;
  titulo: string;
  modelo: string;
  clienteId: string | null;
  custoUsd: number;
};
type Modelo = { id: string; nome: string; nota: string };

// A resposta em andamento, mostrada depois das mensagens já guardadas. `base` é quantas mensagens a tela tinha
// quando ela começou: quando a página recarrega com as mensagens novas, este rascunho deixa de aparecer sozinho.
type Vivo = {
  base: number;
  // Muda a cada envio: é o sinal para levar a pergunta nova ao topo da tela.
  chave: number;
  usuario: { texto: string; anexos: string[] } | null;
  partes: ParteTela[];
  confirmacao: Confirmacao[];
  aviso: string | null;
  erro: string | null;
};

// Rolagem herdada: a primeira mensagem de uma conversa nova troca de endereço (/chat para /chat/<id>) e a tela
// é montada de novo. Para o Breno não perder o ponto em que estava lendo, a posição passa de uma para a outra.
const herdada: { id: string | null; topo: number } = { id: null, topo: 0 };

const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
const ACEITOS = ".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.gif";

// Tela do chat (D33, visual da D54): lista de conversas à esquerda; à direita, o painel da conversa, com o modelo
// no topo e o campo de pedido (cliente em foco e anexos) no meio da tela vazia ou no rodapé. A resposta chega em tempo real pela rota /api/chat.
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
  // Renomear a conversa: `null` é o título parado; texto é o campo aberto.
  const [nomeNovo, setNomeNovo] = useState<string | null>(null);
  // Há conversa abaixo do que está na tela: aparece o botão de ir para o fim.
  const [longeDoFim, setLongeDoFim] = useState(false);
  const conteudo = useRef<HTMLDivElement>(null);
  const controle = useRef<AbortController | null>(null);
  const rolagem = useRef<HTMLDivElement>(null);
  const grupo = useRef<HTMLDivElement>(null);
  const campoArquivo = useRef<HTMLInputElement>(null);
  const campoTexto = useRef<HTMLTextAreaElement>(null);

  const aoVivo = vivo && vivo.base === mensagens.length ? vivo : null;
  const aConfirmar = aoVivo ? aoVivo.confirmacao : confirmacao;
  const custoAtual = custo ?? atual?.custoUsd ?? 0;

  // Rolagem: a tela nunca corre atrás do texto que chega. Ao abrir a conversa e ao enviar, a última pergunta
  // vai para o topo e a resposta cresce para baixo; quem rola é o Breno, no ritmo da leitura.
  const idAtual = atual?.id ?? null;
  useEffect(() => {
    const caixa = rolagem.current;
    if (!caixa) return;
    if (herdada.id && herdada.id === idAtual) caixa.scrollTop = herdada.topo;
    else caixa.scrollTop = (grupo.current?.offsetTop ?? 0) - 16;
  }, [idAtual]);
  const temConversa = mensagens.length > 0 || Boolean(aoVivo);
  useEffect(() => {
    const caixa = rolagem.current;
    const dentro = conteudo.current;
    if (!caixa || !dentro) return;
    const olho = new ResizeObserver(() => setLongeDoFim(caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight > 240));
    olho.observe(dentro);
    return () => olho.disconnect();
  }, [idAtual, temConversa]);
  const envio = aoVivo?.usuario ? aoVivo.chave : 0;
  useEffect(() => {
    if (envio)
      rolagem.current?.scrollTo({
        top: (grupo.current?.offsetTop ?? 0) - 16,
        behavior: "smooth",
      });
  }, [envio]);

  const aplicar = (e: EventoChat, conversa: { id: string | null }) => {
    if (e.t === "conversa") conversa.id = e.id;
    else if (e.t === "custo") setCusto(e.total);
    else {
      const agora = performance.now();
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
          // Passo que chega colado no anterior (o Claude pediu vários de uma vez) espera a vez dele para entrar.
          const anterior = v.partes.at(-1);
          const junto = anterior?.tipo === "ferramenta" && anterior.chegou !== undefined && agora - anterior.chegou < 400;
          const atraso = junto ? (anterior.atraso ?? 0) + 160 : 0;
          return { ...v, partes: [...v.partes, { tipo: "ferramenta", id: e.id, rotulo: e.rotulo, estado: "pendente", chegou: agora, atraso }] };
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
    }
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
    herdada.id = null;
    setVivo({
      base: mensagens.length,
      chave: Date.now(),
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
      const resp = await fetch("/api/chat", {
        method: "POST",
        body: form,
        signal: controle.current.signal,
      });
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
      setVivo((v) =>
        v
          ? {
              ...v,
              aviso: parado ? "Resposta parada por você." : v.aviso,
              erro: parado ? v.erro : erro instanceof Error ? erro.message : "Falha no envio.",
            }
          : v,
      );
    } finally {
      controle.current = null;
      setEnviando(false);
      // Conversa nova ganha endereço próprio; conversa aberta recarrega as mensagens guardadas.
      if (!atual && conversa.id) {
        const id = conversa.id;
        herdada.id = id;
        herdada.topo = rolagem.current?.scrollTop ?? 0;
        // Esta tela (/chat) fica guardada pelo Next quando o endereço muda. O rascunho é limpo junto com a troca,
        // senão "Nova conversa" voltaria mostrando a conversa anterior em vez da tela inicial.
        startTransition(() => {
          router.replace(`/chat/${id}`);
          setVivo(null);
          setCusto(null);
        });
      } else router.refresh();
    }
  };

  const escolherArquivos = (lista: FileList | null) => {
    if (!lista) return;
    setArquivos((atuais) => [...atuais, ...Array.from(lista)].slice(0, 10));
    if (campoArquivo.current) campoArquivo.current.value = "";
  };

  const vazio = mensagens.length === 0 && !aoVivo;

  const excluir = (id: string) => {
    if (!window.confirm("Excluir esta conversa e os anexos dela? O que ela criou no sistema continua.")) return;
    iniciarExclusao(() => excluirConversa(id, id !== atual?.id));
  };

  // Uma resposta com ferramentas fica guardada em várias mensagens seguidas do Claude: na tela elas são uma só.
  const turnos: {
    id: number;
    papel: "user" | "assistant";
    partes: ParteTela[];
    custoUsd: number;
    modelo: string | null;
  }[] = [];
  for (const m of mensagens) {
    const anterior = turnos.at(-1);
    if (anterior && anterior.papel === "assistant" && m.papel === "assistant") {
      anterior.partes = [...anterior.partes, ...m.partes];
      anterior.custoUsd += m.custoUsd;
      anterior.modelo = m.modelo ?? anterior.modelo;
    } else turnos.push({ id: m.id, papel: m.papel, partes: m.partes, custoUsd: m.custoUsd, modelo: m.modelo });
  }
  // O que vai embaixo de cada resposta guardada: o modelo que respondeu e quanto ela custou.
  const nota = (t: (typeof turnos)[number]) =>
    t.papel === "assistant" && (t.modelo || t.custoUsd > 0)
      ? [t.modelo ? (modelos.find((m) => m.id === t.modelo)?.nome ?? t.modelo) : null, t.custoUsd > 0 ? usd(t.custoUsd) : null].filter(Boolean).join(" · ")
      : undefined;
  // "Recentes" é a última pergunta em diante; com uma pergunta nova sendo enviada, ela é que abre o grupo.
  const ultimaPergunta = aoVivo?.usuario
    ? turnos.length
    : Math.max(
        0,
        turnos.findLastIndex((t) => t.papel === "user"),
      );
  const anteriores = turnos.slice(0, ultimaPergunta);
  const recentes = turnos.slice(ultimaPergunta);
  // A esfera fica no fim da última resposta da conversa: a que está chegando ou, sem ela, a última guardada.
  const respostaAoVivo = aoVivo && (enviando || aoVivo.partes.length > 0);

  const medirFim = () => {
    const c = rolagem.current;
    if (c) setLongeDoFim(c.scrollHeight - c.scrollTop - c.clientHeight > 240);
  };

  const salvarNome = () => {
    if (!atual || nomeNovo === null) return;
    const nome = nomeNovo.trim();
    setNomeNovo(null);
    if (nome && nome !== atual.titulo) startTransition(() => renomearConversa(atual.id, nome));
  };

  const sugerir = (pedido: string) => {
    setTexto(pedido);
    campoTexto.current?.focus();
  };

  // O campo de pedido: no meio da tela enquanto a conversa está vazia, no rodapé depois.
  const campo = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void enviar();
      }}
      className="rounded-2xl border border-zinc-200 bg-white/80 shadow-lg shadow-zinc-950/5 backdrop-blur transition-colors focus-within:border-sky-400"
    >
      {arquivos.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-4 pt-3">
          {arquivos.map((a, i) => (
            <span key={`${a.name}-${i}`} className="flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs text-zinc-700">
              {a.name}
              <button
                type="button"
                onClick={() => setArquivos((l) => l.filter((_, j) => j !== i))}
                aria-label={`Tirar ${a.name}`}
                className="text-zinc-400 hover:text-red-700"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-3 px-4 pt-3.5">
        <IconeFaisca className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
        <textarea
          ref={campoTexto}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void enviar();
            }
          }}
          rows={vazio ? 3 : 2}
          placeholder="Peça qualquer coisa..."
          aria-label="Pedido"
          className="w-full resize-none bg-transparent leading-relaxed placeholder:text-zinc-400 focus:outline-none"
        />
      </div>
      <div className="flex flex-wrap items-center gap-1 px-2.5 pb-2.5 pt-1">
        <input ref={campoArquivo} type="file" multiple accept={ACEITOS} onChange={(e) => escolherArquivos(e.target.files)} className="hidden" />
        <button
          type="button"
          onClick={() => campoArquivo.current?.click()}
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
          title="PDF, DOCX, TXT, MD, CSV ou imagem (até 10 arquivos)"
        >
          <IconeClipe />
          Anexar
        </button>
        <span className="h-4 w-px bg-zinc-200" />
        <Lista
          estilo="solta"
          className="max-w-52"
          rotulo="Cliente em foco"
          value={clienteId}
          onChange={setClienteId}
          opcoes={[{ valor: "", nome: "Sem cliente em foco" }, ...clientes.map((c) => ({ valor: c.id, nome: c.nome }))]}
        />
        <span className="flex-1" />
        <span className="px-1 text-xs text-zinc-400 max-sm:hidden">Enter envia</span>
        {enviando ? (
          <button
            type="button"
            onClick={() => controle.current?.abort()}
            aria-label="Parar a resposta"
            title="Parar"
            className="grid size-9 place-items-center rounded-full border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
          >
            <IconeParar />
          </button>
        ) : (
          <button
            disabled={!temChave || (!texto.trim() && arquivos.length === 0)}
            aria-label="Enviar"
            title="Enviar"
            className="grid size-9 place-items-center rounded-full bg-acao text-sobre-acao hover:brightness-110 disabled:opacity-35"
          >
            <IconeEnviar />
          </button>
        )}
      </div>
    </form>
  );

  const semChave = !temChave && <p className="text-red-700">Falta a chave ANTHROPIC_API_KEY no arquivo .env.local (veja o README).</p>;

  return (
    <div data-tela-cheia className="flex h-[calc(100vh-4rem)] gap-3 text-sm">
      {/* Conversas */}
      <aside className="flex w-60 shrink-0 flex-col rounded-2xl border border-zinc-200 bg-white p-2.5 max-lg:hidden">
        <Link
          href="/chat"
          className={`flex items-center gap-2 rounded-xl px-3 py-2 font-medium ${atual ? "text-zinc-700 hover:bg-zinc-100" : "bg-zinc-100 text-zinc-900"}`}
        >
          <IconeMais />
          Nova conversa
        </Link>
        <p className="px-3 pb-1.5 pt-5 text-xs text-zinc-500">Conversas</p>
        <nav className="-mr-1.5 flex-1 space-y-0.5 overflow-y-auto pr-1.5">
          {conversas.length === 0 && <p className="px-3 py-1 text-zinc-500">Nenhuma conversa ainda.</p>}
          {conversas.map((c) => (
            // Com o mouse em cima (ou pelo teclado), o ícone da conversa dá lugar ao X de excluir.
            <div key={c.id} className="group/conversa relative">
              <Link
                href={`/chat/${c.id}`}
                title={c.titulo}
                className={`flex items-center gap-2 rounded-xl px-3 py-2 ${c.id === atual?.id ? "bg-zinc-100 font-medium text-zinc-900" : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"}`}
              >
                <IconeChat className="h-4 w-4 shrink-0 opacity-70 group-focus-within/conversa:invisible group-hover/conversa:invisible" />
                <span className="truncate">{c.titulo}</span>
              </Link>
              <button
                type="button"
                disabled={excluindo || enviando}
                onClick={() => excluir(c.id)}
                aria-label={`Excluir a conversa ${c.titulo}`}
                title="Excluir conversa"
                className="absolute left-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-zinc-500 opacity-0 hover:bg-red-50 hover:text-red-700 focus-visible:opacity-100 disabled:cursor-not-allowed group-hover/conversa:opacity-100"
              >
                <IconeX />
              </button>
            </div>
          ))}
        </nav>
      </aside>

      {/* Conversa */}
      <section className="brilho-chat relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <header className="flex flex-wrap items-center gap-2 px-4 py-3">
          <Lista estilo="pilula" rotulo="Modelo" value={modelo} onChange={setModelo} opcoes={modelos.map((m) => ({ valor: m.id, nome: m.nome, nota: m.nota }))} />
          {atual && nomeNovo !== null ? (
            <input
              autoFocus
              value={nomeNovo}
              maxLength={80}
              onChange={(e) => setNomeNovo(e.target.value)}
              onFocus={(e) => e.target.select()}
              onBlur={salvarNome}
              onKeyDown={(e) => {
                if (e.key === "Enter") salvarNome();
                if (e.key === "Escape") setNomeNovo(null);
              }}
              aria-label="Nome da conversa"
              className="min-w-0 flex-1 rounded-full border border-sky-400 bg-white/60 px-4 py-1 text-center font-display text-base font-semibold text-zinc-900 focus:outline-none"
            />
          ) : (
            <h1 className="flex min-w-0 flex-1 justify-center font-display text-base font-semibold text-zinc-700">
              {atual && (
                <button
                  type="button"
                  onClick={() => setNomeNovo(atual.titulo)}
                  title="Renomear a conversa"
                  className="group/nome flex min-w-0 items-center gap-1.5 rounded-full px-3 py-1 hover:bg-zinc-100 hover:text-zinc-900"
                >
                  <span className="truncate">{atual.titulo}</span>
                  <IconeCopy className="h-3.5 w-3.5 shrink-0 opacity-0 group-hover/nome:opacity-70" />
                </button>
              )}
            </h1>
          )}
          <Link
            href="/chat"
            className="flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white/60 px-3 py-1.5 text-zinc-700 hover:bg-zinc-100 lg:hidden"
          >
            <IconeMais />
            Nova
          </Link>
          <span
            className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium tabular-nums text-amber-800"
            title="Custo estimado das chamadas ao Claude nesta conversa"
          >
            {usd(custoAtual)}
          </span>
          {atual && (
            <button
              type="button"
              disabled={excluindo || enviando}
              onClick={() => {
                excluir(atual.id);
              }}
              className="flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white/60 px-3 py-1.5 text-zinc-600 hover:border-red-300 hover:text-red-700 disabled:opacity-50"
            >
              <IconeLixeira />
              Excluir
            </button>
          )}
        </header>

        {vazio ? (
          <div className="flex-1 overflow-y-auto px-4 pb-6">
            <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center gap-3">
              <div className="flex flex-col items-center gap-3 pb-8 pt-2 text-center">
                <Orbe sempre className="size-24" ativo={enviando} pulso={texto.length} />
                <p className="font-display text-3xl font-semibold tracking-tight text-zinc-900">Pronto para criar algo novo?</p>
              </div>
              {semChave}
              <div className="flex flex-wrap gap-2">
                {ATALHOS.map((a) => (
                  <button
                    key={a.nome}
                    type="button"
                    onClick={() => sugerir(a.pedido)}
                    className="rounded-full border border-zinc-200 bg-white/70 px-3.5 py-1.5 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900"
                  >
                    {a.nome}
                  </button>
                ))}
              </div>
              {campo}
              <div className="grid gap-3 pt-1 xl:grid-cols-3">
                {EXEMPLOS.map((e) => (
                  <button
                    key={e.titulo}
                    type="button"
                    onClick={() => sugerir(e.pedido)}
                    className="group flex flex-col rounded-2xl border border-zinc-200 bg-white/70 p-4 text-left hover:border-zinc-300 hover:bg-zinc-100"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium text-zinc-900">{e.titulo}</span>
                      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 group-hover:bg-zinc-200">{e.selo}</span>
                    </span>
                    <span className="mt-2 block text-zinc-500">{e.pedido}</span>
                  </button>
                ))}
              </div>
              <p className="pt-1 text-center text-xs text-zinc-500">
                Cada mensagem é uma chamada paga ao Claude. Coletas, análise, criação de conceitos e escrita pelo fluxo do sistema pedem a sua confirmação antes de rodar.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={rolagem}
              onScroll={(e) => {
                if (herdada.id) herdada.topo = e.currentTarget.scrollTop;
                medirFim();
              }}
              className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4 [container-type:size]"
            >
              <div ref={conteudo} className="mx-auto max-w-3xl space-y-5">
                {anteriores.map((m) => (
                  <Mensagem key={m.id} papel={m.papel} partes={m.partes} nota={nota(m)} aoReusar={sugerir} />
                ))}

                {/* A última pergunta e a resposta dela ocupam pelo menos a altura da tela: assim a pergunta
                    cabe no topo e a resposta tem espaço para crescer sem a tela andar. */}
                <div ref={grupo} className="min-h-[calc(100cqh-2rem)] space-y-5">
                  {recentes.map((m, i) => (
                    <Mensagem key={m.id} papel={m.papel} partes={m.partes} nota={nota(m)} aoReusar={sugerir} ultima={!respostaAoVivo && i === recentes.length - 1} />
                  ))}

                  {aoVivo?.usuario && (
                    <Mensagem
                      papel="user"
                      partes={[
                        ...aoVivo.usuario.anexos.map((nome): ParteTela => ({
                          tipo: "anexo",
                          nome,
                        })),
                        ...(aoVivo.usuario.texto
                          ? [
                              {
                                tipo: "texto",
                                texto: aoVivo.usuario.texto,
                              } as ParteTela,
                            ]
                          : []),
                      ]}
                    />
                  )}
                  {respostaAoVivo && <Mensagem papel="assistant" partes={aoVivo.partes} vivo={enviando} ultima />}
                  {aoVivo?.aviso && <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">{aoVivo.aviso}</p>}
                  {aoVivo?.erro && <p className="rounded-xl bg-red-50 px-3 py-2 text-red-800">{aoVivo.erro}</p>}

                  {!enviando && aConfirmar.length > 0 && (
                    <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4">
                      <p className="font-medium text-amber-950">
                        {aConfirmar.every((c) => c.pago)
                          ? aConfirmar.length === 1
                            ? "Esta ação gasta dinheiro. Confirma?"
                            : "Estas ações gastam dinheiro. Confirma?"
                          : aConfirmar.some((c) => c.pago)
                            ? "Estas ações gastam dinheiro ou mudam dados. Confirma?"
                            : aConfirmar.length === 1
                              ? "Esta ação muda dados. Confirma?"
                              : "Estas ações mudam dados. Confirma?"}
                      </p>
                      <ul className="space-y-1 text-amber-950">
                        {aConfirmar.map((c) => (
                          <li key={c.id} className="whitespace-pre-line">
                            <span className="font-medium">{c.rotulo}.</span> {c.estimativa}
                          </li>
                        ))}
                      </ul>
                      <div className="flex gap-2">
                        <button
                          onClick={() => enviar("confirmar")}
                          className="rounded-full bg-acao px-4 py-1.5 font-medium text-sobre-acao hover:brightness-110"
                        >
                          Confirmar e rodar
                        </button>
                        <button
                          onClick={() => enviar("cancelar")}
                          className="rounded-full border border-zinc-300 bg-white px-4 py-1.5 text-zinc-700 hover:bg-zinc-50"
                        >
                          Não rodar
                        </button>
                      </div>
                      <p className="text-xs text-amber-900">Se você mandar outra mensagem sem confirmar, a ação não roda.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
            {longeDoFim && (
              <button
                type="button"
                onClick={() => rolagem.current?.scrollTo({ top: rolagem.current.scrollHeight, behavior: "smooth" })}
                aria-label="Ir para o fim da conversa"
                title="Ir para o fim"
                className="absolute bottom-3 left-1/2 grid size-9 -translate-x-1/2 animate-entrar place-items-center rounded-full border border-zinc-200 bg-white text-zinc-700 shadow-lg shadow-zinc-950/10 hover:bg-zinc-100 hover:text-zinc-900"
              >
                <IconeEnviar className="h-4 w-4 rotate-180" />
              </button>
            )}
            </div>
            <div className="px-4 pb-4">
              <div className="mx-auto max-w-3xl space-y-2">
                {semChave}
                {campo}
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

// Atalhos e exemplos da conversa vazia: só preenchem o campo, nada é enviado sozinho.
const ATALHOS = [
  {
    nome: "Escrever roteiro",
    pedido: "Escreve um roteiro para o cliente em foco no formato ",
  },
  {
    nome: "Ideias de conceito",
    pedido: "Me dá ideias de conceito para o cliente em foco sobre ",
  },
  {
    nome: "Perguntar da pesquisa",
    pedido: "O que as evidências do cliente em foco dizem sobre ",
  },
];

const EXEMPLOS = [
  {
    titulo: "Roteiro",
    selo: "Escrever",
    pedido: "Escreve um roteiro no formato Clone para a persona 2 do cliente em foco.",
  },
  {
    titulo: "Referência",
    selo: "Guardar",
    pedido: "Guarda este roteiro anexado como referência do formato Depoimento.",
  },
  {
    titulo: "Pesquisa",
    selo: "Perguntar",
    pedido: "O que o público mais reclama dos concorrentes deste cliente?",
  },
];

// Passos de ferramenta de uma resposta, em linha do tempo: um embaixo do outro, com um fio vertical ligando os
// pontos (feito, rodando, erro). Sem caixa. O motivo do erro vem embaixo do passo, em letra de código.
type Ferramenta = Extract<ParteTela, { tipo: "ferramenta" }>;

// `vivo`: a resposta está chegando; cada passo entra com animação, na vez dele.
function Passos({ itens, vivo = false }: { itens: Ferramenta[]; vivo?: boolean }) {
  return (
    <ul className="pb-3 pt-1">
      {itens.map((p, i) => (
        <li key={p.id} className={`relative flex gap-3 pb-4 last:pb-0 ${vivo ? "animate-entrar" : ""}`} style={vivo && p.atraso ? { animationDelay: `${p.atraso}ms` } : undefined}>
          {/* O fio: do ponto deste passo até o do próximo. */}
          {i < itens.length - 1 && <span className="absolute -bottom-1 left-2 top-[1.125rem] w-px -translate-x-1/2 bg-zinc-300" />}
          {/* O ponto: verde (feito), azul pulsando (rodando) ou vermelho (erro), as cores de situação do sistema. */}
          <span className="relative mt-0.5 grid size-4 shrink-0 place-items-center">
            <span
              className={`size-2 rounded-full transition-colors duration-500 ${p.estado === "pendente" ? "animate-pulso bg-sky-600" : p.estado === "erro" ? "bg-red-600" : "bg-emerald-600"}`}
            />
          </span>
          <div className="min-w-0 space-y-1.5">
            <p className={`transition-colors duration-500 ${p.estado === "pendente" ? "text-sky-700" : p.estado === "erro" ? "text-red-700" : "text-zinc-600"}`}>{p.rotulo}</p>
            {p.estado === "erro" && p.detalhe && (
              <code className="inline-block max-w-full break-words rounded-md border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-700">{p.detalhe}</code>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

// `vivo`: a resposta em andamento. A esfera acelera, pulsa com o texto que chega e mostra o que está fazendo.
// `ultima`: a última resposta da conversa. Só ela leva a esfera, sempre se mexendo.
// `nota`: modelo e custo da resposta, ao lado do copiar. `aoReusar`: põe o texto da pergunta de volta no campo.
function Mensagem({
  papel,
  partes,
  vivo = false,
  ultima = false,
  nota,
  aoReusar,
}: {
  papel: "user" | "assistant";
  partes: ParteTela[];
  vivo?: boolean;
  ultima?: boolean;
  nota?: string;
  aoReusar?: (texto: string) => void;
}) {
  const texto = partes
    .filter((p): p is Extract<ParteTela, { tipo: "texto" }> => p.tipo === "texto")
    .map((p) => p.texto)
    .join("\n\n");
  if (papel === "user") {
    const anexos = partes.filter((p) => p.tipo === "anexo");
    return (
      <div className="group flex flex-col items-end gap-1.5">
        {anexos.length > 0 && (
          <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
            {anexos.map((p, i) => (
              <span key={i} className="flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs text-zinc-600">
                <IconeClipe className="h-3.5 w-3.5" />
                {p.tipo === "anexo" ? p.nome : ""}
              </span>
            ))}
          </div>
        )}
        {texto && (
          <div className="max-w-[85%] rounded-3xl rounded-br-lg border border-zinc-200 bg-zinc-100 px-4 py-2.5">
            <p className="whitespace-pre-wrap leading-relaxed">{texto}</p>
          </div>
        )}
        {/* Ações da pergunta: aparecem com o mouse em cima ou pelo teclado. */}
        {texto && (
          <div className="-mt-0.5 flex gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
            <BotaoCopiar texto={texto} rotulo="Copiar a mensagem" />
            {aoReusar && (
              <BotaoIcone rotulo="Editar e mandar de novo (volta para o campo)" onClick={() => aoReusar(texto)}>
                <IconeCopy className="h-4 w-4" />
              </BotaoIcone>
            )}
          </div>
        )}
      </div>
    );
  }
  // Passos seguidos ficam juntos numa linha de pílulas.
  const blocos: ({ tipo: "texto"; texto: string } | { tipo: "passos"; itens: Ferramenta[] })[] = [];
  for (const p of partes) {
    if (p.tipo === "texto") blocos.push({ tipo: "texto", texto: p.texto });
    else if (p.tipo === "ferramenta") {
      const ultimo = blocos.at(-1);
      if (ultimo?.tipo === "passos") ultimo.itens.push(p);
      else blocos.push({ tipo: "passos", itens: [p] });
    }
  }
  // A esfera fica na coluna da esquerda, na altura da última linha da resposta (não da primeira): é onde a
  // conversa parou. A coluna existe em toda resposta, com ou sem esfera, para o texto ficar alinhado.
  return (
    <div className="group space-y-2">
      <div className="flex items-end gap-2.5">
        <div className="flex w-10 shrink-0 translate-y-2.5 justify-center">
          {(ultima || vivo) && <Orbe sempre className="size-10" ativo={vivo} pulso={vivo ? texto.length : 0} />}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          {blocos.map((b, i) =>
            b.tipo === "texto" ? (
              <Markdown key={i} texto={b.texto} vivo={vivo} />
            ) : (
              <Passos key={i} itens={b.itens} vivo={vivo} />
            ),
          )}
          {vivo && <p className="animate-entrar text-zinc-500">{partes.length ? "Trabalhando..." : "Pensando..."}</p>}
        </div>
      </div>
      {texto && !vivo && (
        <div className="ml-[2.75rem] flex items-center gap-2">
          <BotaoCopiar texto={texto} rotulo="Copiar a resposta" />
          {nota && <span className="text-xs text-zinc-400">{nota}</span>}
        </div>
      )}
    </div>
  );
}

// Botão só de ícone, com a dica no passar do mouse.
function BotaoIcone({ rotulo, onClick, children }: { rotulo: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={rotulo} title={rotulo} className="grid size-8 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900">
      {children}
    </button>
  );
}

// Copia o texto e mostra um visto por um instante.
function BotaoCopiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <BotaoIcone
      rotulo={copiado ? "Copiado" : rotulo}
      onClick={() => {
        // Se o navegador recusar (página sem foco, permissão negada), o visto simplesmente não aparece.
        void navigator.clipboard
          .writeText(texto)
          .then(() => {
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1500);
          })
          .catch(() => {});
      }}
    >
      {copiado ? <IconeFeito className="h-4 w-4 text-emerald-600" /> : <IconeCopiar />}
    </BotaoIcone>
  );
}

// Negrito e código dentro de uma linha.
function emLinha(texto: string): ReactNode[] {
  return texto.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((pedaco, i) => {
    if (pedaco.startsWith("**") && pedaco.endsWith("**") && pedaco.length > 4) return <strong key={i}>{pedaco.slice(2, -2)}</strong>;
    if (pedaco.startsWith("`") && pedaco.endsWith("`") && pedaco.length > 2) {
      return (
        <code key={i} className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.85em]">
          {pedaco.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={i}>{pedaco}</Fragment>;
  });
}

// Markdown simples, o bastante para as respostas do chat: títulos, listas, negrito, código e linha divisória.
// `vivo`: o texto está chegando; cada parágrafo, título ou item de lista novo entra com animação.
function Markdown({ texto, vivo = false }: { texto: string; vivo?: boolean }) {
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
        <Tag key={blocos.length} className={`space-y-1.5 pl-5 leading-relaxed marker:text-zinc-400 ${lista.ordenada ? "list-decimal" : "list-disc"}`}>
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
        <pre key={blocos.length} className="overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-xs leading-relaxed">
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
  return <div className={`space-y-3 ${vivo ? "[&>*]:animate-entrar [&_li]:animate-entrar" : ""}`}>{blocos}</div>;
}
