# Auditoria das regras do redator e da checagem (D74, item 9)

Levantamento de 2026-12-02, commit `ee7d08d`. Nada foi mudado: a coluna "Proposta" é para o Breno aprovar antes do item 10 (pedido enxuto do redator).

## De onde vêm as regras

| Sigla | Onde | Arquivo |
|---|---|---|
| SE | Texto de sistema do redator | `SISTEMA_ESCRITA` em `src/lib/roteiro.ts` |
| M1 | Método global v8, bloco "Vale para os dois" | tabela `metodos` |
| M2 | Método global v8, bloco "Escrita" | tabela `metodos` |
| PD | Pedido de cada roteiro (conceito, fatos do produto, tamanho, partes) | `pedidoDoRoteiro`, `fatosDoProduto`, `blocoTamanho` |
| FM | Formato: como executar, esqueleto (com a parte CTA) e ficha | tabela `formatos_anuncio` |
| RF | Bloco dos roteiros de referência | `blocoReferencias` em `src/lib/referencia.ts` |
| SC | Descrição dos campos da saída | `SaidaRoteiro` em `src/lib/roteiro.ts` |
| CC | Checagem por código | `checarPorCodigo` |
| CL | Checagem pelo Claude (pergunta 1 a 8) | `SISTEMA_CHECAGEM` |

As regras do cliente (`metodos` por cliente) e o compliance estão vazios nos 6 clientes de hoje.

## Categorias

- **a. Trava:** protege contra fato inventado, risco jurídico, marca de terceiro, ou garante uma decisão do Breno ou a forma do teste em campo.
- **b. Estilo:** gosto de escrita.
- **c. Repetida:** a mesma regra em dois lugares ou mais do pedido (o número diz quantos).
- **d. Sem origem:** nenhuma decisão registra o motivo.

Uma regra pode ter mais de uma categoria.

## Tabela

### Fatos e oferta

| # | Regra | Redator | Checagem | Origem | Cat. | Proposta |
|---|---|---|---|---|---|---|
| 1 | Fato da oferta só dos fatos do produto (sem produto, das evidências), com o código | SE, M1, PD, SC | CL2, CC "Números com fonte" | D58, D69 | a, c (4) | Uma vez, no bloco "pode e não pode afirmar"; a checagem fica |
| 2 | Não afirmar nem sugerir o que está em "não afirme" e "a confirmar" | SE, PD | CL2 | D69 | a, c (2) | No bloco "pode e não pode afirmar" |
| 3 | Número calculado só com números dos fatos, declarado em `contas` | SE, SC | CC "Contas certas" | D70 | a, c (2) | Só na descrição do campo `contas` |
| 4 | Quem fala e a cena são livres; pode encenar cliente | SE, M1 | CL2 não conta como falta | D58 | a, c (2) | Uma linha no bloco "pode afirmar" |
| 5 | Situação que o formato pressupõe é escrita como se tivesse acontecido | SE | — | D58 | b | Junta com a 4 |
| 6 | Fatos da ligação e no máximo mais um | SE | CL7 (aviso) | D74 | b | Fica como princípio |
| 7 | Ficha técnica não é corpo | SE | — | D31 | b, c com a 6 | Sai (a 6 cobre) |
| 8 | Não se proteger no texto ("o cliente afirma que", "confira na página"); fato com ressalva vai para as dúvidas | SE | — | D31 | b | Fica como princípio |
| 9 | Prova da oferta só quando o cliente tiver; sem ela, mecanismo ou cena | M2 | — | D59 | c com a 1 | Sai |
| 10 | Pergunta ou objeção que depende de fato a confirmar sai do roteiro | SE | nenhuma | D73 | a | Uma linha no bloco "não pode afirmar" |
| 11 | Fala de resultado ou satisfação só do produto do cliente | SE | CL5 | D73 | a | Uma linha no bloco "não pode afirmar"; a checagem fica |
| 12 | Marca de terceiro vira a categoria | SE, FM (Ranking) | CL6 | D73 | a | Uma linha no bloco "não pode afirmar"; a checagem fica |
| 13 | Reclamação contra o cliente não vira dor | M1 | — | D27 | a | Sai do redator: é da criação de conceitos, que já decidiu |
| 14 | Compliance do cliente vale acima de tudo | M1, contexto | CL1 | D24, D40 | a, c (2) | Fica só quando o cliente tem compliance |
| 15 | Fugir da saturação | M1 | — | D14 | b | Sai do redator: é da criação de conceitos |

