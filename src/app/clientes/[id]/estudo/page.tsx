import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, evidencias, execucoes, materiais } from "@/db/schema";
import {
  atualizarCliente,
  iniciarAnalise,
  iniciarColetaMeta,
  iniciarDescobertaMeta,
  iniciarExtracaoMaterial,
} from "@/app/actions";
import { coletarFontes, iniciarPreparoFontes, salvarFontesColeta } from "@/app/acoes-coleta";
import { salvarCompliance, salvarMetodoAcao } from "@/app/acoes-criativos";
import { AvatarCliente, urlFoto } from "@/components/avatar-cliente";
import { Bancada } from "@/components/bancada";
import { CabecalhoTela, Carregando, Pago, Selo } from "@/components/bloco";
import { Abas, Cartao, Numeros } from "@/components/painel";
import { BotaoComEstimativa } from "@/components/botao-com-estimativa";
import { EditorMetodo } from "@/components/editor-metodo";
import { FormColetaMeta } from "@/components/form-coleta-meta";
import { FormCompliance } from "@/components/form-compliance";
import { FormFoto } from "@/components/form-foto";
import { FormSigla } from "@/components/form-sigla";
import { RankingAnunciantes } from "@/components/ranking-anunciantes";
import { BotaoExcluirMaterial, FormMaterial } from "@/components/form-material";
import { ListaEvidencias } from "@/components/lista-evidencias";
import { VisaoAnalise } from "@/components/visao-analise";
import { custoMaximoAnalise, tokensEstimados, type AnaliseGuardada } from "@/lib/analise";
import { AGUARDE, carregarCliente, execucoesRodando, SEM_APIFY, SEM_CHAVE, SEM_YOUTUBE, situacao } from "@/lib/cliente-dados";
import { COLETA_YOUTUBE, FONTES_PUBLICO } from "@/lib/coleta-publico";
import { PainelColeta } from "@/components/painel-coleta";
import { anunciantesDoCadastro, paginaDe, TOKENS_NOVOS_ANALISE } from "@/lib/fontes-coleta";
import { PREPARO_FONTES } from "@/lib/preparo-fontes";
import { CATEGORIAS, COLETA_WEB } from "@/lib/coleta-web";
import { COLETA_META, DESCOBERTA_META, paginaDoAnunciante, type ResultadoDescoberta } from "@/lib/coleta-meta";
import { dataHora } from "@/lib/formato";
import { custoMaximoExtracao, PRECO_EXTRACAO } from "@/lib/material";
import { metodoAtual } from "@/lib/metodo";
import { siglaTravada } from "@/lib/codigo-anuncio-banco";
import { pendenciaDePersonas, personasArquivadas, personasAtuais } from "@/lib/personas";
import { pedidosQuemCompra } from "@/lib/onboarding";
import { apoioDaPersona, ehHipotese } from "@/lib/apoio-persona";
import { EditorPersonas, type PersonaNaTela } from "@/components/editor-personas";
import { NIVEIS_CONSCIENCIA } from "@/lib/conceitos";
import { definirPersonaAtiva, iniciarRefazerPersonas, reativarPersona, salvarPersona, substituirPersonas } from "@/app/acoes-personas";
import { custoMaximoRefazer, montarEntradaRefazer } from "@/lib/refazer-personas";
import { formatarUsd } from "@/lib/precos";
import { FichaProduto } from "@/components/ficha-produto";
import { fichaDoCliente } from "@/lib/ficha";
import { hojeLocal } from "@/lib/ficha-tipos";
import {
  confirmarItensDoSiteDeHoje,
  definirProdutoAtivo,
  definirSituacaoItem,
  excluirItem,
  excluirProduto,
  iniciarRascunhoFicha,
  prepararRascunhoFicha,
  salvarItem,
  salvarProduto,
} from "@/app/acoes-ficha";

const NOME_FONTE: Record<string, string> = {
  site_cliente: "Site do cliente",
  concorrente: "Concorrentes",
  noticia: "Notícias",
  mercado: "Mercado e tendências",
  publico: "Falas do público",
  anuncio_meta: "Anúncios da Meta (mais tempo no ar primeiro)",
  material: "Materiais do cliente",
};
// O que a tela precisa de cada fonte paga de fala (o padrão de endereço fica no servidor: regex não vai para a tela).
function limitesDaFonte(k: keyof typeof FONTES_PUBLICO) {
  const { item, exemplo, padrao, maximo, maxAlvos, precoPorItemUsd, precoPorAlvoUsd, caracteresPorItem } = FONTES_PUBLICO[k];
  return { item, exemplo, padrao, maximo, maxAlvos, precoPorItemUsd, precoPorAlvoUsd, caracteresPorItem };
}
// As partes da coleta pela navegação, como aparecem no cartão (D48).
const APOIO_WEB: Record<(typeof CATEGORIAS)[number]["fonte"], string> = {
  site_cliente: "Promessa, oferta, preço, garantia e depoimentos do site.",
  concorrente: "Promessa, oferta, preço e diferencial dos concorrentes do cadastro.",
  noticia: "Notícias dos últimos 12 meses que mexem com quem compra.",
  mercado: "Dados e tendências do setor no Brasil.",
};
const DETALHE_WEB: Record<(typeof CATEGORIAS)[number]["fonte"], string> = {
  site_cliente: "Lê a página inicial, planos ou preços, garantias, sobre e depoimentos do site do cliente.",
  concorrente: "Lê os sites dos concorrentes informados no cadastro (pasta Cliente, aba Dados). Só se não houver nenhum é que o Claude procura concorrentes por conta própria.",
  noticia: "Busca notícias do nicho dos últimos 12 meses que mexam com o bolso, o problema ou o desejo de quem compra.",
  mercado: "Busca dados e tendências do setor: tamanho, crescimento, comportamento de compra, mudanças recentes.",
};
// Nome do material que a coleta do YouTube cria (src/lib/coleta-publico.ts).
const MATERIAL_YOUTUBE = "Comentários do YouTube";

