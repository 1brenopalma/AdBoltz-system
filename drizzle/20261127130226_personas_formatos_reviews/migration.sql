CREATE TABLE "formatos_anuncio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"numero" integer,
	"nome" text NOT NULL,
	"midia" text DEFAULT 'video' NOT NULL,
	"como_executar" text DEFAULT '' NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "direcoes" ADD COLUMN "formato_anuncio_id" uuid;--> statement-breakpoint
ALTER TABLE "direcoes" ADD COLUMN "persona" text;--> statement-breakpoint
ALTER TABLE "materiais" ADD COLUMN "natureza" text DEFAULT 'interno' NOT NULL;--> statement-breakpoint
ALTER TABLE "direcoes" ADD CONSTRAINT "direcoes_formato_anuncio_id_formatos_anuncio_id_fkey" FOREIGN KEY ("formato_anuncio_id") REFERENCES "formatos_anuncio"("id") ON DELETE SET NULL;