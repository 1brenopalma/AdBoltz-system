import "server-only";
import { execFile } from "node:child_process";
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

export function textoDoAviso(v: VersaoCodigo): string | null {
  if (v.alterados.length === 0) return null;
  const lista = v.alterados.slice(0, MAX_ALTERADOS).join(", ");
  const resto = v.alterados.length > MAX_ALTERADOS ? ` e mais ${v.alterados.length - MAX_ALTERADOS}` : "";
  const n = v.alterados.length;
  return `Rodou com ${n} arquivo${n === 1 ? "" : "s"} alterado${n === 1 ? "" : "s"} sem commit, além do commit ${v.commit ?? "desconhecido"}: ${lista}${resto}.`;
}
