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
