import { Suspense } from "react";
import { connection } from "next/server";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, evidencias, execucoes, materiais } from "@/db/schema";
import {
  atualizarCliente,
  iniciarAnalise,
  iniciarColetaMeta,
  iniciarColetaWeb,
  iniciarDescobertaMeta,
  iniciarExtracaoMaterial,
} from "@/app/actions";
import { AvatarCliente, urlFoto } from "@/components/avatar-cliente";
import { AbrirAncora } from "@/components/abrir-ancora";
import { CabecalhoTela, Carregando, Secao, Trilho, type Etapa, type Situacao } from "@/components/bloco";
import { BotaoComEstimativa } from "@/components/botao-com-estimativa";
import { FormColetaMeta } from "@/components/form-coleta-meta";
import { FormFoto } from "@/components/form-foto";
import { RankingAnunciantes } from "@/components/ranking-anunciantes";
import { BotaoExcluirMaterial, FormMaterial } from "@/components/form-material";
import { ListaEvidencias } from "@/components/lista-evidencias";
import { VisaoAnalise } from "@/components/visao-analise";
import { custoMaximoAnalise, tokensEstimados, type AnaliseGuardada } from "@/lib/analise";
import { AGUARDE, carregarCliente, execucoesRodando, SEM_APIFY, SEM_CHAVE, situacao } from "@/lib/cliente-dados";
import { CATEGORIAS, COLETA_WEB } from "@/lib/coleta-web";
import { COLETA_META, DESCOBERTA_META, paginaDoAnunciante, type ResultadoDescoberta } from "@/lib/coleta-meta";
import { dataHora } from "@/lib/formato";
import { custoMaximoExtracao } from "@/lib/material";
import { formatarUsd } from "@/lib/precos";

const NOME_FONTE: Record<string, string> = {
  site_cliente: "Site do cliente",
  concorrente: "Concorrentes",
  noticia: "Notícias",
  mercado: "Mercado e tendências",
  publico: "Falas do público",
  anuncio_meta: "Anúncios da Meta (mais tempo no ar primeiro)",
  material: "Materiais do cliente",
};

