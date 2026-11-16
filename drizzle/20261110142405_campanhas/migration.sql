CREATE TABLE "campanhas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"inicio" date,
	"fim" date,
	"oferta" text DEFAULT '' NOT NULL,
	"regras" text DEFAULT '' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lotes" ADD COLUMN "campanha_id" uuid;--> statement-breakpoint
ALTER TABLE "materiais" ADD COLUMN "campanha_id" uuid;--> statement-breakpoint
ALTER TABLE "campanhas" ADD CONSTRAINT "campanhas_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_campanha_id_campanhas_id_fkey" FOREIGN KEY ("campanha_id") REFERENCES "campanhas"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_campanha_id_campanhas_id_fkey" FOREIGN KEY ("campanha_id") REFERENCES "campanhas"("id") ON DELETE CASCADE;