### Conceito, formato e referências

| # | Regra | Redator | Checagem | Origem | Cat. | Proposta |
|---|---|---|---|---|---|---|
| 16 | Não mudar o conceito aprovado (persona, público, ângulo, promessa, formato) | SE | — | D30 | a | Uma linha no topo do pedido |
| 17 | O formato manda: quem fala, como fala e a direção de cena seguem o "como executar" | SE, M2, PD | — | D31, D63 | c (3) | Uma vez, junto do esqueleto |
| 18 | Partes na ordem e com os rótulos pedidos; opcional só se o conceito pedir | PD, M2, SC | CC "Estrutura completa" | D31, D63, D74 | a, c (3) | Fica no pedido (esqueleto); sai do método |
| 19 | O começo do gancho aprovado é a ideia; a abertura se ajusta ao formato | SE, PD | — | D30 | c (2) | Uma vez, no pedido |
| 20 | Gancho do Breno: o H1 é ele, palavra por palavra | PD | CC | D71 | a | Fica (só quando há) |
| 21 | Formato provisório: apoiar-se mais nas referências | PD | — | D74 | b | Fica |
| 22 | Caixinha: os 3 ganchos são a mesma pergunta | PD | CC dispensa os mecanismos | D73 | a | Fica (só nesse formato) |
| 23 | Ficha do formato (aberturas, desenvolvimento, ritmo, fechamento, o que evitar) | PD | — | D37, D73, D74 | b | Fica, como apoio das referências |
| 24 | Referências: imitar ritmo, tamanho das frases e jeito de falar; nunca copiar fato, número ou assunto | SE, RF | — | D31 | b, c (2) | Guia principal, dito uma vez no bloco das referências |
| 25 | "O que NÃO imitar" de cada referência | RF | — | D37, D74 | b | Fica só o marcado pelo Breno; o rascunho do Claude sai |

### Gancho

| # | Regra | Redator | Checagem | Origem | Cat. | Proposta |
|---|---|---|---|---|---|---|
| 26 | Gancho falado, com verbo, sem rótulo seguido de dois-pontos, vírgula ou travessão; sem dois-pontos nas 6 primeiras palavras | SE, M1, M2 | CC (dois-pontos), CL3 | D67 | a, c (3) | Uma vez, na descrição do campo `ganchos`; a checagem fica |
| 27 | Gancho: mire em 12 palavras, 20 é o teto | M2 | CC reprova acima de 20 | D59 | b | Na linha do tamanho, junto do limite do corpo |
| 28 | 3 ganchos para o mesmo corpo | M2, SC | CC | D12, D62 | a, c (2) | Só no esquema |
| 29 | Os 3 ganchos com mecanismos diferentes, da lista dos 8 | M1, M2, SC | CC | D61, D62 | a, c (3) | Só no esquema (a lista vai na descrição do campo) |
| 30 | Abrir como conversa de rede social, já dentro da conversa | M1 | CC "Sem apresentação no começo" | D14, D59 | b | Princípio 2 |
| 31 | Gancho visual na direção de cena, nada de parede branca | M2 | — | D14 | b | Na descrição do campo `direcaoDeCena` |
| 32 | O gancho não precisa nomear o produto | M1 | — | D70 | b | Sai: sem a regra antiga, a licença não precisa ser dita |
| 33 | O corpo continua bem depois de cada um dos 3 ganchos | **nenhum** | CL8 reprova | D74 | a | Entra como princípio: hoje a checagem reprova o que o redator não ouve |

