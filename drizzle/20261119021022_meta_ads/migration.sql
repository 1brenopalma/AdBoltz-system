CREATE TABLE "meta_campanhas" (
	"id" text PRIMARY KEY,
	"cliente_id" uuid NOT NULL,
	"conta_id" text NOT NULL,
	"nome" text NOT NULL,
	"objetivo" text,
	"status" text,
	"criada_na_meta" timestamp with time zone,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_metricas" (
	"id" serial PRIMARY KEY,
	"cliente_id" uuid NOT NULL,
	"conta_id" text NOT NULL,
	"campanha_id" text NOT NULL,
	"conjunto_id" text NOT NULL,
	"conjunto_nome" text,
	"anuncio_id" text NOT NULL,
	"anuncio_nome" text,
	"data" date NOT NULL,
	"gasto" double precision DEFAULT 0 NOT NULL,
	"impressoes" integer DEFAULT 0 NOT NULL,
	"alcance" integer,
	"cliques" integer DEFAULT 0 NOT NULL,
	"cliques_link" integer DEFAULT 0 NOT NULL,
	"acoes" jsonb,
	"valores" jsonb,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "meta_conta_id" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "meta_conta" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "meta_metricas_anuncio_data" ON "meta_metricas" ("anuncio_id","data");--> statement-breakpoint
CREATE INDEX "meta_metricas_cliente_data" ON "meta_metricas" ("cliente_id","data");--> statement-breakpoint
ALTER TABLE "meta_campanhas" ADD CONSTRAINT "meta_campanhas_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "meta_metricas" ADD CONSTRAINT "meta_metricas_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;