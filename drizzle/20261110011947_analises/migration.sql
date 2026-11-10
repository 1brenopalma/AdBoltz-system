CREATE TABLE "analises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"execucao_id" uuid,
	"conteudo" jsonb NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analises" ADD CONSTRAINT "analises_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "analises" ADD CONSTRAINT "analises_execucao_id_execucoes_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "execucoes"("id") ON DELETE SET NULL;