### Corpo

| # | Regra | Redator | Checagem | Origem | Cat. | Proposta |
|---|---|---|---|---|---|---|
| 34 | Começar pelo concreto que o conceito pede (situação, demonstração, número, fala) | SE, M2 | — | D31, D59 | b, c (2) | Princípio 2 |
| 35 | Usar a voz do público: uma frase literal, quando servir | SE | — | D31 | b | Princípio 3 |
| 36 | Tensão: cada frase faz querer a seguinte; cortar explicação, ressalva e repetição | SE, M2 | — | D31, D59 | b, c (2) | Princípio 4 |
| 37 | Uma ideia só; clareza para quem está distraído; frase de duas leituras é reescrita | M1 | — | D14 | b | Princípio 5 |
| 38 | Específico: nada de "qualidade", "solução completa", "inovador" | M1 | — | D14 | b | Junta com o princípio 5 |
| 39 | Uma objeção por roteiro, salvo se o formato pedir mais | M2 | — | D14, D59 | b | Sai: o esqueleto já diz quantas |
| 40 | Variar o tamanho das frases | M2 | — | D59 | b | Princípio 6 |
| 41 | Parecer conteúdo do feed, não propaganda; quem aparece fala em primeira pessoa | M1 | — | D14, D58 | b | Princípio 1 |
| 42 | O anúncio só gera interesse e leva ao próximo passo; explicar a fundo é da página | M1 | — | D14 | b | Sai do redator: o tamanho já limita |
| 43 | Promessa em uma frase logo depois do gancho, "quando o formato pedir" | M2 | — | D14 | b | Sai: briga com os esqueletos em que o produto entra depois (Storytelling, Revelação) |

### Tamanho

| # | Regra | Redator | Checagem | Origem | Cat. | Proposta |
|---|---|---|---|---|---|---|
| 44 | 3 palavras por segundo, contando ganchos e CTA (30 s ≈ 95 palavras) | M2 | — | D59 | conflito com a 45 | Sai |
| 45 | Depois dos ganchos, no máximo 2,7 palavras por segundo da duração | PD | CC (aviso) | D73 | a | Fica |

### CTA

| # | Regra | Redator | Checagem | Origem | Cat. | Proposta |
|---|---|---|---|---|---|---|
| 46 | O CTA continua o que foi dito e diz o próximo passo concreto | SE, M2, FM (parte CTA) | — | D14, D31 | b, c (3) | Uma vez, na instrução da parte CTA |
| 47 | Usar a forma de CTA do conceito | SE, M2, PD, FM | — | D64 | c (4) | Uma vez, na linha "Forma do CTA" |
| 48 | O CTA fala com a persona, na voz de quem fala, sem virar locutor | SE, FM | — | D31 | b, c (2) | Junta com a 46 |

### "Cara de IA" e palavras

| # | Regra | Redator | Checagem | Origem | Cat. | Proposta |
|---|---|---|---|---|---|---|
| 49 | Sem travessão | M2 | CC reprova | D12, sem motivo | b, d | Sai do pedido; na checagem vira aviso |
| 50 | Sem tom de locutor, frase de efeito, trio forçado, "descubra", "revolucionário", "no mundo de hoje" | M2 | — | sem decisão | b, d | Sai (o princípio 1 cobre) |
| 51 | Contraste "não é X, é Y" no máximo um por roteiro | M2 | — | D59, D61 | b | Vira aviso da checagem (contagem por código) |
| 52 | Sem exclamação | M2 | — | sem decisão | b, d | Sai: as referências usam ("Vem ver como!") |
| 53 | Sem apresentação no começo ("meu nome é", "neste vídeo") | M1 (dentro da conversa) | CC reprova | D14, D59 | b | Na checagem vira aviso |
| 54 | Palavras internas (ficha, conceito, motivo, ligação, item) | SE | CC (ficha, conceito), CL4 | D69 | a, c (3) | Sai do pedido, e o pedido enxuto para de usar essas palavras (é dele que o redator as tira); a checagem fica |

