// Contas declaradas pelo redator (D70): cada número calculado do roteiro (soma, taxa sobre um valor, total do ano) vem
// com o resultado como aparece no texto e a conta feita com os números dos fatos confirmados, como
// "4,47% × 100 + 0,40". O código refaz a conta; certa, o resultado conta como tendo fonte na checagem dos números.
// Sem banco: usado pela checagem por código e pelo pedido da checagem pelo Claude.

export type ContaDeclarada = { resultado: string; conta: string };
export type ContaConferida = ContaDeclarada & {
  // A conta refeita pelo código (null quando não deu para ler a conta).
  valor: number | null;
  // Os números da conta como foram escritos ("4,47", "0,40").
  numeros: string[];
  // Aritmética certa: a conta dá o resultado, com a precisão com que o resultado foi escrito.
  certa: boolean;
  motivo: string;
};

// Número escrito em português ("1.449,00", "4,47", "100") para número. Ponto seguido de 3 dígitos é milhar.
export function lerNumeroBr(escrito: string): number {
  return Number(escrito.replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", "."));
}

const NUMERO = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/y;

type Ficha = { tipo: "num"; valor: number; escrito: string } | { tipo: "op"; op: string };

function fichas(conta: string): Ficha[] | null {
  const t = conta
    .replace(/R\$/g, " ")
    .replace(/%\s*de\s+/gi, "% * ")
    .replace(/[×xX*]/g, "*")
    .replace(/[÷/]/g, "/")
    .replace(/[−–]/g, "-");
  const out: Ficha[] = [];
  let i = 0;
  while (i < t.length) {
    const c = t[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if ("+-*/()".includes(c)) {
      out.push({ tipo: "op", op: c });
      i++;
      continue;
    }
    NUMERO.lastIndex = i;
    const m = NUMERO.exec(t);
    if (!m) return null;
    i += m[0].length;
    let valor = lerNumeroBr(m[0]);
    while (t[i] === " ") i++;
    if (t[i] === "%") {
      valor /= 100;
      i++;
    }
    out.push({ tipo: "num", valor, escrito: m[0] });
  }
  return out;
}

// Refaz a conta: + - × ÷, parênteses e porcentagem ("4,47%" vale 0,0447; "4,47% de 100" é 4,47% × 100).
// Devolve null se houver qualquer coisa além disso.
export function avaliarConta(conta: string): { valor: number; numeros: string[] } | null {
  const f = fichas(conta);
  if (!f || !f.length) return null;
  let p = 0;
  const op = (o: string) => {
    const x = f[p];
    if (x?.tipo === "op" && x.op === o) {
      p++;
      return true;
    }
    return false;
  };
  const fator = (): number | null => {
    if (op("-")) {
      const v = fator();
      return v === null ? null : -v;
    }
    if (op("(")) {
      const v = soma();
      return v !== null && op(")") ? v : null;
    }
    const x = f[p];
    if (x?.tipo !== "num") return null;
    p++;
    return x.valor;
  };
  const produto = (): number | null => {
    let v = fator();
    while (v !== null) {
      if (op("*")) {
        const d = fator();
        v = d === null ? null : v * d;
      } else if (op("/")) {
        const d = fator();
        v = d === null || d === 0 ? null : v / d;
      } else break;
    }
    return v;
  };
  const soma = (): number | null => {
    let v = produto();
    while (v !== null) {
      if (op("+")) {
        const d = produto();
        v = d === null ? null : v + d;
      } else if (op("-")) {
        const d = produto();
        v = d === null ? null : v - d;
      } else break;
    }
    return v;
  };
  const valor = soma();
  if (valor === null || p !== f.length) return null;
  return { valor, numeros: f.flatMap((x) => (x.tipo === "num" ? [x.escrito] : [])) };
}

// O número do resultado como foi escrito ("R$ 4,87" dá "4,87"), o valor e quantas casas depois da vírgula.
export function lerResultado(resultado: string): { escrito: string; valor: number; casas: number } | null {
  const m = resultado.match(/(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)\s*(%)?/);
  if (!m) return null;
  const casas = m[1].includes(",") ? m[1].split(",")[1].length : 0;
  const valor = lerNumeroBr(m[1]) / (m[2] ? 100 : 1);
  return { escrito: m[1], valor, casas: casas + (m[2] ? 2 : 0) };
}

const br = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

export function conferirContas(contas: ContaDeclarada[] | undefined): ContaConferida[] {
  return (contas ?? []).map((c) => {
    const r = lerResultado(c.resultado);
    const a = avaliarConta(c.conta);
    if (!r) return { ...c, valor: a?.valor ?? null, numeros: a?.numeros ?? [], certa: false, motivo: "o resultado não tem número" };
    if (!a) return { ...c, valor: null, numeros: [], certa: false, motivo: "a conta não dá para ler (só números, + - × ÷ %, parênteses)" };
    // Meia unidade da última casa escrita: "4,87" aceita de 4,865 a 4,875.
    const tolerancia = 0.5 * 10 ** -r.casas + 1e-9;
    const certa = Math.abs(a.valor - r.valor) <= tolerancia;
    return { ...c, valor: a.valor, numeros: a.numeros, certa, motivo: certa ? "certa" : `a conta dá ${br(a.valor)}` };
  });
}
