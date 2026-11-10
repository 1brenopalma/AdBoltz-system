CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"nome" text NOT NULL,
	"site" text,
	"descricao" text,
	"concorrentes" text,
	"publico" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evidencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"execucao_id" uuid,
	"fonte" text NOT NULL,
	"url" text NOT NULL,
	"titulo" text,
	"trecho" text NOT NULL,
	"verificado" boolean DEFAULT false NOT NULL,
	"observacao" text,
	"coletado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "execucoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"status" text NOT NULL,
	"modelo" text,
	"parametros" jsonb,
	"custo_usd" double precision DEFAULT 0 NOT NULL,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_saida" integer DEFAULT 0 NOT NULL,
	"tokens_cache_escrita" integer DEFAULT 0 NOT NULL,
	"tokens_cache_leitura" integer DEFAULT 0 NOT NULL,
	"buscas" integer DEFAULT 0 NOT NULL,
	"leituras" integer DEFAULT 0 NOT NULL,
	"resumo" text,
	"erro" text,
	"iniciado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concluido_em" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "evidencias" ADD CONSTRAINT "evidencias_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "evidencias" ADD CONSTRAINT "evidencias_execucao_id_execucoes_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "execucoes"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "execucoes" ADD CONSTRAINT "execucoes_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;