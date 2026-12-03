import { execFileSync } from "node:child_process";
import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";

// Trava do banco (D61): o PGlite aceita um processo só na pasta do banco, e nada nele impede um segundo processo
// de abrir a mesma pasta (o que pode corromper os dados). Quem abre o banco grava aqui o próprio PID; outro
// processo que tentar abrir enquanto esse PID estiver vivo recebe um erro claro em vez de abrir.
// - O próprio processo conta como livre: o recarregamento do Next roda o getDb de novo no mesmo processo.
// - PID morto (servidor derrubado com taskkill, queda) conta como livre: a trava é assumida.
// - Scripts que abrem data/banco por fora do servidor chamam tomarTrava antes, do mesmo jeito.
// - PID reaproveitado (D61, ajuste de 2026-12-03): o Windows reusa números de processo, e um bash novo ficou com o PID
//   do servidor morto, o que travou o banco. A trava guarda também a hora de início do processo (`inicio`); o dono só
//   conta como vivo se o PID existe e a hora de início dele bate com a guardada (folga de 5 s). Sem `inicio` (trava
//   antiga) ou sem conseguir ler a hora, vale só o PID, como antes.

type Dono = { pid: number; desde: string; comando: string; inicio?: string };

// Hora de início de um processo, pelo sistema (PowerShell no Windows, ps nos outros). Nula se não der para ler.
function inicioDoProcesso(pid: number): Date | null {
  try {
    const saida =
      process.platform === "win32"
        ? execFileSync(
            "powershell.exe",
            ["-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${Math.trunc(pid)} -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o')`],
            { encoding: "utf-8", timeout: 10000, windowsHide: true },
          )
        : execFileSync("ps", ["-o", "lstart=", "-p", String(Math.trunc(pid))], { encoding: "utf-8", timeout: 5000 });
    const data = new Date(saida.trim());
    return Number.isNaN(data.getTime()) ? null : data;
  } catch {
    return null;
  }
}

// Hora de início deste processo, sem perguntar ao sistema.
const meuInicio = () => new Date(Date.now() - process.uptime() * 1000).toISOString();

function donoVivo(dono: Dono): boolean {
  if (!processoVivo(dono.pid)) return false;
  if (!dono.inicio) return true;
  const real = inicioDoProcesso(dono.pid);
  if (!real) return true;
  return Math.abs(real.getTime() - Date.parse(dono.inicio)) < 5000;
}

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
    const dono: Dono = { pid: process.pid, desde: new Date().toISOString(), comando: process.argv.slice(1).join(" ").slice(0, 300), inicio: meuInicio() };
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
    if (dono && donoVivo(dono)) {
      throw new Error(
        `O banco está aberto por outro processo (PID ${dono.pid}, desde ${dono.desde}): ${dono.comando}. ` +
          `Pare esse processo antes. Se ele não existe mais e o Windows reaproveitou o número, apague ${arquivo}.`,
      );
    }
    // Trava de um processo que já morreu, de PID reaproveitado por outro programa (a hora de início não bate) ou
    // arquivo ilegível: apaga e tenta criar de novo.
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
