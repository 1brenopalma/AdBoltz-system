"use client";

import { useState, useTransition } from "react";
import { Lista } from "@/components/lista";
import { Pago, Selo } from "@/components/bloco";
import { estimarRascunho, type PreviaRascunho } from "@/lib/rascunho-custo";
import { BotaoExcluir } from "@/components/botao-excluir";
import { confirmavelEmBloco, motivoDeFora, ORIGENS_ITEM, TIPOS_ITEM, type TipoItem } from "@/lib/ficha-tipos";
import type { ItemNaTela, ProdutoNaTela } from "@/lib/ficha";

// Aba Produto da página do cliente (D69, D76): a ficha do produto, editada pelo Breno. Só item confirmado entra em conceito;
// oferta precisa também de validade conhecida e vigente.

type Acoes = {
  salvarProduto: (produtoId: string | null, form: FormData) => Promise<void>;
  ativarProduto: (produtoId: string, ativo: boolean) => Promise<void>;
  excluirProduto: (produtoId: string) => Promise<void>;
  salvarItem: (itemId: string | null, form: FormData) => Promise<void>;
  situacaoItem: (itemId: string, situacao: "confirmado" | "a_confirmar") => Promise<void>;
  excluirItem: (itemId: string) => Promise<void>;
  confirmarDoSiteDeHoje: (ids: string[]) => Promise<void>;
  prepararRascunho: () => Promise<PreviaRascunho>;
  rodarRascunho: (urls: string[], observacao: string) => Promise<void>;
};

type Rodar = (f: () => Promise<void>) => void;

const ORDEM_TIPOS = Object.keys(TIPOS_ITEM) as TipoItem[];
const dataBr = (d: string) => d.split("-").reverse().join("/");
const nomeTipo = (t: string) => TIPOS_ITEM[t as TipoItem]?.nome ?? t;