// Estudo do cliente: a base fixa (dados, pesquisa e análise). Roda uma vez e se atualiza quando precisar.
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
  const { rodando, temChave, temApify } = await situacao(id);

  const lista = await db.select().from(evidencias).where(eq(evidencias.clienteId, id)).orderBy(desc(evidencias.coletadoEm));
  const web = lista.filter((e) => e.fonte !== "anuncio_meta" && e.fonte !== "material");
  const meta = lista.filter((e) => e.fonte === "anuncio_meta");
  const ultima = (itens: typeof lista) => (itens[0] ? ` · ${dataHora(itens[0].coletadoEm).slice(0, 5)}` : "");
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
      caracteres: sql<number>`length(${materiais.texto})`,
      previa: sql<string>`left(${materiais.texto}, 240)`,
      extraidoEm: materiais.extraidoEm,
      criadoEm: materiais.criadoEm,
    })
    .from(materiais)
    .where(and(eq(materiais.clienteId, id), isNull(materiais.campanhaId)))
    .orderBy(desc(materiais.criadoEm));
  const evidenciasDoMaterial = (materialId: string) =>
    lista.filter((e) => e.url === `/api/clientes/${id}/materiais/${materialId}`);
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

  // Situação de cada etapa, para o trilho e para o número de cada seção.
  const tiposRodando = new Set((await execucoesRodando(id)).map((e) => e.tipo));
  const camposFaltando = [
    ["site", cliente.site],
    ["concorrentes", cliente.concorrentes],
    ["público", cliente.publico],
  ].filter(([, v]) => !v).map(([n]) => n);
  const semExtrair = listaMateriais.filter((m) => !m.extraidoEm).length;
  const conferidas = lista.filter((e) => e.verificado).length;
  const analiseVelha = Boolean(analise && lista[0] && lista[0].coletadoEm > analise.criadoEm);
  const etapa = (rodando: string | null, feito: boolean, atencao = false): Situacao =>
    rodando && tiposRodando.has(rodando) ? "rodando" : atencao ? "atencao" : feito ? "feito" : "afazer";
  const etapas: Etapa[] = [
    {
      nome: "Dados",
      ancora: "dados",
      // Sem o que vende: a fazer. Com o que vende mas faltando campos que ajudam a coleta: pede atenção.
      situacao: etapa(null, Boolean(cliente.descricao), Boolean(cliente.descricao) && camposFaltando.length > 0),
      detalhe: !cliente.descricao ? "falta o que vende" : camposFaltando.length ? `faltam: ${camposFaltando.join(", ")}` : "completos",
    },
    {
      nome: "Materiais",
      ancora: "materiais",
      situacao: etapa("extracao_material", listaMateriais.length > 0, semExtrair > 0),
      detalhe: listaMateriais.length === 0 ? "nenhum ainda" : semExtrair > 0 ? `${semExtrair} sem extrair` : `${listaMateriais.length} extraídos`,
    },
    {
      nome: "Sites e notícias",
      ancora: "sites",
      situacao: etapa("coleta_web", web.length > 0),
      detalhe: tiposRodando.has("coleta_web") ? "coletando agora" : web.length ? `${web.length} trechos` : "não coletado",
    },
    {
      nome: "Anúncios da Meta",
      ancora: "anuncios",
      situacao: etapa(tiposRodando.has("descoberta_meta") ? "descoberta_meta" : "coleta_meta", meta.length > 0),
      detalhe: tiposRodando.has("descoberta_meta")
        ? "descobrindo anunciantes"
        : tiposRodando.has("coleta_meta")
          ? "coletando agora"
          : meta.length ? `${meta.length} anúncios` : "não coletado",
    },
    {
      nome: "Evidências",
      ancora: "evidencias",
      situacao: etapa(null, lista.length > 0),
      detalhe: lista.length ? `${lista.length} (${conferidas} conferidas)` : "nenhuma ainda",
    },
    {
      nome: "Análise",
      ancora: "analise",
      situacao: etapa("analise", Boolean(analise), analiseVelha),
      detalhe: tiposRodando.has("analise")
        ? "analisando agora"
        : !analise
          ? "não feita"
          : analiseVelha
            ? "há evidências novas"
            : `feita em ${dataHora(analise.criadoEm).slice(0, 5)}`,
    },
  ];
  const sit = Object.fromEntries(etapas.map((e) => [e.ancora, e.situacao])) as Record<string, Situacao>;

  // Anunciantes sugeridos para a busca por nome: o próprio cliente, os concorrentes cadastrados e os da última
  // análise. Os da descoberta são marcados direto no ranking (busca pela página).
  const nomesDaAnalise = analise ? (analise.conteudo as AnaliseGuardada).concorrentes.map((c) => c.nome) : [];
  const sugeridos: string[] = [];
  for (const nome of [cliente.nome, ...(cliente.concorrentes ?? "").split("\n"), ...nomesDaAnalise]) {
    const limpo = nome.trim();
    if (limpo && !sugeridos.some((s) => s.toLowerCase() === limpo.toLowerCase())) sugeridos.push(limpo);
  }

  return (
    <>
      <CabecalhoTela titulo="Estudo">
        A base do cliente: dados, pesquisa e análise. Roda uma vez e vale para todas as copys; atualize quando o
        mercado ou o cliente mudar.
      </CabecalhoTela>

      <AbrirAncora />
      <Trilho etapas={etapas} />

      <div className="space-y-2">
        <Secao titulo="Dados do cliente" numero={1} ancora="dados" situacao={sit.dados} estado={etapas[0].detalhe}>
          <div className="flex items-center gap-4">
            <AvatarCliente nome={cliente.nome} url={urlFoto(cliente.id, cliente.foto)} tamanho="g" />
            <FormFoto clienteId={cliente.id} temFoto={Boolean(cliente.foto)} />
          </div>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[160px_1fr]">
            <Linha rotulo="Nome" valor={cliente.nome} />
            <Linha rotulo="Site" valor={cliente.site} />
            <Linha rotulo="O que vende" valor={cliente.descricao} />
            <Linha rotulo="Concorrentes" valor={cliente.concorrentes} />
            <Linha rotulo="Público imaginado" valor={cliente.publico} />
          </dl>
          <details className="border-t border-zinc-100 pt-3">
            <summary className="cursor-pointer text-sm text-sky-700">Editar dados do cliente</summary>
            <form action={atualizarCliente.bind(null, cliente.id)} className="mt-3 max-w-xl space-y-3">
              <Campo nome="nome" rotulo="Nome *" valor={cliente.nome} obrigatorio />
              <Campo nome="site" rotulo="Site" valor={cliente.site} />
              <Campo nome="descricao" rotulo="O que vende" valor={cliente.descricao} multilinha />
              <Campo nome="concorrentes" rotulo="Concorrentes (um por linha)" valor={cliente.concorrentes} multilinha />
              <Campo nome="publico" rotulo="Público imaginado" valor={cliente.publico} multilinha />
              <button className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700">
                Salvar
              </button>
            </form>
          </details>
        </Secao>

        <Secao
          titulo="Materiais do cliente"
          numero={2}
          ancora="materiais"
          situacao={sit.materiais}
          pago="extração paga"
          estado={`${listaMateriais.length} materiais`}
        >
          <p className="text-sm text-zinc-600">
            Transcrição da call de onboarding, briefing, apresentação comercial: o que o cliente sabe e não está na internet.
            Depois de guardar, extraia as evidências: o Claude tira trechos literais e o código confere cada um no texto.
            Para entrarem nos roteiros, refaça a análise depois.
          </p>
          {listaMateriais.length > 0 && (
            <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
              {listaMateriais.map((m) => {
                const doMaterial = evidenciasDoMaterial(m.id);
                const conferidas = doMaterial.filter((e) => e.verificado).length;
                return (
                  <li key={m.id} className="space-y-2 p-3">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                      <span className="font-medium">{m.descricao || m.nome}</span>
                      <span className="text-zinc-500">
                        {m.descricao ? `${m.nome} · ` : ""}
                        {m.tipo.toUpperCase()} · {tamanhoTexto(m.caracteres)} · {dataHora(m.criadoEm)}
                      </span>
                      <span className="ml-auto flex gap-3">
                        <a
                          href={`/api/clientes/${id}/materiais/${m.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-700 hover:underline"
                        >
                          Abrir
                        </a>
                        <BotaoExcluirMaterial clienteId={id} materialId={m.id} evidencias={doMaterial.length} />
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs text-zinc-500">{m.previa}</p>
                    <p className="text-sm text-zinc-600">
                      {m.extraidoEm
                        ? `${doMaterial.length} evidências (${conferidas} conferidas no texto), extraídas em ${dataHora(m.extraidoEm)}.`
                        : "Evidências ainda não extraídas."}
                    </p>
                    <BotaoComEstimativa
                      rotulo={rodando ? "Aguarde a execução em andamento..." : m.extraidoEm ? "Extrair de novo" : "Extrair evidências"}
                      estimativa={`no máximo ${formatarUsd(custoMaximoExtracao(m.caracteres))}`}
                      detalhe={`Uma chamada ao Claude com o texto inteiro do material. O máximo considera a saída mais longa possível; o normal é bem menos.${m.extraidoEm ? " As evidências desta extração substituem as anteriores deste material." : ""} Você pode parar a qualquer momento.`}
                      desabilitado={rodando || !temChave}
                      motivoDesabilitado={!temChave ? SEM_CHAVE : undefined}
                      acao={iniciarExtracaoMaterial.bind(null, m.id)}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <FormMaterial clienteId={id} />
        </Secao>

        <Secao
          titulo="Sites e notícias"
          numero={3}
          ancora="sites"
          situacao={sit.sites}
          pago="pago"
          estado={`${web.length} trechos${ultima(web)}`}
        >
          <p className="text-sm text-zinc-600">
            Em etapas (site do cliente, concorrentes, falas do público, notícias, mercado), o Claude busca e lê páginas.
            Trechos encontrados na página lida aparecem como verificados.
          </p>
          <BotaoComEstimativa
            rotulo={rodando ? "Aguarde a execução em andamento..." : "Rodar coleta"}
            estimativa={`${formatarUsd(COLETA_WEB.estimativaMinUsd)} a ${formatarUsd(COLETA_WEB.estimativaMaxUsd)}`}
            detalhe={`${CATEGORIAS.length} etapas (${CATEGORIAS.map((c) => c.nome).join(", ")}), até ${COLETA_WEB.buscasPorCategoria} buscas e ${COLETA_WEB.leiturasPorCategoria} páginas por etapa. Modelo ${COLETA_WEB.modelo}. Não passa de ${formatarUsd(COLETA_WEB.tetoUsd)}: antes de cada chamada ao Claude, se o gasto mais uma reserva passar do teto, a coleta para e guarda o que já tiver. Você pode parar a qualquer momento.`}
            desabilitado={rodando || !temChave}
            motivoDesabilitado={!temChave ? SEM_CHAVE : undefined}
            acao={iniciarColetaWeb.bind(null, id)}
          />
        </Secao>

        <Secao
          titulo="Anúncios da Meta"
          numero={4}
          ancora="anuncios"
          situacao={sit.anuncios}
          pago="pago"
          estado={`${meta.length} anúncios${ultima(meta)}`}
        >
          <div className="space-y-3 border-b border-zinc-100 pb-4">
            <h3 className="font-semibold text-zinc-900">Descobrir quem anuncia no nicho</h3>
            <p className="text-sm text-zinc-600">
              Em duas etapas: busca os anúncios mais vistos de cada tema (frase exata) e junta por página; depois mede o
              total de anúncios ativos das {DESCOBERTA_META.candidatosParaMedir} páginas que mais aparecem. Os maiores
              ficam no topo. Não salva evidência: marque quem é do nicho e busque os anúncios deles.
            </p>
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
                cabecalho={`Descoberta de ${dataHora(descoberta.iniciadoEm).slice(0, 5)}${descoberta.status === "concluida" ? "" : " (parcial)"}, termos: ${resultadoDescoberta.termos.map((t) => `"${t}"`).join(", ")}. ${resultadoDescoberta.medido ? "Ordem: total de anúncios ativos da página no Brasil." : "Sem medição: ordem por em quantos termos a página apareceu."}`}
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
          </div>
          <h3 className="font-semibold text-zinc-900">Buscar anúncios por nome do anunciante</h3>
          <p className="text-sm text-zinc-600">
            Anúncios ativos no Brasil de cada anunciante, pela Biblioteca de Anúncios (via Apify), com texto, tempo no ar,
            formato e botão.
          </p>
          <FormColetaMeta
            sugeridos={sugeridos.slice(0, COLETA_META.maxAnunciantes)}
            custoPorAnunciante={COLETA_META.custoEstimadoPorAnuncianteUsd}
            maxAnunciantes={COLETA_META.maxAnunciantes}
            tetoUsd={COLETA_META.tetoUsd}
            desabilitado={rodando || !temApify}
            motivoDesabilitado={!temApify ? SEM_APIFY : rodando ? AGUARDE : undefined}
            acao={iniciarColetaMeta.bind(null, id)}
          />
        </Secao>

        <Secao
          titulo="Evidências coletadas"
          numero={5}
          ancora="evidencias"
          situacao={sit.evidencias}
          estado={`${lista.length} no total`}
        >
          {lista.length === 0 ? (
            <p className="text-sm text-zinc-500">Nada coletado ainda.</p>
          ) : (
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
          )}
        </Secao>

        <Secao
          titulo="Análise"
          numero={6}
          ancora="analise"
          situacao={sit.analise}
          pago="pago"
          estado={analise ? `feita em ${dataHora(analise.criadoEm)}` : "não feita"}
        >
          <p className="text-sm text-zinc-600">
            O Claude lê todas as evidências e organiza dores, desejos, objeções, reclamações contra o cliente,
            concorrentes, o que o mercado já satura e frases do público. Cada item aponta para os trechos que o sustentam.
          </p>
          <BotaoComEstimativa
            rotulo={rodando ? "Aguarde a execução em andamento..." : analise ? "Refazer análise" : "Rodar análise"}
            estimativa={`no máximo ${formatarUsd(maximoAnalise)}`}
            detalhe={`Uma chamada ao Claude com as ${lista.length} evidências. O máximo considera a saída mais longa possível; o normal é bem menos. Você pode parar a qualquer momento.`}
            desabilitado={rodando || !temChave || lista.length === 0}
            motivoDesabilitado={
              !temChave ? SEM_CHAVE : lista.length === 0 ? "Rode a coleta antes: não há evidências para analisar." : undefined
            }
            acao={iniciarAnalise.bind(null, id)}
          />
          {analise && (
            <VisaoAnalise
              analise={analise.conteudo as AnaliseGuardada}
              criadoEm={analise.criadoEm.toISOString()}
              evidencias={Object.fromEntries(lista.map((ev) => [ev.id, { url: ev.url, titulo: ev.titulo, trecho: ev.trecho }]))}
            />
          )}
        </Secao>
      </div>
    </>
  );
}

function tamanhoTexto(caracteres: number) {
  return caracteres < 1000 ? `${caracteres} caracteres` : `${Math.round(caracteres / 1000)} mil caracteres`;
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <>
      <dt className="text-zinc-500">{rotulo}</dt>
      <dd className="whitespace-pre-line">{valor ?? "Não informado"}</dd>
    </>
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
  const classe = "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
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

