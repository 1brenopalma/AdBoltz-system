CREATE TABLE "personas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"analise_id" uuid,
	"ordem" integer DEFAULT 0 NOT NULL,
	"nome" text NOT NULL,
	"quem" text NOT NULL,
	"quer" text NOT NULL,
	"trava" text NOT NULL,
	"forca" text NOT NULL,
	"consciencia" text NOT NULL,
	"evidencia_ids" jsonb DEFAULT '[]' NOT NULL,
	"original" jsonb,
	"ativa" boolean DEFAULT true NOT NULL,
	"editada" boolean DEFAULT false NOT NULL,
	"arquivada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "persona_id" uuid;--> statement-breakpoint
ALTER TABLE "conceitos" ADD CONSTRAINT "conceitos_persona_id_personas_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "personas"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "personas" ADD CONSTRAINT "personas_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "personas" ADD CONSTRAINT "personas_analise_id_analises_id_fkey" FOREIGN KEY ("analise_id") REFERENCES "analises"("id") ON DELETE SET NULL;--> statement-breakpoint
-- D68 (P2): copia as personas da análise mais recente de cada cliente para a tabela, com as evidências pelo id
-- (os códigos E__ da análise viram ids pela tabela de códigos dela).
INSERT INTO "personas" ("cliente_id", "analise_id", "ordem", "nome", "quem", "quer", "trava", "forca", "consciencia", "evidencia_ids", "original")
SELECT a."cliente_id", a."id", x.ord::integer, x.p->>'nome', coalesce(x.p->>'quem', ''), coalesce(x.p->>'quer', ''), coalesce(x.p->>'trava', ''),
  coalesce(x.p->>'forca', 'media'), coalesce(x.p->>'consciencia', ''),
  coalesce((
    SELECT jsonb_agg(DISTINCT a."conteudo"->'codigos'->>upper(trim(c.codigo)))
    FROM jsonb_array_elements_text(coalesce(x.p->'evidencias', '[]'::jsonb)) AS c(codigo)
    WHERE a."conteudo"->'codigos' ? upper(trim(c.codigo))
  ), '[]'::jsonb),
  x.p
FROM (SELECT DISTINCT ON ("cliente_id") * FROM "analises" ORDER BY "cliente_id", "criado_em" DESC) a
CROSS JOIN LATERAL jsonb_array_elements(coalesce(a."conteudo"->'personas', '[]'::jsonb)) WITH ORDINALITY AS x(p, ord);
--> statement-breakpoint
-- D68 (P2): liga os conceitos às personas pelo nome (sem diferença de maiúsculas e espaços), dentro do mesmo cliente.
UPDATE "conceitos" c SET "persona_id" = p."id"
FROM "lotes" l, "personas" p
WHERE c."lote_id" = l."id" AND p."cliente_id" = l."cliente_id" AND c."persona" IS NOT NULL
  AND lower(trim(p."nome")) = lower(trim(c."persona"));
