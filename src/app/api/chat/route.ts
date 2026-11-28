import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { atenderChat } from "@/lib/chat";
import { modeloValido, type EventoChat } from "@/lib/chat-modelos";

// Chat (D33): recebe a mensagem do Breno (texto, anexos, modelo, cliente em foco) ou a decisão sobre uma ação
// paga, e devolve a resposta do Claude em tempo real, um evento JSON por linha.
// Cada mensagem é uma chamada paga à API do Claude; o custo fica na conversa.
export async function POST(request: NextRequest) {
  const form = await request.formData();
  const campo = (n: string) => String(form.get(n) ?? "").trim();
  const decisao = campo("decisao");
  const pedido = {
    conversaId: campo("conversaId") || null,
    modelo: modeloValido(campo("modelo")),
    clienteId: campo("clienteId") || null,
    texto: campo("texto"),
    arquivos: form.getAll("arquivo").filter((a): a is File => a instanceof File && a.size > 0),
    decisao: decisao === "confirmar" || decisao === "cancelar" ? (decisao as "confirmar" | "cancelar") : null,
  };

  // Fechar a aba ou clicar em "Parar" corta a chamada ao Claude.
  const controle = new AbortController();
  request.signal.addEventListener("abort", () => controle.abort());

  const codificador = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const escritor = writable.getWriter();
  let fila: Promise<unknown> = Promise.resolve();
  const emitir = (e: EventoChat) => {
    fila = fila.then(() => escritor.write(codificador.encode(`${JSON.stringify(e)}\n`))).catch(() => undefined);
  };

  // Começa aqui, dentro do pedido, para as ações chamadas pelas ferramentas (after, revalidatePath) terem o contexto dele.
  void atenderChat(pedido, emitir, controle.signal)
    .catch(() => undefined)
    .then(async () => {
      revalidatePath("/chat", "layout");
      await fila;
      await escritor.close().catch(() => undefined);
    });

  return new Response(readable, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
