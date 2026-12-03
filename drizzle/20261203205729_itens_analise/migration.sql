CREATE TABLE "itens_analise" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"analise_id" uuid,
	"tipo" text NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"titulo" text NOT NULL,
	"explicacao" text DEFAULT '' NOT NULL,
	"forca" text NOT NULL,
	"como_responder" text,
	"evidencia_ids" jsonb DEFAULT '[]' NOT NULL,
	"original" jsonb,
	"editado" boolean DEFAULT false NOT NULL,
	"arquivado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "itens_analise" ADD CONSTRAINT "itens_analise_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "itens_analise" ADD CONSTRAINT "itens_analise_analise_id_analises_id_fkey" FOREIGN KEY ("analise_id") REFERENCES "analises"("id") ON DELETE SET NULL;--> statement-breakpoint
-- D76: copia dores, desejos, objeções e reclamações contra o cliente da análise mais recente de cada cliente para a
-- tabela, na ordem da análise, com as evidências pelo id (os códigos E__ viram ids pela tabela de códigos dela, na
-- ordem em que vieram, sem repetir).
INSERT INTO "itens_analise" ("cliente_id", "analise_id", "tipo", "ordem", "titulo", "explicacao", "forca", "como_responder", "evidencia_ids", "original")
SELECT a."cliente_id", a."id", t.tipo, (t.base + x.ord)::integer, coalesce(x.i->>'titulo', ''), coalesce(x.i->>'explicacao', ''),
  coalesce(x.i->>'forca', 'media'), CASE WHEN t.tipo = 'reclamacao' THEN x.i->>'comoResponder' END,
  coalesce((
    SELECT jsonb_agg(y.id ORDER BY y.ord)
    FROM (
      SELECT DISTINCT ON (z.id) z.id, z.ord
      FROM (
        SELECT a."conteudo"->'codigos'->>upper(trim(c.codigo)) AS id, c.ord
        FROM jsonb_array_elements_text(coalesce(x.i->'evidencias', '[]'::jsonb)) WITH ORDINALITY AS c(codigo, ord)
      ) z
      WHERE z.id IS NOT NULL
      ORDER BY z.id, z.ord
    ) y
  ), '[]'::jsonb),
  x.i
FROM (SELECT DISTINCT ON ("cliente_id") * FROM "analises" ORDER BY "cliente_id", "criado_em" DESC) a
CROSS JOIN (VALUES ('dor', 'dores', 0), ('desejo', 'desejos', 1000), ('objecao', 'objecoes', 2000), ('reclamacao', 'reclamacoesContraCliente', 3000)) AS t(tipo, campo, base)
CROSS JOIN LATERAL jsonb_array_elements(coalesce(a."conteudo"->t.campo, '[]'::jsonb)) WITH ORDINALITY AS x(i, ord);
