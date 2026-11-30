import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";

// Trava do banco (D61): o PGlite aceita um processo só na pasta do banco, e nada nele impede um segundo processo
// de abrir a mesma pasta (o que pode corromper os dados). Quem abre o banco grava aqui o próprio PID; outro
// processo que tentar abrir enquanto esse PID estiver vivo recebe um erro claro em vez de abrir.
// - O próprio processo conta como livre: o recarregamento do Next roda o getDb de novo no mesmo processo.
// - PID morto (servidor derrubado com taskkill, queda) conta como livre: a trava é assumida.
// - Scripts que abrem data/banco por fora do servidor chamam tomarTrava antes, do mesmo jeito.

type Dono = { pid: number; desde: string; comando: string };

function processoVivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    // EPERM: o processo existe, só não temos permissão sobre ele.
    return (erro as NodeJS.ErrnoException).code === "EPERM";
  }
}

function lerDono(arquivo: string): Dono | null {
  try {
    return JSON.parse(readFileSync(arquivo, "utf-8")) as Dono;
  } catch {
    return null;
  }
}

function criarExclusivo(arquivo: string): boolean {
  try {
    const fd = openSync(arquivo, "wx");
    const dono: Dono = { pid: process.pid, desde: new Date().toISOString(), comando: process.argv.slice(1).join(" ").slice(0, 300) };
    writeSync(fd, JSON.stringify(dono));
    closeSync(fd);
    return true;
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw erro;
  }
}

const tomadas = new Set<string>();

export function tomarTrava(arquivo: string): void {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    if (criarExclusivo(arquivo)) break;
    const dono = lerDono(arquivo);
    if (dono?.pid === process.pid) break;
    if (dono && processoVivo(dono.pid)) {
      throw new Error(
        `O banco está aberto por outro processo (PID ${dono.pid}, desde ${dono.desde}): ${dono.comando}. ` +
          `Pare esse processo antes. Se ele não existe mais e o Windows reaproveitou o número, apague ${arquivo}.`,
      );
    }
    // Trava de um processo que já morreu (ou arquivo ilegível): apaga e tenta criar de novo.
    try {
      unlinkSync(arquivo);
    } catch {
      // Outro processo pode ter apagado antes; a próxima volta decide.
    }
  }
  if (lerDono(arquivo)?.pid !== process.pid) throw new Error(`Não foi possível travar o banco (${arquivo}).`);
  if (!tomadas.has(arquivo)) {
    tomadas.add(arquivo);
    // Solta a trava ao sair. Se o processo for derrubado à força, fica o PID morto, que a próxima abertura assume.
    process.once("exit", () => {
      if (lerDono(arquivo)?.pid === process.pid) {
        try {
          unlinkSync(arquivo);
        } catch {
          // Nada a fazer na saída.
        }
      }
    });
  }
}
