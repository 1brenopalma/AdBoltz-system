import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { analises, campanhas, materiais } from "@/db/schema";
import {
  estimarConceitos,
  estimarEscritaAcao,
  excluirCampanha,
  excluirLote,
  salvarCampanha,
  iniciarConceitos,
  iniciarEscrita,
  limparAprendizadoDeFormato,
} from "@/app/acoes-criativos";
import { Bancada } from "@/components/bancada";
import { BotaoExcluir } from "@/components/botao-excluir";
import { CabecalhoTela, Carregando, Selo } from "@/components/bloco";
import { Abas, Cartao, Numeros } from "@/components/painel";
import { PainelAprendizado } from "@/components/painel-aprendizado";
import { BotaoExcluirCampanha, FormCampanha } from "@/components/form-campanha";
import { BotaoExcluirMaterial, FormMaterial } from "@/components/form-material";
import { FormConceitos } from "@/components/form-conceitos";
import { FormEscrita } from "@/components/form-escrita";
import { ListaConceitos } from "@/components/lista-conceitos";
import { ListaRoteiros } from "@/components/lista-roteiros";
import { escolhasDeFormato, resumirAprendizado } from "@/lib/aprendizado-formato";
import { periodoCampanha, situacaoCampanha } from "@/lib/campanha";
import { AGUARDE, carregarCliente, execucoesRodando, SEM_CHAVE, situacao } from "@/lib/cliente-dados";
import { DURACOES, MIDIAS, NIVEIS_CONSCIENCIA, NOME_MIDIA } from "@/lib/conceitos";
import { listarFormatosAnuncio, partesDoFormato } from "@/lib/formato-anuncio";
import { listarEstruturas, type Parte } from "@/lib/estrutura";
import { listarReferencias } from "@/lib/referencia";
import { lotesDoCliente, midiasDoPedido, type LoteCompleto } from "@/lib/lotes";
import { metodoAtual } from "@/lib/metodo";
import { personasComApoio } from "@/lib/personas";
import { enderecoDoAvatar, listarAvatares } from "@/lib/avatares";
import { ESCRITA, type ConteudoRoteiro } from "@/lib/roteiro";
import { codigoDoRoteiro, nomesDosAnuncios } from "@/lib/codigo-anuncio";
import { fichaDoCliente } from "@/lib/ficha";
import { podePrometer } from "@/lib/ficha-tipos";
import { TIPOS_MOTIVO, type TipoMotivo } from "@/lib/motivos";

