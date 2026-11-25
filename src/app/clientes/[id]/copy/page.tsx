import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, campanhas, direcoes, lotes, materiais, roteiros } from "@/db/schema";
import {
  estimarDirecao,
  estimarEscritaAcao,
  excluirCampanha,
  salvarCampanha,
  salvarCompliance,
  iniciarDirecao,
  iniciarEscrita,
  salvarMetodoAcao,
} from "@/app/acoes-criativos";
import { AbrirAncora } from "@/components/abrir-ancora";
import { CabecalhoTela, Carregando, Secao, Trilho, type Etapa, type Situacao } from "@/components/bloco";
import { EditorMetodo } from "@/components/editor-metodo";
import { FormCompliance } from "@/components/form-compliance";
import { BotaoExcluirCampanha, FormCampanha, NovaCampanha } from "@/components/form-campanha";
import { BotaoExcluirMaterial, FormMaterial } from "@/components/form-material";
import { FormDirecao } from "@/components/form-direcao";
import { FormEscrita } from "@/components/form-escrita";
import { ListaDirecoes } from "@/components/lista-direcoes";
import { ListaRoteiros } from "@/components/lista-roteiros";
import { periodoCampanha, situacaoCampanha } from "@/lib/campanha";
import { AGUARDE, carregarCliente, execucoesRodando, SEM_CHAVE, situacao } from "@/lib/cliente-dados";
import { DURACOES, FORMATOS, NIVEIS_CONSCIENCIA } from "@/lib/direcao";
import { listarEstruturas } from "@/lib/estrutura";
import { dataHora } from "@/lib/formato";
import { metodoAtual } from "@/lib/metodo";
import { ESCRITA } from "@/lib/roteiro";

