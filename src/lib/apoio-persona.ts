// De onde vem cada persona (D68, P1): o código conta as evidências citadas pela persona por fonte. As personas saem
// das falas do público, que mostram quem comenta, não necessariamente quem compra; por isso a tela marca a persona
// que só se apoia em comentário e reclamação, sem nada do cliente. Sem banco: serve à tela e ao servidor.

export type ApoioPersona = {
  publico: number; // comentários, reclamações, reviews (fonte "publico")
  material: number; // material do cliente (call, briefing: fonte "material")
  site: number; // site do cliente (fonte "site_cliente")
  anuncio: number; // anúncios da Meta (fonte "anuncio_meta")
  outros: number; // concorrente, mercado, notícia
  semFonte: number; // evidência que não existe mais (apagada por uma coleta nova depois da análise)
  total: number;
  // Todas as evidências achadas são do público: só comentário e reclamação.
  soPublico: boolean;
  // Nenhuma evidência do material nem do site do cliente.
  nadaDoCliente: boolean;
};

// Conta pelas evidências (ids). As personas guardam ids, não códigos E__ (D68, P2).
export function apoioDaPersona(evidenciaIds: string[], fonteDaEvidencia: (id: string) => string | undefined): ApoioPersona {
  const a = { publico: 0, material: 0, site: 0, anuncio: 0, outros: 0, semFonte: 0 };
  for (const id of new Set(evidenciaIds)) {
    const fonte = fonteDaEvidencia(id);
    if (!fonte) a.semFonte++;
    else if (fonte === "publico") a.publico++;
    else if (fonte === "material") a.material++;
    else if (fonte === "site_cliente") a.site++;
    else if (fonte === "anuncio_meta") a.anuncio++;
    else a.outros++;
  }
  const achadas = a.publico + a.material + a.site + a.anuncio + a.outros;
  return {
    ...a,
    total: achadas + a.semFonte,
    soPublico: achadas > 0 && a.publico === achadas,
    nadaDoCliente: a.material + a.site === 0,
  };
}
