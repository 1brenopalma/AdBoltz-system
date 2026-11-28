CREATE TABLE "referencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"titulo" text NOT NULL,
	"formato_anuncio_id" uuid,
	"texto" text NOT NULL,
	"porque" text DEFAULT '' NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "formatos_anuncio" ADD COLUMN "partes" jsonb;--> statement-breakpoint
ALTER TABLE "referencias" ADD CONSTRAINT "referencias_formato_anuncio_id_formatos_anuncio_id_fkey" FOREIGN KEY ("formato_anuncio_id") REFERENCES "formatos_anuncio"("id") ON DELETE SET NULL;