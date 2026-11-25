import "server-only";

// Leitura dos números da Meta (tabela meta_metricas) para a dashboard da tela Desempenho.
// Cada campanha tem o seu resultado (lead, conversa, compra ou clique), escolhido pelo objetivo; tipos diferentes
// nunca são somados num custo por resultado único. Enquanto a conta não tiver números, a tela usa um exemplo
// gerado aqui (sempre marcado como exemplo na tela).
// A conferir com a primeira resposta real da API: os action_type de cada resultado.

export type TipoResultado = "lead" | "conversa" | "compra" | "clique";

export const TIPOS: Record<TipoResultado, { nome: string; singular: string; acoes: string[] }> = {
  lead: { nome: "Leads", singular: "lead", acoes: ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"] },
  conversa: { nome: "Conversas", singular: "conversa", acoes: ["onsite_conversion.messaging_conversation_started_7d"] },
  compra: { nome: "Compras", singular: "compra", acoes: ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"] },
  clique: { nome: "Cliques no link", singular: "clique", acoes: ["link_click"] },
};

export function tipoDoObjetivo(objetivo: string | null): TipoResultado | null {
  switch (objetivo) {
    case "OUTCOME_LEADS":
      return "lead";
    case "OUTCOME_ENGAGEMENT":
      return "conversa";
    case "OUTCOME_SALES":
      return "compra";
    case "OUTCOME_TRAFFIC":
      return "clique";
    default:
      return null;
  }
}

type Acao = { action_type: string; value: string | number };

// Usa só o primeiro tipo de ação presente da lista: a Meta repete o mesmo resultado em vários action_type.
function somarAcao(lista: unknown, tipos: string[]): number {
  if (!Array.isArray(lista)) return 0;
  const acoes = lista as Acao[];
  for (const t of tipos) {
    const achada = acoes.find((a) => a.action_type === t);
    if (achada) return Number(achada.value) || 0;
  }
  return 0;
}

export type Linha = {
  campanhaId: string;
  anuncioId: string;
  anuncioNome: string | null;
  data: string; // AAAA-MM-DD
  gasto: number;
  impressoes: number;
  cliquesLink: number;
  acoes: unknown;
  valores: unknown;
};

export type CampanhaInfo = { id: string; nome: string; objetivo: string | null; status: string | null };

export type Numeros = {
  gasto: number;
  impressoes: number;
  cliquesLink: number;
  resultados: number;
  receita: number;
};

const zero = (): Numeros => ({ gasto: 0, impressoes: 0, cliquesLink: 0, resultados: 0, receita: 0 });

function somar(alvo: Numeros, l: Linha, tipo: TipoResultado | null) {
  alvo.gasto += l.gasto;
  alvo.impressoes += l.impressoes;
  alvo.cliquesLink += l.cliquesLink;
  if (tipo) {
    alvo.resultados += somarAcao(l.acoes, TIPOS[tipo].acoes);
    if (tipo === "compra") alvo.receita += somarAcao(l.valores, TIPOS.compra.acoes);
  }
}

// Código do roteiro no nome do anúncio (ex.: UH-L3-R07). Liga o desempenho ao roteiro (D18).
export function codigoRoteiro(nome: string | null): string | null {
  return nome?.match(/\b[A-Z]{1,6}-L\d+-R\d+\b/)?.[0] ?? null;
}

export type Resumo = {
  inicio: string;
  fim: string;
  dias: string[];
  total: Numeros;
  totalAnterior: Numeros;
  porTipo: { tipo: TipoResultado; atual: Numeros; anterior: Numeros }[];
  principal: TipoResultado | null;
  porDia: { data: string; gasto: number; resultados: number; gastoPrincipal: number }[];
  campanhas: (CampanhaInfo & { tipo: TipoResultado | null; numeros: Numeros })[];
  anuncios: { id: string; nome: string; codigo: string | null; campanha: string; tipo: TipoResultado | null; numeros: Numeros }[];
};

function deslocar(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// Último dia completo (ontem, no horário do computador): o dia de hoje ainda está mudando na Meta.
export function ontem(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function periodo(dias: number, fim = ontem()) {
  const inicio = deslocar(fim, -(dias - 1));
  return { inicio, fim, inicioAnterior: deslocar(inicio, -dias), fimAnterior: deslocar(inicio, -1) };
}

// Monta tudo que a dashboard mostra a partir das linhas por anúncio e dia (do período e do anterior).
export function resumir(linhas: Linha[], campanhas: CampanhaInfo[], dias: number, fim = ontem()): Resumo {
  const p = periodo(dias, fim);
  const tipoDe = new Map(campanhas.map((c) => [c.id, tipoDoObjetivo(c.objetivo)]));
  const nomeDe = new Map(campanhas.map((c) => [c.id, c.nome]));
  const atuais = linhas.filter((l) => l.data >= p.inicio && l.data <= p.fim);
  const anteriores = linhas.filter((l) => l.data >= p.inicioAnterior && l.data <= p.fimAnterior);

  const total = zero();
  const totalAnterior = zero();
  const tipoAtual = new Map<TipoResultado, Numeros>();
  const tipoAnterior = new Map<TipoResultado, Numeros>();
  const porCampanha = new Map<string, Numeros>();
  const porAnuncio = new Map<string, { nome: string; campanhaId: string; numeros: Numeros }>();

  for (const l of atuais) {
    const tipo = tipoDe.get(l.campanhaId) ?? null;
    somar(total, l, tipo);
    if (tipo) somar(tipoAtual.get(tipo) ?? tipoAtual.set(tipo, zero()).get(tipo)!, l, tipo);
    somar(porCampanha.get(l.campanhaId) ?? porCampanha.set(l.campanhaId, zero()).get(l.campanhaId)!, l, tipo);
    const anuncio = porAnuncio.get(l.anuncioId) ?? { nome: l.anuncioNome ?? l.anuncioId, campanhaId: l.campanhaId, numeros: zero() };
    porAnuncio.set(l.anuncioId, anuncio);
    somar(anuncio.numeros, l, tipo);
  }
  for (const l of anteriores) {
    const tipo = tipoDe.get(l.campanhaId) ?? null;
    somar(totalAnterior, l, tipo);
    if (tipo) somar(tipoAnterior.get(tipo) ?? tipoAnterior.set(tipo, zero()).get(tipo)!, l, tipo);
  }

  // Resultado principal: o tipo que mais recebeu investimento no período.
  const porTipo = [...tipoAtual.entries()]
    .map(([tipo, atual]) => ({ tipo, atual, anterior: tipoAnterior.get(tipo) ?? zero() }))
    .sort((a, b) => b.atual.gasto - a.atual.gasto);
  const principal = porTipo[0]?.tipo ?? null;

  const listaDias: string[] = [];
  for (let d = p.inicio; d <= p.fim; d = deslocar(d, 1)) listaDias.push(d);
  const porDia = listaDias.map((data) => {
    const doDia = atuais.filter((l) => l.data === data);
    const doPrincipal = doDia.filter((l) => tipoDe.get(l.campanhaId) === principal);
    return {
      data,
      gasto: doDia.reduce((s, l) => s + l.gasto, 0),
      gastoPrincipal: doPrincipal.reduce((s, l) => s + l.gasto, 0),
      resultados: principal ? doPrincipal.reduce((s, l) => s + somarAcao(l.acoes, TIPOS[principal].acoes), 0) : 0,
    };
  });

  return {
    inicio: p.inicio,
    fim: p.fim,
    dias: listaDias,
    total,
    totalAnterior,
    porTipo,
    principal,
    porDia,
    campanhas: campanhas
      .map((c) => ({ ...c, tipo: tipoDe.get(c.id) ?? null, numeros: porCampanha.get(c.id) ?? zero() }))
      .sort((a, b) => b.numeros.gasto - a.numeros.gasto),
    anuncios: [...porAnuncio.entries()]
      .map(([id, a]) => ({
        id,
        nome: a.nome,
        codigo: codigoRoteiro(a.nome),
        campanha: nomeDe.get(a.campanhaId) ?? "",
        tipo: tipoDe.get(a.campanhaId) ?? null,
        numeros: a.numeros,
      }))
      .sort((a, b) => b.numeros.gasto - a.numeros.gasto),
  };
}

// ---------- Exemplo (enquanto a conta não tem números) ----------

// Gerador pseudoaleatório com semente: o mesmo cliente vê sempre o mesmo exemplo.
function sorteador(semente: string) {
  let h = 2166136261;
  for (const c of semente) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function exemplo(clienteId: string, nomeCliente: string, diasHistorico = 60): { campanhas: CampanhaInfo[]; linhas: Linha[] } {
  const r = sorteador(clienteId);
  const sigla =
    nomeCliente
      .split(/\s+/)
      .filter((p) => /^[\p{L}\p{N}]/u.test(p))
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "CL";
  const ganchos = ["Dor no primeiro segundo", "Pergunta do público", "Número concreto", "Objeção com descrença", "Prova do cliente"];
  const modelos = [
    { id: "ex-c1", nome: "Leads | Formulário", objetivo: "OUTCOME_LEADS", status: "ACTIVE", base: 140, conversao: 0.11, lote: 2 },
    { id: "ex-c2", nome: "Conversas | WhatsApp", objetivo: "OUTCOME_ENGAGEMENT", status: "ACTIVE", base: 90, conversao: 0.16, lote: 3 },
    { id: "ex-c3", nome: "Vendas | Site", objetivo: "OUTCOME_SALES", status: "PAUSED", base: 60, conversao: 0.025, lote: 1 },
  ];
  const campanhas: CampanhaInfo[] = modelos.map(({ id, nome, objetivo, status }) => ({ id, nome, objetivo, status }));
  const linhas: Linha[] = [];
  const fim = ontem();
  let roteiro = 1;
  for (const m of modelos) {
    const tipo = tipoDoObjetivo(m.objetivo)!;
    const qtd = 2 + Math.floor(r() * 3);
    for (let a = 0; a < qtd; a++) {
      const codigo = `${sigla}-L${m.lote}-R${String(roteiro++).padStart(2, "0")}`;
      const nome = `${codigo} | ${ganchos[Math.floor(r() * ganchos.length)]}`;
      const peso = 0.4 + r(); // anúncios diferentes recebem verbas diferentes
      const qualidade = 0.6 + r() * 0.9; // e convertem diferente
      for (let d = diasHistorico - 1; d >= 0; d--) {
        const data = deslocar(fim, -d);
        const tendencia = 1 + (diasHistorico - d) / diasHistorico / 4;
        const gasto = Math.round(((m.base * peso) / qtd) * tendencia * (0.75 + r() * 0.5) * 100) / 100;
        const cpm = 18 + r() * 14;
        const impressoes = Math.round((gasto / cpm) * 1000);
        const cliquesLink = Math.round(impressoes * (0.008 + r() * 0.012) * qualidade);
        const resultados = Math.round(cliquesLink * m.conversao * qualidade * (0.7 + r() * 0.6));
        const tipoAcao = TIPOS[tipo].acoes[0];
        linhas.push({
          campanhaId: m.id,
          anuncioId: `ex-${codigo}`,
          anuncioNome: nome,
          data,
          gasto,
          impressoes,
          cliquesLink,
          acoes: [
            { action_type: "link_click", value: cliquesLink },
            ...(tipo !== "clique" ? [{ action_type: tipoAcao, value: resultados }] : []),
          ],
          valores: tipo === "compra" ? [{ action_type: tipoAcao, value: Math.round(resultados * (180 + r() * 220)) }] : null,
        });
      }
    }
  }
  return { campanhas, linhas };
}
