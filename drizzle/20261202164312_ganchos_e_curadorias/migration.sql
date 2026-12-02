CREATE TABLE "curadorias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"formato_anuncio_id" uuid,
	"tipo" text NOT NULL,
	"status" text NOT NULL,
	"modelo" text,
	"teto_usd" double precision DEFAULT 0 NOT NULL,
	"custo_usd" double precision DEFAULT 0 NOT NULL,
	"parametros" jsonb,
	"resumo" text,
	"erro" text,
	"copia" text,
	"iniciado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concluido_em" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "formatos_anuncio" ADD COLUMN "ganchos" text DEFAULT 'mecanismos' NOT NULL;--> statement-breakpoint
ALTER TABLE "curadorias" ADD CONSTRAINT "curadorias_formato_anuncio_id_formatos_anuncio_id_fkey" FOREIGN KEY ("formato_anuncio_id") REFERENCES "formatos_anuncio"("id") ON DELETE SET NULL;