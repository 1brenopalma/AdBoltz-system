import { Suspense } from "react";
import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, evidencias } from "@/db/schema";
import { iniciarColetaMeta, iniciarColetaWeb } from "@/app/actions";
import { Bloco, CabecalhoTela, Carregando } from "@/components/bloco";
import { BotaoComEstimativa } from "@/components/botao-com-estimativa";
import { FormColetaMeta } from "@/components/form-coleta-meta";
import { ListaEvidencias } from "@/components/lista-evidencias";
import type { AnaliseGuardada } from "@/lib/analise";
import { AGUARDE, carregarCliente, SEM_APIFY, SEM_CHAVE, situacao } from "@/lib/cliente-dados";
import { CATEGORIAS, COLETA_WEB } from "@/lib/coleta-web";
import { COLETA_META } from "@/lib/coleta-meta";
import { dataHora } from "@/lib/formato";
import { formatarUsd } from "@/lib/precos";

const NOME_FONTE: Record<string, string> = {
  site_cliente: "Site do cliente",
  concorrente: "Concorrentes",
  noticia: "Notícias",
  mercado: "Mercado e tendências",
  publico: "Falas do público",
  anuncio_meta: "Anúncios da Meta (mais tempo no ar primeiro)",
};

export default function PaginaPesquisa({ params }: PageProps<"/clientes/[id]/pesquisa">) {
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
  const web = lista.filter((e) => e.fonte !== "anuncio_meta");
  const meta = lista.filter((e) => e.fonte === "anuncio_meta");
  const ultima = (itens: typeof lista) => (itens[0] ? `, última em ${dataHora(itens[0].coletadoEm).slice(0, 5)}` : "");

  // Anunciantes sugeridos: o próprio cliente, os concorrentes cadastrados e os da última análise.
  const [ultimaAnalise] = await db
    .select({ conteudo: analises.conteudo })
    .from(analises)
    .where(eq(analises.clienteId, id))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  const nomesDaAnalise = ultimaAnalise ? (ultimaAnalise.conteudo as AnaliseGuardada).concorrentes.map((c) => c.nome) : [];
  const sugeridos: string[] = [];
  for (const nome of [cliente.nome, ...(cliente.concorrentes ?? "").split("\n"), ...nomesDaAnalise]) {
    const limpo = nome.trim();
    if (limpo && !sugeridos.some((s) => s.toLowerCase() === limpo.toLowerCase())) sugeridos.push(limpo);
  }

  return (
    <>
      <CabecalhoTela titulo="Pesquisa">
        Coleta o material bruto. Cada trecho fica guardado com o link de onde veio e alimenta a análise.
      </CabecalhoTela>

      <div className="grid gap-4 lg:grid-cols-2">
        <Bloco titulo="Sites e notícias" estado={`${web.length} trechos${ultima(web)}`}>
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
        </Bloco>

        <Bloco titulo="Anúncios da Meta" estado={`${meta.length} anúncios${ultima(meta)}`}>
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
        </Bloco>
      </div>

      <Bloco titulo="Evidências coletadas" estado={`${lista.length} no total`}>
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
      </Bloco>
    </>
  );
}
