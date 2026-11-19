"use client";

import { useEffect } from "react";

// Ao seguir um link #ancora (trilho de etapas), abre a seção recolhível de destino e rola até ela.
export function AbrirAncora() {
  useEffect(() => {
    const abrir = (hash: string) => {
      const alvo = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
      if (alvo instanceof HTMLDetailsElement) {
        alvo.open = true;
        alvo.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
    };
    // Clique em link interno (também quando o # já é o atual e o navegador não avisaria).
    const aoClicar = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href^="#"]');
      if (link) abrir(link.getAttribute("href") ?? "");
    };
    abrir(window.location.hash);
    document.addEventListener("click", aoClicar);
    return () => document.removeEventListener("click", aoClicar);
  }, []);
  return null;
}
