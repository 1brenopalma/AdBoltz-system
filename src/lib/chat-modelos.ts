// Modelos do Claude que o Breno pode escolher no chat (D33). Sem "server-only": a tela também lê esta lista.
// Preços em src/lib/precos.ts. O primeiro é o padrão de conversa nova.
export const MODELOS_CHAT = [
  { id: "claude-opus-5-5", nome: "Opus 5.5", nota: "padrão: forte e de custo médio" },
  { id: "claude-fable-5-2", nome: "Fable 5.2", nota: "o mais capaz e o mais caro" },
  { id: "claude-sonnet-5-5", nome: "Sonnet 5.5", nota: "metade do preço do Opus" },
  { id: "claude-haiku-5-5", nome: "Haiku 5.5", nota: "o mais rápido e barato" },
] as const;

export type ModeloChat = (typeof MODELOS_CHAT)[number]["id"];

export function modeloValido(id: string | null | undefined): ModeloChat {
  return MODELOS_CHAT.find((m) => m.id === id)?.id ?? MODELOS_CHAT[0].id;
}

// O que a tela mostra de cada mensagem (montado no servidor a partir dos blocos guardados).
export type ParteTela =
  | { tipo: "texto"; texto: string }
  | { tipo: "anexo"; nome: string }
  // `chegou` e `atraso` (ms) só existem na tela, na resposta em andamento: passos que chegam juntos entram um
  // depois do outro, em vez de aparecerem de uma vez.
  | { tipo: "ferramenta"; id: string; rotulo: string; estado: "ok" | "erro" | "pendente"; detalhe?: string; chegou?: number; atraso?: number };

export type MensagemTela = { id: number; papel: "user" | "assistant"; partes: ParteTela[]; modelo: string | null; custoUsd: number };

// Ação paga à espera do "sim" do Breno.
// `pago`: ação que gasta dinheiro (a estimativa é o custo). Sem `pago`: ação grátis que muda dados e só roda com o
// ok do Breno (confirmar item da ficha, substituir personas, limpar o aprendizado, trocar a sigla); a estimativa é o que muda.
export type Confirmacao = { id: string; rotulo: string; estimativa: string; pago: boolean };

// Eventos que a rota /api/chat manda para a tela, um JSON por linha.
export type EventoChat =
  | { t: "conversa"; id: string }
  | { t: "texto"; d: string }
  | { t: "ferramenta"; id: string; rotulo: string }
  | { t: "resultado"; id: string; ok: boolean; detalhe?: string }
  | { t: "confirmar"; itens: Confirmacao[] }
  | { t: "custo"; total: number }
  | { t: "aviso"; m: string }
  | { t: "erro"; m: string }
  | { t: "fim" };
