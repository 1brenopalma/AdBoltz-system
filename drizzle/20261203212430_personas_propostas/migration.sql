ALTER TABLE "itens_analise" ADD COLUMN "forca_anterior" text;--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "proposta" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "produto_id" uuid;--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "do_publico_cliente" boolean;--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "forca_anterior" text;--> statement-breakpoint
ALTER TABLE "personas" ADD CONSTRAINT "personas_produto_id_produtos_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE SET NULL;