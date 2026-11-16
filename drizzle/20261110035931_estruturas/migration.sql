CREATE TABLE "estruturas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"nome" text NOT NULL,
	"descricao" text DEFAULT '' NOT NULL,
	"partes" jsonb NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "direcoes" ADD COLUMN "estrutura_id" uuid;--> statement-breakpoint
ALTER TABLE "direcoes" ADD CONSTRAINT "direcoes_estrutura_id_estruturas_id_fkey" FOREIGN KEY ("estrutura_id") REFERENCES "estruturas"("id") ON DELETE SET NULL;