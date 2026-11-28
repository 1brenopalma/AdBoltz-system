CREATE TABLE "conversas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"titulo" text DEFAULT 'Nova conversa' NOT NULL,
	"cliente_id" uuid,
	"modelo" text NOT NULL,
	"custo_usd" double precision DEFAULT 0 NOT NULL,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_saida" integer DEFAULT 0 NOT NULL,
	"tokens_cache_escrita" integer DEFAULT 0 NOT NULL,
	"tokens_cache_leitura" integer DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mensagens_chat" (
	"id" serial PRIMARY KEY,
	"conversa_id" uuid NOT NULL,
	"papel" text NOT NULL,
	"conteudo" jsonb NOT NULL,
	"modelo" text,
	"custo_usd" double precision DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "mensagens_chat_conversa" ON "mensagens_chat" ("conversa_id","id");--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "mensagens_chat" ADD CONSTRAINT "mensagens_chat_conversa_id_conversas_id_fkey" FOREIGN KEY ("conversa_id") REFERENCES "conversas"("id") ON DELETE CASCADE;