CREATE TABLE "avatares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"arquivo" text NOT NULL,
	"genero" text,
	"faixa_idade" text,
	"estilo" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "personas" ADD COLUMN "avatar_id" uuid;--> statement-breakpoint
ALTER TABLE "personas" ADD CONSTRAINT "personas_avatar_id_avatares_id_fkey" FOREIGN KEY ("avatar_id") REFERENCES "avatares"("id") ON DELETE SET NULL;