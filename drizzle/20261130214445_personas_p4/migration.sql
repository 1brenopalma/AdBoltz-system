ALTER TABLE "personas" ADD COLUMN "motivacao" text;--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "tipo_motivacao" text;--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "gatilho" text;--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "sinal_compra" text;--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "compra_evidencia_ids" jsonb DEFAULT '[]' NOT NULL;