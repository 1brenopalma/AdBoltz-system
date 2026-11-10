# Decisões da plataforma AdBoltz

Registro curto de cada decisão: data, o que foi decidido, o que foi descartado e por quê.
Regra: nunca apagar uma decisão. Se mudar, registrar a nova e marcar a antiga como superada.

## Contexto levantado (2026-11-09)

- Usuários: Breno e equipe de 1 a 3 pessoas, todos remotos.
- Volume: mais de 15 clientes, mais de 200 roteiros por mês.
- Hoje: escrita manual e chat de IA (copiar e colar). Ninguém usa terminal.
- Maior dor: qualidade. O texto de IA sai igual entre roteiros, genérico e com cara de IA.
- A v1 (pasta `adboltz-system`) não é reaproveitada: nem arquivos, nem regras, nem dados.
- Já existe conta na Claude Console com chave de API.

## D1. Onde ficam os dados dos clientes (2026-11-09)

**Decisão:** dentro da plataforma, num banco de dados, com botão de exportar (Word, PDF, texto).
**Descartado:** arquivos sincronizados entre a equipe (editáveis no Bloco de Notas).
**Motivo:** equipe remota e não técnica; arquivos sincronizados trazem risco de conflito entre duas pessoas e não há necessidade real de editar por fora. Exportar cobre o envio ao cliente e a cópia de segurança.

## D2. Como a plataforma chama o Claude (2026-11-09)

**Decisão:** API do Claude direto (SDK oficial `@anthropic-ai/sdk` ou equivalente), com fluxo próprio: cada etapa é uma chamada com instrução exata; busca e leitura de páginas pelas ferramentas de servidor da Anthropic (`web_search`, `web_fetch`); saída estruturada salva no banco; lotes de roteiros pelo Batch API quando não houver pressa.
**Descartado:**
- Claude Agent SDK: feito para trabalho com arquivos e código, processo pesado por execução, menos controle do texto que o modelo recebe. Além disso, a documentação exige chave de API para apps (login de assinatura não é permitido), então não havia ganho de custo.
- Managed Agents: em beta, sem desconto de batch, menos controle fino, mais dependência da Anthropic.
**Motivo:** a dor principal é qualidade, e qualidade depende do que o modelo recebe (método, fatos, exemplos, direção). Este caminho dá controle total disso e permite deixar o método editável pela tela.
**Custo estimado (a medir):** roteiro de US$ 0,15 a 0,30 (Opus 5.5); pesquisa de US$ 3 a 10 por cliente; de US$ 100 a 300 por mês de modelo no volume atual. Preços conferidos em platform.claude.com/docs/en/about-claude/pricing em 2026-11-09.

## D3. Onde a plataforma roda (2026-11-09)

**Decisão:** local no computador do Breno nas primeiras fatias. Next.js (TypeScript) e banco PGlite (Postgres embutido, dados numa pasta do projeto, sem instalar nada) via Drizzle ORM. Sem login enquanto só o Breno usa.
**Adiado:** hospedagem na internet. Decidir quando a equipe for entrar. Candidato mais forte: Railway (interface e tarefas longas, sem limite de tempo) e Supabase Pro (banco Postgres, login, backup diário), de US$ 30 a 45 por mês.
**Descartado por ora:**
- Vercel e Supabase: funções param em 300 s (Hobby) ou 800 s (Pro), exigindo fila extra; Hobby é só para uso não comercial.
- Servidor único com login e backup próprios: mais risco com dado de cliente.
**Motivo:** testar a qualidade antes de pagar e manter infraestrutura. Por ser Postgres desde o início, a mudança para Supabase troca a conexão sem refazer as tabelas.
**Cuidados:** dados só no computador do Breno (copiar a pasta do banco de vez em quando); chamadas ao Claude continuam pagas e pedem confirmação.

## D4. Primeira fatia (2026-11-09)

