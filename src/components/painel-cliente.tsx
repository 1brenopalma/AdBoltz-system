"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition, type ReactNode, type RefObject } from "react";
import { AvatarPersona } from "@/components/avatar-persona";
import { LinhaApoioPersona } from "@/components/apoio-persona";
import { Pago, Selo, SeloForca, SeloHipotese, TituloSecao } from "@/components/bloco";
import { Lista } from "@/components/lista";
import { SINAIS_COMPRA, TIPOS_MOTIVACAO, type ApoioPersona } from "@/lib/apoio-persona";
import { perfilDaPersona, textoDoPerfil } from "@/lib/avatar-tipos";
import { IconeAlerta, IconeChat, IconeCopy } from "@/components/icones";

// Painel do cliente (D76): personas em cartões, dores, desejos e objeções em três colunas e as reclamações nos alertas.
// Clicar num cartão abre a gaveta lateral para editar, com as evidências que sustentam o item.

export type EvidenciaLigada = { id: string; codigo: string | null; url: string; titulo: string | null; trecho: string; fonte: string };
// Toda evidência do cliente, curta, para a busca da gaveta (acrescentar uma fala que a ligação não achou).
export type EvidenciaBusca = { id: string; fonte: string; titulo: string | null; trecho: string };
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
  // Nasceu do público nas palavras do cliente (só nas sugeridas com o campo preenchido).
  doPublicoCliente: boolean | null;
  // Produto da ficha a que está ligada (sugerida com produto em foco).
  produtoNome: string | null;
  // Força antes da última ligação de evidências.
  forcaAnterior: string | null;
  compraIds: string[];
  // Avatar do banco (D76); nulo = o desenho montado pelo id.
  avatarId: string | null;
  avatarUrl: string | null;
  // Nome fictício (D76), só para mostrar; o `nome` (o resumo) continua a chave.
  nomeFicticio: string | null;
  nomeFicticioEditado: boolean;
};
type AvatarDoBanco = { id: string; url: string };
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
  forcaAnterior: string | null;
  // D79: item sem evidência (vira motivo só em exploração), as personas ligadas (proposta = sugerida pelo "Ligar com o
  // Claude", esperando aprovação) e o item novo proposto junto de uma persona proposta.
  hipotese: boolean;
  personas: { id: string; proposta: boolean; porque: string | null }[];
  proposta?: boolean;
};
type Arquivado = { id: string; nome: string; forca: string; quando: string };

type Acoes = {
  salvarPersona: (id: string, form: FormData) => Promise<string | void>;
  criarPersona: (form: FormData) => Promise<string | void>;
  aprovarPersona: (id: string) => Promise<void>;
  descartarPersona: (id: string) => Promise<void>;
  aprovarTodasPropostas: () => Promise<number>;
  descartarTodasPropostas: () => Promise<number>;
  recuperarPersona: (id: string) => Promise<void>;
  ativarPersona: (id: string, ativa: boolean) => Promise<void>;
  arquivarPersona: (id: string) => Promise<void>;
  reativarPersona: (id: string) => Promise<void>;
  excluirPersona: (id: string) => Promise<void>;
  substituirPersonas: () => Promise<void>;
  refazerPersonas: () => Promise<void>;
  salvarItem: (id: string, form: FormData) => Promise<string | void>;
  criarItem: (tipo: ItemPainel["tipo"], form: FormData) => Promise<string | void>;
  arquivarItem: (id: string) => Promise<void>;
  reativarItem: (id: string) => Promise<void>;
  excluirItem: (id: string) => Promise<void>;
  substituirItens: () => Promise<void>;
  // Ligação de evidências (D76): pela busca paga, ou à mão (sem custo).
  procurarEvidencias: (alvo: { tipo: "persona" | "item"; id: string }) => Promise<string>;
  definirEvidenciasPersona: (id: string, ids: string[], compra: string[]) => Promise<void>;
  definirEvidenciasItem: (id: string, ids: string[]) => Promise<void>;
  // Troca do avatar pela gaveta (D76): um do banco ou nulo (o desenho).
  definirAvatar: (personaId: string, avatarId: string | null) => Promise<string | void>;
  definirNomeFicticio: (personaId: string, nome: string) => Promise<void>;
  // Itens ligados a personas (D79).
  ligarItem: (itemId: string, personaId: string) => Promise<void>;
  desligarItem: (itemId: string, personaId: string) => Promise<void>;
  aprovarLigacao: (itemId: string, personaId: string) => Promise<void>;
  aprovarTodasLigacoes: () => Promise<number>;
};
// Custo de procurar as evidências de um item, e por que não dá (sem chave, outra execução rodando, sem evidências).
type Ligacao = { porItem: number; bloqueio?: string };

// Uma parte do Público (D76, 2026-12-03: "Aprovadas" e "Para revisar"), com o seu próprio recolher: 3 fileiras
// inteiras e a 4ª pela metade sob um degradê, com "Ver mais (N)"; aberta, "Ver menos" no fim, que volta ao título da
// parte. A persona aberta na gaveta ou a que acabou de ser aprovada (realceId) que estiver escondida abre a parte; a
// aprovada rola para a vista se ficou fora dela. Cada cartão ocupa 5 linhas da grade (subgrid; ver o cartão).
function GradePersonas({
  lista,
  tituloId,
  abertoId,
  realceId,
  cartao,
}: {
  lista: PersonaPainel[];
  tituloId: string;
  abertoId: string | null;
  realceId: string | null;
  cartao: (p: PersonaPainel) => ReactNode;
}) {
  const [expandido, setExpandido] = useState(false);
  const grade = useRef<HTMLUListElement>(null);
  const corte = useCorteDaGrade(grade, lista.length, !expandido);
  const limite = corte ? corte.colunas * FILEIRAS_A_MOSTRA : Infinity;
  const sobra = corte ? Math.max(0, lista.length - limite) : 0;
  const escondida = (id: string | null) => id !== null && lista.findIndex((p) => p.id === id) >= limite;
  if (!expandido && (escondida(abertoId) || escondida(realceId))) setExpandido(true);
  const recolhido = !expandido;
  const presente = realceId !== null && lista.some((p) => p.id === realceId);
  useEffect(() => {
    if (!presente || !realceId) return;
    const el = grade.current?.querySelector(`[data-persona="${realceId}"]`);
    if (!el) return;
    const caixa = el.getBoundingClientRect();
    if (caixa.top < 0 || caixa.bottom > window.innerHeight) {
      el.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }, [presente, realceId, expandido]);
  const verMenos = () => {
    setExpandido(false);
    document.getElementById(tituloId)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <>
      <div className="relative">
        <ul
          ref={grade}
          // Sem espaço vertical na grade: cada cartão ocupa 5 linhas dela (subgrid) e o vão entre fileiras é o pb-4 do li.
          className={`relative grid gap-x-4 gap-y-0 sm:grid-cols-2 lg:grid-cols-3 largo:grid-cols-4 ${recolhido ? "overflow-hidden" : ""}`}
          // Antes da primeira medida (a página vem do servidor sem saber as colunas), um corte aproximado.
          style={recolhido ? { maxHeight: corte ? (sobra > 0 ? corte.altura : undefined) : "36rem" } : undefined}
        >
          {lista.map((p, indice) => (
            // Alinhamento por fileira (D77): cada cartão ocupa 5 linhas da grade (nome, resumo, linha fina, selos, faixa
            // da proposta) e os filhos usam subgrid, então cada parte tem a altura da maior daquela fileira. O cartão
            // normal ocupa só as 4 primeiras: não estica até a faixa de Aprovar e Descartar da proposta vizinha.
            <li
              key={p.id}
              data-persona={p.id}
              inert={recolhido && sobra > 0 && corte !== null && indice >= limite}
              className="row-span-5 grid min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-subgrid gap-y-0 pb-4"
            >
              {cartao(p)}
            </li>
          ))}
        </ul>
        {recolhido && corte && sobra > 0 && (
          // Degradê do transparente até o fundo do Painel (zinc-50, que inverte no escuro) sobre a metade da 4ª fileira.
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center bg-linear-to-b from-zinc-50/0 via-zinc-50/80 to-zinc-50"
            style={{ height: corte.metade + 16 }}
          >
            <button
              type="button"
              onClick={() => setExpandido(true)}
              aria-expanded={false}
              className="pointer-events-auto rounded-full border border-zinc-300 bg-white px-4 py-1.5 text-sm font-medium text-zinc-800 shadow-sm hover:bg-zinc-100"
            >
              Ver mais ({sobra})
            </button>
          </div>
        )}
      </div>
      {!recolhido && corte && sobra > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={verMenos}
            aria-expanded
            className="rounded-full border border-zinc-300 px-4 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
          >
            Ver menos
          </button>
        </div>
      )}
    </>
  );
}

