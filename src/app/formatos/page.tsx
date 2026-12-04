import { Suspense } from "react";
import { connection } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { curadorias } from "@/db/schema";
import { TelaFormatos } from "@/components/tela-formatos";
import { listarFormatosAnuncio, partesDoFormato } from "@/lib/formato-anuncio";
import { listarReferencias, REFERENCIA } from "@/lib/referencia";
import { lerConfiguracao, PASTA_SUGERIDA } from "@/lib/obsidian";
import { PainelObsidian } from "@/components/painel-obsidian";
import { EditorEstruturas } from "@/components/editor-estruturas";
import { listarEstruturas, type Parte } from "@/lib/estrutura";

// Formatos de anúncio da AdBoltz, cada um com os roteiros de referência dele (D31).
export default function PaginaFormatos() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Formatos</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Os formatos de anúncio da AdBoltz e, dentro de cada um, os roteiros que você considera bons. Ao escrever um
          roteiro num formato, o Claude segue o “como executar” e o esqueleto dele e imita o ritmo e o jeito de falar
          dos roteiros de referência daquele formato. Ele não copia frase, fato nem assunto: os roteiros podem ser de
          qualquer nicho.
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
  const formatos = await listarFormatosAnuncio();
  const refs = await listarReferencias();
  const config = await lerConfiguracao();
  const estruturas = await listarEstruturas();
  const db = await getDb();
  const historico = await db.select().from(curadorias).orderBy(desc(curadorias.iniciadoEm));
  const ultimaCuradoria = (formatoId: string) => {
    const c = historico.find((x) => x.formatoAnuncioId === formatoId);
    return c
      ? { id: c.id, status: c.status, custoUsd: c.custoUsd, resumo: c.resumo, erro: c.erro, concluidoEm: c.concluidoEm ? c.concluidoEm.toISOString() : null }
      : null;
  };
  return (
    <div className="space-y-4 text-sm">
      <EditorEstruturas
        itens={estruturas.map((e) => ({
          id: e.id,
          nome: e.nome,
          descricao: e.descricao,
          partes: e.partes as Parte[],
          formatosEquivalentes: e.formatosEquivalentes ?? [],
          ativa: e.ativa,
        }))}
        formatosProprios={formatos.filter((f) => f.ativa && !f.usaEstrutura && f.midia !== "estatico").map((f) => ({ id: f.id, nome: f.nome }))}
      />
      <PainelObsidian pasta={config.pastaRoteiros ?? null} sugerida={PASTA_SUGERIDA} ultima={config.ultimaSincronia ?? null} />
      <TelaFormatos
      porRoteiro={REFERENCIA.porRoteiro}
      formatos={formatos.map((f) => ({
        id: f.id,
        numero: f.numero,
        nome: f.nome,
        midia: f.midia,
        comoExecutar: f.comoExecutar,
        partes: partesDoFormato(f) ?? [],
        usaEstrutura: f.usaEstrutura,
        ganchos: f.ganchos,
        ficha: f.ficha,
        ativa: f.ativa,
        // Roteiros de vídeo do Obsidian (aproximação da curadoria: ela lê as notas e tira as marcadas como imagem).
        roteirosObsidian: refs.filter((r) => r.formatoAnuncioId === f.id && r.origem === "obsidian" && r.ativa).length,
        curadoria: ultimaCuradoria(f.id),
      }))}
      referencias={refs.map((r) => ({
        id: r.id,
        titulo: r.titulo,
        formatoAnuncioId: r.formatoAnuncioId,
        texto: r.texto,
        porque: r.porque,
        ativa: r.ativa,
        exemplar: r.exemplar,
        arquivo: r.origem === "obsidian" ? r.arquivo : null,
        dados: r.origem === "obsidian" ? (r.dados as Record<string, string> | null) : null,
      }))}
      />
    </div>
  );
}
