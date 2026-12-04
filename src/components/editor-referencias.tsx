"use client";

import { Lista } from "@/components/lista";
import { useState, useTransition } from "react";
import { definirReferenciaAtiva, definirReferenciaExemplar, excluirReferencia, salvarReferencia } from "@/app/acoes-criativos";
import { Selo } from "@/components/bloco";

export type ReferenciaTela = {
  id: string;
  titulo: string;
  formatoAnuncioId: string | null;
  texto: string;
  porque: string;
  ativa: boolean;
  // Exemplar (D78): roteiro modelo, o único que entra no pedido "corrido".
  exemplar?: boolean;
  // Preenchido quando o roteiro vem do Obsidian: caminho da nota. Nesse caso o cartão é só leitura.
  arquivo?: string | null;
  dados?: Record<string, string> | null;
};
type FormatoOpcao = { id: string; nome: string };

// Biblioteca de roteiros de referência: textos que você considera bons. O Claude imita o ritmo e o jeito de
// falar deles ao escrever, e nunca copia fato nem assunto (D31).
export function EditorReferencias({ itens, formatos, porRoteiro }: { itens: ReferenciaTela[]; formatos: FormatoOpcao[]; porRoteiro: number }) {
  const [nova, setNova] = useState(false);
  const ativas = itens.filter((r) => r.ativa);
  const gerais = ativas.filter((r) => !r.formatoAnuncioId).length;
  return (
    <div className="space-y-2 text-sm">
      <p className="text-zinc-500">
        {ativas.length === 0
          ? "Nenhuma referência ainda: os roteiros são escritos só pelas regras."
          : `${ativas.length} ativas (${gerais} gerais, ${ativas.length - gerais} ligadas a um formato). Cada roteiro recebe até ${porRoteiro}: primeiro as do mesmo formato, depois as gerais.`}
      </p>
      {itens.map((r) => (
        <CartaoReferencia key={r.id} inicial={r} formatos={formatos} />
      ))}
      {nova ? (
        <CartaoReferencia
          inicial={{ id: "", titulo: "", formatoAnuncioId: null, texto: "", porque: "", ativa: true }}
          formatos={formatos}
          aoTerminar={() => setNova(false)}
        />
      ) : (
        <button
          onClick={() => setNova(true)}
          className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50"
        >
          Nova referência
        </button>
      )}
    </div>
  );
}

export function CartaoReferencia({ inicial, formatos, aoTerminar }: { inicial: ReferenciaTela; formatos: FormatoOpcao[]; aoTerminar?: () => void }) {
  const ehNova = !inicial.id;
  const [aberto, setAberto] = useState(ehNova);
  const [titulo, setTitulo] = useState(inicial.titulo);
  const [formatoId, setFormatoId] = useState(inicial.formatoAnuncioId ?? "");
  const [texto, setTexto] = useState(inicial.texto);
  const [porque, setPorque] = useState(inicial.porque);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const nomeFormato = formatos.find((f) => f.id === inicial.formatoAnuncioId)?.nome;
  const rodar = (f: () => Promise<void>, ok: string, fechar = false) =>
    iniciar(async () => {
      try {
        setMsg(null);
        await f();
        setMsg(ok);
        if (fechar) aoTerminar?.();
      } catch (e) {
        setMsg(e instanceof Error ? e.message : String(e));
      }
    });

  return (
    <div className={`rounded-lg border bg-white ${inicial.ativa ? "border-zinc-200" : "border-dashed border-zinc-300 opacity-70"}`}>
      {!ehNova && (
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className="flex w-full flex-wrap items-center gap-2 px-4 py-2 text-left hover:bg-zinc-50"
        >
          <span className={`inline-block w-3 text-zinc-400 transition-transform ${aberto ? "rotate-90" : ""}`}>▸</span>
          <span className="font-medium">{inicial.titulo}</span>
          <Selo tom="cinza">{nomeFormato ?? "geral"}</Selo>
          {inicial.arquivo && <Selo tom="cinza">Obsidian</Selo>}
          {inicial.exemplar && (
            <Selo tom="verde" icone="forte" title="Roteiro modelo: entra no pedido corrido do redator">
              exemplar
            </Selo>
          )}
          {!inicial.ativa && <Selo tom="cinza">{inicial.arquivo ? "fora de uso" : "arquivada"}</Selo>}
          {!aberto && inicial.porque && <span className="ml-auto max-w-[50%] truncate text-xs text-zinc-500">{inicial.porque}</span>}
        </button>
      )}
      {aberto && inicial.arquivo && (
        <div className="space-y-2 border-t border-zinc-100 px-4 pt-3 pb-4">
          <p className="text-xs text-zinc-500">
            Nota do Obsidian: <span className="font-mono">{inicial.arquivo}</span>. Para mudar, edite a nota e sincronize. Para marcar como
            exemplar, ponha <span className="font-mono">exemplar: true</span> no topo da nota.
          </p>
          {inicial.porque && <p className="text-zinc-700">O que tem de bom: {inicial.porque}</p>}
          {inicial.dados && Object.keys(inicial.dados).length > 0 && (
            <p className="text-xs text-zinc-600">
              {Object.entries(inicial.dados)
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ")}
            </p>
          )}
          <pre className="max-h-80 overflow-y-auto rounded-md bg-zinc-50 p-3 font-mono text-xs whitespace-pre-wrap">{inicial.texto}</pre>
        </div>
      )}
      {aberto && !inicial.arquivo && (
        <div className={`space-y-3 px-4 pb-4 ${ehNova ? "pt-4" : "border-t border-zinc-100 pt-3"}`}>
          <div className="grid gap-3 sm:grid-cols-[1fr_16rem]">
            <label className="block space-y-1">
              <span className="text-zinc-600">Nome (para você achar depois)</span>
              <input
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: Storytelling da cliente que quase desistiu"
                className="w-full rounded-md border border-zinc-300 px-3 py-1.5"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-zinc-600">Formato</span>
              <Lista
                value={formatoId}
                onChange={setFormatoId}
                opcoes={[{ valor: "", nome: "Geral (serve a qualquer formato)" }, ...formatos.map((f) => ({ valor: f.id, nome: f.nome }))]}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-zinc-600">O que este roteiro tem de bom</span>
            <input
              value={porque}
              onChange={(e) => setPorque(e.target.value)}
              placeholder="Ex.: prende no conflito, frases curtas, o produto só entra no fim"
              className="w-full rounded-md border border-zinc-300 px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-zinc-600">Roteiro (o texto que foi ao ar)</span>
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={ehNova ? 10 : 12}
              className="w-full rounded-md border border-zinc-300 px-3 py-1.5 font-mono text-xs"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              disabled={pendente}
              onClick={() =>
                rodar(() => salvarReferencia(inicial.id || null, { titulo, formatoAnuncioId: formatoId || null, texto, porque }), "Salvo.", ehNova)
              }
              className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
            >
              {pendente ? "Salvando..." : ehNova ? "Guardar referência" : "Salvar"}
            </button>
            {ehNova ? (
              <button onClick={aoTerminar} className="text-zinc-600 hover:underline">
                Cancelar
              </button>
            ) : (
              <>
                <button
                  disabled={pendente}
                  onClick={() =>
                    rodar(
                      () => definirReferenciaAtiva(inicial.id, !inicial.ativa),
                      inicial.ativa ? "Arquivada: não entra mais nos roteiros." : "Reativada.",
                    )
                  }
                  className="text-zinc-600 hover:underline"
                >
                  {inicial.ativa ? "Arquivar" : "Reativar"}
                </button>
                <button
                  disabled={pendente}
                  onClick={() =>
                    rodar(
                      () => definirReferenciaExemplar(inicial.id, !inicial.exemplar),
                      inicial.exemplar ? "Desmarcada: não entra mais no pedido corrido." : "Marcada como exemplar.",
                    )
                  }
                  className="text-zinc-600 hover:underline"
                >
                  {inicial.exemplar ? "Desmarcar exemplar" : "Marcar como exemplar"}
                </button>
                <button
                  disabled={pendente}
                  onClick={() => {
                    if (window.confirm("Excluir esta referência? Não dá para desfazer.")) rodar(() => excluirReferencia(inicial.id), "Excluída.");
                  }}
                  className="text-red-700 hover:underline"
                >
                  Excluir
                </button>
              </>
            )}
            {msg && <span className="text-zinc-700">{msg}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
