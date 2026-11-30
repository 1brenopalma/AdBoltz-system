ALTER TABLE "clientes" ADD COLUMN "sigla" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "siglas_anteriores" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "ultimo_lote" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lotes" ADD COLUMN "numero" integer;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_sigla_key" UNIQUE("sigla");--> statement-breakpoint
CREATE UNIQUE INDEX "lotes_cliente_numero" ON "lotes" ("cliente_id","numero");--> statement-breakpoint
-- D62: siglas aprovadas pelo Breno
UPDATE "clientes" SET "sigla" = CASE "nome" WHEN 'UOL Host' THEN 'UOL' WHEN 'Atlhetica Nutrition' THEN 'ATL' WHEN 'Growper · Revisional' THEN 'GRV' WHEN 'Growper · Empresarial' THEN 'GEM' WHEN 'Growper · Captação Revisional' THEN 'GCR' WHEN 'Growper · Captação Empresarial' THEN 'GCE' END WHERE "nome" IN ('UOL Host', 'Atlhetica Nutrition', 'Growper · Revisional', 'Growper · Empresarial', 'Growper · Captação Revisional', 'Growper · Captação Empresarial');--> statement-breakpoint
-- D62: número do lote por cliente, pela ordem de criação
UPDATE "lotes" AS l SET "numero" = n.numero FROM (SELECT "id", row_number() OVER (PARTITION BY "cliente_id" ORDER BY "criado_em", "id") AS numero FROM "lotes") AS n WHERE l."id" = n."id";--> statement-breakpoint
UPDATE "clientes" AS c SET "ultimo_lote" = COALESCE((SELECT max("numero") FROM "lotes" WHERE "cliente_id" = c."id"), 0);
