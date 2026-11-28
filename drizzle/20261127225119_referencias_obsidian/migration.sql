ALTER TABLE "referencias" ADD COLUMN "origem" text DEFAULT 'tela' NOT NULL;--> statement-breakpoint
ALTER TABLE "referencias" ADD COLUMN "arquivo" text;--> statement-breakpoint
ALTER TABLE "referencias" ADD COLUMN "dados" jsonb;