// Estudo do cliente (D45): a base fixa. Em cima, as duas ações (coletar a pesquisa e analisar); embaixo, as pastas
// do que está guardado (o cliente, as evidências e a análise).
export default function PaginaEstudo({ params }: PageProps<"/clientes/[id]/estudo">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo params={params} />
    </Suspense>
  );
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const db = await getDb();
  const cliente = await carregarCliente(id);
  const siglaFixa = await siglaTravada(id);
  const { rodando, temChave, temApify, temYoutube } = await situacao(id);
  const regras = await metodoAtual(id);
  const compliance = cliente.compliance?.trim() ?? "";

  const lista = await db.select().from(evidencias).where(eq(evidencias.clienteId, id)).orderBy(desc(evidencias.coletadoEm));
  // Evidências tiradas de material enviado (inclusive falas do público por upload) não contam como coleta da web.
  const deMaterial = (e: { url: string }) => e.url.startsWith(`/api/clientes/${id}/materiais/`);
  const web = lista.filter((e) => e.fonte !== "anuncio_meta" && e.fonte !== "material" && !deMaterial(e));
  const meta = lista.filter((e) => e.fonte === "anuncio_meta");
  const dia = (d: Date) => dataHora(d).slice(0, 5);
  const [analise] = await db
    .select()
    .from(analises)
    .where(eq(analises.clienteId, id))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  const listaMateriais = await db
    .select({
      id: materiais.id,
      nome: materiais.nome,
      descricao: materiais.descricao,
      tipo: materiais.tipo,
      natureza: materiais.natureza,
      caracteres: sql<number>`length(${materiais.texto})`,
      previa: sql<string>`left(${materiais.texto}, 240)`,
      extraidoEm: materiais.extraidoEm,
      criadoEm: materiais.criadoEm,
    })
    .from(materiais)
    .where(and(eq(materiais.clienteId, id), isNull(materiais.campanhaId)))
    .orderBy(desc(materiais.criadoEm));
  const evidenciasDoMaterial = (materialId: string) => lista.filter((e) => e.url === `/api/clientes/${id}/materiais/${materialId}`);
  const maximoAnalise = custoMaximoAnalise(tokensEstimados(lista));
  // Última descoberta de anunciantes com ranking (mesmo parada no meio, o que já veio vale).
  const [descoberta] = await db
    .select({ resultado: execucoes.resultado, iniciadoEm: execucoes.iniciadoEm, status: execucoes.status })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, id), eq(execucoes.tipo, "descoberta_meta"), sql`${execucoes.resultado} is not null`))
    .orderBy(desc(execucoes.iniciadoEm))
    .limit(1);
  const resultadoDescoberta = descoberta?.resultado as ResultadoDescoberta | undefined;
  const ranking = resultadoDescoberta?.ranking ?? [];
  const ehCliente = (pagina: string) => paginaDoAnunciante(pagina, cliente.nome);

  // Último preparo das fontes concluído: mostra quando o Claude preencheu os campos e o que ele disse.
  const [preparo] = await db
    .select({ concluidoEm: execucoes.concluidoEm, resumo: execucoes.resumo })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, id), eq(execucoes.tipo, "preparo_fontes"), eq(execucoes.status, "concluida")))
    .orderBy(desc(execucoes.iniciadoEm))
    .limit(1);

  // Montagem do estudo (D47): as fontes acabaram de ser preparadas e nenhuma coleta começou depois.
  const [ultimaColeta] = await db
    .select({ iniciadoEm: execucoes.iniciadoEm })
    .from(execucoes)
    .where(and(eq(execucoes.clienteId, id), inArray(execucoes.tipo, ["coleta_web", "coleta_meta", "coleta_publico", "extracao_material", "analise"])))
    .orderBy(desc(execucoes.iniciadoEm))
    .limit(1);
  const montagem = Boolean(preparo?.concluidoEm && (!ultimaColeta || ultimaColeta.iniciadoEm < preparo.concluidoEm));

  const tiposRodando = new Set((await execucoesRodando(id)).map((e) => e.tipo));
  const coletando = ["coleta_web", "coleta_meta", "descoberta_meta", "coleta_publico", "preparo_fontes"].some((t) => tiposRodando.has(t));
  const camposFaltando = [
    ["site", cliente.site],
    ["concorrentes", cliente.concorrentes],
    ["público", cliente.publico],
  ]
    .filter(([, v]) => !v)
    .map(([n]) => n);
  const semExtrair = listaMateriais.filter((m) => !m.extraidoEm).length;
  const conferidas = lista.filter((e) => e.verificado).length;
  const analiseVelha = Boolean(analise && lista[0] && lista[0].coletadoEm > analise.criadoEm);
  const daAnalise = analise ? (analise.conteudo as AnaliseGuardada) : null;
  // Personas editáveis (D68, P2): a tabela personas. As evidências ficam pelo id; o código mostrado é o da análise atual.
  const atuais = await personasAtuais(id);
  const arquivadas = await personasArquivadas(id);
  const pendencia = await pendenciaDePersonas(id);
  // Sem material próprio (call, briefing), as personas saem só de fonte pública: a seção mostra o que pedir (D68, P4).
  const temMaterialProprio = listaMateriais.some((m) => m.natureza === "interno");
  const pedirAoCliente = temMaterialProprio ? null : await pedidosQuemCompra();
  // Sem material próprio do cliente (D69, parte 7): o "Analisar" e o "Montar o estudo" avisam que tudo sai de fonte pública.
  const avisoSemMaterial = temMaterialProprio ? null : (
    <p className="rounded-xl bg-amber-100 px-3 py-2.5 text-sm text-amber-900">
      O cliente ainda não mandou material próprio (call de onboarding ou briefing): as personas e a ficha do produto vão sair só de fonte
      pública. O que pedir a ele está em <code>docs/onboarding-cliente.md</code>; o que ele mandar entra na pasta Cliente, aba Arquivos.
    </p>
  );
  // "Refazer personas" (P3): custo máximo calculado do próprio pedido, antes de rodar.
  const entradaRefazer = await montarEntradaRefazer(id);
  // Ficha do produto (D69): aba Produto da pasta Cliente.
  const ficha = await fichaDoCliente(id);
  const itensAConfirmar = ficha.itens.filter((i) => i.situacao === "a_confirmar" && i.tipo !== "nao_prometer").length;
  const evPorId = new Map(lista.map((ev) => [ev.id, ev]));
  const codigoDoId = new Map(Object.entries(daAnalise?.codigos ?? {}).map(([codigo, idEv]) => [idEv, codigo]));
  const evidenciasDe = (ids: string[]) =>
    ids
      .map((idEv) => evPorId.get(idEv))
      .filter((ev): ev is NonNullable<typeof ev> => Boolean(ev))
      .map((ev) => ({ codigo: codigoDoId.get(ev.id) ?? null, url: ev.url, titulo: ev.titulo, trecho: ev.trecho }));
  const personasNaTela: PersonaNaTela[] = atuais.map((p) => ({
    id: p.id,
    nome: p.nome,
    quem: p.quem,
    quer: p.quer,
    trava: p.trava,
    forca: p.forca,
    consciencia: p.consciencia,
    ativa: p.ativa,
    editada: p.editada,
    original: (p.original as PersonaNaTela["original"]) ?? null,
    motivacao: p.motivacao,
    tipoMotivacao: p.tipoMotivacao,
    gatilho: p.gatilho,
    sinalCompra: p.sinalCompra,
    apoio: apoioDaPersona(p.evidenciaIds, (idEv) => evPorId.get(idEv)?.fonte),
    hipotese: ehHipotese(p.sinalCompra, apoioDaPersona(p.evidenciaIds, (idEv) => evPorId.get(idEv)?.fonte)),
    evidencias: evidenciasDe(p.evidenciaIds),
    evidenciasCompra: evidenciasDe(p.compraEvidenciaIds),
  }));
  const itensDaAnalise = daAnalise ? atuais.length + daAnalise.dores.length + daAnalise.desejos.length + daAnalise.objecoes.length : 0;
  const anunciantesColetados = new Set(meta.map((e) => (e.metadados as { anunciante?: string } | null)?.anunciante ?? e.titulo ?? "")).size;

  // Falas do público coletadas pelo sistema: cada coleta vira um arquivo com o nome da fonte.
  const daFonte = (nome: string) => listaMateriais.filter((m) => m.nome === nome);
  const estadoDaFala = (nome: string) => {
    const arquivos = daFonte(nome);
    return arquivos.length ? `${arquivos.length} ${arquivos.length === 1 ? "coleta" : "coletas"}, última em ${dia(arquivos[0].criadoEm)}` : "não coletado";
  };
  const fontesFala = Object.keys(FONTES_PUBLICO) as (keyof typeof FONTES_PUBLICO)[];
  const fontesFeitas =
    CATEGORIAS.filter((c) => web.some((e) => e.fonte === c.fonte)).length +
    (meta.length > 0 ? 1 : 0) +
    (daFonte(MATERIAL_YOUTUBE).length > 0 ? 1 : 0) +
    fontesFala.filter((k) => daFonte(FONTES_PUBLICO[k].nome).length > 0).length;
  const totalFontes = CATEGORIAS.length + 2 + fontesFala.length;

  // Anunciantes sugeridos para a busca por nome: o próprio cliente, os concorrentes cadastrados e os da última
  // análise. Os da descoberta são marcados direto no ranking (busca pela página).
  const sugeridos: string[] = [];
  for (const nome of [cliente.nome, ...(cliente.concorrentes ?? "").split("\n"), ...(daAnalise?.concorrentes.map((c) => c.nome) ?? [])]) {
    const limpo = nome.trim();
    if (limpo && !sugeridos.some((s) => s.toLowerCase() === limpo.toLowerCase())) sugeridos.push(limpo);
  }

  return (
    <>
      <CabecalhoTela titulo="Estudo">
        A base do cliente. Colete a pesquisa, analise e consulte o resultado. Roda uma vez e vale para todas as copys;
        atualize quando o mercado ou o cliente mudar.
      </CabecalhoTela>

      <Bancada
        tituloPastas="Base do cliente"
        acoes={[
          {
            ancora: "coletar",
            nome: "Coletar pesquisa",
            titulo: "Coletar pesquisa",
            descricao: "O que o público diz, o que o mercado promete e o contexto do nicho. Cada coleta guarda trechos literais, com o link de onde vieram.",
            icone: "coletar",
            pago: "pago",
            rodape: coletando ? "coletando agora" : `${fontesFeitas} de ${totalFontes} fontes coletadas`,
            alerta: !coletando && fontesFeitas === 0,
            estado: `${fontesFeitas} de ${totalFontes} fontes coletadas`,
            ajuda: (
              <>
                <p>
                  Cliente novo: clique em “Montar o estudo”. O Claude lê os dados do cliente, busca na web e preenche os termos do YouTube e os
                  endereços do Reclame Aqui e do Google (do cliente e dos concorrentes). Endereço que não apareceu numa busca é descartado
                  pelo código. Quando ele termina, tudo aparece marcado, com o custo de cada fonte e o total: confira, corrija e confirme.
                  O sistema coleta em fila e roda a análise no fim.
                </p>
                <p>
                  Marque as fontes e clique em coletar: elas rodam uma depois da outra e tudo vira evidência sem outro passo. Com
                  “Analisar ao terminar” marcado, a análise roda no fim da fila. Os termos e
                  endereços de cada fonte ficam guardados no cliente; da próxima vez é só marcar. Nas falas do público (YouTube, Reclame
                  Aqui, Google), o texto bruto fica guardado na pasta Cliente, aba Arquivos, e o custo mostrado já inclui a extração das
                  evidências.
                </p>
                <p>
                  Os anúncios da Meta entram na fila pelo nome do cliente e dos concorrentes do cadastro. A descoberta de anunciantes por
                  tema, com o ranking, continua à parte, mais abaixo. Toda evidência é um trecho
                  literal com link; trecho que o código encontra na origem aparece como conferido.
                </p>
              </>
            ),
            conteudo: (
              <>
                {avisoSemMaterial}
                <PainelColeta
                  // Os campos nascem do que está guardado: quando o preparo termina, o painel remonta com o resultado.
                  key={JSON.stringify(cliente.fontesColeta ?? null)}
                  preparo={{
                    tetoUsd: PREPARO_FONTES.tetoUsd,
                    rodando: tiposRodando.has("preparo_fontes"),
                    ultimo: preparo?.concluidoEm ? { em: dataHora(preparo.concluidoEm), resumo: preparo.resumo ?? "" } : null,
                    bloqueio: !temChave ? SEM_CHAVE : !cliente.descricao ? "Preencha antes o que o cliente vende (pasta Cliente, aba Dados)." : undefined,
                    acao: iniciarPreparoFontes.bind(null, id),
                  }}
                  linhas={[
                    {
                      chave: "youtube",
                      titulo: "Comentários do YouTube",
                      apoio: "Comentários dos vídeos mais comentados sobre o tema.",
                      estado: estadoDaFala(MATERIAL_YOUTUBE),
                      feita: daFonte(MATERIAL_YOUTUBE).length > 0,
                      bloqueio: !temYoutube ? SEM_YOUTUBE : !temChave ? SEM_CHAVE : undefined,
                    },
                    ...fontesFala.map((k) => ({
                      chave: k,
                      titulo: FONTES_PUBLICO[k].nome,
                      apoio: k === "google" ? "Avaliações de negócio com endereço físico." : "Reclamações contra o cliente e contra concorrentes.",
                      estado: tiposRodando.has("coleta_publico") ? "há uma coleta de falas rodando" : estadoDaFala(FONTES_PUBLICO[k].nome),
                      feita: daFonte(FONTES_PUBLICO[k].nome).length > 0,
                      rodando: tiposRodando.has("coleta_publico"),
                      bloqueio: !temApify ? SEM_APIFY : !temChave ? SEM_CHAVE : undefined,
                    })),
                    {
                      chave: "meta",
                      titulo: "Anúncios da Meta",
                      apoio: "Os anúncios ativos do cliente e dos concorrentes do cadastro, pelo nome.",
                      estado: tiposRodando.has("coleta_meta")
                        ? "coletando agora"
                        : meta.length
                          ? `${meta.length} anúncios de ${anunciantesColetados} anunciantes, última em ${dia(meta[0].coletadoEm)}`
                          : "não coletado",
                      feita: meta.length > 0,
                      rodando: tiposRodando.has("coleta_meta"),
                      bloqueio: !temApify ? SEM_APIFY : undefined,
                    },
                    ...CATEGORIAS.map((c) => {
                      const trechos = web.filter((e) => e.fonte === c.fonte);
                      return {
                        chave: c.fonte,
                        titulo: c.nome,
                        apoio: APOIO_WEB[c.fonte],
                        estado: tiposRodando.has("coleta_web") ? "há uma coleta rodando" : trechos.length ? `${trechos.length} trechos, última em ${dia(trechos[0].coletadoEm)}` : "não coletado",
                        feita: trechos.length > 0,
                        rodando: tiposRodando.has("coleta_web"),
                        bloqueio: !temChave ? SEM_CHAVE : undefined,
                      };
                    }),
                  ]}
                  fontes={cliente.fontesColeta ?? {}}
                  web={{
                    tetoUsd: COLETA_WEB.tetoUsd,
                    tetoPorParteUsd: COLETA_WEB.tetoPorParteUsd,
                    partes: Object.fromEntries(
                      CATEGORIAS.map((c) => [
                        c.fonte,
                        `${DETALHE_WEB[c.fonte]} O Claude navega com até ${COLETA_WEB.buscasPorCategoria} buscas e ${COLETA_WEB.leiturasPorCategoria} páginas. Coletar de novo substitui os trechos antigos desta parte.`,
                      ]),
                    ) as Record<(typeof CATEGORIAS)[number]["fonte"], string>,
                  }}
                  meta={{
                    anunciantes: anunciantesDoCadastro(cliente.nome, cliente.concorrentes, COLETA_META.maxAnunciantes).map((nome) => ({
                      nome,
                      pagina: paginaDe(nome, cliente.fontesColeta?.meta?.paginas)?.url ?? null,
                    })),
                    tetoUsd: COLETA_META.tetoUsd,
                    tetoPorAnuncianteUsd: COLETA_META.tetoPorAnuncianteUsd,
                    anunciosPorAnunciante: COLETA_META.anunciosPorAnunciante,
                  }}
                  montagem={montagem}
                  youtube={{
                    maxTermos: COLETA_YOUTUBE.maxTermos,
                    videosPorTermo: COLETA_YOUTUBE.videosPorTermo,
                    maxLinks: COLETA_YOUTUBE.maxLinks,
                    caracteresPorVideo: COLETA_YOUTUBE.comentariosPorVideo * (COLETA_YOUTUBE.caracteresMaximosPorComentario + 2) + 300,
                  }}
                  publico={{
                    reclame_aqui: {
                      ...limitesDaFonte("reclame_aqui"),
                      dica: "Procure a empresa em reclameaqui.com.br e copie o endereço da página dela. Reclamação de concorrente mostra a dor do mercado; a do cliente fica separada na análise.",
                    },
                    google: {
                      ...limitesDaFonte("google"),
                      dica: "Abra o lugar no Google Maps e copie o link; buscar pelo nome traz o lugar errado.",
                    },
                  }}
                  extracao={PRECO_EXTRACAO}
                  analise={{
                    fixoUsd: custoMaximoAnalise(0),
                    porTokenUsd: custoMaximoAnalise(1) - custoMaximoAnalise(0),
                    tokensAtuais: tokensEstimados(lista),
                    tokensPorFala: TOKENS_NOVOS_ANALISE.fala,
                    tokensWeb: TOKENS_NOVOS_ANALISE.web,
                    tokensMeta: TOKENS_NOVOS_ANALISE.meta,
                  }}
                  ocupado={rodando}
                  salvar={salvarFontesColeta.bind(null, id)}
                  coletar={coletarFontes.bind(null, id)}
                />

                <h3 className="pt-3 text-sm font-semibold text-zinc-900">Anúncios da Meta com escolha manual</h3>
                <Fonte
                  titulo="Anúncios da Meta"
                  apoio="Os anúncios ativos de quem anuncia no nicho, com texto, tempo no ar e formato."
                  estado={
                    tiposRodando.has("descoberta_meta")
                      ? "descobrindo anunciantes"
                      : tiposRodando.has("coleta_meta")
                        ? "coletando agora"
                        : meta.length
                          ? `${meta.length} anúncios de ${anunciantesColetados} anunciantes, última em ${dia(meta[0].coletadoEm)}`
                          : "não coletado"
                  }
                  feita={meta.length > 0}
                  rodando={tiposRodando.has("descoberta_meta") || tiposRodando.has("coleta_meta")}
                  lado={<Pago />}
                >
                  <Abas
                    abas={[
                      {
                        nome: "Descobrir anunciantes",
                        contagem: ranking.length || undefined,
                        conteudo: (
                          <>
                            {descoberta && resultadoDescoberta && ranking.length > 0 && (
                              <RankingAnunciantes
                                linhas={ranking.map((p) => ({
                                  pagina: p.pagina,
                                  paginaId: p.paginaId,
                                  anuncios: p.anuncios,
                                  termos: p.termos.length,
                                  maiorTempoNoAr: p.maiorTempoNoAr,
                                  videos: p.videos,
                                  exemplo: p.exemplo,
                                  totalAtivos: p.totalAtivos ?? null,
                                  totalExato: p.totalExato !== false,
                                  doCliente: ehCliente(p.pagina),
                                }))}
                                cabecalho={`Descoberta de ${dia(descoberta.iniciadoEm)}${descoberta.status === "concluida" ? "" : " (parcial)"}, termos: ${resultadoDescoberta.termos.map((t) => `"${t}"`).join(", ")}. ${resultadoDescoberta.medido ? "Ordem: total de anúncios ativos da página no Brasil." : "Sem medição: ordem por em quantos termos a página apareceu."}`}
                                medido={Boolean(resultadoDescoberta.medido)}
                                totalTermos={resultadoDescoberta.termos.length}
                                maxSelecao={COLETA_META.maxAnunciantes}
                                custoPorAnunciante={COLETA_META.custoEstimadoPorAnuncianteUsd}
                                tetoUsd={COLETA_META.tetoUsd}
                                desabilitado={rodando || !temApify}
                                motivoDesabilitado={!temApify ? SEM_APIFY : rodando ? AGUARDE : undefined}
                                acao={iniciarColetaMeta.bind(null, id)}
                              />
                            )}
                            <p className="text-sm text-zinc-500">
                              {ranking.length
                                ? "Marque no ranking quem é do nicho para coletar os anúncios. Ou faça uma descoberta nova:"
                                : "Busca os anúncios mais vistos de cada tema e mede quantos anúncios ativos têm as páginas que mais aparecem. Depois você marca de quem coletar."}
                            </p>
                            <FormColetaMeta
                              sugeridos={[]}
                              rotuloBotao="Descobrir anunciantes por tema"
                              instrucao={`Termos para buscar (um por linha, até ${DESCOBERTA_META.maxTermos}). Use as palavras que os anúncios do nicho usam.`}
                              unidade="termos"
                              exemplo={"revisão de financiamento\nparcela do carro\njuros abusivos"}
                              custoPorAnunciante={DESCOBERTA_META.custoEstimadoPorTermoUsd}
                              custoExtra={DESCOBERTA_META.custoEstimadoMedicaoUsd}
                              notaCusto={`, mais a medição de ${DESCOBERTA_META.candidatosParaMedir} páginas`}
                              maxAnunciantes={DESCOBERTA_META.maxTermos}
                              tetoUsd={DESCOBERTA_META.tetoUsd}
                              desabilitado={rodando || !temApify}
                              motivoDesabilitado={!temApify ? SEM_APIFY : rodando ? AGUARDE : undefined}
                              acao={iniciarDescobertaMeta.bind(null, id)}
                            />
                          </>
                        ),
                      },
                      {
                        nome: "Buscar por nome",
                        conteudo: (
                          <>
                            <p className="text-sm text-zinc-500">Para anunciantes que você já conhece: o cliente, os concorrentes cadastrados e os da análise.</p>
                            <FormColetaMeta
                              sugeridos={sugeridos.slice(0, COLETA_META.maxAnunciantes)}
                              custoPorAnunciante={COLETA_META.custoEstimadoPorAnuncianteUsd}
                              maxAnunciantes={COLETA_META.maxAnunciantes}
                              tetoUsd={COLETA_META.tetoUsd}
                              desabilitado={rodando || !temApify}
                              motivoDesabilitado={!temApify ? SEM_APIFY : rodando ? AGUARDE : undefined}
                              acao={iniciarColetaMeta.bind(null, id)}
                            />
                          </>
                        ),
                      },
                    ]}
                  />
                </Fonte>


                {semExtrair > 0 && (
                  <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-700">
                    {semExtrair} {semExtrair === 1 ? "arquivo ficou" : "arquivos ficaram"} sem as evidências extraídas (extração parada, com erro ou
                    anterior à extração automática).{" "}
                    <a href="#cliente:arquivos" className="underline">
                      Abrir os arquivos
                    </a>
                  </p>
                )}
              </>
            ),
          },
          {
            ancora: "analisar",
            nome: "Analisar",
            titulo: "Analisar a pesquisa",
            descricao: "O Claude lê todas as evidências e organiza personas, dores, desejos, objeções, concorrentes e o que o mercado já satura.",
            icone: "analisar",
            pago: "pago",
            rodape: tiposRodando.has("analise")
              ? "analisando agora"
              : lista.length === 0
                ? "colete a pesquisa antes"
                : !analise
                  ? "ainda não feita"
                  : analiseVelha
                    ? "há evidências novas"
                    : `feita em ${dia(analise.criadoEm)}`,
            alerta: !tiposRodando.has("analise") && lista.length > 0 && (!analise || analiseVelha),
            estado: analise ? `última em ${dataHora(analise.criadoEm)}` : "ainda não feita",
            ajuda: (
              <p>
                Uma chamada ao Claude com todas as evidências. Cada item do resultado aponta para os trechos que o sustentam. O resultado fica na
                pasta Análise e é a base dos conceitos. Só é preciso refazer quando entrarem evidências novas.
              </p>
            ),
            conteudo: (
              <>
                {avisoSemMaterial}
                <Numeros
                  itens={[
                    { rotulo: "evidências para ler", valor: lista.length },
                    { rotulo: "falas do público", valor: lista.filter((e) => e.fonte === "publico").length },
                    { rotulo: "conferidas na origem", valor: conferidas },
                    { rotulo: "última análise", valor: analise ? dia(analise.criadoEm) : "nunca" },
                  ]}
                />
                <Cartao
                  titulo={!analise ? "Rodar a primeira análise" : analiseVelha ? "Há evidências novas desde a última análise" : "Refazer a análise"}
                  apoio={
                    !analise
                      ? "Sem análise não há personas nem dores para os conceitos."
                      : analiseVelha
                        ? "O que foi coletado depois dela ainda não entra nos conceitos nem nos roteiros."
                        : "Nada novo desde a última. Só é preciso refazer quando entrarem evidências novas."
                  }
                  lado={analiseVelha ? <Selo tom="ambar" icone="atencao">desatualizada</Selo> : undefined}
                >
                  <BotaoComEstimativa
                    rotulo={rodando ? "Aguarde a execução em andamento..." : analise ? "Refazer análise" : "Rodar análise"}
                    estimativa={`no máximo ${formatarUsd(maximoAnalise)}`}
                    detalhe={`Uma chamada ao Claude com as ${lista.length} evidências. O máximo considera a saída mais longa possível; o normal é bem menos. Você pode parar a qualquer momento.`}
                    desabilitado={rodando || !temChave || lista.length === 0}
                    motivoDesabilitado={!temChave ? SEM_CHAVE : lista.length === 0 ? "Colete a pesquisa antes: não há evidências para analisar." : undefined}
                    acao={iniciarAnalise.bind(null, id)}
                  />
                </Cartao>
              </>
            ),
          },
        ]}
        pastas={[
          {
            ancora: "cliente",
            nome: "Cliente",
            titulo: cliente.nome,
            quantidade: listaMateriais.length,
            alerta: !cliente.descricao || camposFaltando.length > 0 || semExtrair > 0,
            detalhe: !cliente.descricao
              ? "falta o que vende"
              : camposFaltando.length
                ? `faltam: ${camposFaltando.join(", ")}`
                : semExtrair > 0
                  ? `${semExtrair} arquivos sem extrair`
                  : "dados, regras e arquivos",
            estado: "Dados, produto, regras e arquivos do cliente",
            ajuda: (
              <>
                <p>Dados: o que o cliente vende, o site, os concorrentes e o público. Alimentam as coletas.</p>
                <p>
                  Produto: a ficha do produto. Cada fato da oferta (preço, cobrança, renovação, garantia, oferta...) com a fonte e a situação.
                  Só item confirmado pode entrar em conceito; oferta precisa também de validade conhecida. O que está a confirmar vira
                  pergunta para o cliente.
                </p>
                <p>
                  Regras e compliance: entram em todo conceito e em todo roteiro deste cliente, e viram itens da checagem. Cada vez que você salva
                  as regras, uma versão nova é guardada.
                </p>
                <p>
                  Arquivos: o que o cliente manda (call de onboarding, briefing) e as falas do público coletadas. Ao guardar, a extração começa
                  sozinha: o Claude tira trechos literais e o código confere cada um no texto. Se ela falhar ou for parada, o arquivo fica
                  marcado como sem extrair e tem o botão para tentar de novo.
                </p>
              </>
            ),
            conteudo: (
              <Abas
                abas={[
                  {
                    nome: "Dados",
                    chave: "dados",
                    conteudo: (
                      <>
                        <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
                          <div className="space-y-3">
                            <AvatarCliente nome={cliente.nome} url={urlFoto(cliente.id, cliente.foto)} tamanho="g" />
                            <FormFoto clienteId={cliente.id} temFoto={Boolean(cliente.foto)} />
                          </div>
                          <dl className="grid content-start gap-3 sm:grid-cols-2">
                            <Linha rotulo="Nome" valor={cliente.nome} />
                            <Linha rotulo="Site" valor={cliente.site} />
                            <Linha rotulo="O que vende" valor={cliente.descricao} largo />
                            <Linha rotulo="Concorrentes" valor={cliente.concorrentes} />
                            <Linha rotulo="Público imaginado" valor={cliente.publico} />
                          </dl>
                        </div>
                        <FormSigla clienteId={cliente.id} sigla={cliente.sigla} travada={Boolean(cliente.sigla) && siglaFixa} anteriores={cliente.siglasAnteriores ?? []} />
                        <details className="rounded-xl border border-zinc-200" open={!cliente.descricao}>
                          <summary className="cursor-pointer rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-100/60">Editar dados</summary>
                          <form action={atualizarCliente.bind(null, cliente.id)} className="grid gap-3 border-t border-zinc-200 p-3 sm:grid-cols-2">
                            <Campo nome="nome" rotulo="Nome *" valor={cliente.nome} obrigatorio />
                            <Campo nome="site" rotulo="Site" valor={cliente.site} />
                            <div className="sm:col-span-2">
                              <Campo nome="descricao" rotulo="O que vende" valor={cliente.descricao} multilinha />
                            </div>
                            <Campo nome="concorrentes" rotulo="Concorrentes (um por linha)" valor={cliente.concorrentes} multilinha />
                            <Campo nome="publico" rotulo="Público imaginado" valor={cliente.publico} multilinha />
                            <div className="sm:col-span-2">
                              <button className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110">Salvar</button>
                            </div>
                          </form>
                        </details>
                      </>
                    ),
                  },
                  {
                    nome: "Produto",
                    chave: "produto",
                    contagem: ficha.itens.length,
                    conteudo: (
                      <>
                        <Numeros
                          itens={[
                            { rotulo: "produtos e planos", valor: ficha.produtos.length },
                            { rotulo: "itens", valor: ficha.itens.length },
                            { rotulo: "confirmados", valor: ficha.itens.filter((i) => i.situacao === "confirmado").length },
                            { rotulo: "a confirmar", valor: itensAConfirmar, alerta: itensAConfirmar > 0 },
                          ]}
                        />
                        <FichaProduto
                          produtos={ficha.produtos}
                          itens={ficha.itens}
                          hoje={hojeLocal()}
                          acoes={{
                            salvarProduto: salvarProduto.bind(null, id),
                            ativarProduto: definirProdutoAtivo,
                            excluirProduto,
                            salvarItem: salvarItem.bind(null, id),
                            situacaoItem: definirSituacaoItem,
                            excluirItem,
                            confirmarDoSiteDeHoje: confirmarItensDoSiteDeHoje.bind(null, id),
                            prepararRascunho: prepararRascunhoFicha.bind(null, id),
                            rodarRascunho: iniciarRascunhoFicha.bind(null, id),
                          }}
                          rascunhoBloqueado={!temChave ? SEM_CHAVE : !cliente.site ? "Preencha o site do cliente na aba Dados." : rodando ? AGUARDE : null}
                        />
                      </>
                    ),
                  },
                  {
                    nome: "Regras",
                    chave: "regras",
                    conteudo: (
                      <>
                        <Cartao
                          titulo="Regras de escrita deste cliente"
                          apoio="Valem só para este cliente e somam ao método da agência."
                          lado={regras ? <Selo tom="verde" icone="feito">versão {regras.versao}</Selo> : <Selo tom="ambar" icone="atencao">nenhuma ainda</Selo>}
                        >
                          <EditorMetodo
                            texto={regras?.texto ?? ""}
                            versao={regras?.versao ?? null}
                            linhas={10}
                            dica="Regras que valem só para este cliente: o que nunca dizer, números ou promessas proibidos, CTA e destino, tom."
                            acao={salvarMetodoAcao.bind(null, id)}
                          />
                        </Cartao>
                        <Cartao titulo="Compliance" lado={compliance ? <Selo tom="verde" icone="feito">preenchido</Selo> : <Selo tom="cinza">vazio</Selo>}>
                          <FormCompliance texto={compliance} acao={salvarCompliance.bind(null, id)} />
                        </Cartao>
                      </>
                    ),
                  },
                  {
                    nome: "Arquivos",
                    chave: "arquivos",
                    contagem: listaMateriais.length,
                    conteudo: (
                      <>
                        <Numeros
                          itens={[
                            { rotulo: "arquivos guardados", valor: listaMateriais.length },
                            { rotulo: "sem extrair", valor: semExtrair, alerta: semExtrair > 0 },
                            { rotulo: "evidências extraídas", valor: lista.filter(deMaterial).length },
                            { rotulo: "de falas do público", valor: listaMateriais.filter((m) => m.natureza === "publico").length },
                          ]}
                        />
                        <details className="rounded-xl border border-zinc-200" open={listaMateriais.length === 0}>
                          <summary className="cursor-pointer rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-100/60">
                            Adicionar arquivo ou texto
                          </summary>
                          <div className="space-y-2 border-t border-zinc-200 p-3">
                            <FormMaterial clienteId={id} extracao={PRECO_EXTRACAO} />
                          </div>
                        </details>
                        {listaMateriais.length > 0 && (
                          <ul className="space-y-3">
                            {listaMateriais.map((m) => {
                              const doMaterial = evidenciasDoMaterial(m.id);
                              const conferidasDoMaterial = doMaterial.filter((e) => e.verificado).length;
                              return (
                                <li key={m.id}>
                                  <Cartao
                                    titulo={m.descricao || m.nome}
                                    apoio={`${m.descricao ? `${m.nome}, ` : ""}${m.tipo.toUpperCase()}, ${tamanhoTexto(m.caracteres)}, ${dataHora(m.criadoEm)}`}
                                    lado={
                                      <span className="flex flex-wrap items-center gap-2">
                                        {m.natureza === "publico" && <Selo tom="azul">falas do público</Selo>}
                                        {m.extraidoEm ? (
                                          <Selo tom="verde" icone="feito">
                                            {doMaterial.length} evidências
                                          </Selo>
                                        ) : (
                                          <Selo tom="ambar" icone="atencao">
                                            sem extrair
                                          </Selo>
                                        )}
                                      </span>
                                    }
                                  >
                                    <p className="line-clamp-2 text-xs text-zinc-500">{m.previa}</p>
                                    {m.extraidoEm && (
                                      <p className="text-sm text-zinc-600">
                                        {conferidasDoMaterial} de {doMaterial.length} conferidas no texto, extraídas em {dataHora(m.extraidoEm)}.
                                      </p>
                                    )}
                                    <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                                      <BotaoComEstimativa
                                        rotulo={rodando ? "Aguarde a execução em andamento..." : m.extraidoEm ? "Extrair de novo" : "Extrair evidências"}
                                        estimativa={`no máximo ${formatarUsd(custoMaximoExtracao(m.caracteres))}`}
                                        detalhe={`Uma chamada ao Claude com o texto inteiro do arquivo. O máximo considera a saída mais longa possível; o normal é bem menos.${m.extraidoEm ? " As evidências desta extração substituem as anteriores deste arquivo." : ""} Você pode parar a qualquer momento.`}
                                        desabilitado={rodando || !temChave}
                                        motivoDesabilitado={!temChave ? SEM_CHAVE : undefined}
                                        acao={iniciarExtracaoMaterial.bind(null, m.id)}
                                      />
                                      <span className="ml-auto flex items-center gap-3 py-2 text-sm">
                                        <a href={`/api/clientes/${id}/materiais/${m.id}`} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">
                                          Abrir
                                        </a>
                                        <BotaoExcluirMaterial clienteId={id} materialId={m.id} evidencias={doMaterial.length} />
                                      </span>
                                    </div>
                                  </Cartao>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </>
                    ),
                  },
                ]}
              />
            ),
          },
          {
            ancora: "evidencias",
            nome: "Evidências",
            titulo: "Evidências coletadas",
            quantidade: lista.length,
            detalhe: lista.length ? `${conferidas} conferidas na origem` : "nenhuma ainda",
            estado: `${lista.length} no total`,
            conteudo:
              lista.length === 0 ? (
                <p className="text-sm text-zinc-500">Nada coletado ainda. Use “Coletar pesquisa”.</p>
              ) : (
                <>
                  <Numeros
                    itens={[
                      { rotulo: "evidências", valor: lista.length },
                      { rotulo: "conferidas na origem", valor: conferidas },
                      { rotulo: "falas do público", valor: lista.filter((e) => e.fonte === "publico").length },
                      { rotulo: "anúncios da Meta", valor: meta.length },
                    ]}
                  />
                  <ListaEvidencias
                    nomes={NOME_FONTE}
                    itens={lista.map((ev) => ({
                      id: ev.id,
                      fonte: ev.fonte,
                      url: ev.url,
                      titulo: ev.titulo,
                      trecho: ev.trecho,
                      verificado: ev.verificado,
                      observacao: ev.observacao,
                      diasNoAr: (ev.metadados as { diasNoAr?: number | null } | null)?.diasNoAr ?? null,
                    }))}
                  />
                </>
              ),
          },
          {
            ancora: "analise",
            nome: "Análise",
            titulo: "Análise da pesquisa",
            quantidade: itensDaAnalise,
            alerta: analiseVelha,
            detalhe: !analise ? "ainda não feita" : analiseVelha ? "há evidências novas" : `feita em ${dia(analise.criadoEm)}`,
            estado: analise ? `feita em ${dataHora(analise.criadoEm)}` : "ainda não feita",
            conteudo: !analise || !daAnalise ? (
              <p className="text-sm text-zinc-500">Ainda não há análise. Colete a pesquisa e use “Analisar”.</p>
            ) : (
              <>
                {analiseVelha && (
                  <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-700">
                    Entraram evidências depois desta análise.{" "}
                    <a href="#analisar" className="underline">
                      Analisar de novo
                    </a>
                  </p>
                )}
                <Numeros
                  itens={[
                    { rotulo: "personas", valor: atuais.filter((p) => p.ativa).length },
                    { rotulo: "dores", valor: daAnalise.dores.length },
                    { rotulo: "desejos", valor: daAnalise.desejos.length },
                    { rotulo: "objeções", valor: daAnalise.objecoes.length },
                  ]}
                />
                <VisaoAnalise
                  analise={daAnalise}
                  criadoEm={analise.criadoEm.toISOString()}
                  evidencias={Object.fromEntries(lista.map((ev) => [ev.id, { url: ev.url, titulo: ev.titulo, trecho: ev.trecho }]))}
                  qtdPersonas={atuais.length}
                  personas={
                    <EditorPersonas
                      personas={personasNaTela}
                      arquivadas={arquivadas.map((a) => ({ id: a.id, nome: a.nome, forca: a.forca, arquivadaEm: dia(a.arquivadaEm!) }))}
                      pendencia={pendencia ? { novas: pendencia.novas, editadas: pendencia.editadas, criadoEm: dataHora(pendencia.criadoEm) } : null}
                      niveis={NIVEIS_CONSCIENCIA}
                      pedirAoCliente={pedirAoCliente}
                      refazer={
                        entradaRefazer
                          ? {
                              maximo: custoMaximoRefazer(entradaRefazer),
                              evidencias: entradaRefazer.evidencias,
                              desabilitado: !temChave ? SEM_CHAVE : rodando ? AGUARDE : undefined,
                            }
                          : null
                      }
                      acoes={{
                        salvar: salvarPersona,
                        ativar: definirPersonaAtiva,
                        reativar: reativarPersona,
                        substituir: substituirPersonas.bind(null, id),
                        refazer: iniciarRefazerPersonas.bind(null, id),
                      }}
                    />
                  }
                />
              </>
            ),
          },
        ]}
      />
    </>
  );
}

// Uma fonte de coleta dentro de "Coletar pesquisa": fechada, mostra o nome e o que já foi coletado; aberta, o formulário.
function Fonte({
  titulo,
  apoio,
  estado,
  feita,
  rodando,
  lado,
  children,
}: {
  titulo: string;
  apoio: string;
  estado: string;
  feita: boolean;
  rodando?: boolean;
  lado?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group/fonte rounded-2xl border border-zinc-200 bg-zinc-50">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-3 hover:bg-zinc-100/60 [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-open/fonte:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="min-w-0 flex-1 basis-64">
          <span className="block truncate font-semibold text-zinc-900">{titulo}</span>
          <span className="block truncate text-sm text-zinc-500">{apoio}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {rodando ? (
            <Selo tom="azul" icone="rodando">{estado}</Selo>
          ) : (
            <Selo tom={feita ? "verde" : "cinza"} icone={feita ? "feito" : undefined}>
              {estado}
            </Selo>
          )}
          {lado}
        </span>
      </summary>
      <div className="space-y-4 border-t border-zinc-200 px-4 py-4">{children}</div>
    </details>
  );
}

function tamanhoTexto(caracteres: number) {
  return caracteres < 1000 ? `${caracteres} caracteres` : `${Math.round(caracteres / 1000)} mil caracteres`;
}

// Um campo da ficha: rótulo pequeno em cima, valor embaixo, num cartão.
function Linha({ rotulo, valor, largo }: { rotulo: string; valor: string | null; largo?: boolean }) {
  return (
    <div className={`rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 ${largo ? "sm:col-span-2" : ""}`}>
      <dt className="text-xs text-zinc-500">{rotulo}</dt>
      <dd className={`mt-0.5 text-sm whitespace-pre-line ${valor ? "text-zinc-900" : "text-zinc-400"}`}>{valor ?? "Não informado"}</dd>
    </div>
  );
}

function Campo({
  nome,
  rotulo,
  valor,
  multilinha,
  obrigatorio,
}: {
  nome: string;
  rotulo: string;
  valor: string | null;
  multilinha?: boolean;
  obrigatorio?: boolean;
}) {
  const classe = "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm";
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{rotulo}</span>
      {multilinha ? (
        <textarea name={nome} rows={3} defaultValue={valor ?? ""} className={classe} />
      ) : (
        <input name={nome} defaultValue={valor ?? ""} required={obrigatorio} className={classe} />
      )}
    </label>
  );
}