**Decisão:** pesquisa (mercado e público) primeiro.
**Descartado:** fatia do roteiro primeiro (recomendação inicial, para provar qualidade do texto antes); telas sem IA primeiro.
**Motivo:** escolha do Breno. A pesquisa é a base do roteiro; a fatia do roteiro vem em seguida e usa o resultado dela.

Contexto: a AdBoltz ainda não tem clientes ativos (15 clientes e 200 roteiros por mês são meta). Clientes de teste: UOL Host e Atlhetica Nutrition.

## D5. Formato da pesquisa (2026-11-09)

**Decisão:** coletar primeiro, analisar depois. A plataforma coleta o material bruto de cada fonte e guarda no banco com link (evidência). Depois o Claude analisa e entrega: dores e desejos ranqueados, concorrentes (promessa, oferta, anúncios mais antigos), saturação e frases literais do público com link. Frase só conta como literal se o código encontrar o texto na evidência guardada.
**Fontes e acesso:**
- Sites, páginas de concorrentes e notícias: busca e leitura do próprio Claude (`web_search`, US$ 10 por mil buscas; `web_fetch`, só tokens).
- Anúncios da Meta: Apify (a API oficial `ads_archive` só devolve anúncios comerciais que rodaram na UE; no Brasil, só políticos e sociais).
- Comentários: YouTube pela API oficial (grátis, 10 mil unidades por dia); Instagram e TikTok pela Apify.
- Reclame Aqui e reviews: Apify.
**Ordem de construção:** (1) cadastro, sites e notícias, tela; (2) anúncios da Meta; (3) comentários; (4) reclamações e reviews. Análise logo depois da etapa 1.
**Descartado:**
- Pesquisador livre (um agente decide onde procurar): custo e cobertura imprevisíveis, difícil provar a origem das frases.
- Importação manual: não escala.
**Custo estimado por cliente (a medir):** Claude de US$ 2 a 4; Apify de US$ 2 a 8 conforme o limite de itens.

## D6. Teto da coleta e acompanhamento em tempo real (2026-11-09)

**Decisão:** teto de custo da coleta de sites e notícias em US$ 1,50 (era US$ 3). A tela mostra a execução em tempo real: o que o Claude está fazendo agora, cada busca, cada página aberta, cada trecho salvo, contadores e custo contra o teto.
**Como:** a coleta usa streaming da API (`messages.stream`) e grava cada bloco concluído como evento (tabela `eventos_execucao`); a tela consulta `/api/execucoes/[id]` a cada 1,5 s.
**Primeira medição:** a coleta do UOL Host passou de US$ 1,91 em cerca de 10 minutos, com 30 trechos salvos, e foi interrompida ao baixar o teto.
**Superada em parte pela D7** (teto agora é US$ 1,00).

## D7. Limite de US$ 1 por coleta, etapas por categoria e botão de parar (2026-11-09)

**Decisão:**
- Nunca mais de US$ 1,00 por coleta. Trava antes de cada chamada ao Claude: se gasto + reserva (US$ 0,20 ou o maior custo de chamada já visto, o que for maior) passar do teto, a coleta não chama e encerra com o que tiver.
- A coleta roda em 5 etapas, uma por categoria: site do cliente, concorrentes, falas do público, notícias, mercado. Cada etapa tem no máximo 5 buscas e 4 páginas lidas, aplicadas pela própria API (`max_uses`); cada página lida é cortada em 6 mil tokens (`max_content_tokens`). Esforço do modelo `low`.
- Botão "Parar" corta a chamada em andamento (AbortController) e guarda o que já foi coletado.
**Troca aceita:** os trechos de cada etapa chegam juntos no fim da etapa (uma entrega por etapa), não um a um. Buscas e páginas continuam aparecendo na hora.
**Ponto em aberto:** se mesmo assim a coleta ficar cara ou rasa, avaliar Sonnet 5.5 (metade do preço) ou Haiku 5.5 para a coleta, que é extração e não escrita.
**Medição (2026-11-09, UOL Host, segunda coleta):** US$ 0,79 em 3 min, 17 buscas, 29 trechos (8 verificados). Parou na etapa 5 pela reserva do teto. De 14 leituras de página, só 4 deram certo: 6 por endereço inventado pelo Claude (`url_not_in_prior_context`, corrigido na instrução) e 4 por site que bloqueia leitura (`url_not_accessible`, caso para a Apify).

