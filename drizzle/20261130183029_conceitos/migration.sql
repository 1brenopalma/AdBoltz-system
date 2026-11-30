ALTER TABLE "direcoes" RENAME TO "conceitos";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME COLUMN "formato" TO "midia";--> statement-breakpoint
ALTER TABLE "roteiros" RENAME COLUMN "direcao_id" TO "conceito_id";--> statement-breakpoint
ALTER TABLE "conceitos" ALTER COLUMN "status" SET DEFAULT 'proposto';--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_pkey" TO "conceitos_pkey";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_lote_id_lotes_id_fkey" TO "conceitos_lote_id_lotes_id_fkey";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_estrutura_id_estruturas_id_fkey" TO "conceitos_estrutura_id_estruturas_id_fkey";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_formato_anuncio_id_formatos_anuncio_id_fkey" TO "conceitos_formato_anuncio_id_formatos_anuncio_id_fkey";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_formato_sugerido_id_formatos_anuncio_id_fkey" TO "conceitos_formato_sugerido_id_formatos_anuncio_id_fkey";--> statement-breakpoint
ALTER TABLE "roteiros" RENAME CONSTRAINT "roteiros_direcao_id_direcoes_id_fkey" TO "roteiros_conceito_id_conceitos_id_fkey";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_id_not_null" TO "conceitos_id_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_lote_id_not_null" TO "conceitos_lote_id_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_ordem_not_null" TO "conceitos_ordem_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_publico_not_null" TO "conceitos_publico_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_consciencia_not_null" TO "conceitos_consciencia_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_angulo_not_null" TO "conceitos_angulo_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_tipo_gancho_not_null" TO "conceitos_tipo_gancho_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_inicio_gancho_not_null" TO "conceitos_inicio_gancho_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_promessa_not_null" TO "conceitos_promessa_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_evidencias_not_null" TO "conceitos_evidencias_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_porque_not_null" TO "conceitos_porque_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_status_not_null" TO "conceitos_status_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_editada_not_null" TO "conceitos_editada_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_atualizado_em_not_null" TO "conceitos_atualizado_em_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_fora_do_aprendizado_not_null" TO "conceitos_fora_do_aprendizado_not_null";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "direcoes_formato_not_null" TO "conceitos_midia_not_null";--> statement-breakpoint
ALTER TABLE "roteiros" RENAME CONSTRAINT "roteiros_direcao_id_not_null" TO "roteiros_conceito_id_not_null";--> statement-breakpoint
-- D60: valores guardados com os nomes antigos
UPDATE "conceitos" SET "midia" = 'video' WHERE "midia" IN ('video_falado', 'video_narrado');--> statement-breakpoint
UPDATE "conceitos" SET "status" = CASE "status" WHEN 'proposta' THEN 'proposto' WHEN 'aprovada' THEN 'aprovado' WHEN 'descartada' THEN 'descartado' END WHERE "status" IN ('proposta', 'aprovada', 'descartada');--> statement-breakpoint
UPDATE "lotes" SET "pedido" = ("pedido" - 'formatos') || jsonb_build_object('midias', COALESCE((
  SELECT jsonb_agg(m ORDER BY o) FROM (
    SELECT CASE WHEN v IN ('video_falado', 'video_narrado') THEN 'video' ELSE v END AS m, min(o) AS o
    FROM jsonb_array_elements_text("pedido"->'formatos') WITH ORDINALITY AS t(v, o)
    GROUP BY 1
  ) AS u
), '[]'::jsonb)) WHERE "pedido" ? 'formatos';--> statement-breakpoint
UPDATE "execucoes" SET "tipo" = 'conceitos' WHERE "tipo" = 'direcao';--> statement-breakpoint
UPDATE "eventos_execucao" SET "tipo" = 'conceito' WHERE "tipo" = 'pauta';--> statement-breakpoint
UPDATE "execucoes" SET "parametros" = ("parametros" - 'direcaoIds') || jsonb_build_object('conceitoIds', "parametros"->'direcaoIds') WHERE "parametros" ? 'direcaoIds';--> statement-breakpoint
UPDATE "roteiros" SET "conteudo" = ("conteudo" - 'direcao') || jsonb_build_object('direcaoDeCena', "conteudo"->'direcao') WHERE "conteudo" ? 'direcao';
