import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, conceitos, evidencias, execucoes, lotes, materiais } from "@/db/schema";
import { iniciarAnalise, iniciarColetaMeta, iniciarDescobertaMeta } from "@/app/actions";
import { coletarFontes, iniciarPreparoFontes, salvarFontesColeta } from "@/app/acoes-coleta";
import { arquivarPersona, definirPersonaAtiva, iniciarRefazerPersonas, reativarPersona, substituirPersonas } from "@/app/acoes-personas";
import {
  aprovarPersona,
  aprovarTodasPropostas,
  arquivarItemAnalise,
  definirEvidenciasItem,
  definirEvidenciasPersona,
  descartarPersona,
  descartarTodasPropostas,
  iniciarSugerirPersonas,
  iniciarLigarPersonas,
  ligarItemAPersona,
  desligarItemDaPersona,
  aprovarLigacaoItem,
  aprovarTodasLigacoes,
  procurarEvidencias,
  recuperarPersona,
  salvarPersonaDoPainel,
  criarItemAnalise,
  criarPersona,
  definirProdutoFoco,
  excluirItemAnalise,
  excluirPersona,
  reativarItemAnalise,
  salvarItemAnalise,
  substituirItensAnalise,
} from "@/app/acoes-painel";
import { CabecalhoTela, Carregando, Pago, Selo, TituloSecao } from "@/components/bloco";
import { Abas } from "@/components/painel";
import { BotaoAbrirPainel } from "@/components/botao-abrir-painel";
import { BotaoComEstimativa } from "@/components/botao-com-estimativa";
import { BuscaEvidencias } from "@/components/busca-evidencias";
import { FormColetaMeta } from "@/components/form-coleta-meta";
import { PainelCliente, type EvidenciaLigada, type ItemPainel, type PersonaPainel } from "@/components/painel-cliente";
import { IconeAlerta } from "@/components/icones";
import { CartaoLista } from "@/components/cartao-lista";
import { enderecoDoAvatar, listarAvatares } from "@/lib/avatares";
import { definirAvatarPersona, definirNomeFicticioPersona } from "@/app/acoes-avatares";
import { PainelEtapas } from "@/components/pastas-etapas";
import { ProdutoFoco } from "@/components/produto-foco";
import { RankingAnunciantes } from "@/components/ranking-anunciantes";
import { custoMaximoAnalise, tokensEstimados, type AnaliseGuardada } from "@/lib/analise";
import { AGUARDE, carregarCliente, execucoesRodando, SEM_APIFY, SEM_CHAVE, SEM_YOUTUBE, situacao } from "@/lib/cliente-dados";
import { COLETA_YOUTUBE, FONTES_PUBLICO } from "@/lib/coleta-publico";
import { PainelColeta } from "@/components/painel-coleta";
import { anunciantesDoCadastro, paginaDe, TOKENS_NOVOS_ANALISE } from "@/lib/fontes-coleta";
import { PREPARO_FONTES } from "@/lib/preparo-fontes";
import { PRECO_EXTRACAO } from "@/lib/material";
import { CATEGORIAS, COLETA_WEB } from "@/lib/coleta-web";
import { COLETA_META, DESCOBERTA_META, paginaDoAnunciante, type ResultadoDescoberta } from "@/lib/coleta-meta";
import { dataHora } from "@/lib/formato";
import { pendenciaDePersonas, personasArquivadas, personasAtuais, personasDescartadas } from "@/lib/personas";
import { itensArquivados, itensAtuais, itensPropostos, pendenciaDeItens, type ItemAnalise } from "@/lib/itens-analise";
import { ligacoesDoCliente } from "@/lib/itens-personas";
import { estimarLigarPersonas } from "@/lib/ligar-itens-personas";
import { chaveDoMotivo } from "@/lib/motivos";
import { pedidosQuemCompra } from "@/lib/onboarding";
import { apoioDaPersona, ehHipotese } from "@/lib/apoio-persona";
import { NIVEIS_CONSCIENCIA } from "@/lib/conceitos";
import { custoMaximoRefazer, montarEntradaRefazer } from "@/lib/refazer-personas";
import { fichaDoCliente } from "@/lib/ficha";
import { formatarUsd } from "@/lib/precos";
import { custoMaximoLigacao, entradaDaLigacao } from "@/lib/ligar-evidencias";
import { estimarSugerir } from "@/lib/sugerir-personas";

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
  concorrente: "Lê os sites dos concorrentes informados no cadastro (página do cliente, aba Dados). Só se não houver nenhum é que o Claude procura concorrentes por conta própria.",
  noticia: "Busca notícias do nicho dos últimos 12 meses que mexam com o bolso, o problema ou o desejo de quem compra.",
  mercado: "Busca dados e tendências do setor: tamanho, crescimento, comportamento de compra, mudanças recentes.",
};
// Nome do material que a coleta do YouTube cria (src/lib/coleta-publico.ts).
const MATERIAL_YOUTUBE = "Comentários do YouTube";

