import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { historicoMetodo, METODO_GLOBAL_INICIAL } from "@/lib/metodo";
import { salvarMetodoAcao } from "@/app/acoes-criativos";
import { EditorMetodo } from "@/components/editor-metodo";
import { dataHora } from "@/lib/formato";

export default function PaginaMetodo() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Método de escrita</h1>
        <p className="mt-1 text-sm text-zinc-600">
          O guia que o Claude segue em todos os clientes ao criar conceitos e escrever roteiros. Cada vez que você salva
          com mudança, vira uma versão nova; cada lote registra qual versão usou. Regras de um cliente específico ficam
          na página dele.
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
  return (
    <>
      <EditorMetodo
        texto={atual?.texto ?? METODO_GLOBAL_INICIAL}
        versao={atual?.versao ?? null}
        linhas={32}
        dica={atual ? undefined : "Este é o rascunho inicial. Ele vira a versão 1 quando você salvar ou rodar o primeiro lote."}
        acao={salvarMetodoAcao.bind(null, null)}
      />
      <section className="space-y-1">
        <h2 className="font-semibold">Formatos de anúncio e roteiros de referência</h2>
        <p className="text-sm text-zinc-600">
          Ficam na tela{" "}
          <Link href="/formatos" className="text-sky-700 hover:underline">
            Formatos
          </Link>
          : cada formato com o “como executar”, o esqueleto do vídeo (as partes depois dos 3 ganchos, que antes eram as estruturas daqui) e os roteiros que você considera bons.
        </p>
      </section>
      {versoes.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Histórico do método</h2>
          <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white text-sm">
            {versoes.map((v) => (
              <li key={v.id}>
                <details className="px-4 py-2">
                  <summary className="cursor-pointer">
                    <span className="font-medium">Versão {v.versao}</span>
                    <span className="ml-2 text-zinc-500">{dataHora(v.criadoEm)}</span>
                    {v.nota && <span className="ml-2 text-zinc-700">· {v.nota}</span>}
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
