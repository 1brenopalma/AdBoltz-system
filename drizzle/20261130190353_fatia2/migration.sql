ALTER TABLE "conceitos" RENAME COLUMN "editada" TO "editado";--> statement-breakpoint
ALTER TABLE "conceitos" RENAME CONSTRAINT "conceitos_editada_not_null" TO "conceitos_editado_not_null";--> statement-breakpoint
-- D61: textos do esqueleto padrão e da parte CTA, só onde o texto ainda é exatamente o antigo (o que o Breno editou fica).
UPDATE "formatos_anuncio" SET "partes" = (
  SELECT jsonb_agg(
    CASE
      WHEN p->>'rotulo' = 'DESENVOLVIMENTO' AND p->>'instrucao' = 'Começa por uma cena ou situação concreta que a persona vive, com o detalhe que dói, nas palavras do público. Depois a saída, com um ou dois fatos do cliente ditos de forma direta. No máximo uma objeção, respondida em uma frase.' THEN jsonb_set(p, '{instrucao}', to_jsonb('Começa pelo concreto que o conceito pede (a situação que a persona vive, uma demonstração, um número ou a fala do público). O detalhe que dói entra quando o conceito parte de uma dor. Depois a saída, com um ou dois fatos do cliente ditos de forma direta. No máximo uma objeção, respondida em uma frase.'::text))
      WHEN p->>'rotulo' = 'CTA' AND p->>'instrucao' = 'Fecha no mesmo tom do resto, sem virar locutor. Diz para quem é, o que a pessoa encontra depois do clique e qual botão tocar. Sem repetir a fórmula ''veja os planos e escolha o seu''.' THEN jsonb_set(p, '{instrucao}', to_jsonb('Fecha no mesmo tom do resto, sem virar locutor. Usa a forma de CTA do conceito; se o conceito não trouxer, a que nasce do que acabou de ser dito. Diz o próximo passo concreto: o que a pessoa encontra depois do clique. Filtro de público e nome do botão só quando ajudam.'::text))
      ELSE p
    END ORDER BY o)
  FROM jsonb_array_elements("partes") WITH ORDINALITY AS t(p, o)
), "atualizado_em" = now()
WHERE "partes" IS NOT NULL AND EXISTS (
  SELECT 1 FROM jsonb_array_elements("partes") AS e(p)
  WHERE (p->>'rotulo' = 'DESENVOLVIMENTO' AND p->>'instrucao' = 'Começa por uma cena ou situação concreta que a persona vive, com o detalhe que dói, nas palavras do público. Depois a saída, com um ou dois fatos do cliente ditos de forma direta. No máximo uma objeção, respondida em uma frase.') OR (p->>'rotulo' = 'CTA' AND p->>'instrucao' = 'Fecha no mesmo tom do resto, sem virar locutor. Diz para quem é, o que a pessoa encontra depois do clique e qual botão tocar. Sem repetir a fórmula ''veja os planos e escolha o seu''.')
);
