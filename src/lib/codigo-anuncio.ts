// Código do anúncio (D62, primeira parte da D18): liga o anúncio no ar ao roteiro, ao conceito e ao gancho.
// Formato: SIGLA-L<lote>-C<ordem do conceito, 2 dígitos>-v<versão do roteiro>, e -H1, -H2 ou -H3 para cada gancho.
// Ex.: UOL-L3-C07-v2-H1. O nome sugerido do anúncio é o código do gancho mais etiquetas curtas separadas por " | ".
// Este arquivo não acessa o banco (serve à tela e ao servidor); a busca do roteiro está em codigo-anuncio-banco.ts.

import { MECANISMOS, normalizarMecanismo, type Mecanismo } from "@/lib/mecanismos";

export const CODIGO = {
  // A documentação oficial do objeto Ad não dá limite para o nome; uma fonte de terceiros fala em 400.
  // O Breno aprovou 200: o código vem primeiro e nunca é cortado; se passar, saem as etiquetas do fim.
  caracteresMaximos: 200,
  separador: " | ",
};

// Sigla: de 2 a 5 letras ou números, em maiúsculas. Começa por letra.
export const PADRAO_SIGLA = /^[A-Z][A-Z0-9]{1,4}$/;

export function limparSigla(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export type PartesDoCodigo = { sigla: string; lote: number; ordem: number; versao: number };

export function codigoDoRoteiro(p: PartesDoCodigo): string {
  return `${p.sigla}-L${p.lote}-C${String(p.ordem).padStart(2, "0")}-v${p.versao}`;
}

// Texto curto, sem acento, minúsculo, com hífens: vai como etiqueta no nome do anúncio.
export function etiqueta(texto: string | null | undefined, maximo = 24): string {
  return (texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maximo)
    .replace(/-+$/g, "");
}

const FORCA: Record<string, string> = { alta: "motivo-forte", media: "motivo-medio", baixa: "motivo-fraco" };

// Etiquetas do conceito, na ordem em que entram no nome (D62, D64): estrutura, persona, motivo, força, exploração,
// formato, forma do CTA; o mecanismo do gancho vem no fim, por gancho. Campo vazio não entra.
export type EtiquetasDoConceito = {
  estrutura?: string | null;
  rotuloPersona?: string | null;
  rotuloMotivo?: string | null;
  forcaMotivo?: string | null;
  exploracao?: boolean;
  formato?: string | null;
  formaCta?: string | null;
};

// Os nomes sugeridos dos anúncios de um roteiro: um por gancho, com o mecanismo daquele gancho no fim.
export function nomesDosAnuncios(codigo: string, conceito: EtiquetasDoConceito, mecanismos: (string | null | undefined)[], ganchos = 3): string[] {
  const doConceito = [
    etiqueta(conceito.estrutura),
    etiqueta(conceito.rotuloPersona),
    etiqueta(conceito.rotuloMotivo),
    conceito.forcaMotivo ? (FORCA[conceito.forcaMotivo] ?? "") : "",
    conceito.exploracao ? "exploracao" : "",
    etiqueta(conceito.formato),
    etiqueta(conceito.formaCta),
  ].filter(Boolean);
  return Array.from({ length: ganchos }, (_, i) => {
    const mecanismo = normalizarMecanismo(mecanismos[i] ?? null);
    const partes = [`${codigo}-H${i + 1}`, ...doConceito, mecanismo ?? ""].filter(Boolean);
    // Corta etiquetas do fim até caber; o código (primeira parte) fica sempre.
    while (partes.length > 1 && partes.join(CODIGO.separador).length > CODIGO.caracteresMaximos) partes.pop();
    return partes.join(CODIGO.separador);
  });
}

export function nomeDoMecanismo(chave: string | null | undefined): string | null {
  const m = normalizarMecanismo(chave);
  return m ? MECANISMOS[m as Mecanismo].nome : null;
}

// Lê o código de um nome de anúncio, tolerando o que o gestor de tráfego acrescentar antes ou depois
// (ex.: "[TESTE] uol-l3-c07-v2-h1 | copia 2"). Devolve null se não houver código.
export type CodigoLido = PartesDoCodigo & { gancho: number | null; texto: string };

export function lerCodigo(nome: string | null | undefined): CodigoLido | null {
  if (!nome) return null;
  const m = nome.match(/(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,4})-L(\d{1,4})-C(\d{1,3})-v(\d{1,3})(?:-H([1-9]))?(?![0-9])/i);
  if (!m) return null;
  return {
    sigla: m[1].toUpperCase(),
    lote: Number(m[2]),
    ordem: Number(m[3]),
    versao: Number(m[4]),
    gancho: m[5] ? Number(m[5]) : null,
    texto: m[0],
  };
}
