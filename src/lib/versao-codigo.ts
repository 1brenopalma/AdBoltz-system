import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const rodar = promisify(execFile);

// Commit atual do projeto e arquivos alterados sem commit, lidos do git no momento em que a
// execução começa. Diz o que está no disco, não o que o servidor carregou na memória: um
// servidor que parou de recarregar roda código mais velho do que o commit gravado.
export type VersaoCodigo = { commit: string | null; alterados: string[] };

const MAX_ALTERADOS = 20;

async function git(args: string[]): Promise<string> {
  const { stdout } = await rodar("git", args, { cwd: process.cwd(), timeout: 5000, windowsHide: true });
  return stdout;
}

export async function versaoDoCodigo(): Promise<VersaoCodigo> {
  try {
    const [commit, status] = await Promise.all([
      git(["rev-parse", "--short", "HEAD"]),
      git(["status", "--porcelain", "--untracked-files=all"]),
    ]);
    const alterados = status
      .split("\n")
      .map((l) => l.slice(3).trim())
      .filter(Boolean);
    return { commit: commit.trim() || null, alterados };
  } catch {
    // Sem git ou fora de um repositório: a execução roda do mesmo jeito, sem a versão.
    return { commit: null, alterados: [] };
  }
}

// O que vai em `execucoes.parametros`: o commit e até 20 arquivos alterados, com o total.
export function paraParametros(v: VersaoCodigo) {
  return {
    commit: v.commit,
    alteradosSemCommit: v.alterados.slice(0, MAX_ALTERADOS),
    totalAlteradosSemCommit: v.alterados.length,
  };
}

// Carga de um módulo (D72): o commit e o conteúdo do arquivo no disco no momento em que o servidor
// avaliou o módulo. Um módulo guarda a sua com `const CARGA = cargaDoModulo("src/lib/x.ts")`.
// Servidor velho = o arquivo no disco mudou depois da carga. O commit sozinho não basta: depois de
// um commit sem mudança de arquivo o módulo não é recarregado e o commit da carga fica para trás.
export type Carga = { arquivo: string; commit: string | null; hash: string | null; em: string };

function hashDoArquivo(arquivo: string): string | null {
  try {
    return createHash("sha1").update(readFileSync(path.join(process.cwd(), arquivo))).digest("hex");
  } catch {
    return null;
  }
}

export function cargaDoModulo(arquivo: string): Carga {
  let commit: string | null = null;
  try {
    commit =
      execFileSync("git", ["rev-parse", "--short", "HEAD"], {
        cwd: process.cwd(),
        timeout: 5000,
        windowsHide: true,
        encoding: "utf8",
      }).trim() || null;
  } catch {
    // Sem git: fica só o conteúdo do arquivo.
  }
  return { arquivo, commit, hash: hashDoArquivo(arquivo), em: new Date().toISOString() };
}

// Cargas de quem chamou, para quem cria a execução mais adiante na mesma chamada (o chat põe a
// dele em volta de cada ferramenta). Fica no globalThis: um contexto só para todo o servidor.
const global_ = globalThis as unknown as { __adboltzCargas?: AsyncLocalStorage<Carga[]> };
export const cargasDaChamada = (global_.__adboltzCargas ??= new AsyncLocalStorage<Carga[]>());

export function cargasVelhas(cargas: Carga[]): Carga[] {
  return cargas.filter((c) => c.hash !== null && hashDoArquivo(c.arquivo) !== c.hash);
}

export function textoServidorVelho(velhas: Carga[], commitDoDisco: string | null): string {
  const quais = velhas
    .map((c) => `${c.arquivo} (carregado no commit ${c.commit ?? "desconhecido"} em ${new Date(c.em).toLocaleString("pt-BR")})`)
    .join(", ");
  return `Servidor com código velho, reinicie. O disco mudou depois da carga de ${quais}; o disco está no commit ${commitDoDisco ?? "desconhecido"}.`;
}

export function textoDoAviso(v: VersaoCodigo): string | null {
  if (v.alterados.length === 0) return null;
  const lista = v.alterados.slice(0, MAX_ALTERADOS).join(", ");
  const resto = v.alterados.length > MAX_ALTERADOS ? ` e mais ${v.alterados.length - MAX_ALTERADOS}` : "";
  const n = v.alterados.length;
  return `Rodou com ${n} arquivo${n === 1 ? "" : "s"} alterado${n === 1 ? "" : "s"} sem commit, além do commit ${v.commit ?? "desconhecido"}: ${lista}${resto}.`;
}
