import type { ReactNode } from "react";

// Situação de uma etapa: concluída, rodando agora, pedindo atenção (ex.: análise mais velha que as evidências)
// ou ainda por fazer. É o que pinta o número da seção e as pastas de etapas.
export type Situacao = "feito" | "rodando" | "atencao" | "afazer";

// Título e explicação curta de cada tela do cliente.
export function CabecalhoTela({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <header className="space-y-1.5">
      <h1 className="text-3xl font-bold tracking-tight text-zinc-900">{titulo}</h1>
      {children && <p className="max-w-3xl text-sm leading-6 text-zinc-500">{children}</p>}
    </header>
  );
}

// Título de seção (D76; apoio embaixo desde 2026-12-03): o nome grande e, na linha de baixo, o apoio menor e em cinza,
// no estilo do CabecalhoTela. Um componente só para os títulos do Painel. `nivel` 3: título de uma parte dentro de uma
// seção ("Aprovadas", "Para revisar"), menor. `lado`: botões à direita, na altura do título.
export function TituloSecao({
  id,
  titulo,
  nivel = 2,
  lado,
  children,
}: {
  id?: string;
  titulo: ReactNode;
  nivel?: 2 | 3;
  lado?: ReactNode;
  children?: ReactNode;
}) {
  const Tag = nivel === 2 ? "h2" : "h3";
  const texto = (
    <div className="min-w-0 space-y-1">
      <Tag id={id} className={`font-display font-semibold text-zinc-900 ${nivel === 2 ? "text-2xl" : "text-lg"}`}>
        {titulo}
      </Tag>
      {children && <p className="max-w-3xl text-sm leading-6 text-zinc-500">{children}</p>}
    </div>
  );
  if (!lado) return texto;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      {texto}
      {lado}
    </div>
  );
}

// Cartão de uma etapa: título, estado (à direita) e conteúdo.
export function Bloco({
  titulo,
  estado,
  children,
}: {
  titulo: string;
  estado?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{titulo}</h2>
        {estado && <span className="text-sm text-zinc-500">{estado}</span>}
      </div>
      {children}
    </section>
  );
}

export function Carregando() {
  return <p className="text-sm text-zinc-500">Carregando...</p>;
}

// ---------- Selos ----------

// Selo (D77, estilo "status" aprovado em 2026-12-03): fundo da cor a 15% sobre o fundo da tela, sem borda; texto e
// ícone na mesma cor, a 700. Pelas escalas invertidas do escuro, isso dá um fundo escuro translúcido com texto claro e
// vivo; no claro, fundo bem claro com texto escuro. É a única peça colorida: bordas e caixas seguem a D77.
// Cores: verde é concluído e força alta; amarelo (ambar) é custo, atenção e força média; ciano só na hipótese; roxo só
// na proposta; azul o que está rodando; vermelho o erro; cinza o resto.
export type Tom = "ambar" | "azul" | "verde" | "vermelho" | "cinza" | "roxo" | "ciano";

const TOM: Record<Tom, string> = {
  ambar: "bg-amber-500/15 text-amber-700",
  azul: "bg-sky-500/15 text-sky-700",
  verde: "bg-emerald-500/15 text-emerald-700",
  vermelho: "bg-red-500/15 text-red-700",
  cinza: "bg-zinc-500/15 text-zinc-700",
  roxo: "bg-violet-500/15 text-violet-700",
  ciano: "bg-cyan-500/15 text-cyan-700",
};

const tracos = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

// Ícones dos selos, todos no mesmo traço.
const ICONE = {
  moeda: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5v7M10 6.2c-.4-.6-1.1-.9-2-.9-1.1 0-1.9.6-1.9 1.4 0 1.9 4 1 4 2.9 0 .8-.9 1.4-2.1 1.4-.9 0-1.7-.4-2.1-1" />
    </>
  ),
  feito: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="m5.5 8.2 1.8 1.8 3.3-3.8" />
    </>
  ),
  rodando: <circle cx="8" cy="8" r="6" strokeDasharray="2.6 2.6" />,
  atencao: (
    <>
      <path d="M8 2.5 14 13H2L8 2.5Z" />
      <path d="M8 6.8v2.8M8 11.3v.1" />
    </>
  ),
  afazer: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.8V8l2 1.6" />
    </>
  ),
  // Força (D77): alta com visto, média com meio círculo cheio, baixa com traço.
  forte: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="m5.5 8.2 1.8 1.8 3.3-3.8" />
    </>
  ),
  medio: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 2a6 6 0 0 1 0 12Z" fill="currentColor" stroke="none" />
    </>
  ),
  fraco: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M5.5 8h5" />
    </>
  ),
  hipotese: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M6.3 6.4a1.8 1.8 0 1 1 2.5 1.6c-.5.2-.8.6-.8 1.1v.3M8 11.2v.1" />
    </>
  ),
  proposta: (
    <>
      <path d="M7 2.5c.4 2.9 1.5 4 4.4 4.4-2.9.4-4 1.5-4.4 4.4-.4-2.9-1.5-4-4.4-4.4 2.9-.4 4-1.5 4.4-4.4Z" />
      <path d="M12 10.3c.2 1.1.6 1.5 1.7 1.7-1.1.2-1.5.6-1.7 1.7-.2-1.1-.6-1.5-1.7-1.7 1.1-.2 1.5-.6 1.7-1.7Z" />
    </>
  ),
  erro: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="m6 6 4 4M10 6l-4 4" />
    </>
  ),
  // Persona nascida do público nas palavras do cliente: balão de fala.
  cliente: <path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5A1.5 1.5 0 0 1 11.5 11H7l-3 2.5V11h.5" />,
  desativada: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M6.6 5.8v4.4M9.4 5.8v4.4" />
    </>
  ),
} as const;