## D8. Análise da pesquisa (2026-11-09)

**Decisão:** uma chamada ao Claude (Opus 5.5, esforço médio) lê todas as evidências do cliente com códigos E1, E2... e devolve, em saída estruturada (`output_config.format`): resumo, promessa e oferta do cliente, dores, desejos e objeções (com força e códigos), concorrentes, saturação, frases do público e lacunas. O código confere se cada frase do público existe palavra por palavra no trecho citado. Resultado guardado na tabela `analises` (a mais recente vale; as antigas ficam).
**Custo:** uma chamada só, com saída limitada a 16 mil tokens, então o máximo é conhecido antes de rodar (cerca de US$ 0,36 com 69 evidências).
**Primeira medição:** UOL Host, 69 evidências, US$ 0,21 em 1 min; 11 de 11 frases conferidas no trecho.
**Ajuste (aprovado pelo Breno):** a primeira análise tratou reclamações contra o próprio UOL Host (Reclame Aqui) como dores do público. Agora a análise separa: dores, desejos e objeções descrevem o mercado (o que o anúncio usa); reclamações contra o cliente vão para um alerta próprio, com "como responder" usando só fatos do cliente; frases do público marcam se são contra o cliente.

## D9. Anúncios da Meta via Apify (2026-11-09)

**Decisão:** ator `memo23/facebook-ads-library-scraper-ppe` (escolha do Breno, por oferecer transcrição dos vídeos). Uma execução por anunciante (plano grátis da Apify: no máximo 30 anúncios e um alvo por execução), anúncios ativos no Brasil, busca pelo nome. Antes de rodar, o Breno confere e edita a lista de anunciantes (sugestão: o próprio cliente, os concorrentes cadastrados e os da última análise). Cada anúncio vira evidência `anuncio_meta` com texto, link da biblioteca e metadados (dias no ar, formato, botão, vídeo). A tela ordena do mais antigo no ar para o mais novo. A análise usa esses anúncios para concorrentes e saturação.
**Custo:** US$ 0,005 por início e US$ 0,0005 por anúncio (plano grátis), cerca de US$ 0,02 por anunciante; teto de US$ 1 por coleta e US$ 0,10 por anunciante (`maxTotalChargeUsd` da Apify).
**Transcrição de vídeo:** cobrada pelo transcritor a US$ 0,05 por minuto iniciado de áudio por vídeo (até 3 min). Fica numa etapa separada, só para os vídeos há mais tempo no ar, até 6 por vez. A estimativa inicial que passei ao Breno (US$ 0,001) estava errada e foi corrigida.
**Descartado:** `curious_coder` (mais usado, sem transcrição) e o ator oficial da Apify (cerca de 8 vezes mais caro, sem transcrição).
**Chave:** `APIFY_TOKEN` no `.env.local`, enviada no cabeçalho `Authorization: Bearer`. API conferida no OpenAPI oficial (`/v2/actors/{id}/runs`, `/v2/actor-runs/{id}`, `/abort`, `/v2/datasets/{id}/items`).

## Contexto para os roteiros (2026-11-09)

- Formatos: vídeo falado, vídeo narrado, estático e carrossel.
- Durações de vídeo mais usadas: de 20 a 30 s e de 45 a 60 s.
- O Breno aprova a direção de cada criativo (público, ângulo, primeiras palavras do gancho, promessa) antes de o texto ser escrito.
- Regra global do Breno: o produto ou a categoria aparece no primeiro segundo do gancho.

