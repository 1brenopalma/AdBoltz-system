import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { BLOCOS_METODO, historicoMetodo, METODO_GLOBAL_INICIAL_BLOCOS, type BlocosMetodo } from "@/lib/metodo";
import { salvarMetodoAcao } from "@/app/acoes-criativos";
import { EditorMetodoBlocos } from "@/components/editor-metodo-blocos";
import { dataHora } from "@/lib/formato";

export default function PaginaMetodo() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Método de escrita</h1>
        <p className="mt-1 text-sm text-zinc-600">
          O guia que o Claude segue em todos os clientes, em três blocos: o que vale para os dois, o que vale só na criação de
          conceitos e o que vale só na escrita do roteiro. Cada vez que você salva com mudança, vira uma versão nova com os
          três; cada lote registra qual versão usou. Regras de um cliente específico ficam na página dele e vão para os dois.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando...</p>}>
        <Conteudo />
      </Suspense>
    </div>
  );
}

async function Conteudo() {
  await connection();
  const versoes = await historicoMetodo(null);
  const atual = versoes[0];
  // Versão anterior aos blocos (D64): o texto inteiro aparece em "Vale para os dois".
  const blocosAtuais: BlocosMetodo = atual
    ? ((atual.blocos as BlocosMetodo | null) ?? { comum: atual.texto, conceito: "", escrita: "" })
    : METODO_GLOBAL_INICIAL_BLOCOS;
  const mudou = (i: number) => {
    const b = versoes[i].blocos as BlocosMetodo | null;
    const antes = versoes[i + 1]?.blocos as BlocosMetodo | null | undefined;
    if (!b) return null;
    if (!antes) return "os três blocos";
    const lista = (Object.keys(BLOCOS_METODO) as (keyof BlocosMetodo)[]).filter((k) => b[k].trim() !== antes[k].trim());
    return lista.map((k) => BLOCOS_METODO[k].nome).join(", ") || "nada";
  };
  return (
    <>
      <EditorMetodoBlocos
        blocos={blocosAtuais}
        nomes={BLOCOS_METODO}
        versao={atual?.versao ?? null}
        dica={
          !atual
            ? "Este é o rascunho inicial. Ele vira a versão 1 quando você salvar ou rodar o primeiro lote."
            : !atual.blocos
              ? "A versão atual é anterior aos três blocos: o texto inteiro está em “Vale para os dois”. Distribua e salve."
              : undefined
        }
        acao={salvarMetodoAcao.bind(null, null)}
      />
      <section className="space-y-1">
        <h2 className="font-semibold">Formatos de anúncio e roteiros de referência</h2>
        <p className="text-sm text-zinc-600">
          Ficam na tela{" "}
          <Link href="/formatos" className="text-sky-700 hover:underline">
            Formatos
          </Link>
          : as estruturas narrativas dos conceitos e cada formato com o “como executar”, o esqueleto do vídeo e os roteiros que você considera bons.
        </p>
      </section>
      {versoes.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Histórico do método</h2>
          <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white text-sm">
            {versoes.map((v, i) => (
              <li key={v.id}>
                <details className="px-4 py-2">
                  <summary className="cursor-pointer">
                    <span className="font-medium">Versão {v.versao}</span>
                    <span className="ml-2 text-zinc-500">{dataHora(v.criadoEm)}</span>
                    {v.nota && <span className="ml-2 text-zinc-700">· {v.nota}</span>}
                    {mudou(i) && <span className="ml-2 text-zinc-500">· mudou: {mudou(i)}</span>}
                  </summary>
                  <pre className="mt-2 max-h-96 overflow-y-auto whitespace-pre-wrap rounded bg-zinc-50 p-3 text-xs">{v.texto}</pre>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