export type IconeSelo = keyof typeof ICONE;

// Selo sempre com texto (D77, 2026-12-03: a leitura rápida é o que importa; o ícone vai ao lado do texto).
export function Selo({ tom, icone, title, children }: { tom: Tom; icone?: IconeSelo; title?: string; children: ReactNode }) {
  return (
    <span title={title} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs leading-none font-medium whitespace-nowrap ${TOM[tom]}`}>
      {icone && (
        <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 shrink-0 ${icone === "rodando" ? "motion-safe:animate-spin motion-safe:[animation-duration:3s]" : ""}`} {...tracos} aria-hidden>
          {ICONE[icone]}
        </svg>
      )}
      {children}
    </span>
  );
}

// Força de persona, dor, desejo, objeção, reclamação ou motivo (D77): alta verde, média amarela, baixa neutra, cada
// uma com o seu ícone. `nome` troca o texto (ex.: "motivo forte", ou só "alta").
const FORCA_SELO: Record<string, { tom: Tom; icone: IconeSelo; nome: string }> = {
  alta: { tom: "verde", icone: "forte", nome: "força alta" },
  media: { tom: "ambar", icone: "medio", nome: "força média" },
  baixa: { tom: "cinza", icone: "fraco", nome: "força baixa" },
};

export function SeloForca({ forca, nome }: { forca: string; nome?: string }) {
  const f = FORCA_SELO[forca];
  if (!f) return <Selo tom="cinza">{nome ?? forca}</Selo>;
  return (
    <Selo tom={f.tom} icone={f.icone}>
      {nome ?? f.nome}
    </Selo>
  );
}

// Hipótese (persona sem fala de compra nem dado do cliente): ciano com interrogação.
export function SeloHipotese({ title }: { title?: string }) {
  return (
    <Selo tom="ciano" icone="hipotese" title={title}>
      hipótese
    </Selo>
  );
}

// Marca de custo: aparece em toda seção que tem ação paga, sempre igual.
export function Pago({ rotulo = "pago" }: { rotulo?: string }) {
  return (
    <Selo tom="ambar" icone="moeda">
      {rotulo}
    </Selo>
  );
}

const SELO_SITUACAO: Record<Situacao, { tom: Tom; nome: string }> = {
  feito: { tom: "verde", nome: "Concluída" },
  rodando: { tom: "azul", nome: "Rodando agora" },
  atencao: { tom: "ambar", nome: "Pede atenção" },
  afazer: { tom: "cinza", nome: "A fazer" },
};

// A situação de uma etapa, escrita.
export function SeloSituacao({ situacao }: { situacao: Situacao }) {
  const s = SELO_SITUACAO[situacao];
  return (
    <Selo tom={s.tom} icone={situacao}>
      {s.nome}
    </Selo>
  );
}

// ---------- Marca da etapa ----------

const MARCA: Record<Situacao, string> = {
  feito: "border-emerald-600 bg-emerald-600 text-white",
  rodando: "border-acao bg-acao text-sobre-acao motion-safe:animate-pulso",
  atencao: "border-amber-500 bg-amber-50 text-amber-800",
  afazer: "border-zinc-300 bg-white text-zinc-500",
};

function Check() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Círculo da etapa: o número, ou um visto quando concluída.
export function MarcaEtapa({ numero, situacao, tamanho = "p" }: { numero: number; situacao: Situacao; tamanho?: "p" | "g" }) {
  const medida = tamanho === "g" ? "h-7 min-w-7 px-1.5 text-sm" : "h-6 min-w-6 px-1 text-xs";
  return (
    <span
      className={`relative z-10 flex ${medida} shrink-0 items-center justify-center rounded-full border-2 font-semibold ${MARCA[situacao]}`}
      title={SELO_SITUACAO[situacao].nome}
    >
      {situacao === "feito" ? <Check /> : numero}
    </span>
  );
}

// ---------- Seção recolhível ----------