// Copy do cliente: tudo que cria as comunicações (regras, direção dos criativos e roteiros), em cima do Estudo.
export default function PaginaCopy({ params }: PageProps<"/clientes/[id]/copy">) {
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
  const { rodando, temChave } = await situacao(id);
  const regras = await metodoAtual(id);
  const compliance = (await carregarCliente(id)).compliance?.trim() ?? "";
  const todasEstruturas = await listarEstruturas();
  const [analise] = await db
    .select({ id: analises.id })
    .from(analises)
    .where(eq(analises.clienteId, id))
    .orderBy(desc(analises.criadoEm))
    .limit(1);
  const listaCampanhas = await db
    .select()
    .from(campanhas)
    .where(eq(campanhas.clienteId, id))
    .orderBy(desc(sql`coalesce(${campanhas.inicio}, ${campanhas.criadoEm}::date)`));
  const materiaisCampanhas = await db
    .select({
      id: materiais.id,
      campanhaId: materiais.campanhaId,
      nome: materiais.nome,
      descricao: materiais.descricao,
      tipo: materiais.tipo,
      caracteres: sql<number>`length(${materiais.texto})`,
    })
    .from(materiais)
    .where(and(eq(materiais.clienteId, id), isNotNull(materiais.campanhaId)))
    .orderBy(asc(materiais.criadoEm));
  const [lote] = await db.select().from(lotes).where(eq(lotes.clienteId, id)).orderBy(desc(lotes.criadoEm)).limit(1);
  const lista = lote
    ? await db.select().from(direcoes).where(eq(direcoes.loteId, lote.id)).orderBy(asc(direcoes.ordem))
    : [];
  const aprovadas = lista.filter((d) => d.status === "aprovada");
  const versoes = aprovadas.length
    ? await db
        .select()
        .from(roteiros)
        .where(inArray(roteiros.direcaoId, aprovadas.map((d) => d.id)))
        .orderBy(desc(roteiros.versao))
    : [];
  // Estado dos roteiros: só a versão mais nova de cada um conta.
  const atuais = new Map<string, string>();
  for (const v of versoes) if (!atuais.has(v.direcaoId)) atuais.set(v.direcaoId, v.status);
  const campanhaDoLote = lote?.campanhaId ? listaCampanhas.find((c) => c.id === lote.campanhaId) : undefined;
  const noAr = listaCampanhas.filter((c) => situacaoCampanha(c) === "no ar");
  const aRevisar = [...atuais.values()].filter((s) => s === "a_revisar").length;
  const aprovadosRot = [...atuais.values()].filter((s) => s === "aprovado").length;

  // Trilho: o que já está pronto e o que espera uma decisão sua (âmbar) no lote mais recente.
  const tiposRodando = new Set((await execucoesRodando(id)).map((e) => e.tipo));
  const paraDecidir = lista.filter((d) => d.status === "proposta").length;
  const semRoteiro = aprovadas.filter((d) => !atuais.has(d.id)).length;
  const escrevendo = tiposRodando.has("escrita") || tiposRodando.has("escrita_lote");
  const situacaoDirecao: Situacao = tiposRodando.has("direcao")
    ? "rodando"
    : !lote
      ? "afazer"
      : paraDecidir > 0
        ? "atencao"
        : aprovadas.length > 0
          ? "feito"
          : "afazer";
  const situacaoRoteiros: Situacao = escrevendo
    ? "rodando"
    : aRevisar > 0
      ? "atencao"
      : atuais.size > 0 && semRoteiro === 0
        ? "feito"
        : "afazer";
  const etapas: Etapa[] = [
    {
      nome: "Regras do cliente",
      ancora: "regras",
      situacao: regras ? "feito" : "afazer",
      detalhe: [regras ? `versão ${regras.versao}` : "nenhuma ainda", compliance ? "com compliance" : null]
        .filter(Boolean)
        .join(" · "),
    },
    {
      nome: "Campanhas",
      ancora: "campanhas",
      situacao: listaCampanhas.length ? "feito" : "afazer",
      detalhe: noAr.length ? `no ar: ${noAr.map((c) => c.nome).join(", ")}` : listaCampanhas.length ? `${listaCampanhas.length} cadastradas` : "opcional",
    },
    {
      nome: "Direção",
      ancora: "direcao",
      situacao: situacaoDirecao,
      detalhe: tiposRodando.has("direcao")
        ? "propondo agora"
        : !lote
          ? "nenhum lote"
          : paraDecidir > 0
            ? `${paraDecidir} para decidir`
            : `${aprovadas.length}/${lista.length} aprovadas`,
    },
    {
      nome: "Roteiros",
      ancora: "roteiros",
      situacao: situacaoRoteiros,
      detalhe: escrevendo
        ? "escrevendo agora"
        : aRevisar > 0
          ? `${aRevisar} a revisar`
          : semRoteiro > 0
            ? `${semRoteiro} sem roteiro`
            : atuais.size
              ? `${aprovadosRot}/${atuais.size} aprovados`
              : "nenhum ainda",
    },
  ];

  return (
    <>
      <CabecalhoTela titulo="Copy">
        A criação das comunicações em cima do Estudo: o Claude propõe a direção de cada criativo, você aprova, e só
        então os roteiros são escritos, seguindo o{" "}
        <Link href="/metodo" className="text-sky-700 hover:underline">
          método e as estruturas
        </Link>
        .
      </CabecalhoTela>

      <AbrirAncora />
      <Trilho etapas={etapas} />

      <div className="space-y-2">
        <Secao
          titulo="Regras e compliance deste cliente"
          numero={1}
          ancora="regras"
          situacao={etapas[0].situacao}
          estado={etapas[0].detalhe}
        >
          <EditorMetodo
            texto={regras?.texto ?? ""}
            versao={regras?.versao ?? null}
            linhas={8}
            dica="Regras que valem só para este cliente: o que nunca dizer, números ou promessas proibidos, CTA e destino, tom."
            acao={salvarMetodoAcao.bind(null, id)}
          />
          <div className="space-y-2 border-t border-zinc-100 pt-4">
            <h3 className="font-semibold text-zinc-900">Compliance</h3>
            <FormCompliance texto={compliance} acao={salvarCompliance.bind(null, id)} />
          </div>
        </Secao>

        <Secao
          titulo="Campanhas"
          numero={2}
          ancora="campanhas"
          situacao={etapas[1].situacao}
          estado={noAr.length ? `no ar: ${noAr.map((c) => c.nome).join(", ")}` : `${listaCampanhas.length} campanhas`}
        >
          <p className="text-sm text-zinc-600">
            Datas especiais com oferta própria (Black Friday, aniversário, lançamento). No lote, escolha a campanha: os
            criativos vendem a oferta dela e seguem as regras dela, com o Estudo valendo por baixo. Os materiais da
            campanha (briefing, tabela de preços) entram inteiros, sem custo de extração.
          </p>
          {listaCampanhas.map((c) => {
            const doMaterial = materiaisCampanhas.filter((m) => m.campanhaId === c.id);
            const sit = situacaoCampanha(c);
            return (
              <details key={c.id} className="rounded-lg border border-zinc-200">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2 text-sm hover:bg-zinc-50 [&::-webkit-details-marker]:hidden">
                  <span className="font-medium">{c.nome}</span>
                  <span className="text-zinc-500">{periodoCampanha(c)}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${sit === "no ar" ? "bg-emerald-100 text-emerald-800" : sit === "agendada" ? "bg-zinc-200 text-zinc-800" : "bg-zinc-100 text-zinc-500"}`}
                  >
                    {sit}
                  </span>
                  <span className="ml-auto text-zinc-500">{doMaterial.length} materiais</span>
                </summary>
                <div className="space-y-4 border-t border-zinc-100 p-3">
                  <FormCampanha
                    rotulo="Salvar campanha"
                    inicial={{ nome: c.nome, inicio: c.inicio, fim: c.fim, oferta: c.oferta, regras: c.regras }}
                    acao={salvarCampanha.bind(null, id, c.id)}
                  />
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Materiais da campanha</p>
                    {doMaterial.length > 0 && (
                      <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 text-sm">
                        {doMaterial.map((m) => (
                          <li key={m.id} className="flex flex-wrap items-baseline gap-x-3 px-3 py-2">
                            <span className="font-medium">{m.descricao || m.nome}</span>
                            <span className="text-zinc-500">
                              {m.tipo.toUpperCase()} · {m.caracteres.toLocaleString("pt-BR")} caracteres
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
                              <BotaoExcluirMaterial clienteId={id} materialId={m.id} evidencias={0} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <FormMaterial clienteId={id} campanhaId={c.id} dica="Ex.: Briefing da Black Friday" />
                  </div>
                  <BotaoExcluirCampanha nome={c.nome} acao={excluirCampanha.bind(null, c.id)} />
                </div>
              </details>
            );
          })}
          <NovaCampanha acao={salvarCampanha.bind(null, id, null)} />
        </Secao>

        <Secao
          titulo="Criativos: direção"
          numero={3}
          ancora="direcao"
          situacao={situacaoDirecao}
          pago="pago"
          estado={
            lote
              ? `${aprovadas.length}/${lista.length} aprovadas · lote de ${dataHora(lote.criadoEm).slice(0, 5)}${campanhaDoLote ? ` · ${campanhaDoLote.nome}` : ""}`
              : "nenhum lote"
          }
        >
          <p className="text-sm text-zinc-600">
            De 6 a 10 criativos com mensagens diferentes (público, ângulo, gancho, promessa e estrutura). Você aprova,
            edita ou descarta cada um antes de qualquer roteiro ser escrito.
          </p>
          <FormDirecao
            formatos={FORMATOS}
            duracoes={DURACOES}
            estruturas={todasEstruturas.filter((e) => e.ativa).map((e) => ({ id: e.id, nome: e.nome, descricao: e.descricao }))}
            campanhas={listaCampanhas
              .filter((c) => situacaoCampanha(c) !== "encerrada")
              .map((c) => ({ id: c.id, nome: `${c.nome} (${situacaoCampanha(c)})` }))}
            desabilitado={rodando || !temChave || !analise}
            motivoDesabilitado={
              !temChave ? SEM_CHAVE : !analise ? "Rode a análise no Estudo antes." : rodando ? AGUARDE : undefined
            }
            estimar={estimarDirecao.bind(null, id)}
            acao={iniciarDirecao.bind(null, id)}
          />
          {lote && lista.length > 0 && (
            <ListaDirecoes
              loteId={lote.id}
              formatos={FORMATOS}
              niveis={NIVEIS_CONSCIENCIA}
              estruturas={todasEstruturas.map((e) => ({ id: e.id, nome: e.nome, ativa: e.ativa }))}
              itens={lista.map((d) => ({
                id: d.id,
                ordem: d.ordem,
                formato: d.formato,
                duracao: d.duracao,
                publico: d.publico,
                consciencia: d.consciencia,
                angulo: d.angulo,
                tipoGancho: d.tipoGancho,
                inicioGancho: d.inicioGancho,
                promessa: d.promessa,
                evidencias: d.evidencias as string[],
                porque: d.porque,
                status: d.status,
                editada: d.editada,
                estruturaId: d.estruturaId,
              }))}
            />
          )}
        </Secao>

        <Secao
          titulo="Roteiros"
          numero={4}
          ancora="roteiros"
          situacao={situacaoRoteiros}
          pago="pago"
          estado={
            atuais.size
              ? aRevisar
                ? `${aRevisar} a revisar`
                : `${aprovadosRot}/${atuais.size} aprovados`
              : `${aprovadas.length} direções aprovadas sem roteiro`
          }
        >
          <p className="text-sm text-zinc-600">
            Um roteiro por direção aprovada. Cada um passa por uma checagem de regras (sem nota de gosto). Você aprova,
            reprova com motivo ou pede uma nova versão.
          </p>
          {lote ? (
            <FormEscrita
              tetoUsd={ESCRITA.tetoUsd}
              desabilitado={rodando || !temChave || aprovadas.length === 0}
              motivoDesabilitado={
                !temChave
                  ? SEM_CHAVE
                  : aprovadas.length === 0
                    ? "Aprove pelo menos uma direção acima."
                    : rodando
                      ? AGUARDE
                      : undefined
              }
              estimar={estimarEscritaAcao.bind(null, lote.id)}
              acao={iniciarEscrita.bind(null, lote.id)}
            />
          ) : (
            <p className="text-sm text-zinc-500">Gere e aprove um lote de criativos antes.</p>
          )}
          {aprovadas.length > 0 && (
            <ListaRoteiros
              formatos={FORMATOS}
              itens={aprovadas.map((d) => ({
                direcaoId: d.id,
                ordem: d.ordem,
                formato: d.formato,
                duracao: d.duracao,
                inicioGancho: d.inicioGancho,
                versoes: versoes
                  .filter((r) => r.direcaoId === d.id)
                  .map((r) => ({
                    id: r.id,
                    versao: r.versao,
                    modo: r.modo,
                    texto: r.texto,
                    checagem: r.checagem as { regra: string; ok: boolean; detalhe: string }[],
                    instrucao: r.instrucao,
                    status: r.status,
                    motivo: r.motivo,
                    custoUsd: r.custoUsd,
                    criadoEm: r.criadoEm.toISOString(),
                  })),
              }))}
            />
          )}
        </Secao>
      </div>
    </>
  );
}