// Painel do cliente (D76, era o Estudo): em cima, o produto em foco e "Coletar pesquisa" (a análise roda no fim da
// coleta); depois o público em cartões, dores, desejos e objeções em três colunas, os alertas com as reclamações
// contra o cliente e, no rodapé, o resto da análise e as evidências. Clicar num cartão abre a gaveta de edição.
export default function PaginaPainel({ params }: PageProps<"/clientes/[id]/painel">) {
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
  const { rodando, temChave, temApify, temYoutube } = await situacao(id);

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
  const semExtrair = listaMateriais.filter((m) => !m.extraidoEm).length;
  const conferidas = lista.filter((e) => e.verificado).length;
  const analiseVelha = Boolean(analise && lista[0] && lista[0].coletadoEm > analise.criadoEm);
  const daAnalise = analise ? (analise.conteudo as AnaliseGuardada) : null;
  // Personas editáveis (D68, P2): a tabela personas. As evidências ficam pelo id; o código mostrado é o da análise atual.
  const atuais = await personasAtuais(id);
  const arquivadas = await personasArquivadas(id);
  const descartadas = await personasDescartadas(id);
  const pendencia = await pendenciaDePersonas(id);
  // Sem material próprio (call, briefing), as personas saem só de fonte pública: a seção mostra o que pedir (D68, P4).
  const temMaterialProprio = listaMateriais.some((m) => m.natureza === "interno");
  const pedirAoCliente = temMaterialProprio ? null : await pedidosQuemCompra();
  // Sem material próprio do cliente (D69, parte 7): o "Analisar" e o "Montar o estudo" avisam que tudo sai de fonte pública.
  const avisoSemMaterial = temMaterialProprio ? null : (
    <p className="rounded-xl bg-amber-100 px-3 py-2.5 text-sm text-amber-900">
      O cliente ainda não mandou material próprio (call de onboarding ou briefing): as personas e a ficha do produto vão sair só de fonte
      pública. O que pedir a ele está em <code>docs/onboarding-cliente.md</code>; o que ele mandar entra na página do cliente, aba <a href={`/clientes/${id}#aba:arquivos`} className="underline">Arquivos</a>.
    </p>
  );
  // "Refazer personas" (P3): custo máximo calculado do próprio pedido, antes de rodar.
  const entradaRefazer = await montarEntradaRefazer(id);
  const evPorId = new Map(lista.map((ev) => [ev.id, ev]));
  const codigoDoId = new Map(Object.entries(daAnalise?.codigos ?? {}).map(([codigo, idEv]) => [idEv, codigo]));
  const ligadas = (ids: string[]): EvidenciaLigada[] =>
    ids
      .map((idEv) => evPorId.get(idEv))
      .filter((ev): ev is NonNullable<typeof ev> => Boolean(ev))
      .map((ev) => ({ id: ev.id, codigo: codigoDoId.get(ev.id) ?? null, url: ev.url, titulo: ev.titulo, trecho: ev.trecho, fonte: ev.fonte }));

  // Quantos conceitos usaram cada persona (pelo id) e cada item (pelo motivo de origem, ou pelo texto do motivo).
  const usosConceitos = await db
    .select({ personaId: conceitos.personaId, motivo: conceitos.motivo, origem: conceitos.motivoOrigem })
    .from(conceitos)
    .innerJoin(lotes, eq(lotes.id, conceitos.loteId))
    .where(eq(lotes.clienteId, id));
  const conceitosDaPersona = (pid: string) => usosConceitos.filter((c) => c.personaId === pid).length;
  const conceitosDoItem = (titulo: string) => {
    const chave = chaveDoMotivo(titulo);
    return usosConceitos.filter((c) => {
      const o = c.origem as { tipo?: string; item?: string } | null;
      return (o?.tipo === "analise" && o.item && chaveDoMotivo(o.item) === chave) || (c.motivo && chaveDoMotivo(c.motivo) === chave);
    }).length;
  };

  const ficha = await fichaDoCliente(id);
  const nomeDoProduto = new Map(ficha.produtos.map((p) => [p.id, p.nome]));
  // Banco de avatares (D76): a imagem escolhida de cada persona; sem ela, o desenho.
  const listaAvatares = await listarAvatares();
  const urlDoAvatar = new Map(listaAvatares.map((a) => [a.id, enderecoDoAvatar(a)]));
  const personasPainel: PersonaPainel[] = atuais.map((p) => {
    const apoio = apoioDaPersona(p.evidenciaIds, (idEv) => evPorId.get(idEv)?.fonte);
    return {
      id: p.id,
      nome: p.nome,
      quem: p.quem,
      quer: p.quer,
      trava: p.trava,
      forca: p.forca,
      consciencia: p.consciencia,
      ativa: p.ativa,
      editada: p.editada,
      original: (p.original as PersonaPainel["original"]) ?? null,
      motivacao: p.motivacao,
      tipoMotivacao: p.tipoMotivacao,
      gatilho: p.gatilho,
      sinalCompra: p.sinalCompra,
      apoio,
      hipotese: ehHipotese(p.sinalCompra, apoio),
      evidencias: ligadas(p.evidenciaIds),
      evidenciasCompra: ligadas(p.compraEvidenciaIds),
      compraIds: p.compraEvidenciaIds,
      conceitos: conceitosDaPersona(p.id),
      proposta: p.proposta,
      doPublicoCliente: p.doPublicoCliente,
      produtoNome: p.produtoId ? (nomeDoProduto.get(p.produtoId) ?? null) : null,
      forcaAnterior: p.forcaAnterior,
      avatarId: p.avatarId && urlDoAvatar.has(p.avatarId) ? p.avatarId : null,
      avatarUrl: p.avatarId ? (urlDoAvatar.get(p.avatarId) ?? null) : null,
      nomeFicticio: p.nomeFicticio,
      nomeFicticioEditado: p.nomeFicticioEditado,
    };
  });
  const itens = await itensAtuais(id);
  // D79: as personas ligadas a cada item.
  const ligacoes = await ligacoesDoCliente(id);
  const paraPainel = (i: ItemAnalise): ItemPainel => ({
    id: i.id,
    tipo: i.tipo as ItemPainel["tipo"],
    titulo: i.titulo,
    explicacao: i.explicacao,
    forca: i.forca,
    comoResponder: i.comoResponder,
    editado: i.editado,
    original: (i.original as ItemPainel["original"]) ?? null,
    conceitos: i.tipo === "reclamacao" ? 0 : conceitosDoItem(i.titulo),
    evidencias: ligadas(i.evidenciaIds),
    forcaAnterior: i.forcaAnterior,
    hipotese: i.hipotese,
    personas: ligacoes.filter((l) => l.itemId === i.id).map((l) => ({ id: l.personaId, proposta: l.proposta, porque: l.porque })),
    proposta: i.proposta,
  });
  const itensPainel = itens.map(paraPainel);
  const propostosPainel = (await itensPropostos(id)).map(paraPainel);
  const ligarPersonas = await estimarLigarPersonas(id);
  const arquivadosItens = await itensArquivados(id);
  const pendenciaItens = await pendenciaDeItens(id);
  const produtosAtivos = ficha.produtos.filter((p) => p.ativo);
  // Custos das ações pagas novas (D76), calculados antes, sem gastar nada.
  const entradaLigacao = await entradaDaLigacao(id);
  const porItem = custoMaximoLigacao(entradaLigacao, 1);
  const bloqueioLigacao = !temChave ? SEM_CHAVE : rodando ? AGUARDE : entradaLigacao.quantas === 0 ? "Sem evidências coletadas para ligar." : undefined;
  const sugerir = await estimarSugerir(id);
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <CabecalhoTela titulo="Painel">Quem compra, o que move e o que trava, e de onde veio cada coisa. A base de todos os conceitos do cliente.</CabecalhoTela>
        {/* Com a estimativa do "Sugerir personas" aberta, os botões descem para uma linha inteira e a caixa abre embaixo. */}
        <div className="flex min-w-0 flex-wrap items-center gap-2 has-[[data-estimativa]]:basis-full">
          <ProdutoFoco
            produtos={produtosAtivos.map((p) => ({ id: p.id, nome: p.nome }))}
            atual={produtosAtivos.some((p) => p.id === cliente.produtoFocoId) ? cliente.produtoFocoId : null}
            definir={definirProdutoFoco.bind(null, id)}
          />
          <BotaoAbrirPainel ancora="coletar">Coletar pesquisa</BotaoAbrirPainel>
          <BotaoComEstimativa
            rotulo={rodando ? "Aguarde a execução em andamento..." : "Sugerir personas"}
            estimativa={`no máximo ${formatarUsd(sugerir.maximo)}`}
            detalhe={`Duas etapas. Primeiro o Claude propõe pelo menos 10 personas a partir do cadastro${sugerir.produto ? ` e do produto em foco "${sugerir.produto}"` : " (sem produto em foco: de qualquer produto do cliente)"}${sugerir.temPublico ? ", com o público nas palavras do cliente como uma hipótese entre outras" : ""}, mais amplas que as atuais e sem repetir motivação (até ${formatarUsd(sugerir.proposta)}). Depois procura, entre ${sugerir.evidencias} evidências, as que sustentam cada uma e calcula a força; sem evidência, fica hipótese (até ${formatarUsd(sugerir.ligar)}). Chegam como propostas: só entram nos conceitos quando você aprovar.`}
            desabilitado={rodando || !temChave}
            motivoDesabilitado={!temChave ? SEM_CHAVE : undefined}
            acao={iniciarSugerirPersonas.bind(null, id)}
          />
        </div>
      </div>
      <p className="-mt-3 text-sm text-zinc-500">
        {coletando ? "Coletando agora. " : ""}
        {fontesFeitas} de {totalFontes} fontes coletadas · {lista.length} evidências
        {analise ? ` · análise de ${dataHora(analise.criadoEm)}` : " · sem análise ainda"}
      </p>
      {/* Sem material próprio (D68, D69): um aviso só, no topo, com o que pedir ao cliente ao abrir. */}
      {pedirAoCliente && (
        <details className="rounded-xl bg-amber-100 px-3 py-2.5 text-sm text-amber-900">
          <summary className="cursor-pointer">
            O cliente ainda não mandou material próprio (call de onboarding ou briefing): as personas e a ficha do produto saem só de fonte pública.
            Veja o que pedir a ele.
          </summary>
          <div className="mt-2 space-y-3">
            <p className="text-xs">
              Da lista de onboarding (docs/onboarding-cliente.md). O cliente raramente sabe quem é a persona: peça fatos sobre quem já comprou. O que
              ele mandar entra na página do cliente, aba{" "}
              <a href={`/clientes/${id}#aba:arquivos`} className="underline">
                Arquivos
              </a>
              .
            </p>
            {pedirAoCliente.map((g) => (
              <div key={g.grupo}>
                <p className="font-medium">{g.grupo}</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {g.itens.map((i) => (
                    <li key={i.informacao}>
                      {i.informacao} <span className="text-xs">({i.prioridade.toLowerCase()}: {i.uso.toLowerCase()})</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}

      <PainelCliente
        personas={personasPainel}
        personasArquivadas={arquivadas.map((a) => ({ id: a.id, nome: a.nomeFicticio ? `${a.nomeFicticio} · ${a.nome}` : a.nome, forca: a.forca, quando: dia(a.arquivadaEm!) }))}
        personasDescartadas={descartadas.map((a) => ({ id: a.id, nome: a.nomeFicticio ? `${a.nomeFicticio} · ${a.nome}` : a.nome, forca: a.forca, quando: dia(a.descartadaEm!) }))}
        pendenciaPersonas={pendencia ? { novas: pendencia.novas, editadas: pendencia.editadas, criadoEm: dataHora(pendencia.criadoEm) } : null}
        itens={itensPainel}
        itensPropostos={propostosPainel}
        ligarComClaude={
          ligarPersonas.itens > 0 && ligarPersonas.personas > 0 ? (
            <BotaoComEstimativa
              rotulo={rodando ? "Aguarde a execução em andamento..." : `Ligar com o Claude (${ligarPersonas.itens} sem persona)`}
              estimativa={`no máximo ${formatarUsd(ligarPersonas.maximo)}`}
              detalhe={`O Claude lê as ${ligarPersonas.personas} personas e os ${ligarPersonas.itens} itens sem persona e propõe a quais personas cada um serve. As ligações chegam como sugestão (avatar tracejado): só valem quando você aprovar.`}
              desabilitado={rodando || !temChave}
              motivoDesabilitado={!temChave ? SEM_CHAVE : undefined}
              acao={iniciarLigarPersonas.bind(null, id)}
            />
          ) : null
        }
        itensArquivados={arquivadosItens.map((a) => ({ id: a.id, nome: a.titulo, forca: a.forca, quando: dia(a.arquivadoEm!), tipo: a.tipo as ItemPainel["tipo"] }))}
        pendenciaItens={pendenciaItens && itens.length ? { editados: pendenciaItens.editados, criadoEm: dataHora(pendenciaItens.criadoEm) } : null}
        niveis={NIVEIS_CONSCIENCIA}
        avatares={listaAvatares.map((a) => ({ id: a.id, url: enderecoDoAvatar(a) }))}
        ligacao={{ porItem, bloqueio: bloqueioLigacao }}
        todasEvidencias={lista
          .filter((ev) => ev.fonte !== "noticia" && ev.fonte !== "mercado")
          .map((ev) => ({ id: ev.id, fonte: ev.fonte, titulo: ev.titulo, trecho: ev.trecho.slice(0, 500) }))}
        refazer={
          entradaRefazer
            ? { maximo: custoMaximoRefazer(entradaRefazer), evidencias: entradaRefazer.evidencias, desabilitado: !temChave ? SEM_CHAVE : rodando ? AGUARDE : undefined }
            : null
        }
        alertas={
          semExtrair > 0 ? (
            <p className="flex items-start gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
              <IconeAlerta className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>
                {semExtrair} {semExtrair === 1 ? "arquivo ficou" : "arquivos ficaram"} sem as evidências extraídas.{" "}
                <a href={`/clientes/${id}#aba:arquivos`} className="underline">
                  Abrir os arquivos
                </a>
              </span>
            </p>
          ) : null
        }
        resumo={
          <div className="flex h-full flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4">
            <h3 className="font-display text-lg font-semibold text-zinc-900">Resumo</h3>
            {!analise || !daAnalise ? (
              <p className="text-sm text-zinc-500">Ainda não há análise. Ela roda no fim da coleta.</p>
            ) : (
              <>
                <p className="line-clamp-[14] max-w-[75ch] text-[0.9375rem] leading-relaxed whitespace-pre-line text-zinc-700">{daAnalise.resumo}</p>
                <p className="text-xs text-zinc-500">
                  Análise de {dataHora(analise.criadoEm)}, com {daAnalise.totalEvidencias} evidências; {conferidas} de {lista.length} conferidas na origem.
                </p>
              </>
            )}
            {(analiseVelha || (!analise && lista.length > 0)) && (
              <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-700">
                <p className="flex items-center gap-2">
                  <IconeAlerta className="h-4 w-4 shrink-0 text-amber-500" />
                  {analise ? "Entraram evidências depois desta análise." : "Há evidências coletadas e nenhuma análise."}
                </p>
                <BotaoComEstimativa
                  rotulo={rodando ? "Aguarde a execução em andamento..." : analise ? "Refazer a análise" : "Rodar a análise"}
                  estimativa={`no máximo ${formatarUsd(maximoAnalise)}`}
                  detalhe={`Uma chamada ao Claude com as ${lista.length} evidências. Personas, dores, desejos, objeções e reclamações editados por você não são trocados: o Painel mostra os novos para você decidir.`}
                  desabilitado={rodando || !temChave}
                  motivoDesabilitado={!temChave ? SEM_CHAVE : undefined}
                  acao={iniciarAnalise.bind(null, id)}
                />
              </div>
            )}
          </div>
        }
        blocos={
          <>
            {daAnalise && (
              <section className="space-y-4" aria-labelledby="titulo-mercado">
                <TituloSecao id="titulo-mercado" titulo="Mercado e linguagem">
                  concorrentes, o que todo mundo já diz, as frases do público e o que a pesquisa não respondeu
                </TituloSecao>
                <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
                <CartaoLista
                  titulo="Concorrentes"
                  itens={daAnalise.concorrentes.map((c) => ({ chave: c.nome, titulo: c.nome, texto: [c.promessa, c.preco && `Preço: ${c.preco}`].filter(Boolean).join(" · ") }))}
                />
                <CartaoLista
                  titulo="Saturação"
                  apoio="O que todo mundo já diz"
                  itens={daAnalise.saturacao.map((x, n) => ({ chave: String(n), titulo: x.mensagem, texto: x.quemDiz.length ? `Quem diz: ${x.quemDiz.join(", ")}` : "" }))}
                />
                <CartaoLista
                  titulo="Frases do público"
                  itens={daAnalise.frases.map((f, n) => ({ chave: String(n), titulo: `“${f.frase}”`, texto: [f.tema, f.literal ? null : "não conferida no trecho", f.contraCliente ? "contra o cliente" : null].filter(Boolean).join(" · ") }))}
                />
                <CartaoLista titulo="Lacunas" apoio="O que a pesquisa não respondeu" visiveis={3} cortar itens={daAnalise.lacunas.map((l, n) => ({ chave: String(n), titulo: l, texto: "" }))} />
                </div>
              </section>
            )}
            <details className="group/ev rounded-2xl border border-zinc-200 bg-white">
              <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 hover:bg-zinc-50 [&::-webkit-details-marker]:hidden">
                <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-open/ev:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <TituloSecao titulo="Evidências">
                  {lista.length} trechos coletados · {conferidas} conferidos na origem
                </TituloSecao>
              </summary>
              <div className="border-t border-zinc-200 px-4 py-4">
                {lista.length === 0 ? (
                  <p className="text-sm text-zinc-500">Nada coletado ainda. Use “Coletar pesquisa”.</p>
                ) : (
                  <BuscaEvidencias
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
                )}
              </div>
            </details>
          </>
        }
        acoes={{
          salvarPersona: salvarPersonaDoPainel,
          criarPersona: criarPersona.bind(null, id),
          aprovarPersona,
          descartarPersona,
          aprovarTodasPropostas: aprovarTodasPropostas.bind(null, id),
          descartarTodasPropostas: descartarTodasPropostas.bind(null, id),
          recuperarPersona,
          procurarEvidencias: procurarEvidencias.bind(null, id),
          definirEvidenciasPersona,
          definirEvidenciasItem,
          definirAvatar: definirAvatarPersona,
          definirNomeFicticio: definirNomeFicticioPersona,
          ativarPersona: definirPersonaAtiva,
          arquivarPersona,
          reativarPersona,
          excluirPersona,
          substituirPersonas: substituirPersonas.bind(null, id),
          refazerPersonas: iniciarRefazerPersonas.bind(null, id),
          salvarItem: salvarItemAnalise,
          criarItem: criarItemAnalise.bind(null, id),
          arquivarItem: arquivarItemAnalise,
          reativarItem: reativarItemAnalise,
          excluirItem: excluirItemAnalise,
          substituirItens: substituirItensAnalise.bind(null, id),
          ligarItem: ligarItemAPersona,
          desligarItem: desligarItemDaPersona,
          aprovarLigacao: aprovarLigacaoItem,
          aprovarTodasLigacoes: aprovarTodasLigacoes.bind(null, id),
        }}
      />

      <PainelEtapas
        numerado={false}
        largo
        itens={[
          {
            ancora: "coletar",
            nome: "Coletar pesquisa",
            titulo: "Coletar pesquisa",
            pago: "pago",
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
                  Aqui, Google), o texto bruto fica guardado na página do cliente, aba Arquivos, e o custo mostrado já inclui a extração das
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
                    bloqueio: !temChave ? SEM_CHAVE : !cliente.descricao ? "Preencha antes o que o cliente vende (página do cliente, aba Dados)." : undefined,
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
                    <a href={`/clientes/${id}#aba:arquivos`} className="underline">
                      Abrir os arquivos
                    </a>
                  </p>
                )}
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