// Seção recolhível de uma tela (começa fechada): título, estado à direita e conteúdo.
// Numa sequência de etapas, passe `numero` e `situacao`: o número vira o círculo colorido da etapa.
export function Secao({
  titulo,
  estado,
  numero,
  situacao = "afazer",
  pago,
  ancora,
  children,
}: {
  titulo: string;
  estado?: ReactNode;
  numero?: number;
  situacao?: Situacao;
  pago?: string;
  ancora?: string;
  children: ReactNode;
}) {
  return (
    <details id={ancora} className="group/secao scroll-mt-6 rounded-2xl border border-zinc-200 bg-white open:border-zinc-300">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl px-5 py-4 hover:bg-zinc-100/60 [&::-webkit-details-marker]:hidden">
        {numero !== undefined && <MarcaEtapa numero={numero} situacao={situacao} />}
        {/* No celular o estado desce para baixo do título; no computador fica à direita. */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-[17px] font-semibold text-zinc-900">{titulo}</h2>
          {pago && <Pago rotulo={pago} />}
          {estado && <span className="w-full text-sm text-zinc-500 sm:ml-auto sm:w-auto">{estado}</span>}
        </span>
        <svg
          viewBox="0 0 16 16"
          className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-open/secao:rotate-90 motion-reduce:transition-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden
        >
          <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="space-y-3 border-t border-zinc-200 px-5 py-5">{children}</div>
    </details>
  );
}

// ---------- Pastas de etapa ----------

export type Etapa = {
  nome: string;
  detalhe: string;
  situacao: Situacao;
  ancora: string;
  // Quantas folhas saem da pasta (0 a 4): quanto mais conteúdo a etapa tem, mais folhas. Padrão 1.
  folhas?: number;
};

// De uma quantidade de itens para o número de folhas da pasta.
export function folhasDe(quantidade: number): number {
  return quantidade <= 0 ? 0 : quantidade <= 2 ? 1 : quantidade <= 15 ? 2 : quantidade <= 60 ? 3 : 4;
}

// Contorno da frente da pasta (152 x 112): mais alta à esquerda, onde fica a aba, com um degrau curvo para a direita.
const FRENTE = "M0 38 Q0 26 12 26 L62 26 C78 26 78 42 94 42 L140 42 Q152 42 152 54 L152 100 Q152 112 140 112 L12 112 Q0 112 0 100 Z";
// Inclinação de cada folha, da de trás para a da frente.
const GIRO = [-6, 5, -3, 2];

// Pasta de uma etapa, em tamanho fixo: o fundo, as folhas saindo (mais folhas, mais conteúdo) e a frente de vidro
// fosco, que desfoca as folhas. A situação aparece só no círculo da frente (o número, ou o visto).
export function Pasta({ numero, situacao, folhas = 1 }: { numero: number; situacao: Situacao; folhas?: number }) {
  const n = Math.max(0, Math.min(4, Math.round(folhas)));
  return (
    <span aria-hidden className="relative block h-28 w-[152px] shrink-0">
      <span className="absolute inset-x-0 top-4 bottom-0 rounded-[14px] bg-zinc-300" />
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          style={{ left: 10 + i * 5, right: 10 + (n - 1 - i) * 5, top: 2 + i * 5, transform: `rotate(${GIRO[i + 4 - n]}deg)`, opacity: 0.72 + ((i + 4 - n) * 0.28) / 3 }}
          className="absolute h-[72px] origin-bottom rounded-md bg-papel shadow-sm transition-transform duration-300 group-hover/etapa:-translate-y-1 motion-reduce:transition-none"
        />
      ))}
      <span className="vidro absolute inset-0" style={{ clipPath: `path("${FRENTE}")` }} />
      <svg viewBox="0 0 152 112" className="absolute inset-0 h-full w-full" fill="none">
        <path d={FRENTE} className="borda-vidro" strokeWidth="1" />
      </svg>
      <span className="absolute bottom-2.5 left-2.5">
        <MarcaEtapa numero={numero} situacao={situacao} tamanho="g" />
      </span>
    </span>
  );
}

// O que vai embaixo da pasta: nome e situação resumida.
export function LegendaPasta({ etapa }: { etapa: Etapa }) {
  return (
    <span className="block w-[152px] space-y-0.5 px-0.5 pb-0.5 text-left">
      <span className="block truncate text-sm font-medium text-zinc-900">{etapa.nome}</span>
      <span className={`block truncate text-xs ${etapa.situacao === "atencao" ? "text-amber-700" : etapa.situacao === "rodando" ? "text-sky-700" : "text-zinc-500"}`}>
        {etapa.detalhe}
      </span>
    </span>
  );
}

export const CLASSE_CARTAO_PASTA = "group/etapa block space-y-3 rounded-2xl border border-zinc-200 bg-white p-3 transition-colors hover:border-zinc-300";

// Etapas da tela, no topo: uma pasta por etapa, na ordem. Cada uma mostra a situação e leva à sua seção.
// (Na tela Estudo as pastas abrem um painel em vez de levar a uma seção: src/components/pastas-etapas.tsx.)
export function Trilho({ etapas }: { etapas: Etapa[] }) {
  return (
    <nav aria-label="Etapas">
      <ol className="flex flex-wrap gap-3">
        {etapas.map((e, i) => (
          <li key={e.ancora}>
            <a href={`#${e.ancora}`} className={CLASSE_CARTAO_PASTA}>
              <Pasta numero={i + 1} situacao={e.situacao} folhas={e.folhas} />
              <LegendaPasta etapa={e} />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
