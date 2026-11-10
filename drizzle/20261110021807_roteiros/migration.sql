CREATE TABLE "roteiros" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"direcao_id" uuid NOT NULL,
	"execucao_id" uuid,
	"versao" integer NOT NULL,
	"modo" text NOT NULL,
	"conteudo" jsonb NOT NULL,
	"texto" text NOT NULL,
	"checagem" jsonb NOT NULL,
	"instrucao" text,
	"status" text DEFAULT 'a_revisar' NOT NULL,
	"motivo" text,
	"custo_usd" double precision DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"avaliado_em" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "roteiros" ADD CONSTRAINT "roteiros_direcao_id_direcoes_id_fkey" FOREIGN KEY ("direcao_id") REFERENCES "direcoes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "roteiros" ADD CONSTRAINT "roteiros_execucao_id_execucoes_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "execucoes"("id") ON DELETE SET NULL;