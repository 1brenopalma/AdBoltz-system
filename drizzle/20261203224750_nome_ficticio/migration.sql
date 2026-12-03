ALTER TABLE "personas" ADD COLUMN "nome_ficticio" text;--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "nome_ficticio_editado" boolean DEFAULT false NOT NULL;