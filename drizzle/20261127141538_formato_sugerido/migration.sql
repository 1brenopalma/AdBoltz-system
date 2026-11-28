ALTER TABLE "direcoes" ADD COLUMN "formato_sugerido_id" uuid;--> statement-breakpoint
ALTER TABLE "direcoes" ADD COLUMN "formatos_alternativos" jsonb;--> statement-breakpoint
ALTER TABLE "direcoes" ADD COLUMN "fora_do_aprendizado" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "direcoes" ADD CONSTRAINT "direcoes_formato_sugerido_id_formatos_anuncio_id_fkey" FOREIGN KEY ("formato_sugerido_id") REFERENCES "formatos_anuncio"("id") ON DELETE SET NULL;--> statement-breakpoint
-- Direções feitas antes da D30: o formato tinha sido escolhido pelo Claude, não pelo Breno.
-- Passa a valer como sugestão, e a escolha fica em aberto.
UPDATE "direcoes" SET "formato_sugerido_id" = "formato_anuncio_id", "formato_anuncio_id" = NULL WHERE "formato_anuncio_id" IS NOT NULL;
