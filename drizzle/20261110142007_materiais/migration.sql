CREATE TABLE "materiais" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"arquivo" text,
	"tipo" text NOT NULL,
	"texto" text NOT NULL,
	"execucao_id" uuid,
	"extraido_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_execucao_id_execucoes_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "execucoes"("id") ON DELETE SET NULL;