// "Aprovar todas" e "Descartar todas" no topo de "Para revisar" (D76, 2026-12-03): pílulas neutras, cada uma com a
// confirmação que diz quantas e o que acontece.
function AcoesEmLote({ quantas, pendente, aprovar, descartar }: { quantas: number; pendente: boolean; aprovar: () => void; descartar: () => void }) {
  const [confirmando, setConfirmando] = useState<"aprovar" | "descartar" | null>(null);
  const PILULA = "rounded-full border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50";
  if (confirmando) {
    const texto =
      confirmando === "aprovar"
        ? `Aprovar as ${quantas} propostas? Elas viram personas ativas e passam a entrar na criação de conceitos.`
        : `Descartar as ${quantas} propostas? Elas saem do Painel e ficam em "ver descartadas", de onde podem ser recuperadas; o "Sugerir personas" não as propõe de novo.`;
    return (
      <div className="flex max-w-xl flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700">
        <span className="min-w-0 flex-1 basis-64">{texto}</span>
        <button
          type="button"
          disabled={pendente}
          onClick={() => {
            setConfirmando(null);
            if (confirmando === "aprovar") aprovar();
            else descartar();
          }}
          className={confirmando === "aprovar" ? "rounded-full bg-acao px-3 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50" : PILULA}
        >
          {confirmando === "aprovar" ? `Aprovar ${quantas}` : `Descartar ${quantas}`}
        </button>
        <button type="button" onClick={() => setConfirmando(null)} className="rounded-full px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100">
          Cancelar
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={pendente} onClick={() => setConfirmando("aprovar")} className={PILULA}>
        Aprovar todas
      </button>
      <button type="button" disabled={pendente} onClick={() => setConfirmando("descartar")} className={PILULA}>
        Descartar todas
      </button>
    </div>
  );
}

// Nomes da força (o selo, com cor e ícone, é o SeloForca de bloco.tsx).
const FORCA: Record<string, { nome: string }> = {
  alta: { nome: "força alta" },
  media: { nome: "força média" },
  baixa: { nome: "força baixa" },
};
const nomeCurtoForca = (f: string) => (FORCA[f]?.nome ?? f).replace("força ", "");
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

function assinarEndereco(f: () => void) {
  window.addEventListener("hashchange", f);
  return () => window.removeEventListener("hashchange", f);
}
// "persona:<id>" ou "item:<id>" (o resto do endereço, sem o #). Outro # (como o #coletar do painel da coleta): nada.
function abertoDoEndereco(endereco: string): Aberto {
  const [tipo, id] = endereco.split(":");
  if (!id) return null;
  return tipo === "persona" ? { tipo: "persona", id } : tipo === "item" ? { tipo: "item", id } : null;
}

const NOME_FONTE: Record<string, string> = {
  publico: "fala do público",
  material: "material do cliente",
  site_cliente: "site do cliente",
  concorrente: "concorrente",
  anuncio_meta: "anúncio",
  noticia: "notícia",
  mercado: "mercado",
};

// Público recolhido (D76): 3 fileiras inteiras e a 4ª pela metade, sob um degradê. Conta por fileira, não por cartão:
// as colunas vêm da grade (1 a 4, conforme a largura). Mede de novo quando a grade ou um cartão muda de tamanho.
const FILEIRAS_A_MOSTRA = 3;
type Corte = { colunas: number; altura: number; metade: number };

function useCorteDaGrade(grade: RefObject<HTMLUListElement | null>, total: number, recolhido: boolean): Corte | null {
  const [corte, setCorte] = useState<Corte | null>(null);
  useLayoutEffect(() => {
    const ul = grade.current;
    if (!ul || !recolhido) return;
    const medir = () => {
      const colunas = getComputedStyle(ul).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
      const quarta = ul.children[colunas * FILEIRAS_A_MOSTRA] as HTMLElement | undefined;
      const metade = quarta ? quarta.offsetHeight / 2 : 0;
      setCorte({ colunas, altura: quarta ? quarta.offsetTop + metade : 0, metade });
    };
    // O ResizeObserver chama uma vez ao começar a observar, antes de a tela ser pintada.
    const vigia = new ResizeObserver(medir);
    vigia.observe(ul);
    for (const li of Array.from(ul.children)) vigia.observe(li);
    return () => vigia.disconnect();
  }, [grade, total, recolhido]);
  return corte;
}

function usos(n: number, feminino: boolean) {
  return n === 0 ? (feminino ? "nunca usada" : "nunca usado") : `${n} ${n === 1 ? "conceito" : "conceitos"}`;
}

export function PainelCliente({
  personas,
  personasArquivadas,
  personasDescartadas,
  pendenciaPersonas,
  itens,
  itensPropostos,
  itensArquivados,
  pendenciaItens,
  ligarComClaude,
  niveis,
  avatares,
  refazer,
  ligacao,
  todasEvidencias,
  resumo,
  blocos,
  alertas,
  acoes,
}: {
  personas: PersonaPainel[];
  personasArquivadas: Arquivado[];
  // Propostas do "Sugerir personas" descartadas (D76): guardadas para não voltarem, com "Recuperar".
  personasDescartadas: Arquivado[];
  pendenciaPersonas: { novas: number; editadas: number; criadoEm: string } | null;
  itens: ItemPainel[];
  // Itens novos propostos junto de personas propostas (D79): aparecem só na gaveta da persona.
  itensPropostos: ItemPainel[];
  // Botão "Ligar com o Claude" (D79, pago, com a estimativa), montado no servidor; nulo sem item sem persona.
  ligarComClaude: ReactNode;
  itensArquivados: (Arquivado & { tipo: ItemPainel["tipo"] })[];
  pendenciaItens: { editados: number; criadoEm: string } | null;
  niveis: readonly string[];
  // Banco de avatares (D76), para a troca na gaveta.
  avatares: AvatarDoBanco[];
  refazer: { maximo: number; evidencias: number; desabilitado?: string } | null;
  ligacao: Ligacao;
  todasEvidencias: EvidenciaBusca[];
  // Blocos montados no servidor: o resumo da pesquisa (antes dos alertas) e os outros do rodapé (depois).
  resumo: ReactNode;
  blocos: ReactNode;
  // Avisos que entram no cartão de alertas além das reclamações (cliente sem material próprio, por exemplo).
  alertas: ReactNode;
  acoes: Acoes;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todas");
  // A gaveta da persona ou do item fica no endereço (#persona:<id>, #item:<id>, D76): recarregar mantém, "voltar"
  // fecha e um link pode abrir direto o cartão. As gavetas de criar ficam só na tela.
  const endereco = useSyncExternalStore(assinarEndereco, () => decodeURIComponent(window.location.hash.slice(1)), () => "");
  const [criando, setCriando] = useState<Aberto>(null);
  const aberto: Aberto = criando ?? abertoDoEndereco(endereco);
  const setAberto = (a: Aberto) => {
    if (a?.tipo === "persona" || a?.tipo === "item") {
      setCriando(null);
      window.history.pushState(null, "", `#${a.tipo}:${a.id}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      return;
    }
    setCriando(a);
    if (abertoDoEndereco(decodeURIComponent(window.location.hash.slice(1)))) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
  };
  const [erro, setErro] = useState<string | null>(null);
  // O que a ação disse (ex.: "Salvo. Procurando as evidências..."): fica no topo e na gaveta.
  const [info, setInfo] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const rodar = (f: () => Promise<unknown>, fechar = false) =>
    iniciar(async () => {
      try {
        setErro(null);
        setInfo(null);
        const r = await f();
        if (typeof r === "string") setInfo(r);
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
  // Duas partes no Público (D76, 2026-12-03): as aprovadas (ativas e, no fim, as desativadas) e as propostas para revisar.
  const aprovadas = [...visiveis.filter((p) => !p.proposta && p.ativa), ...visiveis.filter((p) => !p.proposta && !p.ativa)];
  const paraRevisar = visiveis.filter((p) => p.proposta);
  // Persona que acabou de ser aprovada: entra em "Aprovadas" com a borda azul por 1,5 s (e a parte abre e rola até ela).
  const [realce, setRealce] = useState<string | null>(null);
  useEffect(() => {
    if (!realce) return;
    const relogio = setTimeout(() => setRealce(null), 1500);
    return () => clearTimeout(relogio);
  }, [realce]);
  const aprovar = (id: string, fechar = false) =>
    rodar(async () => {
      await acoes.aprovarPersona(id);
      setRealce(id);
    }, fechar);
  const abertoId = aberto?.tipo === "persona" ? aberto.id : null;
  // D79: quais personas têm item ligado, os itens sem persona e as ligações propostas.
  const motivosItens = itens.filter((i) => i.tipo !== "reclamacao");
  const temItens = motivosItens.length > 0;
  const comItens = new Set(motivosItens.flatMap((i) => i.personas.filter((x) => !x.proposta).map((x) => x.id)));
  const semPersona = motivosItens.filter((i) => !i.personas.some((x) => !x.proposta)).length;
  const ligacoesPropostas = itens.reduce((n, i) => n + i.personas.filter((x) => x.proposta).length, 0);
  const [soSemPersona, setSoSemPersona] = useState(false);
  const personaPorId = new Map(personas.map((p) => [p.id, p]));
  const cartao = (p: PersonaPainel) => (
    <div
      className={`grid min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-subgrid gap-y-0 rounded-2xl border bg-white transition-colors duration-700 ${p.proposta ? "row-span-5" : "row-span-4"} ${
        abertoId === p.id || realce === p.id
          ? "border-sky-500 ring-1 ring-sky-500"
          : p.proposta
            ? "border-dashed border-zinc-300 hover:border-zinc-400"
            : "border-zinc-200 hover:border-zinc-400"
      } ${p.ativa || p.proposta ? "" : "opacity-60"}`}
    >
      <button
        type="button"
        onClick={() => setAberto({ tipo: "persona", id: p.id })}
        className="row-span-4 grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)] grid-rows-subgrid gap-x-3 gap-y-0 rounded-2xl p-3.5 text-left"
      >
        <span className="row-span-2">
          <AvatarPersona id={p.id} src={p.avatarUrl} tamanho={56} />
        </span>
        {/* Nome numa linha; as contagens, pequenas e em cinza, no canto superior direito. */}
        <span className="flex items-baseline gap-2 pt-0.5">
          <span className="min-w-0 flex-1 truncate leading-snug font-semibold text-zinc-900">{p.nomeFicticio ?? p.nome}</span>
          <span className="flex shrink-0 items-center gap-2 text-xs text-zinc-500 tabular-nums">
            <span
              className="inline-flex items-center gap-1"
              title={`${p.evidencias.length} ${p.evidencias.length === 1 ? "evidência ligada" : "evidências ligadas"}, ${p.apoio.publico} do público`}
            >
              <IconeChat className="h-3.5 w-3.5" />
              {p.evidencias.length}
            </span>
            <span className="inline-flex items-center gap-1" title={usos(p.conceitos, true)}>
              <IconeCopy className="h-3.5 w-3.5" />
              {p.conceitos}
            </span>
          </span>
        </span>
        {/* Sempre o espaço de 2 linhas, cortando na 2ª. */}
        <span className="mt-0.5 line-clamp-2 h-[2lh] text-sm leading-snug text-zinc-500">{p.nomeFicticio ? p.nome : p.motivacao || p.quem}</span>
        <span aria-hidden className="col-span-full mt-3 mb-2.5 border-t border-zinc-200" />
        {/* Só os selos, sempre com texto (D77): quebram de linha quando não cabem. */}
        <span className="col-span-full flex flex-wrap content-start items-start gap-1.5">
          <SeloForca forca={p.forca} />
          {p.hipotese && <SeloHipotese />}
          {p.proposta && (
            <Selo tom="roxo" icone="proposta">
              proposta
            </Selo>
          )}
          {p.doPublicoCliente && (
            <Selo tom="cinza" icone="cliente">
              do público do cliente
            </Selo>
          )}
          {!p.proposta && temItens && !comItens.has(p.id) && (
            <Selo tom="ambar" icone="atencao" title="Sem dor, desejo ou objeção ligada: não entra nos conceitos até ter pelo menos um">
              sem item ligado
            </Selo>
          )}
          {!p.ativa && !p.proposta && (
            <Selo tom="cinza" icone="desativada">
              desativada
            </Selo>
          )}
        </span>
      </button>
      {p.proposta && (
        <span className="flex items-center gap-2 border-t border-dashed border-zinc-300 px-3.5 py-2.5">
          <button
            type="button"
            disabled={pendente}
            onClick={() => aprovar(p.id)}
            className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
          >
            Aprovar
          </button>
          <button
            type="button"
            disabled={pendente}
            onClick={() => rodar(() => acoes.descartarPersona(p.id))}
            className="rounded-full border border-zinc-200 px-3 py-1 text-sm text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
          >
            Descartar
          </button>
          {p.produtoNome && (
            <span className="ml-auto min-w-0 truncate text-xs text-zinc-500" title={p.produtoNome}>
              {p.produtoNome}
            </span>
          )}
        </span>
      )}
    </div>
  );

  const reclamacoes = itens.filter((i) => i.tipo === "reclamacao");
  const persona = aberto?.tipo === "persona" ? personas.find((p) => p.id === aberto.id) : undefined;
  const item = aberto?.tipo === "item" ? itens.find((i) => i.id === aberto.id) : undefined;

  return (
    <div className="space-y-8">
      {erro && !aberto && <p className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-700">{erro}</p>}
      {info && !aberto && <p className="rounded-xl bg-sky-100 px-3 py-2 text-sm text-sky-800">{info}</p>}

      <section className="space-y-4" aria-labelledby="titulo-publico">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <TituloSecao id="titulo-publico" titulo="Público">
            {personas.filter((p) => p.ativa).length} ativas{contagem.proposta ? ` · ${contagem.proposta} propostas` : ""}
          </TituloSecao>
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

        {visiveis.length === 0 && (
          <p className="rounded-2xl border border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-500">
            {personas.length === 0 ? "Nenhuma persona ainda. Elas saem da análise, que roda no fim da coleta." : "Nenhuma persona neste filtro."}
          </p>
        )}

        {aprovadas.length > 0 && (
          <div className="space-y-3">
            <TituloSecao id="titulo-aprovadas" titulo={`Aprovadas (${aprovadas.length})`} nivel={3} />
            <GradePersonas lista={aprovadas} tituloId="titulo-aprovadas" abertoId={abertoId} realceId={realce} cartao={cartao} />
          </div>
        )}

        {paraRevisar.length > 0 && (
          <div className="space-y-3">
            <TituloSecao
              id="titulo-revisar"
              titulo={`Para revisar (${paraRevisar.length})`}
              nivel={3}
              lado={
                <AcoesEmLote
                  quantas={paraRevisar.length}
                  pendente={pendente}
                  aprovar={() => rodar(acoes.aprovarTodasPropostas)}
                  descartar={() => rodar(acoes.descartarTodasPropostas)}
                />
              }
            >
              Sugeridas pelo Claude. Só entram nos conceitos depois de aprovadas.
            </TituloSecao>
            <GradePersonas lista={paraRevisar} tituloId="titulo-revisar" abertoId={abertoId} realceId={null} cartao={cartao} />
          </div>
        )}

        <div className="flex flex-wrap items-start gap-3">
          {refazer && <RefazerPersonas refazer={refazer} editadas={personas.filter((p) => p.editada).length} pendente={pendente} acao={() => rodar(acoes.refazerPersonas)} />}
          {personasArquivadas.length > 0 && (
            <Arquivados titulo="Personas arquivadas" lista={personasArquivadas} pendente={pendente} reativar={(id) => rodar(() => acoes.reativarPersona(id))} />
          )}
          {personasDescartadas.length > 0 && (
            <Descartadas lista={personasDescartadas} pendente={pendente} recuperar={(id) => rodar(() => acoes.recuperarPersona(id))} />
          )}
        </div>
      </section>

      <section className="space-y-4" aria-labelledby="titulo-motivos">
        <TituloSecao
          id="titulo-motivos"
          titulo="Dores, desejos e objeções"
          lado={
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar itens">
              {[
                { chave: false, nome: "Todos", n: motivosItens.length },
                { chave: true, nome: "Sem persona", n: semPersona },
              ].map((f) => (
                <button
                  key={String(f.chave)}
                  type="button"
                  aria-pressed={soSemPersona === f.chave}
                  onClick={() => setSoSemPersona(f.chave)}
                  className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
                    soSemPersona === f.chave ? "bg-zinc-900 font-medium text-white" : "border border-zinc-200 text-zinc-600 hover:bg-zinc-100"
                  }`}
                >
                  {f.nome} <span className={soSemPersona === f.chave ? "text-zinc-300" : "text-zinc-400"}>{f.n}</span>
                </button>
              ))}
            </div>
          }
        >
          {motivosItens.length} itens · cada um vale para as personas ligadas a ele; os de força alta e média viram motivos dos conceitos
        </TituloSecao>
        {(ligarComClaude || ligacoesPropostas > 0) && (
          <div className="flex flex-wrap items-start gap-3">
            {ligacoesPropostas > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-zinc-300 px-3 py-2 text-sm text-zinc-700">
                <span>
                  {ligacoesPropostas} {ligacoesPropostas === 1 ? "ligação sugerida" : "ligações sugeridas"} pelo Claude esperando você (avatar tracejado no cartão).
                </span>
                <button
                  type="button"
                  disabled={pendente}
                  onClick={() => {
                    if (window.confirm(`Aprovar as ${ligacoesPropostas} ligações sugeridas? Os itens passam a valer como motivos dessas personas.`)) rodar(acoes.aprovarTodasLigacoes);
                  }}
                  className="rounded-full border border-zinc-200 px-3 py-1 text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                >
                  Aprovar todas
                </button>
              </div>
            )}
            {ligarComClaude}
          </div>
        )}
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
            const daColuna = itens.filter((i) => i.tipo === c.tipo && (!soSemPersona || !i.personas.some((x) => !x.proposta)));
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
                  <CartaoItem
                    key={i.id}
                    i={i}
                    personas={i.personas.map((x) => ({ ...x, p: personaPorId.get(x.id) })).filter((x): x is typeof x & { p: PersonaPainel } => Boolean(x.p))}
                    ativo={aberto?.tipo === "item" && aberto.id === i.id}
                    abrir={() => setAberto({ tipo: "item", id: i.id })}
                  />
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

      <section className="space-y-4" aria-labelledby="titulo-resumo">
        <TituloSecao id="titulo-resumo" titulo="Resumo da pesquisa">
          o que a análise concluiu e as reclamações contra o cliente
        </TituloSecao>
        {/* Resumo largo (leitura confortável) e Alertas numa coluna estreita ao lado, as duas da mesma altura (D76). */}
        <div className="grid gap-4 lg:grid-cols-5">
        <div className="flex flex-col lg:col-span-3">{resumo}</div>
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
            <ul className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200">
              {reclamacoes.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => setAberto({ tipo: "item", id: i.id })}
                    className={`flex w-full flex-col gap-1.5 px-3 py-2.5 text-left transition-colors hover:bg-zinc-50 ${aberto?.tipo === "item" && aberto.id === i.id ? "bg-sky-50" : ""}`}
                  >
                    <span className="line-clamp-2 text-sm leading-snug font-medium text-zinc-900">{i.titulo}</span>
                    <span className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <SeloForca forca={i.forca} nome={nomeCurtoForca(i.forca)} />
                      {i.evidencias.length} {i.evidencias.length === 1 ? "evidência" : "evidências"}
                      {i.editado && <span>· editado</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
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
          {info && <p className="rounded-xl bg-sky-100 px-3 py-2 text-sm text-sky-800">{info}</p>}
          {persona && (
            <EditarPersona
              key={persona.id}
              p={persona}
              niveis={niveis}
              avatares={avatares}
              trocarAvatar={(avatarId) => rodar(() => acoes.definirAvatar(persona.id, avatarId))}
              renomear={(nome) => rodar(() => acoes.definirNomeFicticio(persona.id, nome))}
              pendente={pendente}
              ligacao={ligacao}
              todas={todasEvidencias}
              procurar={() => rodar(() => acoes.procurarEvidencias({ tipo: "persona", id: persona.id }))}
              definir={(ids, compra) => rodar(() => acoes.definirEvidenciasPersona(persona.id, ids, compra))}
              itensDela={
                <ItensDaPersona
                  p={persona}
                  itens={[...itens, ...itensPropostos]}
                  pendente={pendente}
                  ligar={(itemId) => rodar(() => acoes.ligarItem(itemId, persona.id))}
                  desligar={(itemId) => rodar(() => acoes.desligarItem(itemId, persona.id))}
                  aprovar={(itemId) => rodar(() => acoes.aprovarLigacao(itemId, persona.id))}
                />
              }
              aprovar={() => aprovar(persona.id, true)}
              descartar={() => rodar(() => acoes.descartarPersona(persona.id), true)}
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
              ligacao={ligacao}
              todas={todasEvidencias}
              personasDele={
                <PersonasDoItem
                  i={item}
                  personas={personas}
                  pendente={pendente}
                  ligar={(personaId) => rodar(() => acoes.ligarItem(item.id, personaId))}
                  desligar={(personaId) => rodar(() => acoes.desligarItem(item.id, personaId))}
                  aprovar={(personaId) => rodar(() => acoes.aprovarLigacao(item.id, personaId))}
                />
              }
              procurar={() => rodar(() => acoes.procurarEvidencias({ tipo: "item", id: item.id }))}
              definir={(ids) => rodar(() => acoes.definirEvidenciasItem(item.id, ids))}
              salvar={(form) => rodar(() => acoes.salvarItem(item.id, form))}
              arquivar={() => rodar(() => acoes.arquivarItem(item.id), true)}
              excluir={() => rodar(() => acoes.excluirItem(item.id), true)}
            />
          )}
          {aberto.tipo === "nova-persona" && <NovaPersona niveis={niveis} pendente={pendente} ligacao={ligacao} criar={(form) => rodar(() => acoes.criarPersona(form), true)} />}
          {aberto.tipo === "novo-item" && (
            <FormItem key={aberto.de} tipo={aberto.de} pendente={pendente} ligacao={ligacao} rotulo="Criar" enviar={(form) => rodar(() => acoes.criarItem(aberto.de, form), true)} />
          )}
          {(aberto.tipo === "persona" && !persona) || (aberto.tipo === "item" && !item) ? <p className="text-sm text-zinc-500">Este item não existe mais.</p> : null}
        </Gaveta>
      )}
    </div>
  );
}

