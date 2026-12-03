import { Suspense } from "react";
import { connection } from "next/server";
import { and, desc, eq, isNull, like, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { evidencias, materiais } from "@/db/schema";
import { atualizarCliente, iniciarExtracaoMaterial } from "@/app/actions";
import { salvarCompliance, salvarMetodoAcao } from "@/app/acoes-criativos";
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
import { AvatarCliente, urlFoto } from "@/components/avatar-cliente";
import { CabecalhoTela, Carregando, Selo } from "@/components/bloco";
import { BotaoComEstimativa } from "@/components/botao-com-estimativa";
import { EditorMetodo } from "@/components/editor-metodo";
import { FichaProduto } from "@/components/ficha-produto";
import { FormCompliance } from "@/components/form-compliance";
import { FormFoto } from "@/components/form-foto";
import { BotaoExcluirMaterial, FormMaterial } from "@/components/form-material";
import { FormSigla } from "@/components/form-sigla";
import { Abas, Cartao, Numeros } from "@/components/painel";
import { AGUARDE, carregarCliente, SEM_CHAVE, situacao } from "@/lib/cliente-dados";
import { DICA_PUBLICO, ROTULO_PUBLICO } from "@/lib/cliente-campos";
import { siglaTravada } from "@/lib/codigo-anuncio-banco";
import { fichaDoCliente } from "@/lib/ficha";
import { hojeLocal } from "@/lib/ficha-tipos";
import { dataHora } from "@/lib/formato";
import { custoMaximoExtracao, PRECO_EXTRACAO } from "@/lib/material";
import { metodoAtual } from "@/lib/metodo";
import { formatarUsd } from "@/lib/precos";

// Página do cliente (D76): o cadastro em abas (Dados, Produto, Regras, Arquivos), que eram a pasta Cliente do Estudo.
// Cada aba abre direto pelo endereço: /clientes/<id>#aba:regras.
export default function PaginaCliente({ params }: PageProps<"/clientes/[id]">) {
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
  const { rodando, temChave } = await situacao(id);
  const regras = await metodoAtual(id);
  const compliance = cliente.compliance?.trim() ?? "";
  const ficha = await fichaDoCliente(id);
  const itensAConfirmar = ficha.itens.filter((i) => i.situacao === "a_confirmar" && i.tipo !== "nao_prometer").length;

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
  // Evidências tiradas dos arquivos: a URL aponta para o próprio material.
  const prefixo = `/api/clientes/${id}/materiais/`;
  const deMaterial = await db
    .select({ url: evidencias.url, verificado: evidencias.verificado })
    .from(evidencias)
    .where(and(eq(evidencias.clienteId, id), like(evidencias.url, `${prefixo}%`)));
  const evidenciasDoMaterial = (materialId: string) => deMaterial.filter((e) => e.url === `${prefixo}${materialId}`);
  const semExtrair = listaMateriais.filter((m) => !m.extraidoEm).length;
  const camposFaltando = [
    ["o que vende", cliente.descricao],
    ["site", cliente.site],
    ["concorrentes", cliente.concorrentes],
  ]
    .filter(([, v]) => !v)
    .map(([n]) => n);

  return (
    <>
      <CabecalhoTela titulo="Cliente">
        O cadastro do cliente. Os dados alimentam as coletas, a ficha do produto diz o que pode ser prometido, as regras entram em todo conceito
        e roteiro, e os arquivos viram evidências.
      </CabecalhoTela>
      {camposFaltando.length > 0 && (
        <p className="rounded-xl bg-amber-100 px-3 py-2.5 text-sm text-amber-900">Faltam no cadastro: {camposFaltando.join(", ")}.</p>
      )}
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
                    <Linha rotulo={ROTULO_PUBLICO} valor={cliente.publico} vazio="O cliente não disse" />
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
                    <Campo nome="publico" rotulo={ROTULO_PUBLICO} dica={DICA_PUBLICO} valor={cliente.publico} multilinha />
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
                    { rotulo: "evidências extraídas", valor: deMaterial.length },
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
    </>
  );
}

function tamanhoTexto(caracteres: number) {
  return caracteres < 1000 ? `${caracteres} caracteres` : `${Math.round(caracteres / 1000)} mil caracteres`;
}

// Um campo do cadastro: rótulo pequeno em cima, valor embaixo, num cartão.
function Linha({ rotulo, valor, largo, vazio = "Não informado" }: { rotulo: string; valor: string | null; largo?: boolean; vazio?: string }) {
  return (
    <div className={`rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 ${largo ? "sm:col-span-2" : ""}`}>
      <dt className="text-xs text-zinc-500">{rotulo}</dt>
      <dd className={`mt-0.5 text-sm whitespace-pre-line ${valor ? "text-zinc-900" : "text-zinc-400"}`}>{valor ?? vazio}</dd>
    </div>
  );
}

function Campo({
  nome,
  rotulo,
  dica,
  valor,
  multilinha,
  obrigatorio,
}: {
  nome: string;
  rotulo: string;
  dica?: string;
  valor: string | null;
  multilinha?: boolean;
  obrigatorio?: boolean;
}) {
  const classe = "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm";
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{rotulo}</span>
      {dica && <span className="block text-xs text-zinc-500">{dica}</span>}
      {multilinha ? (
        <textarea name={nome} rows={3} defaultValue={valor ?? ""} className={classe} />
      ) : (
        <input name={nome} defaultValue={valor ?? ""} required={obrigatorio} className={classe} />
      )}
    </label>
  );
}
