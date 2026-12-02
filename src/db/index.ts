import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { and, eq, ne } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { curadorias, execucoes } from "./schema";
import { tomarTrava } from "./trava";

// Banco local: Postgres embutido (PGlite) gravado em ./data/banco.
// Quando a plataforma for para a internet, troca-se só esta conexão (Supabase também é Postgres).
const PASTA_DADOS = path.join(process.cwd(), "data", "banco");
const PASTA_MIGRACOES = path.join(process.cwd(), "drizzle");
// Trava contra dois processos na mesma pasta (D61): fica ao lado do banco, em data/.
export const ARQUIVO_TRAVA = path.join(process.cwd(), "data", "banco.trava");

function criar() {
  // O PGlite não cria pastas intermediárias.
  mkdirSync(PASTA_DADOS, { recursive: true });
  // Antes de abrir: recusa se outro processo vivo estiver com o banco aberto.
  tomarTrava(ARQUIVO_TRAVA);
  const client = new PGlite({ dataDir: PASTA_DADOS });
  return drizzle({ client });
}

export type Db = ReturnType<typeof criar>;

async function iniciar(): Promise<Db> {
  const db = criar();
  await migrate(db, { migrationsFolder: PASTA_MIGRACOES });
  // Execuções que estavam rodando quando o servidor parou não vão terminar sozinhas.
  await db
    .update(execucoes)
    .set({ status: "interrompida", concluidoEm: new Date(), erro: "O servidor foi reiniciado durante a execução." })
    // A escrita em fila continua na API mesmo com o servidor parado: essa é retomada, não interrompida.
    .where(and(eq(execucoes.status, "rodando"), ne(execucoes.tipo, "escrita_lote")));
  await db
    .update(curadorias)
    .set({ status: "interrompida", concluidoEm: new Date(), erro: "O servidor foi reiniciado durante a curadoria." })
    .where(eq(curadorias.status, "rodando"));
  // Volta a acompanhar filas pendentes depois que o banco estiver pronto.
  setTimeout(() => {
    void import("@/lib/roteiro").then((m) => m.retomarFilasPendentes()).catch(() => undefined);
  }, 2000);
  return db;
}

// Uma única instância por processo (o PGlite não aceita dois processos na mesma pasta).
const global_ = globalThis as unknown as { __adboltzDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!global_.__adboltzDb) {
    global_.__adboltzDb = iniciar().catch((erro) => {
      // Não guarda a falha: a próxima chamada tenta abrir o banco de novo.
      global_.__adboltzDb = undefined;
      throw erro;
    });
  }
  return global_.__adboltzDb;
}
