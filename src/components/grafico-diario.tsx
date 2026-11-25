"use client";

import { useEffect, useRef, useState } from "react";

// Gráfico de uma série por dia (colunas ou linha), em SVG próprio, sem biblioteca.
// Regras da skill de dados: uma série, um eixo, uma cor (Faísca); colunas de até 24 px com ponta arredondada de 4 px
// e base reta; linha de 2 px; grade em linha fina sólida; dica ao passar o mouse e pelo teclado (setas).
// Textos já chegam formatados do servidor, para não haver diferença entre servidor e navegador.

export type Ponto = { rotulo: string; valor: number | null; texto: string };
export type Marca = { valor: number; texto: string };

const ALTURA = 200;
const M = { topo: 12, direita: 12, base: 28, esquerda: 72 };

export function GraficoDiario({
  pontos,
  marcas,
  forma,
  descricao,
}: {
  pontos: Ponto[];
  marcas: Marca[]; // marcas do eixo Y, da menor (0) para a maior
  forma: "colunas" | "linha";
  descricao: string;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  // Largura medida no navegador; até medir, só reserva a altura (evita o gráfico vazar para o lado).
  const [largura, setLargura] = useState<number | null>(null);
  const [ativo, setAtivo] = useState<number | null>(null);

  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setLargura(Math.max(280, Math.round(e.contentRect.width))));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const n = pontos.length;
  if (largura === null) {
    return <div ref={caixa} style={{ height: ALTURA + M.topo + M.base }} />;
  }
  const maximo = marcas[marcas.length - 1]?.valor || 1;
  const larguraPlot = largura - M.esquerda - M.direita;
  const faixa = larguraPlot / Math.max(n, 1);
  const y = (v: number) => M.topo + ALTURA - (v / maximo) * ALTURA;
  const xCentro = (i: number) => M.esquerda + faixa * i + faixa / 2;
  const larguraBarra = Math.max(2, Math.min(18, faixa - 4));
  // Datas no eixo X: uma a cada ~56 px (no máximo 7), sempre incluindo a última.
  const maxRotulos = Math.max(2, Math.min(7, Math.floor(larguraPlot / 56)));
  const passoRotulo = Math.max(1, Math.ceil(n / maxRotulos));
  const mostraRotulo = (i: number) => (n - 1 - i) % passoRotulo === 0;

  const indiceDoPonteiro = (clienteX: number) => {
    const ret = caixa.current?.getBoundingClientRect();
    if (!ret) return null;
    const i = Math.floor((clienteX - ret.left - M.esquerda) / faixa);
    return i >= 0 && i < n ? i : null;
  };

  const caminhoLinha = () => {
    let d = "";
    let aberto = false;
    pontos.forEach((p, i) => {
      if (p.valor === null) {
        aberto = false;
        return;
      }
      d += `${aberto ? "L" : "M"}${xCentro(i).toFixed(1)},${y(p.valor).toFixed(1)}`;
      aberto = true;
    });
    return d;
  };
  const ultimo = [...pontos.keys()].reverse().find((i) => pontos[i].valor !== null);
  const pontoAtivo = ativo !== null ? pontos[ativo] : null;

  return (
    <div ref={caixa} className="relative">
      <svg
        width={largura}
        height={ALTURA + M.topo + M.base}
        role="img"
        aria-label={descricao}
        tabIndex={0}
        className="block rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        onPointerMove={(e) => setAtivo(indiceDoPonteiro(e.clientX))}
        onPointerLeave={() => setAtivo(null)}
        onBlur={() => setAtivo(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setAtivo((a) => Math.min(n - 1, (a ?? -1) + 1));
          else if (e.key === "ArrowLeft") setAtivo((a) => Math.max(0, (a ?? n) - 1));
          else return;
          e.preventDefault();
        }}
      >
        {/* Grade e eixo Y */}
        {marcas.map((m) => (
          <g key={m.valor}>
            <line x1={M.esquerda} x2={largura - M.direita} y1={y(m.valor)} y2={y(m.valor)} className="stroke-zinc-200" strokeWidth={1} />
            <text x={M.esquerda - 8} y={y(m.valor)} dy="0.32em" textAnchor="end" className="fill-zinc-500 text-[11px]">
              {m.texto}
            </text>
          </g>
        ))}

        {/* Eixo X */}
        {pontos.map((p, i) =>
          mostraRotulo(i) ? (
            <text
              key={p.rotulo}
              x={i === n - 1 ? Math.min(xCentro(i) + 14, largura - 2) : xCentro(i)}
              y={M.topo + ALTURA + 18}
              textAnchor={i === n - 1 ? "end" : "middle"}
              className="fill-zinc-500 text-[11px]"
            >
              {p.rotulo}
            </text>
          ) : null,
        )}

        {forma === "colunas" &&
          pontos.map((p, i) => {
            if (!p.valor) return null;
            const topo = y(p.valor);
            const base = M.topo + ALTURA;
            const x0 = xCentro(i) - larguraBarra / 2;
            const raio = Math.min(4, larguraBarra / 2, base - topo);
            // Ponta arredondada, base reta.
            const d = `M${x0},${base}V${topo + raio}Q${x0},${topo} ${x0 + raio},${topo}H${x0 + larguraBarra - raio}Q${x0 + larguraBarra},${topo} ${x0 + larguraBarra},${topo + raio}V${base}Z`;
            return <path key={p.rotulo} d={d} className={ativo === i ? "fill-sky-400" : "fill-sky-600"} />;
          })}

        {forma === "linha" && (
          <>
            <path d={caminhoLinha()} fill="none" className="stroke-sky-600" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {ultimo !== undefined && ativo === null && (
              <>
                <circle cx={xCentro(ultimo)} cy={y(pontos[ultimo].valor!)} r={4} className="fill-sky-600 stroke-white" strokeWidth={2} />
                {/* Rótulo só no último ponto. */}
                <text
                  x={xCentro(ultimo) - 8}
                  y={y(pontos[ultimo].valor!) - 10}
                  textAnchor="end"
                  // Contorno branco por baixo do texto: o rótulo continua legível quando cruza a linha.
                  paintOrder="stroke"
                  stroke="white"
                  strokeWidth={4}
                  strokeLinejoin="round"
                  className="fill-zinc-900 text-[12px] font-semibold"
                >
                  {pontos[ultimo].texto}
                </text>
              </>
            )}
          </>
        )}

        {/* Mira: linha vertical no dia sob o ponteiro */}
        {ativo !== null && (
          <>
            <line x1={xCentro(ativo)} x2={xCentro(ativo)} y1={M.topo} y2={M.topo + ALTURA} className="stroke-zinc-400" strokeWidth={1} />
            {forma === "linha" && pontoAtivo?.valor != null && (
              <circle cx={xCentro(ativo)} cy={y(pontoAtivo.valor)} r={4} className="fill-sky-600 stroke-white" strokeWidth={2} />
            )}
          </>
        )}
      </svg>

      {pontoAtivo && ativo !== null && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 z-10 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm shadow-sm"
          style={{
            left: Math.min(Math.max(xCentro(ativo) - 60, 0), largura - 130),
          }}
        >
          <p className="font-semibold text-zinc-900">{pontoAtivo.valor === null ? "sem dados" : pontoAtivo.texto}</p>
          <p className="text-xs text-zinc-500">{pontoAtivo.rotulo}</p>
        </div>
      )}
    </div>
  );
}
