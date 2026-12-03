// Avatar da persona (D76): a imagem do banco de avatares, quando a persona tem uma (`src`); senão, um desenho simples
// montado pelo id, sem custo, sempre o mesmo para a mesma persona. Fundo e roupa nas escalas do sistema; pele e cabelo
// nas cores fixas do tema (globals.css).

const FUNDOS = [
  ["bg-sky-100", "fill-sky-500"],
  ["bg-violet-100", "fill-violet-500"],
  ["bg-emerald-100", "fill-emerald-500"],
  ["bg-amber-100", "fill-amber-500"],
  ["bg-rose-100", "fill-rose-500"],
  ["bg-teal-100", "fill-teal-500"],
  ["bg-indigo-100", "fill-indigo-500"],
] as const;
const PELES = ["fill-pele-1", "fill-pele-2", "fill-pele-3", "fill-pele-4"] as const;
const CABELOS = ["fill-cabelo-1", "fill-cabelo-2", "fill-cabelo-3", "fill-cabelo-4"] as const;

// Três cortes de cabelo, desenhados sobre a cabeça (círculo em 22,17 de raio 9).
const CORTES = [
  "M13 15c1-7 6-10 9-10s9 3 9 10c-3-3-6-4-9-4s-6 1-9 4z",
  "M12.5 18c-1-9 4-13 9.5-13s10.5 4 9.5 13c-1-4-3-6-5-7-2 2-6 3-10 3-2 1-3 2-4 4z",
  "M12 26c-2-12 2-21 10-21s12 9 10 21c-1-5-2-9-3-11-3 1-11 1-14 0-1 2-2 6-3 11z",
] as const;

function numeroDe(texto: string): number {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function AvatarPersona({ id, tamanho = 56, src }: { id: string; tamanho?: number; src?: string | null }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- imagem local servida pela rota do sistema
      <img src={src} alt="" aria-hidden className="shrink-0 rounded-full object-cover" style={{ width: tamanho, height: tamanho }} />
    );
  }
  const n = numeroDe(id);
  const [fundo, roupa] = FUNDOS[n % FUNDOS.length];
  const pele = PELES[(n >>> 3) % PELES.length];
  const cabelo = CABELOS[(n >>> 6) % CABELOS.length];
  const corte = CORTES[(n >>> 9) % CORTES.length];
  return (
    <span aria-hidden className={`flex shrink-0 items-end justify-center overflow-hidden rounded-full ${fundo}`} style={{ width: tamanho, height: tamanho }}>
      <svg viewBox="0 0 44 44" width={tamanho * 0.8} height={tamanho * 0.8}>
        <path d="M6 44c2-10 9-15 16-15s14 5 16 15z" className={roupa} />
        <circle cx="22" cy="17" r="9" className={pele} />
        <path d={corte} className={cabelo} />
      </svg>
    </span>
  );
}