// Copy do cliente (D42): em cima, um cartão por ação (criar campanha, criar conceitos, criar roteiros); embaixo, as
// pastas do que já foi produzido (conceitos, roteiros, arquivados). Tudo abre num painel por cima da tela.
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
  const cliente = await carregarCliente(id);
  const compliance = cliente.compliance?.trim() ?? "";
  const todosFormatos = await listarFormatosAnuncio();
  // Ficha do produto (D69): nome do produto e itens da ligação de cada conceito.
  const ficha = await fichaDoCliente(id);
  const refsAtivas = await listarReferencias(true);
  const escolhas = await escolhasDeFormato(id);
  const personasDoPedido = await personasComApoio(id);
  // Avatar de cada persona (D76), para a lista de personas do Criar conceitos.
  const urlDoAvatar = new Map((await listarAvatares()).map((a) => [a.id, enderecoDoAvatar(a)]));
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
  const noAr = listaCampanhas.filter((c) => situacaoCampanha(c) === "no ar");
  const lotes = await lotesDoCliente(id);

  const tiposRodando = new Set((await execucoesRodando(id)).map((e) => e.tipo));
  const propondo = tiposRodando.has("conceitos");
  const escrevendo = tiposRodando.has("escrita") || tiposRodando.has("escrita_lote");
  const soma = (f: (l: LoteCompleto) => number) => lotes.reduce((n, l) => n + f(l), 0);
  const totalConceitos = soma((l) => l.conceitos.length);
  const paraDecidir = soma((l) => l.paraDecidir);
  const semRoteiro = soma((l) => l.semRoteiro);
  const aRevisar = soma((l) => l.aRevisar);
  const reprovados = soma((l) => l.roteirosReprovados);
  const arquivados = soma((l) => l.roteirosAprovados);
  const emProducao = semRoteiro + aRevisar + reprovados;

  const formatosDaLista = todosFormatos.map((f) => ({
    id: f.id,
    nome: f.nome,
    midia: f.midia,
    ativa: f.ativa,
    partes: (partesDoFormato(f) ?? []).map((x) => x.rotulo),
    usaEstrutura: f.usaEstrutura,
    // Sem referência ativa do formato nem geral, o roteiro sai sem exemplo de ritmo e jeito de falar.
    semReferencia: !refsAtivas.some((r) => r.formatoAnuncioId === f.id || !r.formatoAnuncioId),
  }));
  // Estruturas narrativas (D63) para o cartão do conceito.
  const estruturasDaLista = (await listarEstruturas()).map((e) => ({
    id: e.id,
    nome: e.nome,
    ativa: e.ativa,
    partes: (e.partes as Parte[]).map((p) => p.rotulo),
    equivalentes: e.formatosEquivalentes ?? [],
  }));
  // Os roteiros de um lote para a lista: só os conceitos aprovados cujo roteiro está (ou não) aprovado.
  const roteirosDoLote = (l: LoteCompleto, aprovado: boolean) =>
    l.conceitos
      .filter((d) => d.status === "aprovado" && (l.roteiroDe.get(d.id) === "aprovado") === aprovado)
      .map((d) => ({
        conceitoId: d.id,
        ordem: d.ordem,
        midia: d.midia,
        duracao: d.duracao,
        inicioGancho: d.inicioGancho,
        titulo: d.angulo,
        propriedades: [
          { rotulo: "Lote", valor: l.titulo },
          { rotulo: "Formato", valor: todosFormatos.find((f) => f.id === d.formatoAnuncioId)?.nome ?? "" },
          { rotulo: "Persona", valor: d.persona ?? "" },
          {
            rotulo: "Motivo",
            valor: d.motivo
              ? `${d.motivo} (${[d.tipoMotivo ? (TIPOS_MOTIVO[d.tipoMotivo as TipoMotivo] ?? d.tipoMotivo) : null, d.forcaMotivo ? `força ${d.forcaMotivo}` : null].filter(Boolean).join(", ")})`.replace(" ()", "")
              : "",
          },
          { rotulo: "Produto", valor: ficha.produtos.find((p) => p.id === d.produtoId)?.nome ?? "" },
          { rotulo: "Promessa", valor: d.promessa },
          { rotulo: "Consciência", valor: d.consciencia },
        ].filter((p) => p.valor),
        versoes: l.versoes
          .filter((r) => r.conceitoId === d.id)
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
            // Nome sugerido do anúncio de cada gancho (D62). Sem sigla do cliente ou número do lote, fica vazio.
            nomesAnuncio:
              cliente.sigla && l.numero
                ? nomesDosAnuncios(
                    codigoDoRoteiro({ sigla: cliente.sigla, lote: l.numero, ordem: d.ordem, versao: r.versao }),
                    {
                      estrutura: estruturasDaLista.find((e) => e.id === d.estruturaId)?.nome,
                      rotuloPersona: d.rotuloPersona,
                      rotuloMotivo: d.rotuloMotivo,
                      forcaMotivo: d.forcaMotivo,
                      exploracao: d.exploracao,
                      formato: todosFormatos.find((f) => f.id === d.formatoAnuncioId)?.nome,
                      formaCta: d.formaCta,
                    },
                    (r.conteudo as Partial<ConteudoRoteiro>).mecanismosGanchos ?? [],
                  )
                : [],
          })),
      }));
  // Produto em foco do lote (D76, fatia 5), quando houver.
  const focoDoLote = (l: LoteCompleto) => (l.pedido.produtoFocoId ? (ficha.produtos.find((p) => p.id === l.pedido.produtoFocoId)?.nome ?? null) : null);
  const apoioDoLote = (l: LoteCompleto) =>
    `${l.conceitos.length} conceitos${midiasDoPedido(l.pedido) ? ` · ${midiasDoPedido(l.pedido)}` : ""}${focoDoLote(l) ? ` · ${focoDoLote(l)}` : ""}`;

  return (
    <>
      <CabecalhoTela titulo="Copy">
        Crie os conceitos, aprove, escreva os roteiros dos aprovados e revise. Tudo segue o{" "}
        <Link href="/metodo" className="text-sky-700 hover:underline">
          método
        </Link>{" "}
        e as{" "}
        <Link href={`/clientes/${id}#aba:regras`} className="text-sky-700 hover:underline">
          regras do cliente
        </Link>{" "}
        ({regras ? `versão ${regras.versao}` : "nenhuma ainda"}, {compliance ? "com compliance" : "sem compliance"}).
      </CabecalhoTela>

      <Bancada
        tituloPastas="Materiais"
        acoes={[
          {
            ancora: "campanha",
            nome: "Criar campanha personalizada",
            titulo: "Campanhas personalizadas",
            descricao: "Black Friday, lançamento, aniversário: oferta, regras e materiais próprios. Sem campanha, os criativos usam a oferta padrão.",
            icone: "campanha",
            rodape: noAr.length ? `no ar: ${noAr.map((c) => c.nome).join(", ")}` : listaCampanhas.length ? `${listaCampanhas.length} cadastradas` : "nenhuma ainda",
            estado: `${listaCampanhas.length} cadastradas`,
            ajuda: (
              <>
                  <p>
                    Nos lotes da campanha, os criativos vendem a oferta dela e seguem as regras dela, com o Painel valendo por baixo. Os
                    materiais da campanha entram inteiros no pedido, sem custo de extração.
                  </p>
                
              </>
            ),
            conteudo: (
              <>
                <Abas
                  abas={[
                    {
                      nome: "Nova campanha",
                      conteudo: (
                        <Cartao titulo="Nova campanha" apoio="Depois de criar, escolha a campanha em “Criar conceitos”. Os materiais dela (briefing, tabela de preços) entram na aba Cadastradas.">
                          <FormCampanha rotulo="Criar campanha" acao={salvarCampanha.bind(null, id, null)} />
                        </Cartao>
                      ),
                    },
                    {
                      nome: "Cadastradas",
                      contagem: listaCampanhas.length,
                                  conteudo:
                        listaCampanhas.length === 0 ? (
                          <p className="text-sm text-zinc-500">Nenhuma campanha ainda.</p>
                        ) : (
                          <div className="space-y-2">
                            {listaCampanhas.map((c) => {
                              const doMaterial = materiaisCampanhas.filter((m) => m.campanhaId === c.id);
                              const sit = situacaoCampanha(c);
                              return (
                                <Grupo
                                  key={c.id}
                                  titulo={c.nome}
                                  apoio={`${periodoCampanha(c)} · ${doMaterial.length} materiais`}
                                  selos={<Selo tom={sit === "no ar" ? "verde" : "cinza"}>{sit}</Selo>}
                                >
                                  <FormCampanha
                                    rotulo="Salvar campanha"
                                    inicial={{ nome: c.nome, inicio: c.inicio, fim: c.fim, oferta: c.oferta, regras: c.regras }}
                                    acao={salvarCampanha.bind(null, id, c.id)}
                                  />
                                  <div className="space-y-2">
                                    <p className="text-sm font-medium">Materiais da campanha</p>
                                    {doMaterial.length > 0 && (
                                      <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 text-sm">
                                        {doMaterial.map((m) => (
                                          <li key={m.id} className="flex flex-wrap items-baseline gap-x-3 px-3 py-2">
                                            <span className="font-medium">{m.descricao || m.nome}</span>
                                            <span className="text-zinc-500">
                                              {m.tipo.toUpperCase()} · {m.caracteres.toLocaleString("pt-BR")} caracteres
                                            </span>
                                            <span className="ml-auto flex gap-3">
                                              <a href={`/api/clientes/${id}/materiais/${m.id}`} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">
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
                                </Grupo>
                              );
                            })}
                          </div>
                        ),
                    },
                  ]}
                />
              </>
            ),
          },
          {
            ancora: "criar-conceitos",
            nome: "Criar conceitos",
            titulo: "Criar conceitos",
            descricao: "O Claude propõe de 6 a 10 conceitos a partir dos motivos mais fortes do Painel. Você escolhe o formato e aprova.",
            icone: "conceitos",
            pago: "pago",
            rodape: propondo ? "propondo agora" : !analise ? "falta a análise no Painel" : paraDecidir ? `${paraDecidir} esperando decisão` : "pronto para pedir",
            alerta: !propondo && (!analise || paraDecidir > 0),
            estado: "Oferta padrão ou campanha",
            ajuda: (
              <>
                  <p>
                    Os conceitos novos aparecem na pasta Conceitos um a um, enquanto o Claude escreve. Ele sugere o formato de cada um; você escolhe, e só
                    então aprova, edita ou descarta. Nenhum roteiro é escrito antes disso.
                  </p>
                
              </>
            ),
            conteudo: (
              <>
                <Cartao titulo="Novo lote de conceitos" apoio="Quantas, em que mídias e formatos, e de qual oferta: a padrão ou uma campanha.">
                  <FormConceitos
                    midias={MIDIAS}
                    formatosAnuncio={todosFormatos.filter((f) => f.ativa).map((f) => ({ id: f.id, nome: f.nome, midia: f.midia }))}
                    duracoes={DURACOES}
                    campanhas={listaCampanhas
                      .filter((c) => situacaoCampanha(c) !== "encerrada")
                      .map((c) => ({ id: c.id, nome: `${c.nome} (${situacaoCampanha(c)})` }))}
                    desabilitado={rodando || !temChave || !analise}
                    motivoDesabilitado={!temChave ? SEM_CHAVE : !analise ? "Rode a análise no Painel antes." : rodando ? AGUARDE : undefined}
                    estimar={estimarConceitos.bind(null, id)}
                    acao={iniciarConceitos.bind(null, id)}
                    personas={personasDoPedido.filter((p) => p.ativa).map((p) => ({ ...p, avatarUrl: p.avatarId ? (urlDoAvatar.get(p.avatarId) ?? null) : null }))}
                    editarPersonas={`/clientes/${id}/painel`}
                    produtos={ficha.produtos.filter((p) => p.ativo).map((p) => ({ id: p.id, nome: p.nome }))}
                    produtoFoco={cliente.produtoFocoId}
                  />
                </Cartao>
                <PainelAprendizado
                  resumo={resumirAprendizado(escolhas)}
                  deOutros={escolhas.filter((e) => !e.doCliente).length}
                  limpar={limparAprendizadoDeFormato.bind(null, id)}
                />
              </>
            ),
          },
          {
            ancora: "criar-roteiros",
            nome: "Criar roteiros",
            titulo: "Criar roteiros",
            descricao: "Um roteiro para cada conceito aprovado que ainda não tem. Cada um passa pela checagem de regras.",
            icone: "roteiros",
            pago: "pago",
            rodape: escrevendo ? "escrevendo agora" : semRoteiro ? `${semRoteiro} conceitos esperando roteiro` : "nenhum conceito esperando",
            alerta: !escrevendo && semRoteiro > 0,
            estado: semRoteiro ? `${semRoteiro} conceitos aprovados sem roteiro` : "nenhum conceito aprovado sem roteiro",
            ajuda: (
              <>
                  <p>
                    Os roteiros escritos aparecem na pasta Roteiros, para você aprovar, reprovar com motivo ou pedir nova versão. Os aprovados
                    vão para a pasta Arquivados.
                  </p>
                
              </>
            ),
            conteudo: (
              <>
                {lotes.filter((l) => l.semRoteiro > 0).length === 0 && (
                  <p className="text-sm text-zinc-500">
                    Nenhum conceito aprovado está sem roteiro. Aprove conceitos na pasta Conceitos, ou peça um lote novo em “Criar conceitos”.
                  </p>
                )}
                {lotes
                  .filter((l) => l.semRoteiro > 0)
                  .map((l) => (
                    <Cartao
                      key={l.id}
                      titulo={l.titulo}
                      apoio={`${l.semRoteiro} de ${l.aprovados} conceitos aprovados ainda sem roteiro.`}
                      lado={<Selo tom="ambar" icone="atencao">{l.semRoteiro} sem roteiro</Selo>}
                    >
                      <FormEscrita
                        tetoUsd={ESCRITA.tetoUsd}
                        desabilitado={rodando || !temChave}
                        motivoDesabilitado={!temChave ? SEM_CHAVE : rodando ? AGUARDE : undefined}
                        estimar={estimarEscritaAcao.bind(null, l.id)}
                        acao={iniciarEscrita.bind(null, l.id)}
                      />
                    </Cartao>
                  ))}
              </>
            ),
          },
        ]}
        pastas={[
          {
            ancora: "conceitos",
            nome: "Conceitos",
            titulo: "Conceitos",
            quantidade: totalConceitos,
            alerta: paraDecidir > 0,
            detalhe: propondo ? "propondo agora" : paraDecidir ? `${paraDecidir} para decidir` : totalConceitos ? "todos decididos" : "nenhum ainda",
            estado: `${totalConceitos} conceitos em ${lotes.length} lotes`,
            conteudo: (
              <>
                <Numeros
                  itens={[
                    { rotulo: "conceitos", valor: totalConceitos },
                    { rotulo: "para decidir", valor: paraDecidir, alerta: paraDecidir > 0 },
                    { rotulo: "aprovados", valor: soma((l) => l.aprovados) },
                    { rotulo: "lotes", valor: lotes.length },
                  ]}
                />
                {lotes.length === 0 && <p className="text-sm text-zinc-500">Nenhum conceito ainda. Peça o primeiro lote em “Criar conceitos”.</p>}
                {lotes.map((l) => (
                  <Grupo
                    key={l.id}
                    titulo={l.titulo}
                    apoio={apoioDoLote(l)}
                    selos={
                      l.paraDecidir > 0 ? (
                        <Selo tom="ambar" icone="atencao">{l.paraDecidir} para decidir</Selo>
                      ) : l.conceitos.length ? (
                        <Selo tom="verde" icone="feito">{l.aprovados} aprovados</Selo>
                      ) : (
                        <Selo tom="cinza">sem conceitos</Selo>
                      )
                    }
                  >
                    {l.pedido.observacao && <p className="text-sm text-zinc-500">Observação do pedido: {l.pedido.observacao}</p>}
                    {l.conceitos.length === 0 ? (
                      <p className="text-sm text-zinc-500">
                        {propondo ? "O Claude está criando os conceitos. Eles aparecem aqui um a um." : "Este lote não tem conceitos: a execução parou antes de criar."}
                      </p>
                    ) : (
                      <ListaConceitos
                        loteId={l.id}
                        midias={NOME_MIDIA}
                        niveis={NIVEIS_CONSCIENCIA}
                        formatosAnuncio={formatosDaLista}
                        estruturas={estruturasDaLista}
                        personas={l.personas}
                        itens={l.conceitos.map((d) => ({
                          id: d.id,
                          ordem: d.ordem,
                          midia: d.midia,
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
                          editado: d.editado,
                          estruturaId: d.estruturaId,
                          persona: d.persona,
                          personaFicticio: d.personaId ? (personasDoPedido.find((p) => p.id === d.personaId)?.nomeFicticio ?? null) : null,
                          motivo: d.motivo,
                          forcaMotivo: d.forcaMotivo,
                          tipoMotivo: d.tipoMotivo,
                          motivoDaPersona: (d.motivoOrigem as { tipo?: string } | null)?.tipo === "persona",
                          produto: ficha.produtos.find((p) => p.id === d.produtoId)?.nome ?? null,
                          ligacao: d.ligacao,
                          // Itens da ligação: texto e se ainda podem ser prometidos (o Breno pode ter mudado a ficha depois).
                          ligacaoItens: ((d.ligacaoItens as string[] | null) ?? []).map((idItem) => {
                            const item = ficha.itens.find((i) => i.id === idItem);
                            return { texto: item?.texto ?? "Item excluído da ficha", valido: Boolean(item && podePrometer(item)) };
                          }),
                          falasPublico: d.falasPublico,
                          formatoAnuncioId: d.formatoAnuncioId,
                          formatoSugeridoId: d.formatoSugeridoId,
                          formatosAlternativos: (d.formatosAlternativos as string[] | null) ?? [],
                          situacao: d.situacao,
                          provaAMostrar: d.provaAMostrar,
                          falaQueAbre: d.falaQueAbre,
                          falaQueAbreEvidencia: d.falaQueAbreEvidencia,
                          falaVerificada: d.falaVerificada,
                          portaVoz: d.portaVoz,
                          formaCta: d.formaCta,
                          exploracao: d.exploracao,
                          rotuloPersona: d.rotuloPersona,
                          rotuloMotivo: d.rotuloMotivo,
                        }))}
                      />
                    )}
                    <div className="flex justify-end border-t border-zinc-200 pt-3">
                      <BotaoExcluir
                        rotulo="Excluir lote"
                        confirmacao={`Excluir o lote "${l.titulo}"? Apaga ${l.conceitos.length} conceitos e ${l.roteiroDe.size - l.semRoteiro} roteiros.`}
                        acao={excluirLote.bind(null, l.id)}
                      />
                    </div>
                  </Grupo>
                ))}
              </>
            ),
          },
          {
            ancora: "roteiros",
            nome: "Roteiros",
            titulo: "Roteiros em produção",
            quantidade: emProducao,
            alerta: aRevisar > 0,
            detalhe: escrevendo ? "escrevendo agora" : aRevisar ? `${aRevisar} a revisar` : semRoteiro ? `${semRoteiro} sem roteiro` : emProducao ? `${reprovados} reprovados` : "nada pendente",
            estado: "Os aprovados ficam na pasta Arquivados",
            conteudo: (
              <>
                <Numeros
                  itens={[
                    { rotulo: "a revisar", valor: aRevisar, alerta: aRevisar > 0 },
                    { rotulo: "reprovados", valor: reprovados },
                    { rotulo: "conceitos sem roteiro", valor: semRoteiro },
                    { rotulo: "já aprovados", valor: arquivados },
                  ]}
                />
                {emProducao === 0 && (
                  <p className="text-sm text-zinc-500">Nenhum roteiro esperando você. Para escrever novos, use “Criar roteiros”.</p>
                )}
                {lotes
                  .filter((l) => l.aRevisar + l.roteirosReprovados + l.semRoteiro > 0)
                  .map((l) => (
                    <Grupo
                      key={l.id}
                      titulo={l.titulo}
                      apoio={apoioDoLote(l)}
                      selos={
                        <>
                          {l.aRevisar > 0 && <Selo tom="ambar" icone="atencao">{l.aRevisar} a revisar</Selo>}
                          {l.roteirosReprovados > 0 && <Selo tom="vermelho" icone="erro">{l.roteirosReprovados} reprovados</Selo>}
                          {l.semRoteiro > 0 && <Selo tom="cinza">{l.semRoteiro} sem roteiro</Selo>}
                        </>
                      }
                    >
                      <ListaRoteiros midias={NOME_MIDIA} itens={roteirosDoLote(l, false)} />
                    </Grupo>
                  ))}
              </>
            ),
          },
          {
            ancora: "arquivados",
            nome: "Arquivados",
            titulo: "Roteiros aprovados",
            quantidade: arquivados,
            detalhe: arquivados ? "roteiros aprovados" : "nenhum ainda",
            estado: `${arquivados} roteiros aprovados`,
            conteudo: (
              <>
                {arquivados === 0 && <p className="text-sm text-zinc-500">Nenhum roteiro aprovado ainda. Os que você aprovar na pasta Roteiros vêm para cá.</p>}
                {lotes
                  .filter((l) => l.roteirosAprovados > 0)
                  .map((l) => (
                    <Grupo
                      key={l.id}
                      titulo={l.titulo}
                      apoio={apoioDoLote(l)}
                      selos={<Selo tom="verde" icone="feito">{l.roteirosAprovados} aprovados</Selo>}
                    >
                      <ListaRoteiros midias={NOME_MIDIA} itens={roteirosDoLote(l, true)} />
                    </Grupo>
                  ))}
              </>
            ),
          },
        ]}
      />
    </>
  );
}

// Um grupo recolhível dentro do painel: um lote (ou uma campanha), com o nome, um apoio e selos à direita.
function Grupo({ titulo, apoio, selos, aberto, children }: { titulo: string; apoio?: string; selos?: ReactNode; aberto?: boolean; children: ReactNode }) {
  return (
    <details open={aberto} className="group/grupo rounded-2xl border border-zinc-200 bg-zinc-50">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-3 hover:bg-zinc-100/60 [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-open/grupo:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-zinc-900">{titulo}</span>
          {apoio && <span className="block truncate text-sm text-zinc-500">{apoio}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-2">{selos}</span>
      </summary>
      <div className="space-y-4 border-t border-zinc-200 px-4 py-4">{children}</div>
    </details>
  );
}
