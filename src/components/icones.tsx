// Ícones de traço simples (24x24), sem biblioteca externa.
type P = { className?: string };
const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function IconeEstudo({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </svg>
  );
}

export function IconeCopy({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
  );
}

export function IconeExecucoes({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

export function IconeDesempenho({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M4 4v16h16" />
      <path d="m7.5 14.5 3.5-4 3 3 5-6" />
    </svg>
  );
}

export function IconeClientes({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 5.2a3.5 3.5 0 0 1 0 6.6M18.5 20a6.5 6.5 0 0 0-3-5.5" />
    </svg>
  );
}

export function IconeMetodo({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" />
      <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5" />
    </svg>
  );
}

export function IconeLua({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
    </svg>
  );
}

export function IconeSol({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </svg>
  );
}

export function IconeTrocar({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4" />
    </svg>
  );
}

export function IconeChat({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5v-9Z" />
      <path d="M8 8.5h8M8 11.5h5" />
    </svg>
  );
}

export function IconeFormatos({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <rect x="3" y="4" width="7" height="7" rx="1.5" />
      <rect x="14" y="4" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <path d="M14 15h7M14 18.5h7M14 21.5h4" />
    </svg>
  );
}

export function IconeRecolher({ className = "h-5 w-5", virado }: P & { virado?: boolean }) {
  return (
    <svg {...base} className={`${className} transition-transform ${virado ? "rotate-180" : ""}`}>
      <path d="m15 6-6 6 6 6" />
    </svg>
  );
}

export function IconeSeta({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="m7 10 5 5 5-5" />
    </svg>
  );
}

export function IconeMais({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconeClipe({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="m20 11.5-8.2 8.2a5 5 0 0 1-7-7L13 4.300a3.3 3.3 0 0 1 4.700 4.700l-8.200 8.200a1.700 1.700 0 0 1-2.400-2.400l7.600-7.600" />
    </svg>
  );
}

export function IconeEnviar({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  );
}

export function IconeParar({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />
    </svg>
  );
}

// Faísca de quatro pontas: marca o campo de pedido do chat.
export function IconeFaisca({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M12 3c.6 4.800 3.200 7.400 8 8-4.800.6-7.400 3.200-8 8-.6-4.800-3.200-7.400-8-8 4.800-.6 7.400-3.200 8-8Z" fill="currentColor" />
    </svg>
  );
}

export function IconeLixeira({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10 11v5M14 11v5" />
    </svg>
  );
}

export function IconeFeito({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export function IconeX({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </svg>
  );
}

export function IconeCopiar({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </svg>
  );
}

// Estrela de IA: uma estrela de quatro pontas grande e uma pequena. É o ícone do Chat no menu.
export function IconeEstrelaIA({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M10 4c.6 4 2.500 5.900 6.500 6.500-4 .6-5.900 2.500-6.500 6.500-.6-4-2.500-5.900-6.500-6.500 4-.6 5.900-2.500 6.500-6.500Z" />
      <path d="M18.500 14.500c.25 1.700 1.050 2.500 2.750 2.750-1.700.25-2.500 1.050-2.750 2.750-.25-1.700-1.050-2.500-2.750-2.750 1.700-.25 2.500-1.050 2.750-2.750Z" />
    </svg>
  );
}

// Banco de avatares das personas (D76): rosto num círculo.
export function IconeAvatares({ className = "h-5 w-5" }: P) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="10" r="3" />
      <path d="M6.5 18.5c1.3-2.2 3.2-3.3 5.5-3.3s4.2 1.1 5.5 3.3" />
    </svg>
  );
}

// Alerta (D77, 2026-12-03): triângulo com exclamação, em amarelo nos avisos de caixa neutra.
export function IconeAlerta({ className = "h-4 w-4" }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M10.3 4.3 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4M12 17h.01" />
    </svg>
  );
}

