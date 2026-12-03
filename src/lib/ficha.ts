import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { itensFicha, produtos } from "@/db/schema";
import { hojeLocal, podePrometer, TIPOS_ITEM, type TipoItem } from "@/lib/ficha-tipos";

// Ficha do produto (D69): leitura para a tela e, depois, para a criação de conceitos e a escrita.

export type ProdutoNaTela = { id: string; nome: string; descricao: string | null; ativo: boolean };

export type ItemNaTela = {
  id: string;
  produtoId: string | null;
  tipo: string;
  texto: string;
  prova: string | null;
  origem: string;
  url: string | null;
  trecho: string | null;
  verificado: boolean;
  lidoEm: string | null;
  situacao: string;
  vistoEm: string | null;
  validoAte: string | null;
  pergunta: string | null;
};

export async function fichaDoCliente(clienteId: string): Promise<{ produtos: ProdutoNaTela[]; itens: ItemNaTela[] }> {
  const db = await getDb();
  const lista = await db.select().from(produtos).where(eq(produtos.clienteId, clienteId)).orderBy(asc(produtos.ordem), asc(produtos.criadoEm));
  const itens = await db.select().from(itensFicha).where(eq(itensFicha.clienteId, clienteId)).orderBy(asc(itensFicha.ordem), asc(itensFicha.criadoEm));
  return {
    produtos: lista.map((p) => ({ id: p.id, nome: p.nome, descricao: p.descricao, ativo: p.ativo })),
    itens: itens.map((i) => ({
      id: i.id,
      produtoId: i.produtoId,
      tipo: i.tipo,
      texto: i.texto,
      prova: i.prova,
      origem: i.origem,
      url: i.url,
      trecho: i.trecho,
      verificado: i.verificado,
      lidoEm: i.lidoEm?.toISOString() ?? null,
      situacao: i.situacao,
      vistoEm: i.vistoEm,
      validoAte: i.validoAte,
      pergunta: i.pergunta,
    })),
  };
}

export type FichaDoPedido = {
  produtos: { codigo: string; id: string; nome: string }[];
  // Só os itens que podem ser prometidos (podePrometer) ganham código; são eles que provam a ligação.
  itens: { codigo: string; id: string; produtoId: string | null; tipo: string; texto: string }[];
  texto: string;
};

// A ficha no pedido da criação de conceitos (D69, parte 5): produtos ativos (PR1, PR2...), itens que podem ser
// prometidos (IF1, IF2...), e o que não pode ser afirmado (a confirmar, oferta sem validade, "não prometer").
// `produtoId`: o produto em foco do lote (D76, fatia 5): só ele e os itens que valem para todos vão ao pedido.
export async function fichaParaPedido(clienteId: string, produtoId?: string | null): Promise<FichaDoPedido> {
  const { produtos: lista, itens } = await fichaDoCliente(clienteId);
  const ativos = lista.filter((p) => p.ativo && (!produtoId || p.id === produtoId));
  if (ativos.length === 0) return { produtos: [], itens: [], texto: "" };
  const hoje = hojeLocal();
  const produtosDoPedido = ativos.map((p, n) => ({ codigo: `PR${n + 1}`, id: p.id, nome: p.nome }));
  const prometiveis = itens
    .filter((i) => (!i.produtoId || ativos.some((p) => p.id === i.produtoId)) && podePrometer(i, hoje))
    .map((i, n) => ({ codigo: `IF${n + 1}`, id: i.id, produtoId: i.produtoId, tipo: i.tipo, texto: i.texto }));
  const nomeTipo = (t: string) => TIPOS_ITEM[t as TipoItem]?.nome ?? t;
  const linhas: string[] = [];
  const grupo = (produtoId: string | null, titulo: string) => {
    const pode = prometiveis.filter((i) => i.produtoId === produtoId);
    const naoPrometer = itens.filter((i) => i.produtoId === produtoId && i.tipo === "nao_prometer");
    const aConfirmar = itens.filter((i) => i.produtoId === produtoId && i.tipo !== "nao_prometer" && !podePrometer(i, hoje));
    if (!pode.length && !naoPrometer.length && !aConfirmar.length && produtoId === null) return;
    linhas.push("", titulo);
    linhas.push(...(pode.length ? pode.map((i) => `- [${i.codigo}] ${nomeTipo(i.tipo)}: ${i.texto}`) : ["- (nenhum item confirmado)"]));
    if (naoPrometer.length) linhas.push("  Não afirme nem sugira:", ...naoPrometer.map((i) => `  - ${i.texto}`));
    if (aConfirmar.length) linhas.push("  A confirmar (não afirme):", ...aConfirmar.map((i) => `  - ${nomeTipo(i.tipo)}: ${i.texto}`));
  };
  for (const p of produtosDoPedido) grupo(p.id, `[${p.codigo}] ${p.nome}`);
  grupo(null, "Vale para todos os produtos");
  return { produtos: produtosDoPedido, itens: prometiveis, texto: linhas.join("\n").trim() };
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/ficha.ts");