// Cartão do item: título, selos e, embaixo, os avatares das personas ligadas (D79; tracejado = ligação sugerida, esperando
// aprovação); sem persona, o aviso.
function CartaoItem({
  i,
  personas,
  ativo,
  abrir,
}: {
  i: ItemPainel;
  personas: { id: string; proposta: boolean; p: PersonaPainel }[];
  ativo: boolean;
  abrir: () => void;
}) {
  const valem = personas.filter((x) => !x.proposta);
  const mostrar = personas.slice(0, 6);
  return (
    <button
      type="button"
      onClick={abrir}
      className={`flex w-full flex-col gap-2 rounded-xl border bg-zinc-50 p-3 text-left transition-colors hover:border-sky-300 ${ativo ? "border-sky-500 ring-1 ring-sky-500" : "border-zinc-200"}`}
    >
      <span className="text-sm leading-snug font-medium text-zinc-900">{i.titulo}</span>
      <span className="flex items-center gap-1.5">
        {mostrar.map((x) => (
          <span
            key={x.id}
            title={`${x.p.nomeFicticio ? `${x.p.nomeFicticio} · ` : ""}${x.p.nome}${x.proposta ? " (sugerida, esperando aprovação)" : ""}`}
            className={`rounded-full ${x.proposta ? "opacity-60 outline-1 outline-offset-1 outline-zinc-400 outline-dashed" : ""}`}
          >
            <AvatarPersona id={x.p.id} src={x.p.avatarUrl} tamanho={22} />
          </span>
        ))}
        {personas.length > mostrar.length && <span className="text-xs text-zinc-500">+{personas.length - mostrar.length}</span>}
        {valem.length === 0 && i.tipo !== "reclamacao" && (
          <span className="flex items-center gap-1 text-xs text-zinc-500">
            <IconeAlerta className="h-3.5 w-3.5 text-amber-500" />
            sem persona: não vira motivo
          </span>
        )}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        <SeloForca forca={i.forca} nome={nomeCurtoForca(i.forca)} />
        {i.hipotese && <SeloHipotese />}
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
      className="fixed inset-0 z-(--camada-painel) flex justify-end bg-[rgb(8_8_10/0.45)] backdrop-blur-[2px]"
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
  avatares,
  trocarAvatar,
  renomear,
  pendente,
  ligacao,
  todas,
  procurar,
  definir,
  itensDela,
  aprovar,
  descartar,
  salvar,
  ativar,
  arquivar,
  excluir,
}: {
  itensDela: ReactNode;
  p: PersonaPainel;
  niveis: readonly string[];
  avatares: AvatarDoBanco[];
  trocarAvatar: (avatarId: string | null) => void;
  renomear: (nome: string) => void;
  pendente: boolean;
  ligacao: Ligacao;
  todas: EvidenciaBusca[];
  procurar: () => void;
  definir: (ids: string[], compra: string[]) => void;
  aprovar: () => void;
  descartar: () => void;
  salvar: (form: FormData) => void;
  ativar: () => void;
  arquivar: () => void;
  excluir: () => void;
}) {
  return (
    <>
      <div className="flex items-center gap-3">
        <AvatarPersona id={p.id} src={p.avatarUrl} tamanho={64} />
        <div className="min-w-0">
          {p.nomeFicticio && <p className="font-display text-xl leading-tight font-semibold text-zinc-900">{p.nomeFicticio}</p>}
          <p className={p.nomeFicticio ? "text-sm leading-snug text-zinc-600" : "font-display text-xl leading-tight font-semibold text-zinc-900"}>{p.nome}</p>
          <p className="text-xs text-zinc-500">
            {usos(p.conceitos, true)}
            {p.editada ? " · editada por você" : ""}
            {p.produtoNome ? ` · ${p.produtoNome}` : ""}
          </p>
        </div>
      </div>
      <TrocarAvatar key={p.id} p={p} avatares={avatares} pendente={pendente} trocar={trocarAvatar} renomear={renomear} />
      <LinhaApoioPersona apoio={p.apoio} hipotese={p.hipotese} />
      {p.proposta && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-700">
          <span className="min-w-0 flex-1 basis-48">
            Proposta do &ldquo;Sugerir personas&rdquo;{p.produtoNome ? `, para ${p.produtoNome}` : ""}
            {p.doPublicoCliente ? ", nascida do público nas palavras do cliente" : ""}. Só entra nos conceitos depois de aprovada.
          </span>
          <button type="button" disabled={pendente} onClick={aprovar} className="rounded-full bg-acao px-3 py-1.5 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
            Aprovar
          </button>
          <button type="button" disabled={pendente} onClick={descartar} className="rounded-full border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 disabled:opacity-50">
            Descartar
          </button>
        </div>
      )}
      {itensDela}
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
        <CaixaLigar ligacao={ligacao} />
        <Botoes
          pendente={pendente}
          arquivar={arquivar}
          excluir={excluir}
          usado={{ n: p.conceitos, nome: "Esta persona" }}
          extra={
            p.proposta ? undefined : (
              <button type="button" disabled={pendente} onClick={ativar} className="rounded-full border border-zinc-200 px-4 py-2 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50">
                {p.ativa ? "Desativar" : "Ativar"}
              </button>
            )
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
      <EditorLigadas
        ligadas={p.evidencias}
        compraIds={p.compraIds}
        forca={p.forca}
        forcaAnterior={p.forcaAnterior}
        todas={todas}
        pendente={pendente}
        ligacao={ligacao}
        procurar={procurar}
        definir={definir}
      />
    </>
  );
}

