ALTER TABLE "conceitos" ADD COLUMN "situacao" text;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "prova_a_mostrar" text;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "fala_que_abre" text;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "fala_que_abre_evidencia" text;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "fala_verificada" boolean;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "porta_voz" text;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "forma_cta" text;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "exploracao" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "rotulo_persona" text;--> statement-breakpoint
ALTER TABLE "conceitos" ADD COLUMN "rotulo_dor" text;