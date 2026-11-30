import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { itensFicha, produtos } from "@/db/schema";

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
