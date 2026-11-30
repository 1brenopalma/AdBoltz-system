import type { ApoioPersona } from "@/lib/apoio-persona";

// Linha "de onde vem" de uma persona (D68, P1): contagem por fonte e a marca de persona sem nada do cliente.
export function LinhaApoioPersona({ apoio, hipotese = false }: { apoio: ApoioPersona; hipotese?: boolean }) {
  const partes = [
    `${apoio.publico} do público`,
    `${apoio.material} de material do cliente`,
    `${apoio.site} do site`,
    `${apoio.anuncio} de anúncio`,
    ...(apoio.outros ? [`${apoio.outros} de outras fontes`] : []),
    ...(apoio.semFonte ? [`${apoio.semFonte} sem evidência guardada`] : []),
  ];
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
      {hipotese && (
        <span
          className="rounded-full bg-amber-100 px-2 text-amber-800"
          title="Sem fala de compra nem dado do cliente. Quem confirma é o resultado na Meta, pela etiqueta da persona no nome do anúncio."
        >
          hipótese
        </span>
      )}
      {apoio.soPublico ? (
        <span className="rounded-full bg-amber-100 px-2 text-amber-800" title="A persona mostra quem comenta, não necessariamente quem compra.">
          só comentário e reclamação
        </span>
      ) : apoio.nadaDoCliente ? (
        <span className="rounded-full bg-amber-100 px-2 text-amber-800" title="Nenhuma evidência do material nem do site do cliente.">
          nada do cliente
        </span>
      ) : null}
      <span>Evidências: {partes.join(" · ")}</span>
    </p>
  );
}
