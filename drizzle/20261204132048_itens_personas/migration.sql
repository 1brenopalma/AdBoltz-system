CREATE TABLE "itens_personas" (
	"item_id" uuid,
	"persona_id" uuid,
	"proposta" boolean DEFAULT false NOT NULL,
	"origem" text DEFAULT 'breno' NOT NULL,
	"porque" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "itens_personas_pkey" PRIMARY KEY("item_id","persona_id")
);
--> statement-breakpoint
ALTER TABLE "itens_analise" ADD COLUMN "hipotese" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "itens_analise" ADD COLUMN "proposta" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "itens_analise" ADD COLUMN "persona_proposta_id" uuid;--> statement-breakpoint
ALTER TABLE "itens_analise" ADD COLUMN "descartado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "itens_analise" ADD COLUMN "desligadas" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "itens_analise" ADD CONSTRAINT "itens_analise_persona_proposta_id_personas_id_fkey" FOREIGN KEY ("persona_proposta_id") REFERENCES "personas"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "itens_personas" ADD CONSTRAINT "itens_personas_item_id_itens_analise_id_fkey" FOREIGN KEY ("item_id") REFERENCES "itens_analise"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "itens_personas" ADD CONSTRAINT "itens_personas_persona_id_personas_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "personas"("id") ON DELETE CASCADE;--> statement-breakpoint
-- D79: liga, sem custo, cada item atual à persona atual do mesmo cliente com quem partilha pelo menos uma evidência.
INSERT INTO "itens_personas" ("item_id", "persona_id", "proposta", "origem")
SELECT i.id, p.id, false, 'evidencias'
FROM "itens_analise" i
JOIN "personas" p ON p.cliente_id = i.cliente_id
WHERE i.arquivado_em IS NULL AND p.arquivada_em IS NULL
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(i.evidencia_ids) a
    JOIN jsonb_array_elements_text(p.evidencia_ids) b ON a.value = b.value
  )
ON CONFLICT DO NOTHING;