// Troca do avatar (D76): os do banco e o desenho; a escolha automática só acontece quando a persona nasce.
function TrocarAvatar({
  p,
  avatares,
  pendente,
  trocar,
  renomear,
}: {
  p: PersonaPainel;
  avatares: AvatarDoBanco[];
  pendente: boolean;
  trocar: (avatarId: string | null) => void;
  renomear: (nome: string) => void;
}) {
  const [nome, setNome] = useState(p.nomeFicticio ?? "");
  // Trocar o avatar pode refazer o nome: o campo acompanha, sem fechar a seção.
  const [anterior, setAnterior] = useState(p.nomeFicticio);
  if (anterior !== p.nomeFicticio) {
    setAnterior(p.nomeFicticio);
    setNome(p.nomeFicticio ?? "");
  }
  return (
    <details className="group/avatar rounded-xl border border-zinc-200">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-zinc-100/60 [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform group-open/avatar:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="font-medium text-zinc-900">Avatar e nome</span>
        <span className="min-w-0 truncate text-zinc-500">
          {p.nomeFicticio ?? "sem nome"}
          {p.nomeFicticioEditado ? " (escrito por você)" : ""} · {avatares.length ? `${avatares.length} avatares no banco` : "banco vazio"}
        </span>
      </summary>
      <div className="space-y-3 border-t border-zinc-200 px-3 py-3 text-sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            renomear(nome);
          }}
          className="space-y-1"
        >
          <span className="text-xs text-zinc-500">Nome fictício (só aparece nas telas e no chat; o resumo continua sendo o nome da persona nos conceitos)</span>
          <span className="flex gap-2">
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              maxLength={60}
              placeholder="Vazio = o sistema escolhe pelo avatar"
              className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5"
            />
            <button type="submit" disabled={pendente || nome.trim() === (p.nomeFicticio ?? "")} className="rounded-full border border-zinc-200 px-3 py-1.5 hover:bg-zinc-100 disabled:opacity-50">
              Salvar
            </button>
          </span>
        </form>
        <p className="text-xs text-zinc-500">Perfil lido do texto da persona: {textoDoPerfil(perfilDaPersona(p))}.</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pendente}
            onClick={() => trocar(null)}
            aria-pressed={!p.avatarId}
            title="O desenho montado pelo id"
            className={`rounded-full p-0.5 ring-2 disabled:opacity-50 ${!p.avatarId ? "ring-acao" : "ring-transparent hover:ring-zinc-300"}`}
          >
            <AvatarPersona id={p.id} tamanho={44} />
          </button>
          {avatares.map((a, n) => (
            <button
              key={a.id}
              type="button"
              disabled={pendente}
              onClick={() => trocar(a.id)}
              aria-pressed={p.avatarId === a.id}
              title={`Avatar ${n + 1}`}
              className={`rounded-full p-0.5 ring-2 disabled:opacity-50 ${p.avatarId === a.id ? "ring-acao" : "ring-transparent hover:ring-zinc-300"}`}
            >
              <AvatarPersona id={p.id} src={a.url} tamanho={44} />
            </button>
          ))}
        </div>
        <a href="/avatares" className="text-xs text-sky-700 hover:underline">
          {avatares.length ? "Subir mais ou mudar as etiquetas na tela Avatares" : "Subir os avatares na tela Avatares"}
        </a>
      </div>
    </details>
  );
}

