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

// Vários módulos são avaliados na mesma rajada (D74): o commit lido fica valendo por 3 s, para não
// chamar o git uma vez por módulo.
let commitRecente: { valor: string | null; em: number } | null = null;

function commitAgora(): string | null {
  if (commitRecente && Date.now() - commitRecente.em < 3000) return commitRecente.valor;
  let valor: string | null = null;
  try {
    valor =
      execFileSync("git", ["rev-parse", "--short", "HEAD"], {
        cwd: process.cwd(),
        timeout: 5000,
        windowsHide: true,
        encoding: "utf8",
      }).trim() || null;
  } catch {
    // Sem git: fica só o conteúdo do arquivo.
  }
  commitRecente = { valor, em: Date.now() };
  return valor;
}

export function cargaDoModulo(arquivo: string): Carga {
  return { arquivo, commit: commitAgora(), hash: hashDoArquivo(arquivo), em: new Date().toISOString() };
}

// Cargas de quem chamou, para quem cria a execução mais adiante na mesma chamada (o chat põe a
// dele em volta de cada ferramenta). Fica no globalThis: um contexto só para todo o servidor.
const global_ = globalThis as unknown as {
  __adboltzCargas?: AsyncLocalStorage<Carga[]>;
  __adboltzRegistro?: Map<string, Carga>;
  __adboltzAvaliados?: string[];
};
export const cargasDaChamada = (global_.__adboltzCargas ??= new AsyncLocalStorage<Carga[]>());

// Registro das cargas (D74): os módulos que as execuções pagas usam chamam `registrarCarga` ao ser
// avaliados, e `novaExecucao` confere todos. Módulo recarregado troca a própria linha; módulo que o
// servidor deixou de recarregar fica com a carga antiga, que não bate mais com o disco.
const registro = (global_.__adboltzRegistro ??= new Map<string, Carga>());

export function registrarCarga(arquivo: string): Carga {
  const carga = cargaDoModulo(arquivo);
  registro.set(arquivo, carga);
  return carga;
}

// Módulo que também vai para o navegador (motivos.ts) não importa este arquivo: ao ser avaliado no
// servidor, põe o caminho em `globalThis.__adboltzAvaliados`, e a carga é lida aqui na próxima consulta.
export function cargasRegistradas(): Carga[] {
  for (const arquivo of (global_.__adboltzAvaliados ?? []).splice(0)) registrarCarga(arquivo);
  return [...registro.values()];
}

export function cargasVelhas(cargas: Carga[]): Carga[] {
  const vistos = new Set<string>();
  return cargas.filter((c) => {
    if (c.hash === null || vistos.has(c.arquivo) || hashDoArquivo(c.arquivo) === c.hash) return false;
    vistos.add(c.arquivo);
    return true;
  });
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
