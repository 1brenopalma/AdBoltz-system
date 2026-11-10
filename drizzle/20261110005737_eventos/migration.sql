CREATE TABLE "eventos_execucao" (
	"id" serial PRIMARY KEY,
	"execucao_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"texto" text NOT NULL,
	"url" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "eventos_execucao" ADD CONSTRAINT "eventos_execucao_execucao_id_execucoes_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "execucoes"("id") ON DELETE CASCADE;