function NovaPersona({ niveis, pendente, ligacao, criar }: { niveis: readonly string[]; pendente: boolean; ligacao: Ligacao; criar: (form: FormData) => void }) {
  return (
    <form action={criar} className="space-y-3">
      <p className="text-sm text-zinc-500">
        Com a busca marcada, o sistema procura as evidências que mostram a persona e calcula a força. Sem ela, nasce com força baixa e
        marcada como hipótese.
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
      <CaixaLigar ligacao={ligacao} />
      <Botoes pendente={pendente} rotulo="Criar" />
    </form>
  );
}

function FormItem({
  tipo,
  i,
  pendente,
  ligacao,
  rotulo,
  enviar,
  arquivar,
  excluir,
}: {
  tipo: ItemPainel["tipo"];
  i?: ItemPainel;
  pendente: boolean;
  ligacao: Ligacao;
  rotulo: string;
  enviar: (form: FormData) => void;
  arquivar?: () => void;
  excluir?: () => void;
}) {
  const nome = NOME_TIPO[tipo];
  return (
    <form action={enviar} className="space-y-3">
      {!i && (
        <p className="text-sm text-zinc-500">
          {tipo === "reclamacao"
            ? "Reclamação não vira motivo de conceito."
            : "Com a busca marcada, o sistema procura as evidências e calcula a força. Entra nos motivos dos conceitos com força alta ou média."}
        </p>
      )}
      <Campo rotulo="Título" name="titulo" valor={i?.titulo} obrigatorio />
      <Campo rotulo="O que as evidências mostram" name="explicacao" valor={i?.explicacao} linhas={3} />
      {tipo === "reclamacao" && <Campo rotulo="Como responder (só com fatos do cliente)" name="comoResponder" valor={i?.comoResponder ?? ""} linhas={3} />}
      <EscolhaForca valor={i?.forca ?? "media"} />
      {tipo !== "reclamacao" && <CaixaLigar ligacao={ligacao} />}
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

function EditarItem({
  i,
  pendente,
  ligacao,
  todas,
  personasDele,
  procurar,
  definir,
  salvar,
  arquivar,
  excluir,
}: {
  personasDele: ReactNode;
  i: ItemPainel;
  pendente: boolean;
  ligacao: Ligacao;
  todas: EvidenciaBusca[];
  procurar: () => void;
  definir: (ids: string[]) => void;
  salvar: (form: FormData) => void;
  arquivar: () => void;
  excluir: () => void;
}) {
  return (
    <>
      <p className="text-xs text-zinc-500">
        {i.tipo === "reclamacao" ? "Não vira motivo de conceito." : usos(i.conceitos, NOME_TIPO[i.tipo].artigo === "a")}
        {i.editado ? " · editado por você" : ""}
      </p>
      {personasDele}
      <FormItem tipo={i.tipo} i={i} pendente={pendente} ligacao={ligacao} rotulo="Salvar" enviar={salvar} arquivar={arquivar} excluir={excluir} />
      {i.editado && i.original?.titulo && (
        <details className="text-xs text-zinc-500">
          <summary className="cursor-pointer">Como veio da análise</summary>
          <p className="mt-1 font-medium">{i.original.titulo}</p>
          <p>{i.original.explicacao}</p>
          {i.original.comoResponder && <p>Como responder: {i.original.comoResponder}</p>}
        </details>
      )}
      {i.tipo === "reclamacao" ? (
        <EditorLigadas ligadas={i.evidencias} forca={i.forca} forcaAnterior={i.forcaAnterior} todas={todas} pendente={pendente} ligacao={null} procurar={procurar} definir={(ids) => definir(ids)} />
      ) : (
        <EditorLigadas ligadas={i.evidencias} forca={i.forca} forcaAnterior={i.forcaAnterior} todas={todas} pendente={pendente} ligacao={ligacao} procurar={procurar} definir={(ids) => definir(ids)} />
      )}
    </>
  );
}

const usdCurto = (v: number) => `US$ ${v.toFixed(v < 0.1 ? 3 : 2).replace(".", ",")}`;

// Caixa do formulário: procurar as evidências ao salvar (pago, com o custo antes).
function CaixaLigar({ ligacao }: { ligacao: Ligacao }) {
  return (
    <label className={`flex items-start gap-2 text-sm ${ligacao.bloqueio ? "text-zinc-400" : "text-zinc-700"}`}>
      <input type="checkbox" name="ligar" value="1" defaultChecked={!ligacao.bloqueio} disabled={Boolean(ligacao.bloqueio)} className="mt-0.5 h-4 w-4 accent-acao" />
      <span>
        Procurar as evidências ao salvar e recalcular a força <Pago rotulo={`até ${usdCurto(ligacao.porItem)}`} />
        {ligacao.bloqueio && <span className="block text-xs">{ligacao.bloqueio}</span>}
      </span>
    </label>
  );
}

// Falas ligadas na gaveta: a força de antes e a de agora, tirar uma fala errada, marcar fala de compra (persona),
// acrescentar uma que a busca não achou (sem custo) e procurar de novo (pago).
function EditorLigadas({
  ligadas,
  compraIds,
  forca,
  forcaAnterior,
  todas,
  pendente,
  ligacao,
  procurar,
  definir,
}: {
  ligadas: EvidenciaLigada[];
  // Só na persona: as falas de compra.
  compraIds?: string[];
  forca: string;
  forcaAnterior: string | null;
  todas: EvidenciaBusca[];
  pendente: boolean;
  // Nulo: sem busca paga (reclamação).
  ligacao: Ligacao | null;
  procurar: () => void;
  definir: (ids: string[], compra: string[]) => void;
}) {
  const [busca, setBusca] = useState("");
  const ids = ligadas.map((e) => e.id);
  const compra = compraIds ?? [];
  const termo = busca.trim().toLowerCase();
  const achadas =
    termo.length >= 3
      ? todas.filter((e) => !ids.includes(e.id) && `${e.trecho} ${e.titulo ?? ""}`.toLowerCase().includes(termo)).slice(0, 8)
      : [];
  const nomeForca = (f: string) => (FORCA[f]?.nome ?? f).replace("força ", "");
  return (
    <section className="space-y-3 border-t border-zinc-200 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-zinc-900">Falas ligadas · {ligadas.length}</h3>
        <span className="text-xs text-zinc-500">
          {forcaAnterior && forcaAnterior !== forca ? `força antes: ${nomeForca(forcaAnterior)} · agora: ${nomeForca(forca)}` : `força: ${nomeForca(forca)}`}
        </span>
      </div>
      {ligacao && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pendente || Boolean(ligacao.bloqueio)}
            onClick={procurar}
            className="rounded-full border border-zinc-200 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
          >
            Procurar evidências de novo
          </button>
          <Pago rotulo={`até ${usdCurto(ligacao.porItem)}`} />
          {ligacao.bloqueio && <span className="text-xs text-zinc-500">{ligacao.bloqueio}</span>}
        </div>
      )}
      <label className="block space-y-1">
        <span className="text-xs text-zinc-500">Acrescentar uma fala (busca nas evidências do cliente, sem custo)</span>
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Palavra da fala" className={CLASSE_CAMPO} />
      </label>
      {termo.length >= 3 && achadas.length === 0 && <p className="text-xs text-zinc-500">Nenhuma fala nova com esse texto.</p>}
      {achadas.length > 0 && (
        <ul className="space-y-1.5">
          {achadas.map((e) => (
            <li key={e.id} className="flex items-start gap-2 rounded-xl border border-dashed border-zinc-300 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="line-clamp-3 text-zinc-700">“{e.trecho}”</span>
                <span className="text-xs text-zinc-500">{NOME_FONTE[e.fonte] ?? e.fonte}</span>
              </span>
              <button
                type="button"
                disabled={pendente}
                onClick={() => {
                  definir([...ids, e.id], compra);
                  setBusca("");
                }}
                className="shrink-0 rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
              >
                Ligar
              </button>
            </li>
          ))}
        </ul>
      )}
      {ligadas.length === 0 ? (
        <p className="text-sm text-zinc-500">Nenhuma fala ligada.</p>
      ) : (
        <ul className="space-y-2">
          {ligadas.map((e) => {
            const ehCompra = compra.includes(e.id);
            return (
              <li key={e.id} className="space-y-1 rounded-xl bg-zinc-50 px-3 py-2.5 text-sm">
                <p className="text-zinc-800">“{e.trecho.length > 360 ? `${e.trecho.slice(0, 360)}…` : e.trecho}”</p>
                <p className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  {e.codigo && <span className="rounded-full bg-zinc-100 px-2">{e.codigo}</span>}
                  <span>{NOME_FONTE[e.fonte] ?? e.fonte}</span>
                  <a href={e.url} target="_blank" rel="noreferrer" className="min-w-0 truncate text-sky-700 hover:underline">
                    {e.titulo || "abrir a fonte"}
                  </a>
                  <span className="ml-auto flex gap-2">
                    {compraIds && (
                      <button
                        type="button"
                        disabled={pendente}
                        aria-pressed={ehCompra}
                        onClick={() => definir(ids, ehCompra ? compra.filter((c) => c !== e.id) : [...compra, e.id])}
                        title="Fala de quem comprou, usa ou diz que vai comprar"
                        className={`rounded-full px-2 py-0.5 ${ehCompra ? "bg-emerald-100 text-emerald-700" : "border border-zinc-200 hover:bg-zinc-100"} disabled:opacity-50`}
                      >
                        {ehCompra ? "fala de compra" : "marcar compra"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={pendente}
                      onClick={() => definir(ids.filter((x) => x !== e.id), compra.filter((c) => c !== e.id))}
                      className="rounded-full border border-zinc-200 px-2 py-0.5 hover:bg-zinc-100 disabled:opacity-50"
                    >
                      Tirar
                    </button>
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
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

// Propostas descartadas (D76): link discreto que abre a lista, cada uma com "Recuperar" (volta a ser proposta).
function Descartadas({ lista, pendente, recuperar }: { lista: Arquivado[]; pendente: boolean; recuperar: (id: string) => void }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer list-none px-1 py-2 text-zinc-500 underline-offset-2 hover:text-zinc-800 hover:underline [&::-webkit-details-marker]:hidden">
        ver descartadas ({lista.length})
      </summary>
      <ul className="mt-1 space-y-1.5 rounded-xl border border-zinc-200 px-3 py-2">
        {lista.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2">
            <span>{a.nome}</span>
            <span className="text-xs text-zinc-500">descartada em {a.quando}</span>
            <button type="button" disabled={pendente} onClick={() => recuperar(a.id)} className="text-sky-700 hover:underline disabled:opacity-50">
              Recuperar
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 px-1 text-xs text-zinc-500">O &quot;Sugerir personas&quot; recebe esta lista e não propõe de novo nem variações delas.</p>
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

// Ligação de itens e personas (D79). Na gaveta da persona: os itens dela, as ligações propostas pelo "Ligar com o
// Claude" (aprovar ou recusar) e ligar outro item. Sem pelo menos um, a persona não entra nos conceitos.
function ItensDaPersona({
  p,
  itens,
  pendente,
  ligar,
  desligar,
  aprovar,
}: {
  p: PersonaPainel;
  itens: ItemPainel[];
  pendente: boolean;
  ligar: (itemId: string) => void;
  desligar: (itemId: string) => void;
  aprovar: (itemId: string) => void;
}) {
  const [escolha, setEscolha] = useState("");
  const motivos = itens.filter((i) => i.tipo !== "reclamacao");
  const ligados = motivos.filter((i) => i.personas.some((x) => x.id === p.id && !x.proposta));
  const propostas = motivos.filter((i) => i.personas.some((x) => x.id === p.id && x.proposta));
  const livres = motivos.filter((i) => !i.proposta && !i.personas.some((x) => x.id === p.id));
  return (
    <section className="space-y-3 rounded-xl border border-zinc-200 p-3" aria-labelledby="itens-dela">
      <div>
        <h3 id="itens-dela" className="text-sm font-semibold text-zinc-900">
          Dores, desejos e objeções dela <span className="font-normal text-zinc-500">{ligados.length}</span>
        </h3>
        <p className="text-xs text-zinc-500">O conceito com esta persona só parte destes.</p>
      </div>
      {ligados.length === 0 && (
        <p className="flex items-start gap-2 text-sm text-zinc-700">
          <IconeAlerta className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          Nenhum ligado: sem pelo menos um, ela não entra nos conceitos.
        </p>
      )}
      {ligados.length > 0 && (
        <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200">
          {ligados.map((i) => (
            <li key={i.id} className="flex items-start gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-zinc-500">{NOME_TIPO[i.tipo].um}</span>
                <span className="block text-sm leading-snug text-zinc-900">{i.titulo}</span>
                <span className="mt-1 flex flex-wrap gap-1.5">
                  <SeloForca forca={i.forca} nome={nomeCurtoForca(i.forca)} />
                  {i.hipotese && <SeloHipotese title="Sem evidência: vira motivo só em conceito de exploração" />}
                  {i.proposta && (
                    <Selo tom="roxo" icone="proposta" title="Item novo do Sugerir personas: vale quando a persona for aprovada">
                      novo
                    </Selo>
                  )}
                </span>
              </span>
              <button type="button" disabled={pendente} onClick={() => desligar(i.id)} className="shrink-0 text-xs text-zinc-500 hover:text-zinc-900 hover:underline disabled:opacity-50">
                Desligar
              </button>
            </li>
          ))}
        </ul>
      )}
      {propostas.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-zinc-700">Sugeridos pelo Claude, esperando você</p>
          <ul className="divide-y divide-dashed divide-zinc-300 overflow-hidden rounded-lg border border-dashed border-zinc-300">
            {propostas.map((i) => (
              <li key={i.id} className="space-y-1.5 px-3 py-2">
                <span className="block text-xs text-zinc-500">{NOME_TIPO[i.tipo].um}</span>
                <span className="block text-sm leading-snug text-zinc-900">{i.titulo}</span>
                {i.personas.find((x) => x.id === p.id)?.porque && <span className="block text-xs text-zinc-500">{i.personas.find((x) => x.id === p.id)?.porque}</span>}
                <span className="flex gap-2">
                  <button type="button" disabled={pendente} onClick={() => aprovar(i.id)} className="rounded-full bg-acao px-3 py-1 text-xs font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
                    Aprovar
                  </button>
                  <button type="button" disabled={pendente} onClick={() => desligar(i.id)} className="rounded-full border border-zinc-200 px-3 py-1 text-xs text-zinc-700 hover:bg-zinc-100 disabled:opacity-50">
                    Recusar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {livres.length > 0 && (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Lista
              value={escolha}
              onChange={setEscolha}
              opcoes={[{ valor: "", nome: "Ligar outro item..." }, ...livres.map((i) => ({ valor: i.id, nome: `${NOME_TIPO[i.tipo].um}: ${i.titulo}` }))]}
            />
          </div>
          <button
            type="button"
            disabled={pendente || !escolha}
            onClick={() => {
              ligar(escolha);
              setEscolha("");
            }}
            className="shrink-0 rounded-full border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
          >
            Ligar
          </button>
        </div>
      )}
    </section>
  );
}

// Na gaveta do item (D79): as personas ligadas, as propostas e ligar outra.
function PersonasDoItem({
  i,
  personas,
  pendente,
  ligar,
  desligar,
  aprovar,
}: {
  i: ItemPainel;
  personas: PersonaPainel[];
  pendente: boolean;
  ligar: (personaId: string) => void;
  desligar: (personaId: string) => void;
  aprovar: (personaId: string) => void;
}) {
  const [escolha, setEscolha] = useState("");
  const porId = new Map(personas.map((p) => [p.id, p]));
  const ligadas = i.personas.filter((x) => porId.has(x.id));
  const livres = personas.filter((p) => !i.personas.some((x) => x.id === p.id));
  return (
    <section className="space-y-3 rounded-xl border border-zinc-200 p-3" aria-labelledby="personas-do-item">
      <div>
        <h3 id="personas-do-item" className="text-sm font-semibold text-zinc-900">
          Personas que vivem {i.tipo === "desejo" ? "este desejo" : i.tipo === "dor" ? "esta dor" : i.tipo === "objecao" ? "esta objeção" : "esta reclamação"}{" "}
          <span className="font-normal text-zinc-500">{ligadas.filter((x) => !x.proposta).length}</span>
        </h3>
        {i.tipo !== "reclamacao" && <p className="text-xs text-zinc-500">Sem persona ligada, não vira motivo de conceito.</p>}
      </div>
      {ligadas.length > 0 && (
        <ul className="space-y-1.5">
          {ligadas.map((x) => {
            const p = porId.get(x.id)!;
            return (
              <li key={x.id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${x.proposta ? "border border-dashed border-zinc-300" : ""}`}>
                <AvatarPersona id={p.id} src={p.avatarUrl} tamanho={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-zinc-900">{p.nomeFicticio ? `${p.nomeFicticio} · ${p.nome}` : p.nome}</span>
                  {x.proposta && <span className="block text-xs text-zinc-500">Sugerida pelo Claude{x.porque ? `: ${x.porque}` : ""}</span>}
                </span>
                {x.proposta && (
                  <button type="button" disabled={pendente} onClick={() => aprovar(x.id)} className="shrink-0 rounded-full bg-acao px-3 py-1 text-xs font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
                    Aprovar
                  </button>
                )}
                <button type="button" disabled={pendente} onClick={() => desligar(x.id)} className="shrink-0 text-xs text-zinc-500 hover:text-zinc-900 hover:underline disabled:opacity-50">
                  {x.proposta ? "Recusar" : "Desligar"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {livres.length > 0 && (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Lista
              value={escolha}
              onChange={setEscolha}
              opcoes={[{ valor: "", nome: "Ligar a uma persona..." }, ...livres.map((p) => ({ valor: p.id, nome: p.nomeFicticio ? `${p.nomeFicticio} · ${p.nome}` : p.nome }))]}
            />
          </div>
          <button
            type="button"
            disabled={pendente || !escolha}
            onClick={() => {
              ligar(escolha);
              setEscolha("");
            }}
            className="shrink-0 rounded-full border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
          >
            Ligar
          </button>
        </div>
      )}
    </section>
  );
}