export function FichaProduto({
  produtos,
  itens,
  hoje,
  acoes,
  rascunhoBloqueado,
}: {
  produtos: ProdutoNaTela[];
  itens: ItemNaTela[];
  hoje: string;
  acoes: Acoes;
  // Motivo para não rodar o rascunho (sem chave, sem site, execução rodando); nulo se pode.
  rascunhoBloqueado: string | null;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const rodar: Rodar = (f) =>
    iniciar(async () => {
      try {
        setErro(null);
        await f();
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    });

  const doSiteHoje = itens.filter((i) => confirmavelEmBloco(i, hoje));
  const aConfirmar = itens.filter((i) => i.situacao === "a_confirmar" && i.tipo !== "nao_prometer");
  const grupos: { produto: ProdutoNaTela | null; itens: ItemNaTela[] }[] = [
    ...produtos.map((p) => ({ produto: p, itens: itens.filter((i) => i.produtoId === p.id) })),
    { produto: null, itens: itens.filter((i) => !i.produtoId) },
  ];

  return (
    <div className="space-y-3">
      {erro && <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-800">{erro}</p>}
      <Rascunho bloqueado={rascunhoBloqueado} pendente={pendente} rodar={rodar} acoes={acoes} />
      {doSiteHoje.length > 0 && (
        <ConfirmarEmBloco itens={doSiteHoje} produtos={produtos} pendente={pendente} rodar={rodar} acoes={acoes} />
      )}
      {aConfirmar.length > 0 && <PerguntasAoCliente itens={aConfirmar} produtos={produtos} />}
      {grupos.map(({ produto, itens: doGrupo }) =>
        produto || doGrupo.length > 0 ? (
          <GrupoProduto
            key={produto?.id ?? "todos"}
            produto={produto}
            itens={doGrupo}
            produtos={produtos}
            hoje={hoje}
            pendente={pendente}
            rodar={rodar}
            acoes={acoes}
          />
        ) : null,
      )}
      <NovoProduto pendente={pendente} rodar={rodar} acoes={acoes} vazio={produtos.length === 0} />
      {produtos.length > 0 && !grupos[grupos.length - 1].itens.length && (
        <details className="rounded-xl border border-zinc-200">
          <summary className="cursor-pointer rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-100/60">
            Adicionar item que vale para todos os produtos
          </summary>
          <div className="border-t border-zinc-200 p-3">
            <FormItem item={null} produtoId="" produtos={produtos} pendente={pendente} rodar={rodar} acoes={acoes} />
          </div>
        </details>
      )}
    </div>
  );
}

// Confirmar em bloco os itens do site lidos hoje: antes, a lista com o texto e o trecho lado a lado, para o Breno ler.
// "Trecho conferido" só prova que a frase está na página, não que ela sustenta o item.
function ConfirmarEmBloco({
  itens,
  produtos,
  pendente,
  rodar,
  acoes,
}: {
  itens: ItemNaTela[];
  produtos: ProdutoNaTela[];
  pendente: boolean;
  rodar: Rodar;
  acoes: Acoes;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="space-y-2 rounded-xl border border-zinc-200 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        {aberto ? (
          <>
            <button
              disabled={pendente}
              onClick={() =>
                rodar(async () => {
                  await acoes.confirmarDoSiteDeHoje(itens.map((i) => i.id));
                  setAberto(false);
                })
              }
              className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
            >
              Li e confirmo estes {itens.length}
            </button>
            <button onClick={() => setAberto(false)} className="text-sm text-zinc-600 hover:underline">
              Cancelar
            </button>
          </>
        ) : (
          <button
            onClick={() => setAberto(true)}
            className="rounded-full border border-zinc-300 px-3 py-1 text-sm font-medium text-zinc-900 hover:bg-zinc-100"
          >
            Confirmar os itens do site lidos hoje ({itens.length})
          </button>
        )}
      </div>
      <p className="text-xs text-zinc-500">
        {aberto
          ? "Leia cada item ao lado do trecho: o código só garante que a frase está na página, não que ela sustenta o item. Para tirar um item, confirme os outros um a um."
          : "Só os que vieram de página lida hoje, com o trecho achado no texto da página e sem pergunta aberta. Preço e oferta ficam de fora: confira um a um, olhando o site."}
      </p>
      {aberto && (
        <ul className="divide-y divide-zinc-200 text-sm">
          {itens.map((i) => (
            <li key={i.id} className="grid gap-2 py-2 sm:grid-cols-2">
              <div>
                <span className="text-xs text-zinc-500">
                  {produtos.find((p) => p.id === i.produtoId)?.nome ?? "Todos os produtos"} · {nomeTipo(i.tipo)}
                </span>
                <p className="text-zinc-900">{i.texto}</p>
              </div>
              <div>
                <p className="rounded-lg bg-zinc-100 px-2 py-1 text-zinc-700">{i.trecho}</p>
                {i.url && (
                  <a href={i.url} target="_blank" rel="noreferrer" className="block truncate text-xs text-sky-700 hover:underline">
                    {i.url}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Rascunho pelo Claude (parte 3): primeiro mostra, sem custo, as páginas que serão lidas e o custo; depois roda.
function Rascunho({ bloqueado, pendente, rodar, acoes }: { bloqueado: string | null; pendente: boolean; rodar: Rodar; acoes: Acoes }) {
  const [previa, setPrevia] = useState<PreviaRascunho | null>(null);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [observacao, setObservacao] = useState("");
  const valor = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
  const custo = previa ? estimarRascunho(previa, marcadas) : null;
  const fechar = () => {
    setPrevia(null);
    setObservacao("");
  };
  return (
    <div className="space-y-2 rounded-xl border border-zinc-200 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        {previa && custo ? (
          <>
            <button
              disabled={pendente || Boolean(bloqueado) || marcadas.length === 0}
              onClick={() =>
                rodar(async () => {
                  await acoes.rodarRascunho(marcadas, observacao);
                  fechar();
                })
              }
              className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
            >
              Confirmar e montar o rascunho
            </button>
            <Pago rotulo={`no máximo ${valor(custo.maximo)}`} />
            <button onClick={fechar} className="text-sm text-zinc-600 hover:underline">
              Cancelar
            </button>
          </>
        ) : (
          <button
            disabled={pendente || Boolean(bloqueado)}
            onClick={() =>
              rodar(async () => {
                const nova = await acoes.prepararRascunho();
                setPrevia(nova);
                setMarcadas(nova.paginas.map((p) => p.url));
              })
            }
            className="rounded-full border border-zinc-300 px-3 py-1 text-sm font-medium text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
          >
            {pendente ? "Lendo o site..." : "Rascunho pelo Claude: ver páginas e custo"}
          </button>
        )}
      </div>
      <p className="text-xs text-zinc-500">
        {bloqueado ??
          (custo
            ? `${marcadas.length} páginas marcadas. Custo esperado ${valor(custo.esperado)}. ${custo.bloqueadas ? `${custo.bloqueadas} página(s) bloquearam a leitura direta e serão lidas pelo navegador da Apify, só enquanto couber no teto.` : "Todas abriram pela leitura direta, sem custo de leitura."} O Claude preenche os itens que a página responde e cria os que faltam, sem repetir; tudo sai a confirmar.`
            : "Lê a home do site e as páginas de produto, preço e oferta. Ver as páginas e o custo não gasta nada.")}
      </p>
      {previa && (
        <>
          <ul className="space-y-0.5 text-sm">
            {previa.paginas.map((p) => (
              <li key={p.url} className="flex flex-wrap items-center gap-2">
                <input
                  type="checkbox"
                  checked={marcadas.includes(p.url)}
                  onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, p.url] : m.filter((u) => u !== p.url)))}
                  aria-label={`Ler ${p.url}`}
                />
                <a href={p.url} target="_blank" rel="noreferrer" className={`truncate hover:underline ${marcadas.includes(p.url) ? "text-sky-700" : "text-zinc-500 line-through"}`}>
                  {p.url}
                </a>
                <span className="text-xs text-zinc-500">
                  {p.lida ? `${Math.round(p.caracteres / 100) / 10} mil caracteres` : `bloqueou a leitura direta (${p.motivo})`}
                </span>
              </li>
            ))}
          </ul>
          <label className="block space-y-1">
            <span className="text-xs text-zinc-500">Observação para este rascunho (opcional; ex.: o que deixar de fora)</span>
            <textarea
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
            />
          </label>
        </>
      )}
    </div>
  );
}

function PerguntasAoCliente({ itens, produtos }: { itens: ItemNaTela[]; produtos: ProdutoNaTela[] }) {
  const [copiado, setCopiado] = useState(false);
  const linhas = itens.map((i) => {
    const produto = produtos.find((p) => p.id === i.produtoId)?.nome;
    return `${produto ? `${produto}: ` : ""}${i.pergunta || `Confirmar: ${i.texto}`}`;
  });
  return (
    <details className="rounded-xl bg-amber-100 px-3 py-2.5 text-amber-900">
      <summary className="cursor-pointer">
        {itens.length} {itens.length === 1 ? "item" : "itens"} a confirmar. Veja o que perguntar ao cliente.
      </summary>
      <ul className="mt-2 list-disc space-y-0.5 pl-5">
        {linhas.map((l, n) => (
          <li key={n}>{l}</li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(linhas.map((l) => `- ${l}`).join("\n"));
          setCopiado(true);
          setTimeout(() => setCopiado(false), 1500);
        }}
        className="mt-2 rounded-full border border-amber-300 px-3 py-1 text-sm hover:bg-amber-50"
      >
        {copiado ? "Copiado" : "Copiar as perguntas"}
      </button>
    </details>
  );
}

function GrupoProduto({
  produto,
  itens,
  produtos,
  hoje,
  pendente,
  rodar,
  acoes,
}: {
  produto: ProdutoNaTela | null;
  itens: ItemNaTela[];
  produtos: ProdutoNaTela[];
  hoje: string;
  pendente: boolean;
  rodar: Rodar;
  acoes: Acoes;
}) {
  const [editando, setEditando] = useState(false);
  const ordenados = [...itens].sort((a, b) => ORDEM_TIPOS.indexOf(a.tipo as TipoItem) - ORDEM_TIPOS.indexOf(b.tipo as TipoItem));
  const confirmados = itens.filter((i) => i.situacao === "confirmado").length;
  return (
    <section className={`space-y-2 rounded-2xl border border-zinc-200 p-3 ${produto && !produto.ativo ? "opacity-60" : ""}`}>
      {editando && produto ? (
        <form
          action={(form) =>
            rodar(async () => {
              await acoes.salvarProduto(produto.id, form);
              setEditando(false);
            })
          }
          className="space-y-2"
        >
          <Campo rotulo="Nome do produto ou plano" name="nome" valor={produto.nome} />
          <Campo rotulo="Descrição curta" name="descricao" valor={produto.descricao ?? ""} linhas={2} />
          <Botoes pendente={pendente} cancelar={() => setEditando(false)} />
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-medium text-zinc-900">{produto ? produto.nome : "Vale para todos os produtos"}</h4>
          <span className="text-xs text-zinc-500">
            {itens.length} {itens.length === 1 ? "item" : "itens"}, {confirmados} confirmados
          </span>
          {produto && !produto.ativo && <Selo tom="cinza">desativado</Selo>}
          {produto && (
            <span className="ml-auto flex gap-3 text-sm">
              <button onClick={() => setEditando(true)} className="text-sky-700 hover:underline">
                Editar
              </button>
              <button disabled={pendente} onClick={() => rodar(() => acoes.ativarProduto(produto.id, !produto.ativo))} className="text-sky-700 hover:underline disabled:opacity-50">
                {produto.ativo ? "Desativar" : "Ativar"}
              </button>
            </span>
          )}
        </div>
      )}
      {produto?.descricao && !editando && <p className="text-sm text-zinc-600">{produto.descricao}</p>}
      {ordenados.length > 0 && (
        <ul className="divide-y divide-zinc-200">
          {ordenados.map((i) => (
            <ItemFicha key={i.id} item={i} produtos={produtos} hoje={hoje} pendente={pendente} rodar={rodar} acoes={acoes} />
          ))}
        </ul>
      )}
      <details>
        <summary className="cursor-pointer text-sm text-sky-700 hover:underline">Adicionar item</summary>
        <div className="mt-2">
          <FormItem item={null} produtoId={produto?.id ?? ""} produtos={produtos} pendente={pendente} rodar={rodar} acoes={acoes} />
        </div>
      </details>
      {produto && (
        <div className="text-right">
          <BotaoExcluir
            rotulo="Excluir produto"
            confirmacao={`Excluir "${produto.nome}" e os ${itens.length} itens dele? Os conceitos que apontam para ele ficam sem produto.`}
            acao={() => acoes.excluirProduto(produto.id)}
          />
        </div>
      )}
    </section>
  );
}

function ItemFicha({
  item: i,
  produtos,
  hoje,
  pendente,
  rodar,
  acoes,
}: {
  item: ItemNaTela;
  produtos: ProdutoNaTela[];
  hoje: string;
  pendente: boolean;
  rodar: Rodar;
  acoes: Acoes;
}) {
  const [editando, setEditando] = useState(false);
  if (editando) {
    return (
      <li className="py-2">
        <FormItem item={i} produtoId={i.produtoId ?? ""} produtos={produtos} pendente={pendente} rodar={rodar} acoes={acoes} fechar={() => setEditando(false)} />
      </li>
    );
  }
  const fora = motivoDeFora(i, hoje);
  const confirmado = i.situacao === "confirmado";
  return (
    <li className="space-y-1 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500">{nomeTipo(i.tipo)}</span>
        {i.tipo === "nao_prometer" ? (
          <Selo tom="vermelho">regra da checagem</Selo>
        ) : confirmado ? (
          <Selo tom="verde" icone="feito">
            confirmado
          </Selo>
        ) : (
          <Selo tom="ambar" icone="atencao">
            a confirmar
          </Selo>
        )}
        <span className="text-xs text-zinc-500">{ORIGENS_ITEM[i.origem as keyof typeof ORIGENS_ITEM] ?? i.origem}</span>
        {i.origem === "pagina" &&
          (i.verificado ? <Selo tom="verde">trecho conferido na página</Selo> : <Selo tom="vermelho" icone="erro">trecho não achado na página</Selo>)}
        <span className="ml-auto flex gap-3">
          {i.tipo !== "nao_prometer" && (
            <button
              disabled={pendente}
              onClick={() => rodar(() => acoes.situacaoItem(i.id, confirmado ? "a_confirmar" : "confirmado"))}
              className="text-sky-700 hover:underline disabled:opacity-50"
            >
              {confirmado ? "Voltar para a confirmar" : "Confirmar"}
            </button>
          )}
          <button onClick={() => setEditando(true)} className="text-sky-700 hover:underline">
            Editar
          </button>
          <BotaoExcluir rotulo="Excluir" confirmacao={`Excluir o item "${i.texto.slice(0, 80)}"?`} acao={() => acoes.excluirItem(i.id)} />
        </span>
      </div>
      <p className="text-zinc-900">{i.texto}</p>
      {i.prova && <p className="text-zinc-600">Prova ou fonte: {i.prova}</p>}
      {(i.tipo === "oferta" || i.vistoEm || i.validoAte) && (
        <p className="text-zinc-600">
          {i.vistoEm ? `Vista em ${dataBr(i.vistoEm)}. ` : ""}
          {i.validoAte ? `Válida até ${dataBr(i.validoAte)}.` : "Validade desconhecida."}
        </p>
      )}
      {/* "A confirmar" já diz que não entra; o aviso fica para o confirmado que mesmo assim fica de fora (oferta). */}
      {fora && confirmado && <p className="text-xs text-amber-700">{fora}</p>}
      {i.situacao === "a_confirmar" && i.pergunta && <p className="text-zinc-600">Perguntar: {i.pergunta}</p>}
      {i.url && (
        <a href={i.url} target="_blank" rel="noreferrer" className="block truncate text-xs text-sky-700 hover:underline">
          {i.url}
        </a>
      )}
      {i.trecho && (
        <details className="text-xs text-zinc-600">
          <summary className="cursor-pointer">Trecho da página</summary>
          <p className="mt-1 rounded-lg bg-zinc-100 px-2 py-1">{i.trecho}</p>
        </details>
      )}
    </li>
  );
}

function FormItem({
  item,
  produtoId,
  produtos,
  pendente,
  rodar,
  acoes,
  fechar,
}: {
  item: ItemNaTela | null;
  produtoId: string;
  produtos: ProdutoNaTela[];
  pendente: boolean;
  rodar: Rodar;
  acoes: Acoes;
  fechar?: () => void;
}) {
  const [tipo, setTipo] = useState<string>(item?.tipo ?? "incluso");
  const [chave, setChave] = useState(0);
  return (
    <form
      key={chave}
      action={(form) =>
        rodar(async () => {
          await acoes.salvarItem(item?.id ?? null, form);
          if (fechar) fechar();
          else setChave((k) => k + 1);
        })
      }
      className="space-y-2 rounded-xl border border-zinc-200 p-3"
    >
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="space-y-1">
          <span className="text-xs text-zinc-500">Tipo</span>
          <Lista
            name="tipo"
            value={tipo}
            onChange={setTipo}
            opcoes={ORDEM_TIPOS.map((t) => ({ valor: t, nome: TIPOS_ITEM[t].nome, nota: TIPOS_ITEM[t].dica }))}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-zinc-500">Produto</span>
          <Lista
            name="produtoId"
            defaultValue={produtoId}
            opcoes={[{ valor: "", nome: "Todos os produtos" }, ...produtos.map((p) => ({ valor: p.id, nome: p.nome }))]}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-zinc-500">Situação</span>
          <Lista
            name="situacao"
            defaultValue={item?.situacao ?? "a_confirmar"}
            opcoes={[
              { valor: "a_confirmar", nome: "A confirmar" },
              { valor: "confirmado", nome: "Confirmado" },
            ]}
          />
        </label>
      </div>
      <Campo rotulo={tipo === "nao_prometer" ? "O que não pode ser dito ou prometido" : "O fato, como pode ser dito no anúncio"} name="texto" valor={item?.texto ?? ""} linhas={2} />
      {(tipo === "diferencial" || tipo === "prova_social" || item?.prova) && (
        <Campo rotulo={tipo === "prova_social" ? "Fonte do número" : "A prova (print, número, certificação)"} name="prova" valor={item?.prova ?? ""} />
      )}
      {tipo === "oferta" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <CampoData rotulo="Vista em" name="vistoEm" valor={item?.vistoEm ?? ""} />
          <CampoData rotulo="Válida até (vazio = desconhecida)" name="validoAte" valor={item?.validoAte ?? ""} />
        </div>
      )}
      <Campo rotulo={tipo === "destino" ? "Link da página" : "Link de onde veio (opcional)"} name="url" valor={item?.url ?? ""} />
      <Campo rotulo="Pergunta ao cliente, enquanto estiver a confirmar" name="pergunta" valor={item?.pergunta ?? ""} />
      <label className="block space-y-1">
        <span className="text-xs text-zinc-500">De onde veio</span>
        <Lista
          name="origem"
          defaultValue={item?.origem ?? "breno"}
          opcoes={[
            // Página lida e evidência vêm do sistema: dá para manter ou trocar por "você" ou "o cliente disse", nunca escolher à mão.
            ...(item && !["breno", "cliente"].includes(item.origem)
              ? [{ valor: item.origem, nome: `Manter: ${ORIGENS_ITEM[item.origem as keyof typeof ORIGENS_ITEM] ?? item.origem}` }]
              : []),
            { valor: "breno", nome: "Eu (Breno)" },
            { valor: "cliente", nome: "O cliente disse" },
          ]}
        />
        {item?.origem === "pagina" && (
          <span className="block text-xs text-zinc-500">Mudar o texto ou o link tira a marca de trecho conferido, e o item sai do confirmar em bloco.</span>
        )}
      </label>
      <Botoes pendente={pendente} cancelar={fechar} rotulo={item ? "Salvar" : "Adicionar item"} />
    </form>
  );
}

function NovoProduto({ pendente, rodar, acoes, vazio }: { pendente: boolean; rodar: Rodar; acoes: Acoes; vazio: boolean }) {
  const [chave, setChave] = useState(0);
  return (
    <details className="rounded-xl border border-zinc-200" open={vazio}>
      <summary className="cursor-pointer rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-100/60">Adicionar produto ou plano</summary>
      <form
        key={chave}
        action={(form) =>
          rodar(async () => {
            await acoes.salvarProduto(null, form);
            setChave((k) => k + 1);
          })
        }
        className="space-y-2 border-t border-zinc-200 p-3"
      >
        <Campo rotulo="Nome do produto ou plano" name="nome" valor="" />
        <Campo rotulo="Descrição curta" name="descricao" valor="" linhas={2} />
        <Botoes pendente={pendente} rotulo="Adicionar produto" />
      </form>
    </details>
  );
}

function Campo({ rotulo, name, valor, linhas }: { rotulo: string; name: string; valor: string; linhas?: number }) {
  const classe = "w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm";
  return (
    <label className="block space-y-1">
      <span className="text-xs text-zinc-500">{rotulo}</span>
      {linhas ? <textarea name={name} defaultValue={valor} rows={linhas} className={classe} /> : <input name={name} defaultValue={valor} className={classe} />}
    </label>
  );
}

function CampoData({ rotulo, name, valor }: { rotulo: string; name: string; valor: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-zinc-500">{rotulo}</span>
      <input type="date" name={name} defaultValue={valor} className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm" />
    </label>
  );
}

function Botoes({ pendente, cancelar, rotulo = "Salvar" }: { pendente: boolean; cancelar?: () => void; rotulo?: string }) {
  return (
    <div className="flex gap-3 pt-1">
      <button disabled={pendente} className="rounded-full bg-acao px-3 py-1 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50">
        {pendente ? "Salvando..." : rotulo}
      </button>
      {cancelar && (
        <button type="button" onClick={cancelar} className="text-sm text-zinc-600 hover:underline">
          Cancelar
        </button>
      )}
    </div>
  );
}
