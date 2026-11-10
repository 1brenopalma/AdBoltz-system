import "server-only";

// Execuções rodando neste processo, para o botão "Parar" conseguir cortar a chamada em andamento.
// Fica no globalThis para sobreviver ao recarregamento de módulos em desenvolvimento.
const global_ = globalThis as unknown as { __adboltzAtivas?: Map<string, AbortController> };
const ativas = (global_.__adboltzAtivas ??= new Map());

export function registrarExecucao(id: string): AbortController {
  const controle = new AbortController();
  ativas.set(id, controle);
  return controle;
}

export function liberarExecucao(id: string) {
  ativas.delete(id);
}

// true se a execução estava rodando neste processo e foi sinalizada para parar.
export function pararExecucaoAtiva(id: string): boolean {
  const controle = ativas.get(id);
  if (!controle) return false;
  controle.abort();
  return true;
}
