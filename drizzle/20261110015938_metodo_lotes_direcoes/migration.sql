CREATE TABLE "direcoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"lote_id" uuid NOT NULL,
	"ordem" integer NOT NULL,
	"formato" text NOT NULL,
	"duracao" text,
	"publico" text NOT NULL,
	"consciencia" text NOT NULL,
	"angulo" text NOT NULL,
	"tipo_gancho" text NOT NULL,
	"inicio_gancho" text NOT NULL,
	"promessa" text NOT NULL,
	"evidencias" jsonb NOT NULL,
	"porque" text NOT NULL,
	"status" text DEFAULT 'proposta' NOT NULL,
	"editada" boolean DEFAULT false NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"execucao_id" uuid,
	"analise_id" uuid,
	"metodo_global_id" uuid,
	"metodo_cliente_id" uuid,
	"pedido" jsonb NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "metodos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid,
	"versao" integer NOT NULL,
	"texto" text NOT NULL,
	"nota" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "direcoes" ADD CONSTRAINT "direcoes_lote_id_lotes_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lotes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_execucao_id_execucoes_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "execucoes"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_analise_id_analises_id_fkey" FOREIGN KEY ("analise_id") REFERENCES "analises"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_metodo_global_id_metodos_id_fkey" FOREIGN KEY ("metodo_global_id") REFERENCES "metodos"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_metodo_cliente_id_metodos_id_fkey" FOREIGN KEY ("metodo_cliente_id") REFERENCES "metodos"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "metodos" ADD CONSTRAINT "metodos_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;