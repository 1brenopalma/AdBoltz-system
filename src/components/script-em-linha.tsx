"use client";

// Script que roda enquanto o navegador lê a página, antes da primeira pintura (ex.: aplicar o modo escuro).
// No servidor sai como JavaScript; no navegador o React o trata como texto, e assim não avisa nem roda de novo.
// Padrão do guia do Next "preventing flash before hydration".
export function ScriptEmLinha({ html }: { html: string }) {
  return <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