### Entrega e mídias

| # | Regra | Redator | Checagem | Origem | Cat. | Proposta |
|---|---|---|---|---|---|---|
| 55 | Formato de entrega em Markdown (rótulos em negrito, linha ---, contagem de palavras) | M2 | — | D14 | d (obsoleta) | Sai: o código monta o texto a partir da saída em campos, e o redator nunca escreve nesse formato |
| 56 | Estático: título de até 8 palavras; carrossel de 3 a 6 cartões | M2 | CC (título) | D43 | a | Fica, só para estático e carrossel |
| 57 | O que faltou vai para as dúvidas | SE, M1, SC | — | D31 | c (3) | Só no esquema |

### Fora das regras, mas pesa no pedido

| # | O quê | Proposta |
|---|---|---|
| 58 | A análise inteira (JSON) e todas as evidências do cliente vão no texto de sistema de cada roteiro | Só o dossiê do conceito, como a checagem já recebe desde a D70 |
| 59 | A estrutura Lista tem a parte "A LIGAÇÃO" (termo nosso; no Mito x Verdade virou "O PRODUTO") | Renomear para "O PRODUTO" |

## Conflitos achados

1. **Tamanho (44 e 45).** O método diz 3 palavras por segundo contando ganchos e CTA; o pedido diz 2,7 por segundo só depois dos ganchos. Em 30 s, o método aceita cerca de 95 palavras no total e o pedido 81 só no corpo.
2. **Exclamação (52).** O método proíbe; as referências de Passo a passo e a ficha dele usam.
3. **Promessa logo depois do gancho (43).** Briga com os esqueletos em que o produto entra mais tarde (Storytelling na VIRADA, Revelação na revelação).
4. **Corpo depois do gancho (33).** A checagem reprova, e nada no pedido avisa o redator.
5. **Palavras internas (54).** O próprio pedido usa "conceito", "motivo", "ligação" e "item", e depois a checagem reprova quando elas aparecem.
6. **Formato de entrega (55).** O redator recebe instrução de um formato de texto que ele não escreve mais.

## Contagem

59 itens: 57 regras e 2 pontos de contexto. Por categoria (uma regra pode estar em mais de uma):
- a. trava: 20
- b. estilo: 30
- c. repetida: 21. Duas aparecem em quatro lugares (1 e 47); sete em três (17, 18, 26, 29, 46, 54, 57).
- d. sem origem: 4 (49, 50, 52, 55)
- Conflito direto: 1 (44 contra 45)

## Esboço dos 8 princípios (para o item 10, sem gravar)

1. Escreva como gente fala no feed, na primeira pessoa de quem aparece, nunca como propaganda nem como contrato (41, 8, 50).
2. Comece dentro da conversa, pelo concreto que a ideia pede (30, 34).
3. Use a voz do público quando servir (35).
4. Cada frase puxa a seguinte: corte explicação, ressalva e repetição (36).
5. Uma coisa só, clara para quem está distraído, com detalhe específico (37, 38).
6. Varie o tamanho das frases (40).
7. Dos fatos do produto, use os que a ideia escolheu e no máximo mais um (6).
8. O corpo continua bem depois de cada um dos 3 ganchos (33).

Ficam fora dos 8 porque são forma da saída ou trava, ditos uma vez no lugar certo: gancho falado (26) e mecanismos (29) na descrição do campo `ganchos`; partes, tamanho e CTA no bloco do formato; fatos, marca de terceiro e fala de outra ferramenta no bloco "pode e não pode afirmar".
