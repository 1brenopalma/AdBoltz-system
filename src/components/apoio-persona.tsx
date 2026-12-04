import type { ApoioPersona } from "@/lib/apoio-persona";
import { Selo, SeloHipotese } from "@/components/bloco";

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
        <SeloHipotese title="Sem fala de compra nem dado do cliente. Quem confirma é o resultado na Meta, pela etiqueta da persona no nome do anúncio." />
      )}
      {apoio.soPublico ? (
        <Selo tom="ambar" icone="atencao" title="A persona mostra quem comenta, não necessariamente quem compra.">
          só comentário e reclamação
        </Selo>
      ) : apoio.nadaDoCliente ? (
        <Selo tom="ambar" icone="atencao" title="Nenhuma evidência do material nem do site do cliente.">
          nada do cliente
        </Selo>
      ) : null}
      <span>Evidências: {partes.join(" · ")}</span>
    </p>
  );
}