## D10. Método de escrita editável na tela (2026-11-09)

**Decisão:** o guia que o Claude segue mora no banco (tabela `metodos`), com versões: um método global da agência (tela "Método") e regras por cliente (na página do cliente). Cada salvamento com mudança vira versão nova; cada lote registra as versões usadas. Primeira versão: rascunho com a regra do Breno (produto ou categoria no primeiro segundo do gancho), o formato de entrega escolhido, fato só do cliente, política de atributos pessoais da Meta e princípios de copy (clareza, especificidade, língua do público, uma ideia por bloco, variedade de mensagem). O Breno corrige.
**Descartado:** método em arquivo no projeto (só mudaria pedindo ao Claude Code).

## D11. Roteiros: direção primeiro, escrita em lote ou imediata (2026-11-09)

**Decisão:** lote de 6 a 10 criativos. Primeiro uma chamada propõe as direções (formato, duração, público e consciência, ângulo, tipo de gancho, primeiras palavras do gancho, promessa, evidências, porquê), com regra de variedade (nenhuma combinação repetida de consciência, ângulo e tipo de gancho). O Breno aprova, edita ou descarta cada uma. Depois vem a escrita, com o modo escolhido a cada lote: em lote (Batch API, 50% mais barato, normalmente minutos, até 24 h) ou imediato.
**Fatia construída agora:** método e direção. Escrita, checagem de regras e aprovação dos roteiros vêm na próxima fatia.

## D12. Escrita, checagem e aprovação dos roteiros (2026-11-09)

**Decisão:**
- Um roteiro por direção aprovada. O Claude devolve as partes em saída estruturada (3 ganchos, corpo, CTA, direção de cena, legenda, mecânica dos ganchos, fatos usados com código da evidência, dúvidas) e o código monta o texto no formato de entrega do método. Assim o formato nunca sai errado.
- Contexto fixo do lote (método, regras do cliente, análise e evidências) vai no system com cache; só a direção muda por roteiro.
- Modos: fila da API (Batch, metade do preço da escrita, retomada automática se o servidor reiniciar) ou imediato (trava de custo antes de cada roteiro, teto de US$ 1). Na fila, o lote inteiro precisa caber no teto.
- Checagem de regras, sem nota de gosto: por código (sem travessão, 3 ganchos, limite de palavras do gancho, todo número do texto encontrado nas evidências) e por uma chamada curta ao Claude (produto ou categoria no início do gancho, nada sobre a situação pessoal de quem assiste, promessas sustentadas pelas evidências). Falha não bloqueia: aparece para o Breno decidir.
- O Breno aprova, reprova (motivo obrigatório) ou pede nova versão com instrução. Versões antigas ficam guardadas. Os motivos são a base do aprendizado (próxima etapa: transformar motivos recorrentes em regra sugerida para o método).
**Primeiro lote do UOL Host:** 8 direções propostas por US$ 0,16; o Breno aprovou 4 (#2, #3, #4, #8) e descartou 4.

## D13. Tela do cliente com menu lateral (2026-11-09)

**Decisão:** a página única do cliente virou um menu lateral com uma tela por etapa (Cliente, Pesquisa, Análise, Criativos, Roteiros, Execuções). Cada item do menu mostra o estado da etapa (evidências, data da análise, direções aprovadas, roteiros a revisar, custo total) e uma bolinha quando algo roda ali. Em cada tela, o botão da etapa e o resultado ficam juntos. Enquanto algo roda, uma faixa ao vivo aparece no topo de qualquer tela, com Parar e link para o passo a passo. Tudo que é recolhível começa fechado.
**Descartado:** abas no topo (opção A) e página única com etapas recolhíveis (opção B, continuava longa).
**Motivo:** a página única misturava botões em cima e resultados embaixo, longe da etapa que os gerou. O Breno escolheu o menu lateral.
