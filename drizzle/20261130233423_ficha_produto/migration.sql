CREATE TABLE "itens_ficha" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"produto_id" uuid,
	"tipo" text NOT NULL,
	"texto" text NOT NULL,
	"prova" text,
	"origem" text DEFAULT 'breno' NOT NULL,
	"evidencia_id" uuid,
	"url" text,
	"trecho" text,
	"verificado" boolean DEFAULT false NOT NULL,
	"lido_em" timestamp with time zone,
	"situacao" text DEFAULT 'a_confirmar' NOT NULL,
	"confirmado_em" timestamp with time zone,
	"visto_em" date,
	"valido_ate" date,
	"pergunta" text,
	"ordem" integer DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "produtos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"cliente_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"ordem" integer DEFAULT 0 NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conceitos" RENAME COLUMN "dor" TO "motivo";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME COLUMN "forca_dor" TO "forca_motivo";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME COLUMN "rotulo_dor" TO "rotulo_motivo";--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "motivo_origem" jsonb;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "produto_id" uuid;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "ligacao" text;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "ligacao_itens" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "tipo_motivo" text;--> statement-breakpoint
ALTER TABLE "conceitos" ADD CONSTRAINT "conceitos_produto_id_produtos_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "itens_ficha" ADD CONSTRAINT "itens_ficha_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "itens_ficha" ADD CONSTRAINT "itens_ficha_produto_id_produtos_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "itens_ficha" ADD CONSTRAINT "itens_ficha_evidencia_id_evidencias_id_fkey" FOREIGN KEY ("evidencia_id") REFERENCES "evidencias"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_cliente_id_clientes_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE;