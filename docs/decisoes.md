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
- Regra global do Breno: o produto ou a categoria aparece no primeiro segundo do gancho. **Superada pela D70 (2026-12-01): a regra saiu.**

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

## D14. Método v2 e biblioteca de estruturas de vídeo (2026-11-10)

**Contexto:** o Breno trouxe o "Manual do Anúncio de Alta Conversão" (Underblock e Hubla) para melhorar a qualidade dos roteiros.
**Decisão:**
- Método global v2 com os princípios do manual escritos com as nossas palavras (o material proíbe reprodução): abertura de conversa de rede social com o produto ou a categoria colado no começo (junta o manual com a regra do Breno), promessa tangível e crível logo depois do gancho, CTA antecipado, anúncio curto (só gera interesse e leva ao próximo passo; objeções ficam para a página), CTA que diz o que tem depois do clique, gancho visual na direção de cena, sem apresentação no começo.
- Biblioteca de estruturas de vídeo (tabela `estruturas`, editada na tela Método): cada estrutura lista as partes depois dos 3 ganchos, com rótulo e instrução. Iniciais: "Clássica: desenvolvimento e CTA" (padrão, a dos primeiros roteiros) e "Promessa e CTA antecipado" (5 partes do manual).
- Escolha no lote e por criativo: o Breno marca as estruturas que valem ao pedir o lote, o Claude distribui entre os vídeos e o Breno troca a de cada direção na revisão.
- Checagem por código ganhou "Estrutura completa" (partes na ordem e sem parte vazia) e "Sem apresentação no começo".
- A escrita (e a reescrita) passa a usar o método atual, não o gravado no lote; a execução registra as versões usadas.
**Descartado:** estrutura fixa de 5 partes para todos (o Breno quer escolher); ganchos do manual sem o produto no começo (fere a regra do primeiro segundo); afirmações sem evidência como as do exemplo do manual (número e prova seguem só das evidências).
**Fica para depois:** métricas do manual (CTR, CPC, CPL), quando a plataforma receber resultados das campanhas.

## D15. Estudo e Copy, com menu lateral global (2026-11-10)

**Decisão:** o cliente passa a ter duas telas: **Estudo** (dados do cliente, coletas, evidências e análise; a base fixa, rodada uma vez e atualizada quando precisar) e **Copy** (regras do cliente, direção dos criativos e roteiros). Execuções segue em tela própria. O cabeçalho horizontal virou um menu lateral global com ícones, recolhível, com seletor de cliente no topo (opção A): troca de cliente sem voltar à lista e mantém a tela em que está.
**Descartado:** menu global só com Clientes e Método e abas dentro do cliente (opção B: para trocar de cliente era preciso voltar à lista). Substitui o menu lateral por etapa da D13.
**Motivo:** separar o que é base do cliente (muda pouco) do que é produção contínua (muda todo dia).

## D16. Materiais do cliente (2026-11-10)

**Contexto:** o Estudo só conhecia o que achava na internet. A call de onboarding e os materiais do cliente trazem o que não está publicado: quem compra de verdade, objeções que o comercial ouve, o que já foi testado, o que a marca não aceita.
**Decisão:**
- Seção "Materiais do cliente" no Estudo (tabela `materiais`). Aceita PDF, DOCX, TXT ou MD até 10 MB, ou texto colado. O texto é lido no computador (bibliotecas `unpdf` e `mammoth`), sem custo. O arquivo original fica em `data/materiais`.
- O botão "Extrair evidências" é uma execução paga. O Claude tira até 60 trechos literais, cada um com um tema (oferta, quem compra, objeção que o comercial ouve, fala do cliente final, o que já testaram, o que não pode dizer, tom...). O código confere cada trecho no texto do material e só então marca como verificado. As evidências entram com a fonte `material`. Extrair de novo substitui as evidências anteriores daquele material.
- A análise trata a fonte `material` como fato do cliente e como visão de dentro sobre o público. Para chegar aos roteiros, é preciso refazer a análise.
- Gravação de áudio ou vídeo: o Breno sobe a transcrição que o Meet, o Zoom ou o tl;dv geram.
**Descartado:**
- Mandar o texto bruto direto para a análise, que pesaria em toda análise e perderia o trecho conferido.
- Transcrever áudio aqui, que exige outro serviço pago. Pode entrar depois, se fizer falta.
**Custo:** cerca de US$ 0,05 a 0,30 por material, conforme o tamanho.

## D17. Campanhas pontuais (2026-11-10)

**Contexto:** clientes como o UOL Host rodam ofertas próprias em datas do ano, como a Black Friday, diferentes da oferta de sempre.
**Decisão:**
- Caminho A: seção "Campanhas" na tela Copy (tabela `campanhas`), com nome, início, fim, oferta, regras e materiais próprios. A situação da campanha (no ar, agendada, encerrada) é calculada pelas datas.
- No pedido do lote, o Breno escolhe a campanha. O lote guarda a escolha em `lotes.campanha_id`.
- A direção e a escrita recebem um bloco "CAMPANHA" com a oferta, as regras e o texto dos materiais da campanha, até 40 mil caracteres. Os fatos da campanha valem acima dos da base quando conflitarem. A base continua valendo para público, dores e objeções.
- O bloco também entra nas evidências da checagem, para números e promessas da oferta não serem reprovados.
- Os materiais de campanha não passam por extração: briefing costuma ser curto e entra inteiro, sem custo extra.
- Excluir a campanha apaga os materiais dela. Os lotes feitos com ela continuam, sem a ligação.
**Descartado:** campo de texto livre no pedido do lote (caminho B). Não guardava nada, a checagem não conhecia a oferta e era preciso repetir a cada lote.

## D18. Acompanhamento de campanhas na Meta (2026-11-18)

**Contexto:** quarto pilar da plataforma. O Breno quer ligar o sistema ao Gerenciador de Anúncios da Meta de cada cliente e acompanhar as campanhas numa dashboard. A AdBoltz ainda não tem Business Manager, e nenhum cliente compartilha conta de anúncios.
**Decisão:**
- Caminho A: Marketing API oficial com um usuário do sistema (permissão `ads_read`) no Business Manager da AdBoltz. Cada cliente adiciona o Business Manager da AdBoltz como parceiro na conta de anúncios dele. O token fica só no `.env.local`.
- Os números por anúncio e por dia ficam no banco da plataforma: sincronização diária e um botão de atualizar. A dashboard é uma tela do cliente.
- Cada roteiro ganha um código que vai no nome do anúncio. Assim o desempenho volta para o roteiro, a direção e a estrutura, e alimenta as regras do método.
- Nível de acesso: começa no "Limited access", que a Meta libera sozinha ao adicionar o produto Marketing API. Ele aceita contas sem limite de quantidade, mas com limite forte de chamadas e marcado como "para desenvolvimento". Para operar com os clientes reais, pedir o "Full access" (App Review), que exige 500 chamadas nos últimos 15 dias com menos de 15% de erro, e verificação da empresa se a Meta pedir. O próprio uso no teste gera essas chamadas.
**Descartado:**
- Botão "Conectar com Facebook" (OAuth): exige App Review, verificação da empresa, site publicado com HTTPS e política de privacidade. Volta a ser opção quando a plataforma for publicada para a equipe.
- Ferramentas de terceiros (Windsor.ai, Supermetrics com Looker Studio): de US$ 20 a 100 por mês, dados fora da plataforma e sem ligação com os roteiros.
**Custo:** a Marketing API não cobra pelas chamadas.
**A confirmar no primeiro teste:** se o token do usuário do sistema lê, no nível Limited, a conta que o cliente compartilhou como parceiro.

## D19. Growper: um cliente por nicho e por público (2026-11-19)

**Contexto:** a Growper é uma agência de geração de leads para o nicho jurídico. Hoje atende escritórios e assessorias de revisional e está começando a atender escritórios de direito empresarial. A AdBoltz vai fazer anúncios para dois públicos: o cliente final dos escritórios e os próprios escritórios, que a Growper quer conquistar como clientes.
**Decisão:** caminho A. Quatro clientes na plataforma, cada um com Estudo, análise, regras de copy e conta de anúncios próprios:
- Growper · Revisional: cliente final dos escritórios de revisional.
- Growper · Empresarial: empresários, cliente final dos escritórios empresariais.
- Growper · Captação Revisional: escritórios e assessorias de revisional, como clientes da Growper.
- Growper · Captação Empresarial: escritórios de direito empresarial, como clientes da Growper.
**Descartado:**
- Um cliente só: a análise misturaria públicos, dores e concorrentes diferentes, e os roteiros sairiam genéricos.
- "Frentes" dentro do cliente (caminho B): reforma grande (evidências, análises, materiais, métodos, lotes e Desempenho passariam a depender da frente) antes do primeiro roteiro. Volta a ser opção se surgir outro nicho ou se a repetição incomodar.
- Empresarial como campanha do revisional: campanha é oferta temporária sobre a mesma base de público.
**Custo da escolha:** as regras comuns (publicidade da advocacia pela OAB, dados da Growper) ficam repetidas nas regras de cada cliente. Se dois clientes usarem a mesma conta de anúncios, a tela Desempenho vai precisar de filtro por campanha.

## D20. Identidade visual "Painel elétrico" (2026-11-19)

**Contexto:** a interface era o kit padrão (cinzas, fonte Geist, linhas iguais em caixas iguais). O problema maior era de informação: o Estudo é uma sequência de etapas e a tela mostrava seis linhas idênticas e fechadas, sem dizer o que estava feito, o que faltava e o que custava dinheiro.
**Decisão:**
- Cores a partir da logo: Tinta `#141B2D` (texto, menu ativo), Papel `#F2F4F7` (fundo), Folha `#FFFFFF`, Faísca `#004FFD` (o azul da logo: etapa atual, ação principal, o que está rodando), Moeda (âmbar, só ações pagas) e Feito (verde). As escalas `zinc` e `sky` do Tailwind foram trocadas pelas da marca em `src/app/globals.css`, então as classes de sempre já saem nas cores novas.
- Fontes: Bricolage Grotesque nos títulos (já era a fonte da marca) e IBM Plex Sans no texto, com números em coluna.
- Elemento marcante, um só: o trilho de etapas (`Trilho` em `src/components/bloco.tsx`), com a situação de cada etapa (feita, rodando, pede atenção, a fazer). As seções de uma sequência levam número e situação, e toda seção com ação paga leva a marca de custo (`Pago`).
- Menu lateral sempre só com ícones em tela de celular.
- Fatias: (1) cores, fontes, menu, cabeçalho do cliente, trilho e Estudo; depois Copy, Desempenho (com a dashboard), Execuções e Método.
**Descartado:**
- taste-skill (github.com/Leonxlnx/taste-skill): feita para sites institucionais e landing pages ("uma seção por tela", fotos, animações de página, conferência como site estático). Pioraria uma ferramenta de trabalho densa.
- Fundo creme com títulos serifados e fundo escuro com destaque verde-limão: são a cara de interface feita por IA e não têm relação com a marca.
- Só polir cores e fontes: não resolvia o "não sei em que pé está".

## D21. Dashboard de desempenho (2026-11-19)

**Contexto:** desenhar a dashboard antes de ter números reais da Meta, para o Breno já ver como fica.
**Decisão:**
- Cada campanha conta o próprio resultado pelo objetivo: Leads (lead), Engajamento (conversa iniciada), Vendas (compra, com receita e ROAS), Tráfego (clique no link). Tipos diferentes nunca se somam num "custo por resultado" único.
- Topo: período (7, 14 ou 30 dias, terminando ontem, porque o dia de hoje ainda muda na Meta) comparado com o período anterior de mesmo tamanho. Número principal: investimento. Um cartão por tipo de resultado, com quantidade e custo.
- Dois gráficos separados, nunca dois eixos no mesmo gráfico: investimento por dia (colunas) e custo por resultado por dia do tipo com mais investimento (linha). Tabela dos números por dia logo abaixo.
- Tabelas de campanhas e de anúncios. O anúncio mostra o código do roteiro tirado do nome (ex.: UH-L3-R07) e marca o menor custo por resultado de cada tipo (só entre anúncios com 3 ou mais resultados).
- Enquanto a conta não tem números, a tela mostra um exemplo gerado no código, com aviso "Números de exemplo, inventados". Nada de exemplo vai para o banco.
- Gráficos em SVG próprio (`src/components/grafico-diario.tsx`), sem biblioteca; números formatados no servidor (`src/lib/formato.ts`).
**Descartado:** um custo por resultado geral (mistura lead com compra); gráfico com dois eixos (investimento e custo juntos); biblioteca de gráficos (peso extra para dois gráficos simples).
**A conferir com a primeira resposta real:** os `action_type` de cada resultado (`TIPOS` em `src/lib/desempenho.ts`).

## D22. Descoberta de anunciantes por tema na Meta (2026-11-24)

> **Superada em parte por D23 (2026-11-24):** a ordem por número de anúncios encontrados e a entrada automática dos 4 mais ativos na lista sugerida. Continua valendo: busca por tema, sem evidência, ranking em `execucoes.resultado`.

**Contexto:** a coleta de sites da Growper · Revisional achou só escritórios pequenos que aparecem no Google (Sangiogo, VR Advogados, Daniela Rocha, Silvio Guilen), não os concorrentes fortes do nicho. A etapa Concorrentes usou 1 das 5 buscas, e quem ranqueia no Google não é necessariamente quem anuncia forte na Meta.
**Decisão:**
- Nova execução `descoberta_meta`: busca por tema (sem nome de anunciante) na Biblioteca de Anúncios, Brasil, só ativos, mesmo ator da coleta (memo23). Até 5 termos, 30 anúncios por termo, teto de US$ 0,50.
- Junta os anúncios por página e ordena por número de anúncios encontrados, depois em quantos termos a página apareceu e pelo anúncio mais antigo no ar. A contagem é entre os anúncios encontrados, não o total da página.
- Não grava evidência: a busca por tema traz páginas que só citam o termo. O ranking fica na nova coluna `execucoes.resultado` (jsonb) e aparece na seção Anúncios da Meta do Estudo.
- Os 4 mais ativos (com 2 ou mais anúncios, sem contar o próprio cliente) entram na lista sugerida da busca por anunciante, que continua sendo onde os anúncios viram evidência.
**Descartado:**
- Reforçar a etapa Concorrentes da coleta web: continua enxergando o Google, não a Meta.
- Salvar como evidência os anúncios da busca por tema: misturaria páginas fora do nicho na análise.
**Limite conhecido:** no plano grátis da Apify cada busca traz só 30 anúncios, então o ranking é aproximado.

## D23. Descoberta em duas etapas: descobrir e medir (2026-11-24)

**Contexto:** a primeira descoberta (D22) trouxe no topo Creditas, InfinitePay e Autocred, fora do nicho, e não mostrou o tamanho real de ninguém. Cada busca traz só 30 anúncios, na ordem padrão do Facebook, que é uma amostra pequena de termos amplos.
**Decisão:**
- Descobrir: a busca por tema usa frase exata (`keyword_exact_phrase`) e os anúncios mais vistos primeiro (`sorting: total_impressions`). O ranking provisório ordena por em quantos termos a página apareceu.
- Medir: na mesma execução, os 15 primeiros candidatos têm o total de anúncios ativos no Brasil contado numa só chamada do ator (`advertisers` + `onlyTotal`). O ranking final é por esse total. Teste em 2026-11-24: Triê Soluções Financeiras Nacional 42, Domo Negociações 16, por US$ 0,006 as duas.
- Você marca no ranking quem é do nicho (até 8) e a coleta busca os anúncios pela página (código da página), sem depender do nome exato. A busca por nome continua para quem não apareceu na descoberta.
- A coleta por anunciante também passa a trazer os anúncios mais vistos primeiro.
- Anúncio de catálogo com texto-modelo (`{{product.name}}`) não serve de exemplo nem de evidência.
**Descartado:**
- Descobrir concorrentes na coleta de sites e notícias: mostra quem ranqueia no Google, não quem anuncia na Meta. Fica para aprofundar os que a Meta apontar.
- Filtro automático de nicho pelo Claude: gasta API e erra; marcar à mão leva segundos.
**Custo:** cerca de US$ 0,10 para 5 termos e US$ 0,01 para medir 15 páginas.

## D24. Método sem exemplos de nicho e compliance por cliente (2026-11-24)

**Contexto:** o método global e a checagem traziam exemplos do UOL Host (hospedagem, site, domínio) e uma regra fixa de atributos pessoais da Meta (não falar de finanças, dívidas, saúde de quem assiste). A regra fixa bate de frente com nichos como revisional de financiamento e reprovaria ganchos como os que o próprio Breno pede.
**Decisão:**
- Método global versão 3: sem exemplos de nicho. A seção "Fatos e compliance" virou "Fatos", sem a regra da Meta, e ganhou uma seção "Compliance" que manda seguir o compliance do cliente quando houver.
- Novo campo `clientes.compliance` (texto livre), editado na tela Copy, seção 1 ("Regras e compliance deste cliente"). Vazio = nenhuma regra de compliance.
- Quando preenchido, entra na direção (`textoDoPedido`) e na escrita (`montarContexto`) como obrigatório, acima do método, e a checagem confere o roteiro contra ele (regra "Compliance do cliente"). Sem compliance, a checagem tem só produto no início e promessas com fato.
- Exemplos de nicho também saíram da checagem e do campo de observação do pedido.
**Descartado:**
- Manter a regra da Meta ligada para todos: travaria nichos financeiros e de saúde.
- Compliance dentro das regras do cliente: misturaria estilo com obrigação, e a checagem não teria como saber o que é obrigatório.
- Versões do compliance: é pouco texto e muda raramente; a regra do cliente já tem versões.

## D25. Plano para copy excelente: refazer a geração e trazer matéria-prima melhor (2026-11-26)

**Contexto:** o Breno acha os roteiros genéricos, os ganchos ruins e o desenvolvimento vago. Lendo o código, as causas são: o Estudo não tem a voz do público (comentários, Reclame Aqui, reviews), a direção lê só o resumo da análise e não os trechos literais, o método não tem exemplos do que é bom, pautas e ganchos saem de uma tacada só, a checagem confere regras e não qualidade, não há etapa de insight e o sistema não aprende com reprovações nem desempenho.
**Decisão:** caminhos A e B, em fatias, nesta ordem:
- A1. **Superada pela D26 (revertida).** Funil de ganchos: por direção, o Claude escreve 20 candidatos, um crítico dá nota (assunto no primeiro segundo, específico, tensão, fala natural) e escolhe 3 de tipos diferentes. O corpo é escrito para os 3 escolhidos. Os 20 ficam guardados para o Breno ver.
- A2. Crítico de qualidade do roteiro (teste do concorrente: trocando o nome do cliente, o anúncio ainda serve? então é genérico), com uma reescrita automática quando reprovar.
- A3. Etapa de insights entre a análise e a direção (tensão, crença errada, inimigo, mecanismo), cada um ancorado em trechos literais. O Breno aprova os insights e as pautas saem deles.
- A4. Direção lendo os trechos literais das evidências e funil de pautas (gera muitas, um crítico pontua, o Breno vê as melhores).
- A5. Biblioteca de referências: anúncios vencedores com o porquê, usados como exemplo na direção e na escrita.
- B1. Transcrição da fala dos vídeos dos concorrentes.
- B2. Comentários (YouTube pela API oficial, Instagram e TikTok pela Apify), Reclame Aqui e reviews.
**Descartado:**
- Só ajustar o prompt: não resolve matéria-prima fraca nem a geração de uma tacada.
- C (ciclo de aprendizado com reprovações e desempenho) agora: depende de volume e da sincronização da Meta. Fica como próxima fase.
**Custo:** a escrita fica de 2 a 3 vezes mais cara por roteiro (estimativa de US$ 0,15–0,25 para US$ 0,40–0,70). B soma Apify e transcrição por cliente, confirmado antes de rodar.

## D26. Funil de ganchos revertido (2026-11-26)

**Contexto:** a fatia A1 da D25 (20 ganchos candidatos, crítico com notas, corpo escrito para os 3 escolhidos, escrita com esforço `high`) foi testada em um roteiro do UOL Host. Custou US$ 0,73 contra US$ 0,28 da versão anterior, e os ganchos saíram parecidos com os de antes. O cache não foi aproveitado entre as chamadas (64 mil tokens gravados, nenhum lido) e o crítico premiou ganchos que generalizavam além das evidências.
**Decisão:** reverter todo o código da A1 (`src/lib/roteiro.ts`, `src/components/lista-roteiros.tsx`, tela Copy, CLAUDE.md e README). A escrita volta ao que era antes da D25. A versão 3 do roteiro do teste continua no banco, com os candidatos guardados em `conteudo`, sem efeito na tela.
**Descartado:**
- Ajustar o funil (critério de fato, conserto do cache) antes de decidir: o Breno não viu ganho que justifique o custo.
**Aprendizado:** gerar mais variações do mesmo material não melhora o resultado quando a matéria-prima é fraca. O próximo passo é dar ao Breno o controle de público e ângulo antes da pauta (A3) e trazer matéria-prima melhor (B).

## D27. Personas, formatos de anúncio e mais peso para a fala do público (2026-11-27)

**Contexto:** o Breno assistiu a um vídeo de uma agência de fora (Fraggle) que segue o mesmo passo a passo de forma manual: auditar a conta, pesquisar (IA, reviews, redes, concorrentes), escolher ângulo, persona e mensagem, diversificar formato, produzir e iterar pelos números. Comparando com o sistema, faltavam três coisas na parte de Estudo e Copy: persona como lista fixa do cliente, formato de anúncio como eixo de diversidade, e a fala do público pesando mais que notícia e mercado.
**Decisão:**
- **Personas na análise.** A análise entrega de 3 a 6 personas (quem é, o que quer, o que trava, nível de consciência, força, evidências). A direção aponta cada criativo para uma persona (`direcoes.persona`) e espalha o lote entre elas. Análises antigas continuam abrindo, sem personas, até serem refeitas.
- **Formato de anúncio, no vocabulário da AdBoltz.** Tabela `formatos_anuncio`, semeada com os 61 formatos de vídeo da planilha do Breno e editável na tela Método. A direção escolhe um por criativo, sem repetir no lote (`direcoes.formato_anuncio_id`), e o roteiro é escrito para ele. O que antes a tela chamava de "formato" (vídeo falado, narrado, estático, carrossel) passa a se chamar **Mídia**; no banco as colunas antigas `direcoes.formato` e `pedido.formatos` mantêm o nome.
- **Diversidade em três eixos** na direção: persona, mensagem (ângulo e gancho) e formato de anúncio.
- **Fala do público pesa mais.** Na análise, dores, desejos, objeções e personas saem primeiro das falas do público; notícia e mercado viram contexto e sozinhos não sustentam força alta. Na coleta web, a etapa "Falas do público" passa para o segundo lugar (o teto de custo corta as últimas etapas) e o site do cliente passa a trazer os depoimentos publicados nele.
- **Falas do público por upload.** `materiais.natureza` (`interno` ou `publico`). Exportação de reviews, depoimentos e comentários (agora também CSV) é extraída com instruções próprias e entra com a fonte `publico`.
- Formato de anúncio é separado de estrutura: estrutura são as partes do roteiro; formato é quem aparece e como se executa.
**Descartado:**
- Lista de formatos fixa no código: com 61 itens e a lista de estático ainda por vir, o Breno precisa editar sem depender de código.
- Renomear as colunas antigas no banco: mexeria em direções e roteiros já gravados sem ganho.
- Copiar do vídeo: prompt que escreve prompt para pesquisa no Gemini (relatório sem prova de origem), Trendtrack (pago, e o alcance por anúncio só existe na Europa) e busca e briefing de criadores (a produção da AdBoltz é com IA).
- Auditoria da conta e iteração pelos números da Meta agora: o Breno decidiu começar por Estudo e Copy.
**Custo:** construir, zero. Por uso: a análise ganhou personas e o teto de saída subiu de 16 mil para 20 mil tokens (o custo máximo mostrado na tela sobe um pouco); a direção recebe a lista de formatos (cerca de 4 mil tokens a mais de entrada por lote).
**A fazer (B2 da D25, agora prioridade do Breno):** coleta automática da fala do público em YouTube, Instagram, Facebook, TikTok, Reclame Aqui e Google. Envolve Apify (pago) e chave da API do YouTube; fontes, atores e custo serão decididos antes de construir. Lista de formatos de estático: o Breno vai enviar.

## D28. Coleta da fala do público: cada coleta vira um material; YouTube primeiro (2026-11-27)

**Contexto:** o Breno quer a fala do público de YouTube, Instagram, Facebook, TikTok, Reclame Aqui e Google pesando mais que notícia e mercado (D27). Pesquisa na loja da Apify em 2026-11-27 (preços do plano grátis): avaliações do Google US$ 0,0006 cada (`compass/Google-Maps-Reviews-Scraper`), TikTok US$ 0,00125 por comentário (`clockworks/tiktok-comments-scraper`), Instagram US$ 0,0026 (`apify/instagram-comment-scraper`), Facebook US$ 0,0025 (`apify/facebook-comments-scraper`), Reclame Aqui US$ 0,015 por reclamação (`gio21/reclame-aqui-scraper`, não oficial, pouco avaliado). Estimativa de US$ 3,65 por cliente com 300 itens por rede e 100 reclamações, mais a mineração pelo Claude.
**Decisão:**
- **Por fonte, em ordem:** YouTube, depois Google e Reclame Aqui, depois Instagram, TikTok e Facebook. Cada fonte é testada e tem o custo medido antes da seguinte.
- **Cada coleta vira um material de falas do público** (`materiais.natureza = "publico"`) com o texto bruto. A mineração é a extração de evidências que já existe, paga e com o teto mostrado antes. Assim o bruto fica guardado e conferível, e nada é gasto com o Claude sem o Breno mandar.
- **YouTube pela API oficial, grátis** (`src/lib/youtube.ts`, `src/lib/coleta-publico.ts`, chave em `YOUTUBE_API_KEY`). Por termo: os 6 vídeos mais comentados entre os 15 mais relevantes no Brasil, até 100 comentários por vídeo, sem os curtos (menos de 40 caracteres) e sem repetidos. Aceita também links de vídeos. Como não custa, não vira linha em `execucoes`.
- **Redes sociais por perfil cadastrado:** os coletores de Instagram, Facebook e TikTok pedem link de post ou perfil, não buscam por tema. O cliente vai ter os perfis dele e dos concorrentes cadastrados, e o sistema pega os posts recentes mais comentados.
**Descartado:**
- Todas as fontes de uma vez: custo e qualidade só apareceriam no fim.
- Só a busca do Claude com mais buscas: Reclame Aqui e redes bloqueiam leitura.
- Cada comentário virar uma evidência direto: centenas de evidências por coleta encareceriam toda análise e todo roteiro.
- Coletores mais baratos de autores pequenos (5 a 10 vezes menos): ficam para testar depois dos oficiais.
**Limitação conhecida:** a evidência tirada de uma coleta aponta para o material (onde está o link do vídeo), não para o comentário em si.
**Estado (2026-11-27, fim do dia):**
- YouTube: construído e testado de verdade com um termo genérico (15 vídeos na busca, 100 comentários lidos de um vídeo, 72 com 40 caracteres ou mais). Comentário com link fica de fora (é divulgação).
- Reclame Aqui e Google: teste pago pelo conector da Apify com o UOL Host, cerca de US$ 0,16. Reclame Aqui devolveu o perfil da empresa e 9 reclamações com texto completo e link (pedidas 10, com limite de 11 itens). Google, buscando pelo nome, achou a sede do UOL e não o UOL Host: por isso a coleta do Google exige o link exato do lugar e só vale para negócio com endereço físico.
- As duas coletas pagas estão construídas (`executarColetaPublico` em `src/lib/coleta-publico.ts`, tipo de execução `coleta_publico`, action `iniciarColetaPublico`), com teto por execução e custo máximo na tela. Ainda não rodaram pelo sistema (o teste foi pelo conector, não pelo código).
- Os endereços (página no Reclame Aqui, lugar no Maps) são informados na hora da coleta, separados em "do cliente" e "de concorrentes"; ainda não ficam no cadastro do cliente.
- Instagram, TikTok e Facebook: a fazer. O perfil da empresa no Reclame Aqui traz os links das redes sociais dela, o que pode ajudar no cadastro de perfis.

## D29. Teste completo no UOL Host e o que ele mudou (2026-11-27)

**Contexto:** primeiro teste de ponta a ponta das D27 e D28, no UOL Host, pedido pelo Breno: coleta do YouTube e do Reclame Aqui, extração das falas, análise com personas e um lote de 8 direções.
**Resultado:**
- YouTube: 362 comentários de 16 vídeos (grátis). Extração: 47 falas, todas conferidas no texto, US$ 0,33.
- Reclame Aqui: 9 reclamações do UOL Host, US$ 0,15. Extração: 17 falas, todas conferidas, US$ 0,11.
- Análise: 5 personas, 7 dores, 6 desejos, 5 objeções, 6 reclamações contra o cliente e 25 frases do público, todas conferidas (a análise anterior tinha 11 frases). US$ 0,50.
- Direção: 8 criativos, 8 formatos de anúncio diferentes, as 5 personas cobertas. US$ 0,22.
- Gasto registrado: US$ 1,31. Fora do registro: uma extração que falhou (até US$ 0,30) e os testes pelo conector da Apify (cerca de US$ 0,16).
**Decisões que saíram do teste:**
- **Esquema da análise achatado.** Com as personas, a API recusou o formato de saída ("The compiled grammar is too large"). A documentação diz que a gramática compilada tem limite de tamanho e recomenda achatar estruturas aninhadas. Dores, desejos, objeções e reclamações agora são pedidos numa lista só (`itens`, com `tipo`) e o código separa depois; o formato guardado não mudou. Força e nível de consciência viraram texto normalizado pelo código. Trocar enum por texto sozinho não resolveu.
- **Limite de saída da extração de 12 mil para 24 mil tokens.** A extração dos comentários do YouTube veio cortada em 12 mil (o raciocínio do modelo também conta no limite).
- **Gasto de chamada que falha passa a ser registrado** (análise, direção e extração): antes, uma resposta cortada ficava com custo zero na execução.
- **Custo da Apify lido depois do fim.** O valor vinha zerado na hora em que a execução terminava e aparecia segundos depois. O código agora espera, lê de novo e soma os eventos cobrados (`custoDaExecucao` em `src/lib/apify.ts`). A coleta de anúncios da Meta ainda usa o valor lido na hora.
- **Reclame Aqui: padrão de 10 reclamações por empresa.** O coletor devolveu só as 9 mais recentes pedindo 10 e pedindo 30. Um coletor alternativo com paginação (`latinamericadata/reclame-aqui-brasil`) foi bloqueado pelo site (403).
- **Aviso quando um endereço não devolve nada** (os dois concorrentes do teste tinham o endereço errado, chutado por mim; não foram cobrados).
**Descartado:**
- Separar as personas numa segunda chamada: dobraria o custo de leitura das evidências.
**Pendências:**
- O teto mostrado para a análise (US$ 0,51) ficou muito perto do gasto real (US$ 0,50): a estimativa de tokens de entrada precisa de mais folga.
- Endereços certos do Reclame Aqui dos concorrentes do UOL Host (Hostinger, Locaweb, HostGator), para o Breno colar.
- O terceiro termo do YouTube do teste saiu com acento quebrado (problema do terminal usado no teste, não da tela).

## D30. O Breno escolhe o formato depois da pauta, e o sistema aprende com as escolhas (2026-11-27)

**Contexto:** no teste da D29 as pautas melhoraram, mas o Claude definiu sozinho o formato de cada criativo. O Breno quer decidir o formato, e quer que o sistema aprenda com o que ele escolhe. Isto muda um ponto da D27 (lá, a direção escolhia o formato).
**Decisão:**
- **Duas etapas na revisão.** O Claude propõe a pauta (persona, ângulo, gancho, promessa) e sugere um formato com até duas alternativas (`direcoes.formato_sugerido_id`, `direcoes.formatos_alternativos`). O Breno escolhe o formato de cada pauta (`direcoes.formato_anuncio_id`, nulo até a escolha). Sem formato escolhido a pauta não pode ser aprovada, a não ser que nenhum formato ativo sirva à mídia. Há um botão para aceitar todas as sugestões de uma vez.
- **Gancho independente do formato.** Como o formato vem depois, a pauta traz a ideia do gancho sem depender do formato sugerido, e o roteiro ajusta a abertura ao formato escolhido, sem chamada extra. Se o formato pedir outra forma de fala que a mídia da pauta, vale o formato.
- **Aprendizado por histórico (caminho A).** O modelo não é treinado: cada pauta aprovada com formato escolhido vira exemplo. No lote seguinte, as escolhas recentes entram no pedido da direção (até 30 do cliente e 20 de outros clientes, com menos peso), dizendo o que foi escolhido e se a sugestão foi aceita ou trocada (`src/lib/aprendizado-formato.ts`). A tela Copy mostra o que ele aprendeu e deixa limpar por cliente (`direcoes.fora_do_aprendizado`).
- **Contra a repetição:** a direção continua sem repetir formato sugerido no lote, e pelo menos uma sugestão do lote tem de ser um formato que o Breno ainda não escolheu.
- As direções feitas antes desta decisão tiveram o formato movido para sugestão, com a escolha em aberto (migração `formato_sugerido`).
**Descartado:**
- Caminho 2 (quantidade por formato definida antes da pauta): o Breno preferiu escolher já vendo a mensagem.
- Deixar o campo de formato em branco, sem sugestão: mais cliques, e sem sugestão não há o que comparar para aprender.
- Regras sugeridas para o método a partir do histórico (caminho B): fica para quando houver uns 5 lotes com escolhas.
- Gerar de novo o começo do gancho depois da escolha do formato: seria mais uma chamada paga por pauta.
**Limites conhecidos:**
- É a preferência do Breno, não o desempenho. Quando os números da Meta estiverem ligados aos roteiros (D18), o resultado deve pesar mais que a preferência.
- Com poucas escolhas o sinal é fraco; começa a valer a partir do segundo lote aprovado.
**Custo:** construir, zero. Por lote, alguns centavos a mais de entrada na direção, pelo bloco de escolhas.
**Estado:** construído; tela conferida com o lote do UOL Host (8 pautas com sugestão, aguardando a escolha). A direção nova com alternativas e com o bloco de aprendizado ainda não rodou.

## D31. Roteiros: o formato manda no esqueleto, roteiros de referência e tela Formatos (2026-11-27)

**Contexto:** com as pautas melhores (D27 a D30), o Breno escreveu roteiros do lote do UOL Host e achou horríveis. Lendo cinco deles, os problemas eram: o roteiro não executava o formato (a pauta "Clone", que é diálogo, saiu monólogo, porque a estrutura fixa valia para todo formato); o texto se protegia como contrato ("o UOL Host afirma que", "confira o valor na página antes de fechar"); o corpo era ficha técnica; a voz do público quase não aparecia, mesmo com 25 frases na análise; o CTA era de fórmula; e o Claude nunca tinha visto um roteiro que o Breno aprovaria (apontado na D25, item A5, e nunca feito). O Breno confirmou os seis pontos.
**Decisão:**
- **Esqueleto por formato.** `formatos_anuncio.partes`: as partes do vídeo depois dos 3 ganchos. Quando o formato tem esqueleto, ele vale acima da estrutura do lote (`partesDoRoteiro` em `src/lib/estrutura.ts`), também na checagem de estrutura. 27 formatos ganharam esqueleto inicial (`src/lib/esqueletos-iniciais.ts`): os que têm forma própria (Storytelling, Clone, Listas, Mitos e Verdades, POV, Depoimento, Papel e Caneta...). Os de diálogo pedem a fala com o nome de quem fala. Formato que é só um jeito de gravar (No carro, Falando com a Câmera) continua com a estrutura do lote.
- **Roteiros de referência.** Tabela `referencias` (`src/lib/referencia.ts`): textos que o Breno considera bons, ligados a um formato ou gerais. Cada roteiro recebe até 3 no pedido: primeiro as do mesmo formato, depois as gerais; referência de outro formato não entra. O pedido manda imitar ritmo, tamanho das frases e jeito de falar, e nunca copiar frase, fato, número ou assunto. Isso não fere a D24: o método continua sem exemplos de nicho, e as referências são biblioteca à parte, usada só como forma.
- **Regras de escrita no pedido** (`SISTEMA_ESCRITA`, acima do método quando ele levar a texto seco): não se proteger dentro do texto (fato sem prova ou que só vale com ressalva sai do roteiro e vai para as dúvidas, em vez de entrar com ressalva); cena antes de explicação; pelo menos uma frase do público quando servir; tensão no corpo; CTA que nasce do que foi dito.
- **Tela Formatos** (`/formatos`, no menu lateral), a pedido do Breno: cada formato com os roteiros de referência dele (subir vários arquivos, colar, editar, arquivar, excluir) e a configuração (como executar e esqueleto). No topo, os gerais. A subida é pela rota `/api/referencias` (PDF, DOCX, TXT, MD), sem custo. Um arquivo pode trazer vários roteiros separados por linhas "ROTEIRO:", com "FORMATO:" e "POR QUE É BOM:" opcionais. Os formatos saíram da tela Método, que agora só aponta para lá.
**Descartado:**
- Crítico de qualidade com reescrita automática: encarece de 50% a 100% por roteiro, e a D26 mostrou que crítico sem matéria-prima boa não resolve.
- Mudar o texto do método global por conta própria: é versionado e do Breno. As regras novas ficaram no pedido da escrita. O método ainda diz coisas como "corte qualquer parte que possa sair"; se os roteiros continuarem rasos, é o próximo ponto a rever com ele.
- Referência de qualquer formato em qualquer roteiro: ensinaria o esqueleto errado.
**Custo:** construir, zero. Por roteiro, até cerca de 3 mil tokens a mais de entrada quando houver 3 referências (a estimativa na tela já considera).
**Estado:** construído; telas conferidas. Nenhum roteiro foi escrito ainda com o esqueleto, as regras novas ou referências. A biblioteca está vazia, esperando os roteiros do Breno.

## D32. Estruturas do método absorvidas pelo esqueleto do formato (2026-11-27)

**Contexto:** depois da D31, o Breno notou que o esqueleto do formato e a estrutura do método eram a mesma coisa (as partes do vídeo depois dos 3 ganchos) em dois lugares. A estrutura só servia ainda aos 34 formatos sem esqueleto próprio. Isto supera a parte de estruturas da D27 e da D31.
**Decisão:**
- **Todo formato que serve a vídeo tem esqueleto.** Os 34 que eram só um jeito de gravar (No carro, Falando com a Câmera...) receberam o esqueleto padrão (`ESQUELETO_PADRAO`: DESENVOLVIMENTO e CTA), editável em cada um na tela Formatos. Formato novo que serve a vídeo precisa de pelo menos uma parte.
- **As estruturas saíram do fluxo:** somem a seção "Estruturas de vídeo" da tela Método, a escolha no pedido do lote e o campo na pauta. A direção não escolhe mais estrutura (`direcoes.estrutura_id` fica nulo nas pautas novas).
- **"Promessa e CTA antecipado" foi retirada**, por decisão do Breno. Não virou opção do pedido.
- **Legado:** a tabela `estruturas` e `src/lib/estrutura.ts` ficam só para as direções antigas, que apontam para uma estrutura e não têm formato, e para as partes fixas de estático e carrossel.
**Descartado:**
- Manter os dois conceitos: dois lugares para a mesma coisa.
- Estrutura como variação dentro do formato (um formato com mais de um esqueleto): mais tela e mais decisão por pauta, para um teste que o Breno não usa hoje. Consequência aceita: não dá mais para testar duas estruturas no mesmo formato dentro de um lote.
**Pendência:** o método global salvo no banco é do Breno e ainda pode citar "estrutura" e "CTA antecipado" (o rascunho inicial no código já foi ajustado). Ele precisa tirar essas linhas na tela Método para o Claude não receber instrução contraditória.
**Custo:** zero.
**Superada em parte pela D63 (2026-11-30):** a estrutura narrativa voltou, separada do formato, para os formatos que são só um jeito de gravar; quem escolhe é o Claude, na criação de conceitos. Os formatos com forma própria continuam com o esqueleto deles.

## D33. Chat que opera o sistema (2026-11-27)

**Contexto:** o Breno pediu uma tela de chat, como o claude.ai, para pedir roteiros, anexar arquivos e escolher o modelo. Entre chat solto, chat com contexto do cliente e chat agente, ele escolheu o agente: "ter controle de tudo no sistema". Só modelos do Claude por agora e sem teto de gasto por conversa.
**Decisão:**
- **Tela `/chat`** (item "Chat" no menu): conversas guardadas, modelo escolhido a cada mensagem (Opus 5.5 padrão, Fable 5.2, Sonnet 5.5, Haiku 5.5), cliente em foco opcional, anexos (PDF, DOCX, TXT, MD, CSV e imagem) e resposta em tempo real.
- **O Claude age por ferramentas** (`src/lib/chat-ferramentas.ts`), que reaproveitam as leituras e ações das telas: ler cliente, análise, evidências, materiais, lotes, roteiros, formatos, referências, método e execuções; criar e alterar cliente, método, formato, referência, material, campanha, pauta e roteiro; iniciar coletas, extração, análise, direção e escrita.
- **Ação paga pede confirmação na tela.** Quando o Claude chama uma ferramenta paga, a resposta para, a tela mostra a estimativa e só roda com o "Confirmar" do Breno. Mandar outra mensagem sem confirmar cancela a ação. Isto mantém a regra de confirmar gasto mesmo sem teto: o teto foi dispensado, a confirmação não.
- **Mensagem do chat não pede confirmação:** enviar é a confirmação. O custo acumulado da conversa fica visível no topo.
- **Custo do chat fica na tabela `conversas`**, não em `execucoes`. É exceção à regra "toda chamada paga vira execução": a conversa pode não ter cliente e não é uma execução com começo e fim. As execuções que o chat inicia continuam em `execucoes`, como sempre.
- **Roteiro escrito no chat é rascunho.** Guardado no sistema (`guardar_roteiro`), passa só pela checagem por código e leva na checagem o aviso "Escrito no chat" (produto no início, compliance e promessas não conferidos). Para a checagem completa existe o fluxo normal, pago, que o chat também sabe iniciar.
- **Histórico só cresce.** As mensagens voltam para a API como foram guardadas, com os blocos de raciocínio, porque os modelos atuais conferem que nada antes deles mudou. O texto de sistema e a lista de ferramentas são fixos; data e cliente em foco entram na mensagem do Breno. Quando o código mudar o sistema ou as ferramentas, as conversas antigas seguem funcionando: o pedido manda a API descartar o raciocínio antigo em vez de recusar (`prefix_mismatch_behavior: "drop_block"`, beta `thinking-binding-controls-2026-08-01`).
- **Sem excluir pelo chat:** nenhuma ferramenta apaga cliente, execução, evidência, material, referência ou campanha. Exclusão continua só nas telas.
**Descartado:**
- Chat solto, sem acesso ao sistema: repete o claude.ai.
- GPT e Gemini agora: exigem conta, chave, tabela de preços e código de anexo próprios. Dá para somar depois.
- Teto de gasto por conversa: dispensado pelo Breno por agora. Existe só um limite técnico de 40 voltas de ferramenta por resposta, contra laço sem fim.
- Agent SDK ou Managed Agents: o laço de ferramentas é curto e roda no mesmo processo do banco (PGlite não aceita outro processo); a API direta basta, como no resto do sistema.
**Limites conhecidos:**
- Execução paga iniciada pelo chat só começa quando a resposta do chat termina (`after`). O Claude é instruído a encerrar a resposta depois de iniciar uma.
- Parar uma resposta no meio guarda só o texto que já tinha saído.
**Custo:** cada mensagem carrega o texto de sistema e as 34 ferramentas (cerca de 9 mil tokens, cobrados como leitura de cache depois da primeira) mais o histórico. Não foi feita nenhuma chamada paga na construção; a primeira conversa real é o teste.

## D34. Base de roteiros no Obsidian, lida pelo sistema (2026-11-27)

**Contexto:** o Breno quer manter a base de roteiros de referência no Obsidian e ligá-la ao sistema. O sistema já tinha a biblioteca de referências (D31, tela Formatos); o risco era ter dois lugares com a mesma coisa.
**Decisão:**
- **O Obsidian é a fonte e o sistema só lê.** Um cofre do Obsidian é uma pasta de notas `.md`. Cada nota é um roteiro; o botão "Sincronizar" da tela Formatos lê a pasta e atualiza a tabela `referencias` (`origem` "obsidian", `arquivo` com o caminho da nota). Nota nova entra, nota alterada atualiza, nota apagada sai do sistema.
- **O sistema nunca altera nem apaga nota de roteiro.** *Superado em parte pela D76 (2026-12-03): a sincronização grava em cada nota a linha `adboltz_id`, com cópia antes; a nota é reconhecida por ela, não pelo caminho. E o formato passou a ser a pasta mais próxima, com os agrupadores de mídia.* Só escreve três arquivos de apoio que começam com "_" (`_Modelo de roteiro`, `_Como usar`, `_Formatos`, este reescrito a cada sincronização com os nomes dos formatos ativos). Notas e pastas que começam com "_" ou "." são ignoradas.
- **Propriedades no topo da nota:** `formato` (nome do formato; vazio ou "geral" = serve a qualquer um; sem a propriedade, vale o nome da primeira pasta), `porque` (o que o roteiro tem de bom), `usar: não` (tira da escrita sem apagar). Qualquer outra (nicho, cliente, gasto, ctr, fonte...) fica guardada em `referencias.dados`.
- **Referência do Obsidian é só leitura no sistema:** a tela mostra o texto e o caminho da nota, e as ações de salvar, arquivar e excluir recusam. As referências subidas pela tela continuam editáveis como antes.
- **Proteções:** nota com erro (formato que não existe, texto curto ou longo demais) vira aviso e não remove o que já estava guardado; pasta sem nenhuma nota não remove nada (pode ser a pasta errada).
- **Onde fica a pasta:** escolhida na tela e guardada em `data/configuracao.json` (fora do git). Sugestão inicial: `../Roteiros`, ao lado do projeto.
**Descartado:**
- Sincronia nos dois sentidos: conflito quando os dois lados mudam, para pouco ganho.
- Só a tela Formatos: ruim para organizar centenas de roteiros.
- Sincronizar sozinho ao abrir a tela ou vigiar a pasta: o botão deixa claro quando a base mudou. Dá para automatizar depois.
**Limite conhecido:** renomear ou mover a nota conta como apagar e criar. Cada roteiro escrito continua recebendo no máximo 3 referências (as do mesmo formato primeiro, as mais recentes antes); as propriedades extras (gasto, ctr, nicho) ainda não entram nessa escolha. Usá-las é a fatia seguinte.
**Custo:** zero. Leitura local, sem chamada de API.

## D35. Modo escuro (2026-11-27)

**Contexto:** o Breno pediu uma versão escura do sistema.
**Decisão:**
- **Botão "Modo escuro" no rodapé do menu lateral.** A escolha fica no navegador (`localStorage`, chave `adboltz:tema`) e põe a classe `dark` no `<html>`. O padrão continua claro.
- **Nenhuma tela foi reescrita.** Em `html.dark` (`src/app/globals.css`) as escalas de cor são trocadas de ponta-cabeça: o 50 vira o 950, `white` vira a cor das áreas de trabalho e `black` vira branco. As mesmas classes saem nas cores escuras. Vale para zinc (com valores próprios nos tons de fundo), sky, amber, emerald, red, violet, indigo, rose e teal.
- **Sem piscar:** um script em linha no layout aplica a classe antes da primeira pintura (`src/components/script-em-linha.tsx`, padrão do guia do Next).
**Consequência:** componente novo precisa usar as classes das escalas, nunca hex solto, e uma escala nova do Tailwind precisa entrar no bloco `html.dark`, senão fica clara no modo escuro. Botão escuro com texto branco vira botão claro com texto escuro; o azul de ação fica mais claro.
**Descartado:**
- Variantes `dark:` em cada classe: centenas de pontos para manter, em todas as telas.
- Seguir o tema do sistema operacional automaticamente: fica para depois, se ele quiser.
**Limite conhecido:** conferido só pelo código e pelo HTML servido; não foi visto num navegador. Pode haver ponto com contraste ruim para ajustar.
**Custo:** zero.

**Complemento da D34 (2026-11-27): a pasta que o Breno já tinha.** Ele já mantinha `C:\Users\breno\Desktop\Adboltz\formatos`, com 45 notas de transcrição de anúncios (Biblioteca da Meta), os vídeos ao lado e uma pasta por formato. Decisão: usar essa pasta como a base, sem copiar (cópia seriam dois lugares e 430 MB duplicados). Para lê-la sem alterar as notas, a leitura passou a: guardar só a seção "## Transcrição", "## Texto do criativo" ou "## Roteiro" quando existe (o resto repete o texto com tempos); traduzir os nomes de formato que ele usa para os do sistema (`OUTROS_NOMES` em `src/lib/obsidian.ts`, e o prefixo "Estáticos / " é ignorado); montar o nome do roteiro com anunciante e tema quando não há `titulo`. Vídeos, imagens, `_indice.csv` e `transcricoes.json` são ignorados. Esses roteiros são de anúncios de terceiros no ar, sem dado de desempenho: servem de exemplo de forma, não de prova de resultado.

## D36. Os formatos do sistema seguem os nomes das pastas do Breno (2026-11-27)

**Contexto:** a pasta de roteiros do Breno (D34) usa nomes de formato um pouco diferentes dos da lista inicial do sistema (D27). A leitura traduzia os nomes por uma tabela. O Breno pediu o contrário: manter as pastas e mudar o sistema.
**Decisão:** oito formatos foram renomeados no sistema, no banco e na lista inicial do código (`src/lib/formatos-iniciais.ts`): Falando com a Câmera virou Falando para câmera; Respondendo Comentário, Respondendo comentários; Antes e depois, Antes ou Depois; Listas, Lista; Corte de Podcast, Podcast; Mitos e Verdades, Mito x Verdade; Q&A, Caixinha de perguntas (Q&A); Passo a Passo, Passo a passo. Só o nome mudou: "como executar", esqueleto, pautas, roteiros e aprendizado continuam ligados pelo id. A tabela de tradução ficou só com "Tweet" (pasta Estáticos/Tweet), que aponta para Tweet na Tela.
**Em aberto:** "Institucional" existe como pasta (vazia) e não como formato; falta o "como executar" dele. Os estáticos (Estáticos/Tweet, Estáticos/Mito x Verdade) caem em formatos de vídeo de mesmo nome até a lista de formatos de estático chegar.
**Nota:** decisões antigas deste arquivo citam os nomes anteriores.
**Custo:** zero.

## D37. Curadoria da base de roteiros: anotação e fichas de padrões (2026-11-27)

**Contexto:** o Breno perguntou se a ligação com o Obsidian extraía o máximo. Resposta dada a ele: não. A base era de transcrições brutas de anúncios de terceiros, sem dizer o que cada uma tem de bom, e só 3 por roteiro entravam na escrita. Ele pediu dois passos antes de testar roteiros: rascunho do "porque" e roteiro anotado com ficha de padrões por formato. Descartou filtrar por dias no ar (os anúncios já foram escolhidos por ele) e deixou para depois levar resultado real da Meta para a base.
**Decisão:**
- **Anotação de cada nota** (`src/lib/curadoria.ts`, Sonnet 5.5): o Claude transforma a transcrição em roteiro com as partes marcadas, sem mudar o conteúdo, e propõe o que tem de bom, o que evitar, tipo de gancho, ângulo e nível de consciência.
- **O resultado é gravado nas notas do Obsidian**, como rascunho para o Breno corrigir lá: propriedades novas no topo (`porque`, `evitar`, `gancho_tipo`, `angulo`, `consciencia`, `anotado_por`) e uma seção "## Roteiro anotado" no fim. Isto muda a regra da D34: a sincronização continua só lendo, mas a curadoria escreve nas notas. Ela só acrescenta, pula nota já anotada e copia todas as notas para `data/copias-obsidian` antes de gravar.
- **A seção "Roteiro anotado" passa a ser o texto do roteiro no sistema** quando existe (ordem: roteiro anotado, roteiro, transcrição, texto do criativo). O `evitar` entra no pedido da escrita como "o que NÃO imitar".
- **Ficha de padrões por formato:** para cada formato com dois roteiros de vídeo ou mais, o Claude escreve o que eles têm em comum na forma (como abrem, como se desenvolvem, ritmo, como fecham, o que evitar). Fica na nota `_Ficha do formato.md` da pasta do formato, é lida pela sincronização para `formatos_anuncio.ficha` e entra em todo roteiro escrito naquele formato, além das 3 referências. Assim todos os roteiros do formato ensinam, não só 3.
- **Teto por execução**, passado por quem chama; a curadoria para antes de passar dele.
**Descartado:**
- Guardar anotação e ficha só no banco: o Breno não teria como corrigir no Obsidian, que é a bancada de curadoria.
- Subir de 3 para mais referências por roteiro agora: a ficha cobre o que as outras ensinariam, por menos texto.
- Grafo do Obsidian como alvo: é visão para o Breno, não melhora a escrita. As propriedades novas já permitem montar o grafo depois.
**Limites conhecidos:** o custo da curadoria não vira linha em `execucoes` (não é de um cliente); fica no retorno da execução. Ainda não há botão na tela: a primeira rodada foi disparada por rota temporária. As anotações são rascunho de modelo, não verdade: valem depois de o Breno revisar. Nenhum roteiro foi escrito ainda com as fichas; o teste de roteiros vem a seguir.

**Complemento da D37 (2026-11-27): primeiro teste de escrita.** A mesma pauta do UOL Host (pauta 5, e-mail profissional, vídeo falado de 45 a 60 s) foi escrita duas vezes em "Falando para câmera": com a ficha de padrões e 3 referências, e sem (`escreverRascunhoDeComparacao` em `src/lib/roteiro.ts`, sem guardar e sem checagem). O Breno, sem saber qual era qual, preferiu a versão com ficha e referências. Avaliação dele: melhorou, ainda precisa de ajustes, e a pauta era fraca. É um voto numa pauta: indica, não prova. Custo: US$ 0,50 (a estimativa era de US$ 0,15 a 0,30). A ficha de Revelação, que tinha ficado de fora pelo teto, custou US$ 0,014.

## D38. A dor vem antes da variedade na direção (2026-11-27)

*Superada em parte pela D66 (exploração com dor média) e pela D69 (item 8: nenhum motivo se repete no lote; faltando motivos fortes, entram médios em vez de repetir).*

**Contexto:** no teste da D37 o Breno apontou que a pauta era fraca, com dor fraca. A causa estava na regra da D27: diversidade obrigatória de persona espalhava o lote entre todas as personas. No UOL Host, com 8 pautas e só 2 personas de força alta, 3 pautas foram para personas de força média. A regra pedia variedade e não pedia dor forte.
**Decisão:**
- **A força da dor decide se a pauta existe.** Cada criativo parte de uma dor, desejo ou objeção da análise. Os de força alta recebem a maior parte do lote; os de força média só entram depois que os de força alta têm criativo e ocupam no máximo um quarto do lote; os de força baixa não viram criativo.
- **Repetir persona forte é melhor que usar persona fraca.** A variedade passa a vir da dor, do ângulo, do gancho e do formato dentro das personas fortes. Isto supera, na D27, a regra de espalhar o lote entre todas as personas.
- **A pauta mostra a dor.** Campos novos em `direcoes`: `dor`, `forca_dor` (copiada da análise pelo Claude) e `falas_publico` (quantas evidências da pauta são fala do público, contadas pelo código). Aparecem no cartão da pauta, para o Breno ver a força antes de aprovar.
**Descartado:** só repetir o teste numa pauta forte que já existia. Mostraria se o problema era a pauta, mas o lote seguinte voltaria a trazer pauta fraca.
**Consequência aceita:** menos variedade de persona por lote.
**Limite conhecido:** a força vem da análise, que é julgamento do Claude sobre as evidências. Se a análise errar a força, a direção herda o erro; a contagem de falas do público é o contrapeso que não depende do modelo.
**Superada em parte pela D66 (2026-11-30):** a dor média passa a ter conceitos de exploração marcados (padrão de 2 em 10), para o resultado na Meta dizer se ela também vende. Dor fraca continua de fora e a maior parte do lote continua na dor forte.

## D39. Novo visual: preto e azul, menu com marcador que desliza e pastas de vidro (2026-11-27)

**Contexto:** o Breno mandou três referências de interface escura (Workly, InStudy Admin, Taskplus) e pediu uma UI melhor, começando pela tela Estudo. Ele gostou do preto com azul, do menu de navegação, dos cartões, das pastas com vidro desfocado, do marcador que desliza no menu e do seletor (de usuário, nas referências) na parte de baixo.
**Decisão:**
- **Escuro vira o padrão.** A classe `dark` entra sempre, a não ser que a escolha guardada seja "claro". O modo claro continua existindo, pelo mesmo botão do menu.
- **Preto neutro no lugar do azul-marinho** nos tons de fundo do modo escuro (`html.dark` em `globals.css`). Isto ajusta a D35; a inversão de escalas continua.
- **Cor de ação própria** (`--color-acao`, classes `bg-acao` e `text-sobre-acao`): azul da logo com texto branco, nos dois temas. Usada no marcador do menu, no botão principal de ação paga e na etapa rodando. As classes `sky` continuam para links e selos.
- **Menu lateral refeito:** telas do cliente em cima, telas da agência embaixo, e um marcador só por grupo, que desliza até o item atual (faixa que escurece até o azul, com uma barra azul na borda). O seletor de cliente desceu para o rodapé do menu e abre a lista para cima, com busca quando há mais de 6 clientes.
- **Etapas viram pastas de vidro.** O trilho de etapas (`Trilho` em `src/components/bloco.tsx`) passa a ser uma grade de pastas: aba, uma folha saindo e a frente de vidro fosco (classe `.vidro`, com `backdrop-filter`), que desfoca a folha e uma luz na cor da situação da etapa. Vale em toda tela que usa `Trilho` (Estudo e Copy).
- **Cartões** com cantos maiores (`rounded-2xl`) em `Secao`, `Bloco` e no topo do cliente.
**Descartado:**
- Campo de busca no menu, como nas referências: não existe busca global no sistema; um campo sem função enganaria.
- Cartão de "upgrade" do rodapé das referências: não há o que anunciar ali.
- Trocar as fontes: Bricolage Grotesque e IBM Plex Sans continuam (D20).
**Limite conhecido:** feito pelo código, sem ver no navegador. Só a tela Estudo e as peças comuns (menu, seções, pastas, botão de ação paga) foram tratadas; as outras telas herdam cores e cartões, mas não foram revistas uma a uma. Botões escuros antigos (`bg-zinc-900 text-white`) aparecem claros com texto escuro no tema escuro.

**Complemento da D39 (2026-11-27): pastas que abrem painel.** O Breno viu a primeira versão e pediu mudanças: a lista de seções abaixo das pastas era difícil de seguir e clicar na pasta só rolava a tela. Decisão, na tela Estudo: a lista sai; clicar na pasta abre o conteúdo dela num painel por cima da tela, com o fundo desfocado (`src/components/pastas-etapas.tsx`). A pasta aberta fica no fim do endereço (`#analise`), então recarregar mantém, "voltar" fecha e Esc fecha. As pastas passam a ter tamanho fixo (152 x 112) e quebram de linha conforme a largura, em vez de esticar. O formato da pasta segue a referência: frente recortada, mais alta do lado da aba (`clip-path`, com o contorno desenhado por cima). O número de folhas (0 a 4) cresce com o conteúdo da etapa (`folhasDe`). Os selos (`Selo`, `Pago`, `SeloSituacao` em `bloco.tsx`) ficam no estilo pedido: ícone e texto na mesma cor sobre fundo escuro da cor, sem borda. A tela Copy continua com as seções em lista (`Trilho` e `Secao`), só com as pastas e os selos novos. Em aberto: reorganizar o conteúdo de dentro de cada pasta (sub-abas em Materiais e Anúncios da Meta, ficha em Dados, resumo na Análise).

**Complemento da D39 (2026-11-27): conteúdo de dentro das pastas.** Depois de aprovar o painel, o Breno pediu a organização do conteúdo. Padrão adotado em todas as pastas do Estudo (`src/components/painel.tsx`): números no topo (`Numeros`), abas para separar o que já existe do que dá para fazer (`Abas`), cartões internos com título, apoio e selo (`Cartao`) e a explicação longa recolhida em "Como funciona" (`ComoFunciona`). Por pasta: Dados tem as abas Ficha e Editar; Materiais tem Guardados, Adicionar e Coletar fala do público; Anúncios da Meta tem Descobrir anunciantes e Buscar por nome; Sites, Evidências e Análise têm números e um cartão de ação. A lista de evidências e a visão da análise continuam as mesmas por dentro. Limite: feito pelo código, sem ver no navegador; a aba aberta não fica guardada ao fechar o painel.

## D40. Regras e compliance do cliente saem da Copy e vão para o Estudo (2026-11-28)

**Contexto:** ao começar a revisão visual da tela Copy, o Breno disse que as regras do cliente não fazem sentido lá. A Copy é a tela onde se passa a maior parte do tempo e deve ser só produção.
**Decisão:**
- **Pasta nova "Regras" no Estudo**, a segunda, logo depois de Dados, com as abas "Regras de escrita" (o método do cliente, com versões) e "Compliance". Mesmos componentes e mesmas actions de antes (`EditorMetodo`, `FormCompliance`, `salvarMetodoAcao`, `salvarCompliance`); só mudou onde se edita.
- **A Copy fica com três etapas:** Campanhas, Direção e Roteiros. No topo dela, uma linha diz a versão das regras e se há compliance, com link para a pasta do Estudo (`/clientes/[id]/estudo#regras`).
- Nada muda na direção, na escrita nem na checagem: as regras e o compliance entram do mesmo jeito.
**Descartado:**
- Aba dentro da pasta Dados: esconderia algo que pesa em todo roteiro.
- Manter um editor também na Copy: dois lugares para editar a mesma coisa.
**Limite conhecido:** a pasta Regras é numerada na sequência do Estudo (2), embora não seja um passo da pesquisa. Feito pelo código e conferido só pela resposta das páginas, sem ver no navegador.

## D41. Copy vira bancada de lotes: cada lote é um projeto com página própria (2026-11-28)

**Contexto:** o Breno definiu a Copy como a tela mais importante em uso, que não deve copiar o Estudo. Os dois casos dele (campanha nova, ou criativos com a oferta padrão) são o mesmo fluxo: pedir pautas, aprovar, escrever os roteiros das aprovadas, revisar. Pediu fluxo simples, pautas e roteiros organizados, roteiro fácil de ler e um arquivo de aprovados. Mandou três referências: documento com propriedades no topo, documento com painel lateral e tela de documentos com pastas.
**Decisão (fluxo A, escolhido entre três):**
- **A Copy lista todos os lotes do cliente** (`resumoDosLotes` em `src/lib/lotes.ts`), do mais novo ao mais antigo, cada um com o que espera decisão (pautas para decidir, aprovadas sem roteiro, roteiros a revisar) e uma barrinha por pauta aprovada. Antes a tela só mostrava o último lote; os antigos ficavam sem acesso.
- **Cada lote tem página própria**, `/clientes/[id]/copy/[loteId]`: propriedades do pedido no topo e as abas Pautas e Roteiros. Abre nos roteiros quando não há pauta para decidir.
- **O nome do lote** é a campanha (ou "Oferta padrão") e o dia do pedido (`tituloDoLote`). Não há coluna de nome.
- **"Novo lote"** fica no topo da Copy, com o mesmo formulário de pedido de antes.
- **Arquivo de roteiros aprovados por cliente**, como aba da Copy (não um arquivo geral no menu).
**Descartado:**
- Fila do que espera decisão, de qualquer lote (fluxo B): mais rápida em volume, mas perde a visão do lote, e hoje o Breno compara pautas entre si. O "aprovar e ir ao próximo" dela entra na leitura do roteiro.
- Quadro de colunas (fluxo C): roteiro não cabe em cartão e vários lotes poluem o quadro.
- Copy igual ao Estudo, com pastas que abrem painel: revisar pauta e ler roteiro são tarefas longas e pedem largura.
**Feito nesta fatia:** a lista de lotes e a página do lote, reaproveitando `ListaDirecoes`, `FormEscrita` e `ListaRoteiros` sem mudar o visual deles. O trilho de pastas saiu da Copy. Sem mudança no banco.
**A fazer, em fatias:** roteiro aberto como documento (propriedades, texto em largura de leitura, checagem, ajuste e versões ao lado, "aprovar e próximo"); aba Arquivo; "Novo lote" em passos, criando a campanha na hora; cartões de pauta no visual novo. Campanhas e aprendizado de formatos continuam como seções recolhíveis no fim da Copy até lá.
**Limite conhecido:** "o sistema aprende com os ajustes" ainda não existe; hoje só aprende a escolha de formato (D30). Feito pelo código e conferido pela resposta das páginas, sem ver no navegador.
**Superada pela D42 no mesmo dia** (a disposição; a lista de todos os lotes e o arquivo por cliente continuam valendo).

## D42. Copy em cartões de ação e pastas de materiais, tudo em painel (2026-11-28)

**Contexto:** o Breno viu a lista de lotes com página por lote (D41) e achou a disposição confusa. Pediu a disposição da referência "Docs": cartões em cima, cada um uma ação, e uma seção de pastas embaixo. Cartão e pasta abrem um painel por cima da tela, como no Estudo.
**Decisão:**
- **Três cartões de ação no topo:** "Criar campanha personalizada" (nova e cadastradas, com os materiais), "Criar pautas" (o pedido do lote, com o aprendizado de formatos) e "Criar roteiros" (um botão de escrita por lote que tenha pauta aprovada sem roteiro). O rodapé de cada cartão diz o estado, em âmbar quando algo espera o Breno.
- **Seção "Materiais" com três pastas:** Pautas (todas, agrupadas por lote; os lotes começam todos fechados, a pedido do Breno, e o selo de cada um diz o que espera decisão), Roteiros (os que ainda não foram aprovados: a revisar, reprovados e pautas sem roteiro) e Arquivados (os aprovados). Aprovar um roteiro tira ele de Roteiros e leva para Arquivados. O círculo da pasta mostra a quantidade.
- **Um painel só** (`PainelEtapas` em `src/components/pastas-etapas.tsx`, extraído do painel do Estudo), sem numeração nem "anterior e próxima", um pouco mais largo. A âncora fica no endereço (`/copy#pautas`).
- **A página por lote saiu** (`/clientes/[id]/copy/[loteId]`). O lote continua existindo como agrupamento dentro das pastas, com o nome da D41.
- **Botões principais antigos** (escuros, `bg-zinc-900 text-white`) trocados pela cor de ação em todas as telas.
**Descartado:** manter a página do lote como segundo caminho. Seriam dois lugares para a mesma coisa, e a confusão veio daí.
**Ressalva registrada:** o painel dá menos largura que uma página para ler roteiro e comparar pautas. Se incomodar no uso, o painel pode crescer ou o roteiro abrir em tela cheia.
**A fazer:** roteiro aberto como documento (propriedades, texto em largura de leitura, checagem e versões ao lado, "aprovar e próximo"); busca e filtro em Arquivados; cartões de pauta e de roteiro no visual novo (por dentro ainda são os antigos).
**Limite conhecido:** feito pelo código e conferido pela resposta das páginas, sem ver no navegador. O conteúdo de todos os painéis é montado ao abrir a tela; com muitos lotes a tela pode pesar.

**Complemento da D42 (2026-11-28): roteiro aberto como documento.** Nas pastas Roteiros e Arquivados, cada roteiro é uma linha (número, ângulo da pauta, mídia, início do gancho, versão, regras a conferir e situação). Clicar abre o roteiro por cima do painel, mais largo que ele (`Documento` em `src/components/lista-roteiros.tsx`): à esquerda, o título (o ângulo da pauta), as propriedades (lote, formato, persona, dor com a força, promessa, consciência) e o texto em largura de leitura, com os rótulos das partes como títulos pequenos e as notas de cena recolhidas; à direita, a situação, os botões (aprovar, pedir nova versão, reprovar, voltar para revisão, copiar), a checagem de regras com as falhas em destaque e a lista de versões, que troca a versão em leitura. "Aprovar e ir ao próximo" aprova e abre o roteiro seguinte do mesmo lote; há também "Anterior" e "Próximo" no topo. Esc fecha só o documento. Isto responde à ressalva da largura. As actions são as mesmas de antes (`avaliarRoteiro`, `reescreverRoteiro`). Limite: o "próximo" anda dentro do lote, não passa para o lote seguinte; feito pelo código, sem ver no navegador.

**Complemento da D42 (2026-11-28): cartões de pauta no visual novo.** Na pasta Pautas, cada pauta é uma linha fechada (`src/components/lista-direcoes.tsx`): número, o ângulo como título, persona, formato e mídia embaixo, e os selos da força da dor (forte, média, fraca), "escolher formato" quando falta e a situação. Abrir a linha mostra o gancho em destaque, a dor com a força e quantas falas do público a sustentam, a escolha do formato (o sugerido como botão principal), os demais dados em duas colunas e os botões Aprovar, Editar, Descartar e Voltar para decisão. Uma pauta aberta por vez. O corte "mostrar mais" depois das duas primeiras saiu, porque todas começam fechadas. O nome da situação "a revisar" virou "a decidir" nas pautas, para não confundir com roteiro a revisar. As actions são as mesmas.

**Correção no mesmo dia, depois de o Breno testar.** Ele não achou o botão de aprovar nem os selos de dor. Causas: os botões só existiam dentro da pauta aberta, e 68 das 74 pautas do banco são anteriores à D38, sem dor registrada, então o selo não aparecia. Mudanças: "Descartar" e "Aprovar" ficam na linha fechada de toda pauta a decidir (quando falta formato e há sugestão, "Aprovar" escolhe o formato sugerido, que aparece escrito na linha; sem sugestão, o botão é "Escolher formato" e abre a pauta); o selo de dor aparece sempre, e pauta antiga mostra "dor não registrada"; o título da pauta ocupa até duas linhas. Na lista de roteiros, o selo "a revisar" saiu (é o estado padrão da pasta) e entrou "regras ok" quando a checagem não acusa nada. No documento, os rótulos das partes perderam os colchetes e a falha de checagem virou cartão neutro com o nome da regra em âmbar. Os botões "Propor direções" e "Escrever roteiros das direções aprovadas" passaram a falar "pautas". **Ajuste seguinte do Breno, que vale sobre o parágrafo acima:** a linha da pauta fechada tem uma linha só (número, ângulo cortado, selo da dor e situação); "Descartar" e "Aprovar" saíram da linha e ficam só embaixo, na pauta aberta, que passou a mostrar também o ângulo inteiro, o formato e a mídia. Cores do selo de dor: forte vermelha, média amarela, fraca cinza (a cor é a intensidade da dor, não um sinal de bom ou ruim). A tag "a decidir" saiu das linhas de pauta (fica só no lote). **Caixa de custo:** a caixa âmbar de confirmação de gasto saiu dos formulários pagos (`BotaoComEstimativa`, `FormEscrita`, `FormColetaMeta`, `FormColetaPublico`, `RankingAnunciantes`): virou caixa neutra, com só a frase "gasta crédito" em âmbar e o botão de confirmar na cor de ação. **Formulário de pautas** (`src/components/form-direcao.tsx`) refeito: aparece direto no painel, a quantidade é um controle deslizante de 1 a 10 (antes uma lista de 6 a 10; o servidor já aceitava de 1 a 10), mídias e durações são etiquetas de marcar, a oferta é uma lista ("Oferta padrão" ou uma campanha) e o custo máximo aparece num selo ao lado do botão "Criar N pautas". Com isso o pedido de pautas passou de dois cliques (abrir e confirmar) para um: o custo fica visível antes do clique, e o botão só habilita depois de a estimativa chegar. A tela do Chat ainda tem a caixa âmbar antiga. A partir daqui a tela é conferida em navegador sem janela (Chrome com `puppeteer-core`, fora do projeto), com prints das telas e dos painéis abertos, antes de avisar que está pronto.

## D43. Três mídias: estático, carrossel e vídeo (2026-11-28)

**Contexto:** no formulário de pautas, o Breno apontou que as mídias estavam erradas: devem ser Estático, Carrossel e Vídeo. A D27 tinha quatro, separando vídeo falado de vídeo narrado.
**Decisão:**
- `MIDIAS` (`src/lib/direcao.ts`) passa a ter três valores, nesta ordem: `estatico`, `carrossel`, `video`. O Claude, na direção, e as ferramentas do chat só aceitam esses três.
- **Falado ou narrado deixa de ser mídia.** Quem diz isso é o formato de anúncio escolhido para a pauta (Falando para câmera é falado; App de Notas é narrado). No código a distinção já não mudava nada: tudo que dependia de vídeo testava só se a mídia começava com "video".
- **Nada é migrado.** Pautas e pedidos antigos continuam com `video_falado` e `video_narrado` no banco e aparecem com o nome antigo (`NOME_MIDIA`). Não há perda de informação.
**Descartado:** juntar só na tela, com um botão "Vídeo" que marcasse os dois valores antigos. O Claude continuaria escolhendo entre falado e narrado sem ninguém ver.
**Supera:** na D27, a lista de quatro mídias.
**Limite conhecido:** nenhum lote foi pedido ainda com as três mídias; a direção com o novo conjunto não foi rodada (é paga).


**Complemento da D39 e da D42 (2026-11-28): "Como funciona" vira ícone de ajuda.** A pedido do Breno, o bloco recolhível "Como funciona" saiu do fim dos painéis, no sistema inteiro (5 painéis do Estudo e 3 da Copy). No lugar, um ícone cinza de interrogação ao lado do título do painel: passar o mouse, focar ou tocar abre uma caixinha com a mesma explicação (`Ajuda` em `src/components/painel.tsx`; o texto vai na propriedade `ajuda` do item do painel, `ItemPainel` em `src/components/pastas-etapas.tsx`). O componente `ComoFunciona` deixou de existir. Painéis que não tinham explicação (Dados, Evidências, Pautas, Roteiros, Arquivados) seguem sem ícone.

## D44. Excluir lotes, pautas e roteiros, de verdade (2026-11-28)

**Contexto:** a Copy passou a mostrar todos os lotes (D41), inclusive os de teste e os feitos com regras que já mudaram. O Breno pediu a opção de excluir pautas e roteiros antigos.
**Decisão:**
- **Exclusão de verdade, em três níveis** (`excluirLote`, `excluirPauta`, `excluirRoteiro` em `src/app/acoes-criativos.ts`). Lote: apaga o lote, as pautas e os roteiros dele. Pauta: apaga a pauta e os roteiros dela. Roteiro: apaga todas as versões; a pauta continua aprovada e volta a ficar sem roteiro. O banco leva junto o que depende (`ON DELETE CASCADE` de `direcoes` para `lotes` e de `roteiros` para `direcoes`).
- **Botão discreto, em texto cinza, no fim de cada item aberto** (`BotaoExcluir` em `src/components/botao-excluir.tsx`): no fim do lote, na pasta Pautas; no fim da pauta aberta, à direita, longe do "Aprovar"; no fim da coluna do documento do roteiro. Fica vermelho só ao passar o mouse.
- **Confirmação que diz o que some** ("Excluir o lote X? Apaga 6 pautas e 0 roteiros. Não dá para desfazer.").
- **Não exclui com execução rodando no cliente:** uma escrita em andamento gravaria em linhas que sumiram.
**Descartado:**
- Ocultar com opção de restaurar: reversível, mas o lixo continuaria no banco, a tela ganharia mais um estado, e "arquivar" já é o nome da pasta dos aprovados.
- Excluir só o lote inteiro: não deixaria tirar uma pauta ruim de um lote bom.
**Consequências aceitas:** não tem desfazer. Pauta excluída sai do aprendizado de formatos (D30), que conta as pautas aprovadas. O registro de custo na tela Execuções continua; só o conteúdo some.
**Fora disto:** o Chat continua sem ferramenta que exclua dados (D33).
**Limite conhecido:** conferido por print que os três botões existem, que a confirmação traz o texto certo e que recusar não apaga nada. A exclusão em si não foi executada, para não apagar dados reais; a primeira exclusão do Breno é o teste.

## D45. Estudo simplificado: coletar e analisar em cartões, três pastas (2026-11-28)

**Contexto:** o Breno achou o Estudo bagunçado: materiais junto com a coleta de fala, e pastas usadas para ações. A regra dele: pasta é para guardar, cartão é para fazer. Pediu simplificar, mesmo mudando como se coleta e se guarda. Três caminhos foram mostrados; ele escolheu o primeiro, com uma pasta Cliente única em abas.
**Decisão (o alvo):**
- **Dois cartões de ação:** "Coletar pesquisa" (uma linha por fonte: sites e notícias, anúncios da Meta, YouTube, Reclame Aqui, Google; cada uma com o que já foi coletado e a data) e "Analisar".
- **Três pastas, na seção "Base do cliente":** Cliente (abas Dados, Regras e Arquivos), Evidências e Análise (o resultado, para consulta). Isto supera a pasta Regras separada da D40 e as sete pastas numeradas da D39.
- **A extração deixa de ser um passo:** o que entra, por coleta ou por upload, é minerado na mesma execução.
- **Os endereços das fontes ficam guardados no cliente** (página do Reclame Aqui, link do Google, termos do YouTube), para coletar de novo com um clique, e várias fontes podem ser marcadas e rodadas juntas.
- **A análise avisa quando há evidência nova** e pode rodar ao fim da coleta.
**Descartado:**
- Um botão "Pesquisar tudo": o mais simples, mas gasta mais por rodada e o sistema teria de escolher sozinho de quais anunciantes coletar; a pesquisa ainda está sendo calibrada.
- Só reorganizar a tela em 4 cartões e 5 pastas: organiza, mas mantém os dois passos da fala e 9 itens.
- Análise só como cartão: o resultado mais consultado do Estudo ficaria dentro de um botão de rodar.
**Feito nesta fatia (só a tela, sem mudar o processo):** a tela nova com os dois cartões e as três pastas, usando o mesmo componente da Copy (`Bancada`, antes `BancadaCopy`). As fontes abrem os formulários de antes, um por vez. O link da Copy para as regras abre a pasta Cliente já na aba Regras (`#cliente:regras`).
**A fazer, em fatias:** extração automática na coleta e no upload; endereços guardados no cliente e marcar várias fontes de uma vez (muda o banco); análise ao fim da coleta.
**Limite conhecido:** nesta fatia a fala coletada ainda vira arquivo e ainda pede "Extrair evidências" na aba Arquivos; o cartão de coleta avisa quando há arquivo sem extrair. Conferido por print; nenhuma coleta foi rodada pela tela nova.

**Complemento (2026-11-28): extração automática.** O limite acima foi resolvido. O Breno confirmou a primeira das fatias que faltavam.
- **O que mudou:** ao terminar a coleta do YouTube, do Reclame Aqui ou do Google, e ao guardar um arquivo ou texto na pasta Cliente, a extração das evidências começa sozinha, como uma execução própria (`extracao_material`, com o passo a passo e o botão Parar de sempre). O texto bruto continua guardado na aba Arquivos.
- **Custo antes de rodar:** como a extração é paga (API do Claude), cada formulário mostra o máximo antes do clique. No Reclame Aqui e no Google, a soma da coleta (Apify) com a extração. No YouTube, a coleta segue grátis, mas a fonte passou a ser marcada como paga por causa da extração. No upload, o botão virou "Guardar e extrair evidências", com o máximo ao lado (pelo tamanho do texto colado ou do arquivo TXT, MD ou CSV; em PDF e DOCX, pelo limite de um material, porque o tamanho só é conhecido depois de ler).
- **Quando a extração não começa** (outra execução rodando, ou sem a chave do Claude): o arquivo fica guardado, marcado como "sem extrair", com o botão "Extrair evidências". O mesmo vale para extração parada ou com erro. As coletas de fala agora exigem a chave do Claude.
- **Material de campanha** não mudou: entra inteiro no lote, sem extração.
- **No chat:** `coletar_youtube` passou a pedir confirmação (antes era grátis) e a estimativa de `iniciar_coleta_publico` soma a extração. O material guardado pelo chat continua sem extração automática; lá a extração é uma ação à parte.
- **Descartado:** uma caixa "extrair ao terminar" para desligar em cada coleta. É mais um controle numa tela que está sendo simplificada, e arquivo sem extração não entra na análise.
- **No código:** `abrirExtracao` e `PRECO_EXTRACAO` em `src/lib/material.ts`; `executarColetaPublico` devolve o id do material; a rota de upload e as actions `coletarYoutubeAcao` e `iniciarColetaPublico` encadeiam a extração.
- **Não testado:** nenhuma coleta nem upload foi rodado depois da mudança, porque são pagos. Conferido por print (formulários e custos), typecheck e lint.
- **Ainda a fazer:** endereços guardados no cliente e várias fontes de uma vez; análise ao fim da coleta.

**Complemento (2026-11-28): endereços guardados e várias fontes de uma vez.** Segunda das fatias que faltavam, confirmada pelo Breno.
- **O que mudou na tela:** no cartão "Coletar pesquisa", YouTube, Reclame Aqui, Google e Sites e notícias viraram linhas com caixa de marcar. O Breno marca as que quer e clica uma vez em "Coletar as N fontes marcadas". Cada linha marcável mostra o custo máximo dela, e o total aparece ao lado do botão. Fonte sem termo ou endereço não pode ser marcada e diz o que falta.
- **Endereços guardados:** os termos do YouTube e os endereços do Reclame Aqui e do Google ficam no cliente (coluna nova `clientes.fontes_coleta`, migração `fontes_coleta`). São guardados ao sair do campo e ao coletar. Da próxima vez os campos já vêm preenchidos.
- **Como roda:** cada cliente só tem uma execução por vez, então as fontes marcadas viram uma fila, nesta ordem: YouTube, Reclame Aqui, Google, Sites e notícias (a fala do público primeiro, a mais longa por último). Cada passo abre a própria execução, com custo, passo a passo e botão Parar, e a extração das falas entra logo depois da coleta de cada fonte. Erro num passo não cancela os seguintes; "Parar" cancela o resto da fila; a fila também para se outra execução do cliente for iniciada no meio.
- **Anúncios da Meta ficaram fora da fila,** numa seção "Com escolha manual": é o Breno quem escolhe de quais anunciantes coletar (mesmo motivo do "Pesquisar tudo" descartado acima).
- **Um clique, sem segunda confirmação:** o custo de cada fonte e o total ficam visíveis antes do clique, como em "Criar pautas" (D42).
- **Descartado:** criar todas as execuções da fila de uma vez (apareceriam várias "rodando" e o Parar de uma que ainda não começou não faria nada); um botão "Salvar endereços" por fonte (mais um controle; guardar ao sair do campo resolve).
- **Limite conhecido:** a fila vive na memória do servidor. Se o servidor for reiniciado no meio, os passos que ainda não começaram não rodam (o que já rodou fica guardado). A tela não mostra o que está na fila, só o passo que está rodando.
- **No código:** `src/lib/fontes-coleta.ts` (tipos e limpeza), `src/lib/coleta-fila.ts` (`rodarFila`), `src/app/acoes-coleta.ts` (`salvarFontesColeta`, `coletarFontes`), `src/components/painel-coleta.tsx`. Saíram `form-youtube.tsx` e `form-coleta-publico.tsx`. As actions antigas (`iniciarColetaWeb`, `coletarYoutubeAcao`, `iniciarColetaPublico`) continuam, usadas pelo chat.
- **Não testado:** nenhuma coleta foi rodada pela fila, porque são pagas. Conferido por print no cliente de teste: marcar, custos, total, e os termos voltando preenchidos depois de recarregar. Typecheck e lint limpos.
- **Ainda a fazer:** análise ao fim da coleta.

**Complemento (2026-11-28): análise ao fim da coleta.** Última fatia da D45. Dois caminhos foram mostrados (rodar sempre sozinha, ou só avisar); o Breno escolheu o recomendado.
- **Decisão:** uma caixa "Analisar ao terminar" ao lado do botão de coletar, **desmarcada por padrão**. Marcada, a análise entra como último passo da fila e lê todas as evidências do cliente, inclusive as que acabaram de entrar. Não fica guardada: a cada coleta começa desmarcada.
- **Custo:** aparece ao lado da caixa ("mais cerca de US$ x") e entra no total. É estimativa, não teto: a entrada da análise depende do que a coleta trouxer. A conta soma à entrada de hoje uma folga por fonte marcada (`TOKENS_NOVOS_ANALISE` em `src/lib/fontes-coleta.ts`). A saída continua limitada pelo máximo de tokens da análise.
- **Quando não roda:** se o Breno parar qualquer passo da fila, se outra execução do cliente começar no meio, ou se não houver nenhuma evidência. Se uma coleta der erro, a análise roda mesmo assim, com o que houver.
- **Descartado:** analisar sempre ao fim de toda coleta (gasto automático numa pesquisa que ainda está sendo calibrada, e muitas vezes o Breno quer coletar mais uma fonte antes).
- **O aviso de análise desatualizada** (cartão "Analisar" e pasta Análise em âmbar quando há evidência nova) já existia e continua.
- **Não testado:** nenhuma fila com análise foi rodada, porque é paga. Conferido por print, typecheck e lint.
- **Com isto a D45 está completa.**

## D46. O Claude busca as fontes da coleta; o Breno só confere (2026-11-28)

**Contexto:** com a D45 pronta, o Breno não gostou de ter de digitar os termos do YouTube e os endereços do Reclame Aqui e do Google: "ele tem que buscar tudo isso pra mim e não só mapear o que eu entreguei pronto". O sistema já tem nome, site, o que vende, concorrentes e público do cliente.
**Decisão:** um botão "Buscar as fontes com o Claude" no topo do cartão "Coletar pesquisa". Uma execução paga (`preparo_fontes`, Sonnet 5.5 com busca na web, até 8 buscas, teto de US$ 0,40) lê os dados do cliente e preenche `clientes.fontes_coleta`: de 3 a 5 termos do YouTube escritos como o público pesquisa, a página do cliente e de até 4 concorrentes no Reclame Aqui e, só para negócio com endereço físico, os links do Google Maps. Os campos continuam visíveis e editáveis; o Breno confere, marca e coleta. A tela mostra quando o Claude preencheu e o resumo dele (o que achou, o que ficou de fora, onde teve dúvida).
**Travas no código:**
- Endereço só é aceito se apareceu num resultado de busca da própria execução. O que o modelo montar ou adivinhar é descartado, com aviso nos eventos. No Reclame Aqui, o endereço é refeito pelo código a partir do nome da empresa visto nos resultados.
- O que foi encontrado substitui o campo; campo sem achado fica como estava (o que o Breno digitou não some).
- Cadastro sem concorrentes: os nomes encontrados entram no campo Concorrentes do cliente (as outras coletas também usam). Cadastro com concorrentes não é alterado.
- Exige "o que vende" preenchido.
**Descartado:**
- Tudo automático na coleta (o Claude busca e a coleta roda sem parar): um link errado, de empresa de nome parecido, viraria coleta paga da empresa errada, com as falas dela nas evidências e na análise. Fica como evolução quando o preparo estiver calibrado; a mudança é pequena.
- Preparar ao cadastrar o cliente: gasta em todo cadastro, mesmo sem coleta, e refaz a cada edição.
**Limite conhecido:** link exato do Google Maps raramente aparece em resultado de busca; esse campo deve vir vazio na maioria das vezes. Os anúncios da Meta seguem com escolha manual.
**No código:** `src/lib/preparo-fontes.ts` (`executarPreparoFontes`, `PREPARO_FONTES`), action `iniciarPreparoFontes` em `src/app/acoes-coleta.ts`, botão em `src/components/painel-coleta.tsx` (o painel remonta pela `key` quando o guardado muda).
**Não testado:** nenhuma execução real foi rodada. Conferido por print, typecheck e lint.

**Complemento da D46 (2026-11-28): primeira rodada real e correção.** O Breno rodou o preparo no UOL Host. Primeira rodada (US$ 0,18): 5 termos do YouTube, Reclame Aqui vazio. As buscas acharam as quatro empresas, mas o modelo repetiu buscas e não entregou endereço, porque viu links de reclamações e não o da página da empresa. Correção: o modelo pode entregar qualquer endereço da empresa que veio na busca (o código tira o nome e monta a página), e, se o endereço não servir, o código procura a empresa pelo nome nos resultados. Segunda rodada (US$ 0,13, 5 buscas): 5 termos e as 4 páginas (UOL Host, Hostinger, Locaweb, HostGator). Sobra um defeito pequeno: a primeira busca ainda é repetida.

## D47. "Montar o estudo": do cadastro à análise com uma conferência (2026-11-28)

**Contexto:** o Breno perguntou se, num cliente novo, bastaria preencher os dados para "a mágica acontecer". O fluxo tinha cinco passos (dados, buscar fontes, conferir, marcar e coletar, analisar). Ele também perguntou se mais fontes de dados melhorariam a análise; a resposta foi que só três acrescentam um tipo novo de informação (comentários nos anúncios, desempenho do próprio cliente, transcrição dos vídeos dos anúncios) e que ainda não foi medido se a análise é o gargalo. Decidiu-se fazer primeiro o fluxo, com as fontes que já existem.
**Decisão:** o fluxo de cliente novo passa a ser: preencher os dados, clicar em "Montar o estudo", conferir e confirmar.
- **"Montar o estudo"** é o botão do preparo das fontes (D46) enquanto o cliente nunca foi preparado; depois vira "Buscar as fontes de novo".
- **Tela de conferência:** quando o preparo termina e nenhuma coleta começou depois, o cartão "Coletar pesquisa" abre com tudo o que dá para coletar já marcado, a análise marcada no fim, o custo de cada fonte e o total, e o botão "Confirmar e montar o estudo". O Breno abre uma fonte para corrigir, desmarca o que não quiser e confirma. A fila (D45) coleta, extrai e analisa.
- **Anúncios da Meta entram na fila** (linha "Anúncios da Meta: cliente e concorrentes"): o próprio cliente e os concorrentes do cadastro, buscados pelo nome, com o teto de sempre. A descoberta por tema, com o ranking, continua à parte, mais abaixo. Isto supera a parte da D45 que deixava a Meta fora da fila.
- **A conferência fica:** sem ela, uma empresa de nome parecido viraria coleta paga errada e contaminaria a análise.
**Descartado:** rodar tudo sem parar depois do cadastro (mesmo risco da D46); construir já as fontes novas (primeiro o fluxo; depois as três que acrescentam informação nova, uma por vez, comparando as análises).
**Custo:** no UOL Host, com 5 fontes e a análise, a tela mostra cerca de US$ 4,38 no pior caso (YouTube 0,89, Reclame Aqui com 4 empresas 1,36, Meta 0,40, sites e notícias 1,00, análise 0,74). Os máximos das falas são dominados pela saída mais longa possível da extração; o gasto real costuma ser bem menor.
**A fazer (combinado, ainda não construído):** organizar o cartão em três grupos (o que o público diz, o que o mercado promete, contexto), partindo "Sites e notícias" nas suas partes, tirando a etapa de falas pela navegação (repete as fontes de fala) e fazendo a coleta repetida substituir os trechos antigos; depois, as três fontes novas.
**No código:** `montagem` na tela do Estudo e em `PainelColeta`; passo `meta` em `src/lib/coleta-fila.ts`; `anunciantesDoCadastro` em `src/lib/fontes-coleta.ts`.
**Não testado:** a fila completa nunca foi rodada (é paga). Conferido por print nos dois estados (cliente sem preparo e cliente preparado), typecheck e lint.

## D48. Coleta organizada em três grupos; "Sites e notícias" partida em quatro (2026-11-28)

**Contexto:** o Breno achou as coletas bagunçadas: "Sites e notícias" coletava o site do cliente e os concorrentes de novo, sem ficar claro o quê. A linha escondia cinco coisas num botão de US$ 1,00; a etapa de falas pela navegação repetia as fontes de fala; os concorrentes eram descobertos em três lugares (cadastro, preparo das fontes e a etapa de concorrentes); e cada rodada somava trechos repetidos aos antigos. Três caminhos foram mostrados; ele escolheu organizar por pergunta.
**Decisão:** o cartão "Coletar pesquisa" tem três grupos, cada linha marcável e com custo próprio:
- **O que o público diz:** comentários do YouTube, Reclame Aqui, avaliações do Google.
- **O que o mercado promete:** site do cliente, sites dos concorrentes, anúncios da Meta.
- **Contexto:** notícias, mercado e tendências.
Junto com isso:
- **"Sites e notícias" virou quatro partes** (site do cliente, sites dos concorrentes, notícias, mercado). As marcadas rodam numa execução só. Cada parte soma US$ 0,30 ao teto, até o limite de US$ 1,00 por coleta, que continua.
- **A etapa "Falas do público" pela navegação saiu.** YouTube, Reclame Aqui e Google trazem dezenas de falas reais; a navegação trazia meia dúzia. Isto supera a ordem de etapas da D27.
- **Concorrentes vêm de um lugar só:** o cadastro (que o preparo das fontes, D46, preenche quando está vazio). A parte "Sites dos concorrentes" lê os do cadastro; só procura por conta própria se não houver nenhum.
- **Coletar de novo substitui.** Numa parte da navegação, os trechos antigos dela saem quando os novos chegam. Numa fonte de fala, as coletas anteriores da mesma fonte saem, com as evidências, quando a extração da nova termina bem. O que o Breno subiu por upload nunca é apagado por isso. **Os anúncios da Meta ainda somam** (não substituem): a coleta é por anunciante e a escolha manual pelo ranking usa a mesma tabela.
**Descartado:** só renomear a linha (mantém o botão único e os três lugares de concorrentes); um botão "pesquisar tudo" (já descartado na D45).
**Sugestões de fontes novas levantadas e não construídas:** comentários nos anúncios e nas redes, transcrição dos vídeos dos anúncios, página de destino dos anúncios, desempenho do próprio cliente na análise, perguntas do Google, Google Trends, marketplaces, apps, Consumidor.gov.br, Reddit. Avaliação dada ao Breno: só três acrescentam um tipo novo de informação (comentários nos anúncios, desempenho do próprio cliente, transcrição dos vídeos), e ainda não foi medido se a análise é o gargalo. Ficam para depois do primeiro teste completo do fluxo.
**No código:** `GRUPOS_FONTE` e `CHAVES_WEB` em `src/lib/fontes-coleta.ts`; `CATEGORIAS`, `tetoDaColetaWeb` e `parametros.categorias` em `src/lib/coleta-web.ts`; `substituirColetasAnteriores` em `src/lib/material.ts`. A coleta de sites iniciada pelo chat (`iniciarColetaWeb`) roda as quatro partes.
**Não testado:** nenhuma coleta foi rodada depois da mudança. Conferido por print, typecheck e lint.

## D49. Primeiro teste completo do "Montar o estudo" e as correções (2026-11-28)

**O teste:** o Breno rodou a fila completa no UOL Host, depois de apagar as 222 evidências, as 3 análises e os 2 arquivos de fala antigos dele (cópia em `data/banco-copia-2026-11-28-antes-limpeza`; execuções e outros clientes mantidos). Seis passos em 9 minutos, sem travar: YouTube (1.024 comentários de 28 vídeos, 54 evidências, US$ 0,52), Reclame Aqui (9 reclamações, 16 evidências, US$ 0,08 de extração), anúncios da Meta (83 anúncios de 3 anunciantes, US$ 0,05), navegação (31 trechos, 21 conferidos, US$ 0,88) e análise (184 evidências: 5 personas, 8 dores, 9 desejos, 8 objeções, 8 reclamações, 4 concorrentes, 22 frases; US$ 0,47). Total perto de US$ 2,15, contra cerca de US$ 4,29 de pior caso mostrado na tela. O Breno achou a análise boa.
**Quatro problemas apareceram.** O Breno pediu para resolver todos, um de cada vez, antes de usar com clientes.

**1. Reclame Aqui dos concorrentes voltou vazio (corrigido, não testado).** Causa vista no log da Apify: com vários endereços numa execução, o coletor lê a primeira empresa e encerra sem erro. Correção: uma execução do coletor por endereço (`executarColetaPublico`). O Google continua numa execução só.

**2. O site do cliente não pôde ser lido (em aberto, aguardando escolha).** A ferramenta de leitura do Claude recusou o endereço do UOL Host (`url_not_allowed`) e a coleta usou sites de review como fonte secundária. O Breno foi claro: o sistema tem de ler qualquer site que o cliente mandar. Caminhos apresentados: leitor próprio em camadas (leitura direta pelo servidor, depois um coletor com navegador e proxy, depois aviso com pedido de texto colado), só o coletor pago, ou manter a ferramenta com saída manual.

**3. Locaweb ficou sem anúncios (corrigido, não testado).** Causa: a coleta pelo nome é uma busca por palavra no texto dos anúncios; os anúncios da própria Locaweb não citam o nome, e vieram 5 anúncios de outras páginas. Correção: o preparo das fontes (D46) passa a achar a página do Facebook do cliente e de cada concorrente (uma busca por empresa; só vale endereço que apareceu na busca), guardada em `clientes.fontes_coleta.meta.paginas`, e a coleta da Meta lê os anúncios da página (`startUrls` do coletor). Sem página encontrada, cai na busca pelo nome, e a tela avisa. Por causa da busca a mais, o preparo passou de 8 para 12 buscas e de US$ 0,40 para US$ 0,60 de teto.

**4. Custo do Reclame Aqui gravado como US$ 0,00 (corrigido, não testado).** Causa: a Apify fecha a conta alguns segundos depois do fim, e a leitura veio zerada (o valor real foi US$ 0,15). Correção: vale o maior entre o valor lido e o preço dos itens recebidos.

**Achado para depois:** o coletor de anúncios da Meta tem a opção `transcribeVideos` (transcrição e os 3 primeiros segundos falados). Isso torna barata de construir a fonte "transcrição dos vídeos dos anúncios", uma das três que acrescentam informação nova à análise.
**Não testado:** as correções 1, 3 e 4 só se confirmam numa coleta paga. Para ver a 3, é preciso rodar "Buscar as fontes de novo" antes.

## D50. Leitor de sites do próprio sistema, em camadas (2026-11-28)

**Contexto:** no primeiro teste completo (D49), a ferramenta de leitura do Claude recusou o site do UOL Host e a coleta usou sites de review no lugar. O Breno: "o sistema tem que ser capaz de ler qualquer site e extrair o conteúdo do estudo; imagina se o cliente me manda um site e eu não consigo extrair". Três caminhos foram mostrados; ele escolheu o leitor próprio em camadas.
**Decisão:** a leitura de páginas sai da ferramenta do Claude (`web_fetch`) e passa para o sistema (`src/lib/leitor-site.ts`, `lerPagina`):
1. **Leitura direta pelo servidor.** Grátis. Lê a codificação da página (muito site brasileiro ainda usa ISO-8859-1), tira o texto e a lista de links.
2. **Se o site bloquear ou a página vier quase sem texto** (menos de 500 caracteres, sinal de página montada por JavaScript): o Website Content Crawler da Apify (`apify/website-content-crawler`), com navegador de verdade e proxy. Cobrado pelo uso da plataforma, na casa de centavos por página, com teto de US$ 0,10 por leitura; o gasto entra no custo e no teto da coleta.
3. **Se as duas falharem,** o passo a passo mostra o motivo de cada uma, e a saída é colar o texto na pasta Cliente, aba Arquivos.
**Como entra na coleta:** o Claude continua decidindo o que ler, mas chama a ferramenta `ler_pagina`, que é do sistema: recebe o texto (cortado em cerca de 24 mil caracteres) e a lista de links da página, para ir a preços, planos, sobre e depoimentos. A busca continua sendo a ferramenta de servidor do Claude. O sistema guarda o texto inteiro de cada página lida, e é nele que os trechos são conferidos. O limite de 4 páginas por parte continua; o número de voltas por parte passou de 4 para 8, porque cada leitura é uma volta.
**Descartado:** sempre pelo coletor pago (paga em todo site, inclusive nos que abrem de graça, e é mais lento); manter a ferramenta do Claude e só avisar quando falhar (não resolve).
**Limite conhecido:** página atrás de login ou com captcha pesado não abre em nenhuma camada. O sistema só lê endereços públicos da web (recusa localhost e rede interna).
**Conferido sem custo:** a leitura direta abre o site do UOL Host (o que a ferramenta do Claude recusou), o da Hostinger e o da Locaweb, com texto e links.
**Testado em 2026-11-28 (UOL Host, partes "Site do cliente" e "Sites dos concorrentes"):** 43 segundos, US$ 0,37 (teto de US$ 0,60). O site do cliente foi lido direto (página inicial, hospedagem e criador de sites): 12 trechos, com promessa, preços dos planos, cupom e 6 depoimentos de clientes. Dos concorrentes: Hostinger (agora na versão brasileira, em reais), Locaweb e HostGator, 9 trechos. Os 21 trechos foram conferidos no texto (no teste anterior, com a ferramenta do Claude, eram 21 de 31 e o site do cliente não abriu). Todas as páginas abriram pela leitura direta.
**Ainda não testado:** a camada do navegador pago, porque nenhum site do teste precisou dela.

**Complemento da D49 (2026-11-28): testes das correções 1, 3 e 4,** autorizados pelo Breno. Reclame Aqui: 36 reclamações das 4 empresas (antes, só a do cliente), 36 evidências conferidas, custo gravado US$ 0,60 (antes, US$ 0,00). Preparo das fontes (US$ 0,18): achou a página do Facebook do UOL Host e da Locaweb; não entregou as de Hostinger e HostGator, por parecerem globais, e essas seguem pela busca por nome. Meta: a leitura pela página trouxe 27 anúncios do UOL Host; a página `facebook.com/locaweb` devolveu 0 anúncios ativos, e não foi confirmado se a Locaweb não tem anúncio ativo nessa página ou se anuncia por outra. Gasto dos testes, com o do leitor de sites: US$ 1,46.

## D51. Fontes novas da análise, uma por vez: 1. transcrição dos vídeos dos anúncios (2026-11-28)

**Contexto:** das fontes levantadas na D48, três acrescentam um tipo de informação que a análise ainda não tem: a fala dos vídeos dos anúncios, os comentários nos anúncios e o desempenho dos anúncios do próprio cliente. O Breno pediu as três. Ordem combinada: da mais barata e simples para a que mais depende de fora.
**Decisão (fonte 1):** a coleta de anúncios da Meta por anunciante passa a pedir a transcrição dos vídeos ao próprio coletor (`transcribeVideos`, que já existia no ator). A fala entra no trecho da evidência ("Fala do vídeo: ...", até 1.500 caracteres) e em `metadados.transcricao`; os 3 primeiros segundos falados vão para `metadados.ganchoFalado` e para a nota da evidência. Antes, a análise lia só a legenda: metade do anúncio ficava de fora, e era a metade onde está o gancho.
- **Anúncio já guardado sem transcrição** ganha a fala na próxima coleta, sem virar evidência nova.
- **Anúncio só com vídeo, sem legenda,** agora entra (antes era descartado por não ter texto).
- **A análise foi avisada:** as instruções dizem que "Fala do vídeo" é o que o anúncio diz em voz alta e que a saturação deve olhar os ganchos e as promessas falados.
- **A descoberta por tema não transcreve** (só serve para montar o ranking).
**Custo:** o coletor cobra US$ 0,001 por "dado adicional"; assumindo um por anúncio transcrito, 30 anúncios custam US$ 0,03 a mais por anunciante. A estimativa por anunciante passou de US$ 0,02 para US$ 0,05; os tetos (US$ 0,10 por anunciante, US$ 1,00 por coleta) não mudaram. **O preço exato por transcrição ainda não foi conferido numa execução real.**
**Descartado:** transcrever por um serviço à parte (mais uma chave, mais um passo, e o coletor já entrega).
**Testado em 2026-11-28 (UOL Host, 4 anunciantes):** 37 dos 82 anúncios guardados ganharam a fala do vídeo. Custo US$ 0,05, igual ao de antes: a Apify registrou zero eventos de "dado adicional", ou seja, a transcrição não foi cobrada à parte nesta execução. O preço não mudou; o que mudou foi o tempo: a coleta levou 12 minutos (antes, 2), porque o coletor transcreve vídeo por vídeo.
**Dois pontos de qualidade vistos no teste:** a busca pelo nome "Hostinger" traz anúncios em inglês da página global, que aparecem no Brasil; e a transcrição erra palavras em alguns vídeos (é automática). Nenhum dos dois foi tratado.
**A fazer:** 2. comentários nos anúncios; 3. desempenho do próprio cliente dentro da análise.

## D52. Fontes novas da análise: 2. comentários do Instagram, no lugar dos comentários de anúncio (2026-11-28)

> **Parte superada pela D55 (2026-11-28):** a fonte "Comentários do Instagram" foi retirada do sistema depois do teste. A pesquisa sobre comentários de anúncio e o que ficou para quando houver conta real continuam valendo.

**Contexto:** a segunda fonte pedida eram os comentários nos anúncios. O Breno pediu uma pesquisa de como consegui-los. Nenhum cliente compartilhou ainda a conta de anúncios com a AdBoltz.
**O que a pesquisa mostrou:**
- **Anúncios do próprio cliente:** a API oficial da Meta informa o post por trás de cada anúncio (`effective_object_story_id`, `effective_instagram_media_id`) e deixa ler os comentários. É grátis, mas exige que o cliente compartilhe a conta de anúncios e a página. Anúncios de Stories e de catálogo não têm post comentável. A combinação exata de permissões no lado do Facebook não foi confirmada; só com conta real.
- **Anúncios dos concorrentes:** a Biblioteca de Anúncios não entrega o post por trás do anúncio, e a maioria são posts que nem aparecem na página. Não há caminho confiável.
- **Alternativa para concorrentes:** os comentários dos posts e reels públicos dos perfis. Parte dos anúncios são posts impulsionados, que ficam no perfil.
- **Descartados:** a Content Library da Meta (até onde se sabe, restrita a pesquisa acadêmica) e ferramentas de espionagem de anúncios (não foi confirmada nenhuma com busca em comentários e API; seria assinatura e mais uma dependência).
- **O que já funciona sem construir nada:** copiar os comentários dos anúncios no Gerenciador e subir como "Falas do público".
**Decisão:** construir agora a alternativa (comentários do Instagram do cliente e dos concorrentes) e deixar os comentários dos anúncios do próprio cliente para quando houver conta e página compartilhadas, junto com a terceira fonte (desempenho), que depende do mesmo acesso.
- **Fonte nova "Comentários do Instagram"** no grupo "O que o público diz": os 8 posts e reels mais recentes de cada perfil, até 30 comentários por post (ajustável até 100), sem as respostas. Coletor `supreme_coder/instagram-comments-scraper`, US$ 0,001 por comentário no plano grátis, uma execução por perfil. Vira arquivo de falas do público e a extração roda em seguida, como nas outras fontes de fala.
- **Filtro antes da extração:** sai comentário do próprio perfil, repetido, com menos de 12 letras ou só de emoji e marcação de amigo.
- **O "Buscar as fontes" acha os perfis** do cliente e dos concorrentes (só vale o que apareceu na busca). Passou para até 14 buscas e teto de US$ 0,75.
- **Facebook ficou de fora desta fatia:** exigiria dois coletores (listar posts, depois comentários) e o público brasileiro comenta mais no Instagram. Entra depois, se o Instagram render.
**Limites conhecidos:** mistura comentário de anúncio com comentário de post comum; rende menos por comentário que o Reclame Aqui; o coletor não documenta os campos de saída, então a leitura aceita os nomes mais comuns e o passo a passo mostra os campos recebidos na primeira execução.
**Para o Breno incluir no onboarding:** pedir ao cliente o compartilhamento da página, além da conta de anúncios.
**Testado em 2026-11-28 (UOL Host):** a coleta leu 3 perfis (@uolhost, @locaweb, @hostgatorbrasil) em 53 segundos por US$ 0,10, e a extração tirou 18 evidências (18 conferidas) por US$ 0,07. A leitura dos campos do coletor funcionou de primeira. **O rendimento foi baixo:** os 8 posts mais recentes dos três perfis tinham poucos comentários, e parte era elogio de evento ou divulgação. O que serviu foi reclamação de atendimento, a mesma dor que o Reclame Aqui já mostra com mais volume. Ajuste depois do teste: de 8 para 15 posts por perfil e de 30 para 20 comentários por post (o preço é por comentário). **Avaliação honesta:** em nicho de serviço como hospedagem, o Instagram da marca acrescenta pouco; deve render mais em nicho de consumo, com muito comentário por post. Não foi testado em outro nicho.
**A fazer:** 3. desempenho do próprio cliente na análise e comentários dos anúncios do próprio cliente, quando houver conta real.

## D53. Preparo das fontes em duas etapas, uma empresa por vez (2026-11-28)

**Contexto:** ao incluir o Instagram, o preparo das fontes (D46) falhou no teste: numa conversa só com todas as buscas, o modelo repetiu as do Reclame Aqui e estourou o limite antes de procurar Facebook e Instagram (US$ 0,27 gastos, nenhuma rede encontrada). Já tinha repetido buscas nas rodadas anteriores.
**Decisão:** o preparo passa a ter duas etapas.
1. **Plano:** uma chamada devolve os termos do YouTube, a lista de concorrentes (com busca só se o cadastro tiver menos de três) e se o negócio tem endereço físico.
2. **Uma conversa curta por empresa** (o cliente e até 4 concorrentes): até 3 buscas e 2 leituras de página. O Claude abre o site oficial com o leitor do sistema (D50, só a leitura direta, grátis), que devolve os links de redes sociais da página; busca o Reclame Aqui; e só busca as redes se o site não as trouxer.
- **A trava continua,** agora por empresa: endereço só vale se apareceu numa busca ou num link de página lida naquela conversa.
- **Se o teto cortar no meio,** o que já foi achado é guardado e a tela diz quantas empresas ficaram sem busca.
- **Páginas do Facebook antigas** de empresas que desta vez ficaram sem achado são mantidas.
**Correção no leitor de sites, achada neste teste:** ele descartava link sem texto, e os links de redes sociais no rodapé são ícones. Agora o link sem texto vale pelo rótulo ou pelo domínio, e os de redes sociais vão para o começo da lista, para não caírem no corte de 60 links.
**Testado em 2026-11-28 (UOL Host), antes da correção do leitor:** 76 segundos, US$ 0,45: 5 termos, 4 páginas do Reclame Aqui, 3 perfis do Instagram (@uolhost, @locaweb, @hostgatorbrasil) e 3 páginas do Facebook (inclusive a da Hostinger no Brasil, que a versão anterior não tinha entregado). O Instagram da Hostinger ficou de fora porque só apareceu o perfil global. Ficou mais caro que antes (US$ 0,13 a 0,18), porque busca mais coisas, mas entregou tudo.
**Não testado:** o preparo depois da correção do leitor (deve gastar menos buscas, porque os sites do UOL Host, da Hostinger e da Locaweb trazem as redes no rodapé; conferido só por um teste grátis da extração dos links).




## D54. Visual novo da tela do chat, a partir de uma referência do Breno (2026-11-28)

**Contexto:** o Breno mandou o print de um chat de outro produto (painel escuro com brilho no topo, esfera, pergunta grande no meio, campo de pedido central, atalhos em pílula e três cartões de exemplo) e pediu a tela do chat nesse caminho.
**Decisão:** só o visual muda (`src/components/tela-chat.tsx`); rota, motor e dados do chat (D33) ficam iguais.
- **Conversa vazia:** esfera, a pergunta "Pronto para criar algo novo?", três atalhos em pílula, o campo de pedido no meio e três cartões de exemplo. Atalho e cartão só preenchem o campo; nada é enviado sozinho.
- **Conversa aberta:** mensagens no meio e o mesmo campo no rodapé.
- **Campo de pedido:** caixa arredondada com Anexar e o cliente em foco embaixo, e o botão de enviar redondo (vira "parar" enquanto responde).
- **Topo do painel:** o modelo saiu do campo e virou uma pílula à esquerda, que abre a lista com a nota de cada modelo; à direita, o custo da conversa e Excluir.
- **Lista de conversas:** painel arredondado, "Nova conversa" como item no topo.
**Descartado:** o roxo da referência. Ficou o azul da marca (D20, D39): o brilho e a esfera saem de `--color-acao` (classes `.brilho-chat` e `.orbe` em `globals.css`), então valem no claro e no escuro. Também ficaram de fora o cartão de "upgrade", "Exportar" e "Configurações" da referência, que não têm função no sistema.
**Conferido:** por print no navegador sem janela, no escuro, no claro, em tela estreita, com a lista de modelos aberta e numa conversa guardada. Nenhuma mensagem foi enviada (seria chamada paga).
**Segunda fatia, no mesmo dia (pedido do Breno: esfera "fluida, que se mexe conforme a fala", e os balões):**
- **Esfera fluida:** componente `Orbe` em `tela-chat.tsx`, só com CSS (`.orbe` em `globals.css`): quatro manchas desfocadas giram dentro do círculo, cada uma no seu tempo, e o contorno respira. Enquanto o Claude responde ela acelera e brilha mais; a cada trecho de texto que chega dá um pulso. Na conversa vazia pulsa com o que o Breno digita. Respeita "reduzir movimento" do sistema.
- **Limite honesto:** o chat é de texto, então a esfera reage ao texto chegando, não a som. Reagir a voz exigiria microfone ou áudio, que o sistema não tem.
- **Mensagens:** a resposta do Claude leva a esfera pequena à esquerda; os passos de ferramenta viraram pílulas (rodando, feito, erro), juntas numa linha; anexos do Breno viram pílulas acima do balão. Mensagens seguidas do Claude (uma resposta com ferramentas fica guardada em várias) aparecem como uma só, com um único "Copiar".
- **Descartado:** biblioteca de animação ou canvas/WebGL para a esfera. CSS dá o efeito sem dependência nova.
- **Conferido:** por print (três instantes da esfera, conversas guardadas com passos e erros, claro e escuro). O estado "respondendo" continua sem ser visto ao vivo, porque exige uma chamada paga.

## D55. Fonte "Comentários do Instagram" retirada (2026-11-28)

**Contexto:** a fonte foi construída e testada no UOL Host (D52). Rendeu 18 evidências de 3 perfis, quase todas reclamação de atendimento, a mesma dor que o Reclame Aqui já entrega com mais volume. O Breno: "acho que não precisamos da coleta no Instagram, não tivemos muito resultado. Retire."
**Decisão:** a fonte saiu do sistema: a linha do cartão "Coletar pesquisa", a entrada `instagram` de `FONTES_PUBLICO`, o campo `instagram` de `clientes.fontes_coleta` e a busca dos perfis no preparo das fontes. O grupo "O que o público diz" volta a ter YouTube, Reclame Aqui e Google.
**O que ficou da D52 e da D53:** o preparo em duas etapas, uma empresa por vez (D53), continua, agora buscando só o Reclame Aqui, a página do Facebook e, em negócio físico, o Google Maps. A correção do leitor de sites (links só com ícone) continua. A pesquisa sobre comentários de anúncio continua valendo: os do próprio cliente ficam para quando houver conta e página compartilhadas.
**O que não foi apagado:** o arquivo "Comentários do Instagram" do UOL Host e as 18 evidências tiradas dele, que são falas reais e seguem na base dele. Podem ser excluídos pela aba Arquivos.
**Hipótese não testada:** a fonte poderia render em nicho de consumo, com muito comentário por post. Se um cliente assim entrar, vale reavaliar; a fonte nunca chegou a ser commitada, então não há código para recuperar; a descrição do que foi feito e do coletor usado está na D52.
**Estado das três fontes novas:** 1. transcrição dos vídeos dos anúncios, pronta e testada (D51); 2. comentários, retirada; 3. desempenho do próprio cliente, parada à espera de conta real.
**Terceira fatia, no mesmo dia (o Breno mandou o vídeo `ref-chat.mp4`: uma esfera de malha pontilhada que ondula devagar, escura, com a borda e os reflexos acesos):**
- **A esfera passou de CSS para canvas** (`src/components/orbe.tsx`), porque manchas girando não deformam o contorno. Agora são pontos espalhados numa esfera; cinco ondas lentas somadas empurram a superfície, e cada ponto acende conforme a inclinação dela (borda e reflexos claros, centro escuro). Sem biblioteca.
- **Reação:** respondendo, fica mais rápida e mais funda; cada trecho de texto (ou tecla, na conversa vazia) dá um empurrão que se desfaz. Para de desenhar fora da tela e fica parada com "reduzir movimento".
- **Superado:** a esfera em CSS da segunda fatia (as classes de manchas e as animações saíram de `globals.css`; ficou só o halo `.orbe`).
- **Diferença para o vídeo:** lá é uma malha de hexágonos em 3D; aqui são pontos, sem as linhas entre eles. O movimento e a luz seguem o vídeo; a textura é aproximada.
**Quarta fatia, no mesmo dia (o Breno usou o chat de verdade e achou três defeitos; pediu a esfera sólida de volta, com o movimento novo, e um X para excluir conversa pela lista):**
- **"Nova conversa" não voltava para a tela inicial.** Causa: a primeira mensagem troca o endereço de `/chat` para `/chat/<id>`, e o Next guarda a tela de `/chat` com o estado dela; ao voltar, reaparecia a conversa anterior. Correção: o rascunho da resposta é limpo na mesma transição da troca de endereço (`startTransition` em `enviar`).
- **A tela corria atrás do texto e não dava para ler durante a resposta.** Agora ela nunca rola sozinha enquanto o texto chega. Ao enviar e ao abrir uma conversa, a última pergunta vai para o topo e a resposta cresce para baixo; quem rola é o Breno. A última pergunta e a resposta dela ocupam pelo menos a altura da tela (`grupo`), e a posição de leitura passa de `/chat` para `/chat/<id>` na primeira mensagem (`herdada`).
- **Esfera sólida com o movimento das ondas:** o mesmo cálculo da malha de pontos, mas pintado com discos sobrepostos na cor que a luz dá em cada ponto, do fundo para a frente. **Superado:** a malha pontilhada da terceira fatia.
- **X para excluir na lista:** com o mouse em cima da conversa, o ícone dela vira um X; pede confirmação. `excluirConversa` ganhou `ficar`, para a tela não sair de onde está quando a conversa excluída não é a aberta.
- **Conferido sem custo:** num navegador sem janela, com a rota `/api/chat` trocada por uma resposta inventada (nada chega ao servidor): primeira mensagem, troca de endereço sem piscar, "Nova conversa", mensagem em conversa aberta com a rolagem parada enquanto a resposta cresce. O X foi visto, não clicado.
**Quinta fatia, no mesmo dia (o Breno não gostou da esfera sólida e mandou outra referência, um vídeo do Pinterest):**
- **A esfera virou uma bolha de vidro com plasma dentro**, o mais perto possível do vídeo: corpo escuro, borda azul acesa com halo, um miolo de luz que se dobra (azul, violeta, ciano, rosa, um toque de laranja e branco no centro) e fitas finas de luz girando em volta. Ainda em canvas 2D, sem biblioteca: manchas de contorno ondulado somadas como luz e desfocadas, e laços em 3D projetados.
- **Exceção ao "só azul" da marca (D20, D39):** as cores são as da referência, a pedido do Breno, e valem só para a esfera. Elas não mudam com o tema; o fundo escuro da bolha vem junto, então ela se lê igual no claro e no escuro.
- **Reação mantida:** respondendo, fica mais rápida, maior e mais clara; cada trecho de texto ou tecla dá um empurrão.
- **Superado:** a esfera sólida da quarta fatia.
- **Diferença para o vídeo:** lá é uma simulação 3D com véus de borda nítida; aqui as dobras são mais suaves e as fitas mais regulares. O desfoque usa `ctx.filter`, que o Safari não tem (lá o plasma sai sem desfoque); o Breno usa Chrome.
**Sexta fatia, no mesmo dia (o Breno: "o visual não ficou igual, ache um jeito de ficar perfeito"):**
- **A esfera passou a ser o próprio vídeo da referência**, recortado em círculo rente ao aro e tocando em laço (`public/orbe.mp4`, 17 s, com o último segundo fundido no primeiro para o laço não dar tranco; `public/orbe.jpg` é o quadro parado). É o único jeito de ficar igual: desenhar por código chegou perto três vezes e nunca igual.
- **Reação:** respondendo, o vídeo acelera aos poucos (até 1,9 vez) e a esfera clareia; cada trecho de texto ou tecla dá um pequeno salto de tamanho. A esfera grande toca sempre; a pequena, ao lado das respostas, fica no quadro parado e só toca durante a resposta (várias tocando juntas pesariam à toa).
- **Risco assumido, a resolver antes de publicar:** o vídeo é de terceiros (pin do Pinterest, título "Pulsing Glowing Plasma Sphere Ai Voice Assistant Interface", enviado por um usuário, sem autor nem licença na página; tem cara de vídeo de banco). Para o uso local do Breno o risco é baixo. Antes de abrir o sistema para a equipe ou mostrar a cliente, comprar a licença no banco de origem ou trocar o arquivo por um vídeo próprio (o componente só precisa de um vídeo quadrado com a bolha centrada).
- **Limites:** a origem tem 736x414, então a bolha tem cerca de 275 px; acima de uns 200 px na tela ela perde nitidez. A reação é só velocidade, brilho e tamanho: o desenho do plasma não muda com a fala, porque é vídeo gravado.
- **Superado:** a bolha desenhada em canvas da quinta fatia.
**Fatias seguintes, no mesmo dia (ajustes pedidos pelo Breno usando o chat):**
- **Esfera:** só o plasma do vídeo, sem a bolha (uma máscara apaga o vídeo antes do aro); menor (96 px na tela inicial); mais lenta (0,75 vez parada, 1,45 respondendo). Na conversa ela fica só na última resposta, na coluna da esquerda, na altura da última linha, e continua se mexendo depois da resposta.
- **Passos de ferramenta:** linha do tempo com pontos ligados por um fio (verde feito, azul rodando, vermelho erro), sem caixa. Passos que chegam juntos entram um depois do outro (`atraso`), e parágrafos e itens novos da resposta entram com a animação `entrar`. Conversa guardada abre sem animação.
- **Ações novas, todas sem custo e sem mexer no histórico:** copiar a resposta por ícone, com o modelo e o custo daquela resposta ao lado; na pergunta, com o mouse em cima, copiar e "editar e mandar de novo" (só devolve o texto ao campo; a mensagem antiga continua lá, porque o histórico não pode ser alterado); renomear a conversa clicando no título (`renomearConversa`, que já existia); botão de ir para o fim quando há conversa abaixo da tela.
- **Descartado:** refazer a resposta, curtir e ouvir, que a referência do Breno mostrava. Refazer exigiria apagar mensagens do histórico; os outros não têm uso no sistema.

## D55. Listas de escolha e formas padronizadas no sistema todo (2026-11-28)

**Contexto:** o chat ganhou uma lista de escolha própria (cartão arredondado com nome e nota), e as outras telas continuavam com o `<select>` do navegador, que no escuro abre uma caixa quadrada e azul fora da identidade. O Breno pediu para padronizar as listas em todas as páginas e, em seguida, botões e selos em formato arredondado.
**Decisão:**
- **Componente único `Lista`** (`src/components/lista.tsx`) no lugar de todo `<select>`: botão que mostra o escolhido e abre um cartão com as opções (nome e, se houver, nota). Serve controlado (`value`, `onChange`) ou dentro de formulário (`name`, `defaultValue`, com campo escondido). Três estilos: `campo`, `pilula` e `solta`. `titulo` deixa um texto fixo no botão, para lista que dispara ação ("Outro formato..."). O cartão é desenhado no `<body>`, em posição fixa: não é cortado por painel com rolagem e abre para cima quando falta espaço. Setas, Enter e Esc funcionam.
- **Trocados os 9 `<select>` do sistema:** chat (modelo, cliente em foco), Formatos (serve para; formato do roteiro), Copy (oferta em "Criar pautas"; outro formato, persona, formato e nível de consciência na pauta).
- **Formas:** botão, selo e seletor (abas, filtros) são arredondados por inteiro (`rounded-full`); campo de texto e caixa continuam `rounded-lg`; cartão e painel, `rounded-2xl`. 85 trocas em 35 arquivos, feitas por script com regra por tipo de elemento; selos ganharam um pouco mais de folga dos lados.
**Descartado:** estilizar o `<select>` do navegador (a lista aberta não aceita estilo no Chrome); biblioteca de componentes (dependência nova para uma lista).
**Regra daqui para a frente:** lista nova usa `Lista`; botão e selo novos usam `rounded-full`.
**Conferido:** typecheck e lint do projeto limpos. Por print: listas do chat abrindo para baixo e para cima e escolha pelo teclado; lista de "Novo formato"; botões, selos e abas arredondados nas telas Formatos, Copy e Estudo. **Não conferido na tela:** as listas dentro de uma pauta aberta (persona, formato, consciência) e a de oferta em "Criar pautas"; salvar um formulário com `Lista` (o valor vai por campo escondido, não testado para não alterar dados).

## D56. O chat é a home do sistema (2026-11-28)

**Contexto:** a home (`/`) era a lista de clientes com o cadastro de cliente novo, e o Chat era o primeiro item do grupo "Agência", abaixo das telas do cliente. O Breno pediu o chat como home, no topo da navegação, com ícone de estrela de IA.
**Decisão:**
- `/` redireciona para `/chat`. O logo do menu também leva ao chat.
- A lista de clientes e o cadastro foram para `/clientes` (`src/app/clientes/page.tsx`, o mesmo conteúdo). O item "Clientes" do menu e o link "Todos os clientes e novo cliente" do seletor apontam para lá.
- No menu, o Chat é o primeiro item, sozinho, acima das telas do cliente, com o ícone `IconeEstrelaIA` (duas estrelas de quatro pontas). As conversas da lista do chat continuam com o balão.
**Descartado:** servir o chat direto em `/` sem redirecionar. Daria dois endereços para a mesma tela e obrigaria a trocar os endereços `/chat` espalhados (revalidação, exclusão, troca de endereço da primeira mensagem).
**Conferido:** por print: `/` abre o chat, o item Chat aparece no topo marcado, `/clientes` mostra a lista e o cadastro.


## D57. As pautas aparecem na pasta uma a uma, e o chat ocupa a tela inteira (2026-11-28)

**Contexto:** a direção do lote é uma chamada só, e as pautas só eram gravadas no fim, todas de uma vez. O Breno pediu que cada pauta apareça na pasta assim que ficar pronta. No mesmo dia pediu o chat ocupando a largura toda da tela.
**Decisão:**
- A direção continua sendo uma chamada só (mesmo custo, e o Claude continua vendo o lote inteiro para variar persona, mensagem e formato). O código lê a resposta enquanto ela chega (`leitorDeItens`, `src/lib/json-parcial.ts`) e grava cada pauta em `direcoes` quando ela fecha, com um evento `pauta` na execução. As telas que acompanham a execução (`painel-execucao.tsx`, `aviso-execucao.tsx`) atualizam a página a cada evento `pauta`.
- O que já foi gravado fica: parar no meio, erro no meio ou resposta cortada no limite de saída mantêm as pautas prontas (antes, nada era salvo). Resposta cortada com pelo menos uma pauta termina como concluída, com aviso.
- Chat em tela inteira: a tela marca `data-tela-cheia` e o `layout.tsx` solta o limite de largura (`has-[[data-tela-cheia]]:max-w-none`). As outras telas continuam na coluna de leitura.
**Descartado:** uma chamada por pauta. Cada pauta apareceria separada do mesmo jeito, mas o custo de entrada (método, análise, anúncios) se repetiria a cada pauta e o Claude perderia a visão do lote, que é o que garante a diversidade.
**Conferido:** o leitor, por teste com a resposta chegando em pedaços de 1, 3, 7 e 50 caracteres, com chaves e aspas dentro do texto, e com a resposta cortada no meio. Chat em tela inteira, por print. **Não conferido:** uma direção de verdade (é paga); a pasta enchendo na tela durante a execução.


## D58. A regra de fatos foi dividida: fato da oferta só de fonte; voz e cena livres (2026-11-30)

**Contexto:** a pesquisa sobre os roteiros (`data/pesquisa/reports/Melhorar roteiros de anúncio com IA.md`) mostrou que a regra "use só fatos das evidências" valia para tudo, inclusive para quem fala e para a cena. Sem nenhum lugar dizendo quem apresenta o anúncio, o redator escrevia em segunda pessoa, citava o público como fala alheia e evitava qualquer "eu"; a checagem reprovava situações que o próprio formato pede (a "caixinha" que não existiu). O Breno pediu para retirar a regra. Mostrei o risco de retirar tudo (taxa, parcela e prazo inventados em anúncio de financiamento) e ele escolheu dividir a regra, com um ajuste: o anúncio pode encenar um cliente real contando a experiência.
**Decisão:**
- **Fato da oferta** (preço, taxa, parcela, prazo, garantia, condição, resultado prometido, qualquer número sobre o produto) continua saindo só das evidências, com código. O que falta vai para as dúvidas.
- **Voz e cena são livres**: porta-voz em primeira pessoa (dono, especialista, funcionário, cliente, pessoa comum), situação vivida, veredito, reação, demonstração, cliente encenado. Situação que o formato pressupõe é escrita como se tivesse acontecido.
- Mudou em: `SISTEMA_ESCRITA`, `SISTEMA_CHECAGEM` (item 3 não conta voz e cena como falta; o item na tela virou "Fatos da oferta sustentados pelas evidências"), descrição de `fatosUsados` e `duvidas` e cabeçalho das evidências (`src/lib/roteiro.ts`); `SISTEMA` da direção (`src/lib/direcao.ts`); regra 4 do `SISTEMA_CHAT` (`src/lib/chat.ts`); rascunho inicial do método (`src/lib/metodo.ts`).
- **Método global versão 4**, salvo pela tela `/metodo` a pedido do Breno: só as linhas de fatos mudaram (Promessa, Corpo e a seção "Fatos", que virou "Fatos da oferta e encenação"). O resto da versão 3 ficou igual, inclusive as linhas antigas de "estrutura" (pendência da D32).
- A checagem por código "Números com fonte" continua: o código não separa número da oferta de número da cena (idade, meses de atraso), então o aviso diz que número da cena pode ficar.
**Descartado:** retirar a regra inteira (deixaria o Claude inventar taxa e prazo; o risco de propaganda enganosa ficaria só com a revisão e com o compliance, que nem todo cliente tem); retirar da escrita e manter só o alerta na checagem.
**Risco assumido pelo Breno:** depoimento encenado como cliente real. Se um cliente tiver regra contra isso, ela vai no compliance dele, que vale acima do método.
**Superada em parte pela D75 (2026-12-02):** o meio-termo que veio depois (quem conta não ganha nome, empresa, tempo de uso nem resultado que não estejam nas evidências, nos formatos Depoimento, Storytelling e Respondendo comentários e na estrutura Depoimento) saiu: o cliente encenado pode ter nome, empresa e tempo de uso. O fato da oferta continua só de fonte.
**Não feito (fica para depois, pelo relatório):** campo de porta-voz na pauta, porta-vozes e ficha do produto por cliente.
**Conferido:** typecheck e lint limpos; método versão 4 lido de volta pela tela. **Não conferido:** um roteiro escrito com a regra nova (é pago). Métodos de cliente (pasta Regras) não foram revisados: se algum repetir "só fatos", contradiz a regra nova.


## D59. Método global versão 5: revisão contra os conflitos medidos na pesquisa (2026-11-30)

**Contexto:** o Breno pediu para revisar o método depois da D58. A pesquisa dos roteiros (`data/pesquisa/reports/Melhorar roteiros de anúncio com IA.md`) mediu conflitos entre o método salvo e o resto do pedido, e vícios que as próprias regras empurravam: frases todas do mesmo tamanho (nenhuma de até 4 palavras em 7 roteiros), ganchos com mediana de 19 palavras contra 12 nas referências, o mesmo CTA "Se você..., toca em Saiba mais" em 7 de 7, e o contraste "o problema pode não ser X, e sim Y" em 6 de 21 ganchos.
**Decisão (versão 5, salva pela tela `/metodo`; o rascunho em `src/lib/metodo.ts` ficou igual):**
- Saíram "estrutura" e "CTA antecipado" (aposentados na D32; resolve a pendência da D32 e da D58). A seção virou "Partes do vídeo", do formato de anúncio.
- Gancho: mira em até 12 palavras, 20 é o teto (o código continua conferindo 20). Os 3 ganchos têm mecanismos diferentes (fala literal do público, número ou resultado, demonstração na tela, problema afirmado, pergunta, filtro com promessa, objeção com descrença, contrário do esperado), para o teste dizer qual prende. A regra do produto no primeiro segundo ficou igual e ganhou o motivo.
- Corpo: começa por cena; "no máximo uma objeção" vale a não ser que o formato peça mais (caixinha); "corte qualquer parte" virou "corte explicação, ressalva e repetição; cena, detalhe e fala do público ficam"; "sem picotar em frases de quatro palavras" virou o pedido positivo de variar o tamanho das frases, com frases curtas de impacto; tamanho por duração a 3 palavras por segundo (30 s ≈ 95, 45 s ≈ 140, 60 s ≈ 190). *Superado pela D75: a linha saiu do método (v10); fica o limite de 2,7 palavras por segundo do pedido (D73).*
- CTA: continua o que foi dito, diz o próximo passo concreto e muda de forma entre roteiros; filtro e nome do botão só quando ajudam. No `SISTEMA_ESCRITA`, a fórmula proibida citada literalmente saiu (citar a frase proibida pode aumentar a chance de ela aparecer) e entrou a instrução positiva.
- Variedade do lote inclui o tipo de conceito (história, demonstração, depoimento encenado, pergunta, comparação).
- "Cara de IA" ganhou o contraste montado: no máximo um por roteiro e nunca no gancho.
- "Parecer conteúdo da rede social" passou a dizer que quem fala no anúncio fala em primeira pessoa (liga com a D58).
- "Nunca abra com apresentação" virou "comece pelo assunto, já dentro da conversa"; a checagem por código "Sem apresentação no começo" passou a olhar só os ganchos e a primeira fala depois deles, porque com porta-voz em primeira pessoa "eu sou o..." no meio do texto é fala normal.
**Mantido de propósito:** a regra do produto na primeira palavra ou no primeiro segundo (superada pela D70; regra do Breno; o relatório sugere testar em campo antes de afrouxar); 3 ganchos; formato de entrega.
**Fora desta revisão (relatório, fatias 2 e 4):** fichas dos formatos com os moldes de contraste e da caixinha (são do Obsidian, revisão do Breno), ficha do produto e porta-vozes por cliente, campos novos na pauta, orçamento de palavras conferido pelo código.
**Conferido:** typecheck e lint limpos; versão 5 lida de volta pela tela; métodos e compliance dos 6 clientes estão vazios, sem conflito. **Não conferido:** roteiro escrito com a versão 5 (pago).


## D60. Pauta vira Conceito em todo o sistema (2026-11-30)

**Contexto:** a mesma coisa tinha três nomes: "pauta" nas telas e nos textos, "direção" no banco e no código (`direcoes`, `Direcao`, `direcao.ts`) e "proposta" no esquema da saída (`PautaProposta`). O Breno quer que cada lote tenha conceitos realmente diferentes, porque a etapa de pré-seleção da Meta (Andromeda) trata conceitos distintos como anúncios distintos, e decidiu usar um nome só antes de mexer no conteúdo. É a primeira fatia de uma tarefa maior (estruturas narrativas, conceito completo, código no nome do anúncio).
**Decisão:** "Conceito" em telas, código, banco, chat e documentação atual, sem mudar o comportamento. Tabela de nomes:

| Antes | Agora |
|---|---|
| tabela `direcoes` | `conceitos` (chave primária, chaves estrangeiras e restrições renomeadas junto) |
| `direcoes.formato` (guardava a mídia) | `conceitos.midia` |
| `roteiros.direcao_id` | `roteiros.conceito_id` |
| `lotes.pedido.formatos` | `pedido.midias` |
| mídias `video_falado` e `video_narrado` | `video` (28 conceitos e 3 pedidos; nenhum foi ligado a formato) |
| status `proposta`, `aprovada`, `descartada` | `proposto`, `aprovado`, `descartado` |
| execução `direcao` | `conceitos` ("Criação de conceitos" na tela) |
| evento `pauta` | `conceito` |
| `execucoes.parametros.direcaoIds` | `conceitoIds` |
| `roteiros.conteudo.direcao` (direção de cena) | `direcaoDeCena` |
| `src/lib/direcao.ts`, `DIRECAO`, `executarDirecao`, `montarEntradaDirecao` | `src/lib/conceitos.ts`, `CONCEITOS`, `executarConceitos`, `montarEntradaConceitos` |
| `Direcao`, `PautaProposta`, `SaidaDirecao` | `Conceito`, `ConceitoProposto`, `SaidaConceitos` |
| `form-direcao.tsx`, `lista-direcoes.tsx` | `form-conceitos.tsx`, `lista-conceitos.tsx` |
| `iniciarDirecao`, `estimarDirecao`, `editarDirecao`, `definirStatusDirecao`, `aprovarPropostas`, `excluirPauta` | `iniciarConceitos`, `estimarConceitos`, `editarConceito`, `definirStatusConceito`, `aprovarConceitos`, `excluirConceito` |
| ferramentas do chat `criar_pauta`, `editar_pauta`, `aprovar_pautas`, `iniciar_direcao` | `criar_conceito`, `editar_conceito`, `aprovar_conceitos`, `iniciar_conceitos` |
| âncoras `#criar-pautas` e `#pautas` | `#criar-conceitos` e `#conceitos` |

- **Migração** `drizzle/20261130183029_conceitos`: os três renomes foram gerados pelo `drizzle-kit generate` com a escolha "renomear" feita pelo Breno no terminal, para o snapshot ficar certo. No mesmo arquivo entraram, à mão, os renomes de chaves e restrições (o drizzle já as considerava com o nome novo) e os UPDATE dos valores guardados. Nenhum DROP. Testada antes numa cópia, com o próprio migrador.
- **Ficam como histórico:** as decisões antigas deste arquivo (citam "pauta" e "direção", como a D36 fez com os nomes de formato), as migrações antigas, os textos dos eventos já gravados ("8 direções propostas"), a chave antiga `pedido.estruturas` e as mensagens do chat (D33).
- "Direção de cena" continua com esse nome: é outra coisa.
**Descartado:** manter `proposta`/`aprovada`/`descartada` no banco e mudar só a tela (deixaria "proposta" no código, e "conceito" é masculino).
**Chat:** as 4 ferramentas renomeadas nunca tinham sido chamadas nas 6 conversas guardadas; só um texto do Claude cita `criar_pauta`. Mudar ferramentas e o texto de sistema custa o cache das conversas abertas uma vez (`drop_block`, D33).
**Conferido:** contagens iguais antes e depois em todas as tabelas (48 conceitos, 7 roteiros ligados, 5 lotes); `drizzle-kit generate` depois de aplicar: "No schema changes"; typecheck e lint limpos; Copy (pasta Conceitos, lote antigo, conceito antigo sem formato, conceito novo com formato), roteiro antigo, Execuções e uma conversa antiga do chat abertos no navegador, sem erro; busca por `pauta|direcao|direcoes|Direcao|PautaProposta` em `src`, `CLAUDE.md` e README sem resultado, fora `direcaoDeCena`. Cópia do banco antes da migração em `data/copias-banco/2026-11-30-1525-antes-conceitos`.
**Custo:** zero.


## D61. Referências em giro por mecanismo, esqueleto padrão sem a dor obrigatória e trava do banco (2026-11-30)

**Contexto:** segunda fatia da tarefa dos conceitos (D60). Quatro camadas empurravam o mesmo roteiro: o esqueleto padrão (34 formatos), o `SISTEMA_ESCRITA`, o método v5 e a ficha do formato começavam o corpo "por uma cena, com o detalhe que dói". A parte CTA dos 61 esqueletos ainda mandava dizer "para quem é, o que encontra depois do clique e qual botão tocar", provável causa do mesmo CTA em 7 de 7 roteiros. As 3 referências de cada roteiro eram sempre as mesmas (as "mais novas", que tinham entrado todas na mesma sincronização); em Falando para câmera, duas das três abriam com pergunta.
**Decisão:**
- **Mecanismos de gancho em lista fixa** (`src/lib/mecanismos.ts`): fala literal do público, número ou resultado, demonstração na tela, problema afirmado, pergunta, filtro com promessa, objeção com descrença, contrário do esperado. O contraste "não é X, é Y" é uma forma de "contrário do esperado". A mesma lista vale para o tipo de gancho do conceito e para as etiquetas do nome do anúncio (próximas fatias).
- **Classificação única das referências pelo Claude**, a pedido do Breno, em vez de palavra-chave no código (`gancho_tipo` é texto livre, um diferente em cada nota). Sonnet 5.5, uma chamada, 55 de 55 classificadas, US$ 0,043 (estimativa: provável US$ 0,06, máximo US$ 0,09). O resultado fica em `referencias.dados` (`mecanismo_sistema` e `mecanismo_sistema_base`, a marca do texto), nunca no Obsidian. Vale enquanto o texto não muda; a sincronização do Obsidian preserva essas chaves e as tira quando a nota muda. Rodou por uma rota temporária dentro do servidor (apagada); sem botão por enquanto. Como a curadoria (D37), o custo não vira linha em `execucoes`.
- **Referências em giro** (`referenciasDoRoteiro`): fila com uma referência de cada mecanismo por volta, variando a consciência; a ordem do conceito no lote escolhe a janela de 3, sem repetir mecanismo quando há outro. O mesmo conceito recebe sempre as mesmas. Sem classificação, a referência entra no giro como um mecanismo à parte. As gerais completam. O pedido do roteiro mostra o mecanismo de cada referência.
- **Esqueleto padrão:** o DESENVOLVIMENTO passou a "começa pelo concreto que o conceito pede (a situação que a persona vive, uma demonstração, um número ou a fala do público). O detalhe que dói entra quando o conceito parte de uma dor...". **Parte CTA** (todos os esqueletos): "usa a forma de CTA do conceito; se o conceito não trouxer, a que nasce do que acabou de ser dito. Diz o próximo passo concreto... Filtro de público e nome do botão só quando ajudam" (a fórmula proibida deixou de ser citada, D59). No banco, só onde o texto era exatamente o antigo: 34 DESENVOLVIMENTO e 61 CTA (migração `20261130190353_fatia2`).
- **`SISTEMA_ESCRITA` e regra 5 do `SISTEMA_CHAT`:** a linha "mostre uma cena antes de explicar" virou a mesma ideia do esqueleto; o CTA passou a "use a forma de CTA do conceito; se o conceito não trouxer, a que nasce do que acabou de ser dito". A linha "mude a forma de um roteiro para o outro" saiu do pedido do roteiro: cada roteiro é escrito sozinho e não via os outros; a variedade de CTA passa a ser do lote de conceitos.
- **Frase antiga da D43 corrigida** no `SISTEMA` da criação de conceitos: dizia que formato sem ninguém falando "pede vídeo narrado", mídia que não existe desde a D43. Agora: o formato sugerido tem que servir à mídia, e falado ou narrado quem decide é o formato.
- **`conceitos.editada` virou `editado`** (concordância com "conceito", pedido do Breno).
- **Trava do banco** (`src/db/trava.ts`): o PGlite não impede dois processos na mesma pasta. Quem abre o banco grava o PID em `data/banco.trava`; outro processo vivo recebe erro claro; PID morto é assumido; o próprio processo conta como livre (o recarregamento do Next roda o `getDb` de novo); a trava sai quando o processo termina. Scripts que abrem `data/banco` chamam `tomarTrava`. Testada: segundo processo recusado, trava de processo morto assumida e solta na saída.
- **Regra de trabalho:** uma sessão do Claude por vez mexe no projeto; se o servidor cair, a sessão avisa o Breno em vez de subir de novo sozinha.
**Origem do incidente da D60:** o `npm run dev` que subiu sozinho às 15:25:40 foi outra sessão do Claude Code (`2c31beb9`, aberta desde 28/11). O servidor era tarefa de fundo dela; quando foi derrubado, ela leu o aviso de falha, concluiu que o servidor "parou de fora" e subiu de novo 8 segundos depois, abrindo o banco para conferir a página do chat. Na segunda queda, viu o schema mudando e não subiu. A sessão foi fechada pelo Breno.
**Descartado:** trava do sistema operacional (no Windows o Node abre arquivos compartilhados, não segura); só a regra de trabalho, sem trava (depende de cada sessão obedecer).
**Conferido:** migração testada numa cópia com o migrador do drizzle (34 e 61 textos trocados, 163 partes na mesma ordem, 48 conceitos), aplicada com a trava; `generate` depois: "No schema changes"; typecheck e lint limpos. Cópia do banco antes: `data/copias-banco/2026-11-30-1559-antes-fatia2`. **Não conferido:** um roteiro escrito com os textos novos (pago; fica para a validação das Fatias 2 a 5).
**Custo:** US$ 0,043 (classificação).
**Ajuste da trava (2026-12-03, pedido do Breno, ver D76):** o servidor recusou abrir o banco porque a trava apontava para o PID 22540, de um servidor já encerrado, que o Windows tinha dado a um `bash.exe` novo; a trava achou que o dono estava vivo. Agora `data/banco.trava` guarda também a hora de início do processo (`inicio`, de `process.uptime()`), e o dono só conta como vivo se o PID existe e a hora de início dele (lida do sistema: `Get-Process` no Windows, `ps` nos outros) bate com a guardada, com folga de 5 s. Sem `inicio` (trava antiga) ou sem conseguir ler a hora, vale só o PID, como antes. Conferido: no próprio processo a hora lida e a guardada diferem 24 ms; o bash que reaproveitou o 22540 começou 1.172 s depois da trava, e seria reconhecido como outro. Desta vez o Breno autorizou parar e religar o servidor, o que encerrou o bash e liberou o número.


## D62. Código do conceito no nome do anúncio (primeira parte da D18) (2026-11-30)

**Contexto:** terceira fatia da tarefa dos conceitos (D60). Para saber qual conceito vendeu, cada anúncio no ar precisa levar no nome algo que o sistema consiga ler de volta. `meta_metricas.anuncio_nome` já esperava um código, mas nenhum roteiro tinha.
**Decisão:**
- **Código** `SIGLA-L<lote>-C<ordem do conceito, 2 dígitos>-v<versão do roteiro>`, e `-H1`, `-H2`, `-H3` por gancho (para quando os ganchos forem anúncios separados). Ex.: `UOL-L1-C07-v2-H1`.
- **Sigla do cliente** (`clientes.sigla`), de 2 a 5 letras ou números, única entre os clientes contando as siglas anteriores. Siglas aprovadas pelo Breno: UOL Host `UOL`, Atlhetica Nutrition `ATL`, Growper · Revisional `GRV`, Growper · Empresarial `GEM`, Growper · Captação Revisional `GCR`, Growper · Captação Empresarial `GCE`. Trava quando o cliente tem roteiro; "Trocar sigla" pede confirmação e guarda a antiga em `clientes.siglas_anteriores`, que a leitura continua aceitando.
- **Número do lote por cliente** (`lotes.numero`, L1, L2...), preenchido pela ordem de criação; o próximo vem do contador `clientes.ultimo_lote`, que só sobe, para um lote excluído não devolver o número a outro. A tela Copy mostra o número junto de cada lote.
- **Nome sugerido do anúncio:** código do gancho mais etiquetas, separados por " | ": força da dor, formato e mecanismo daquele gancho. Ex.: `UOL-L1-C07-v2-H1 | dor-forte | falando-para-camera | pergunta`. Persona e dor ficam de fora até a criação de conceitos devolver um rótulo curto para cada uma (Fatia 5); estrutura, forma do CTA e exploração entram quando existirem, sem mudar o código.
- **Limite de 200 caracteres** no nome: a documentação oficial do objeto Ad não dá limite para o `name` nem proíbe caracteres (só diz que aceita emoji); uma fonte de terceiros fala em 400. O código vem primeiro e nunca é cortado; se passar, saem etiquetas do fim.
- **Mecanismo de cada gancho** na saída do roteiro (`mecanismosGanchos`, da lista fixa da D61), além da mecânica em texto livre. Nova checagem por código: os 3 ganchos têm mecanismos diferentes.
- **Leitura de volta** (`acharPeloNome`): acha o código em qualquer ponto do nome (tolera o que o gestor de tráfego acrescentar, maiúscula ou minúscula) e devolve o roteiro, o conceito e o gancho; aceita siglas anteriores.
- **Tela:** o documento do roteiro mostra os 3 nomes prontos, cada um com botão de copiar; sem sigla, avisa onde definir. A sigla fica no Estudo, pasta Cliente, aba Dados.
**Descartado:** número do lote calculado como "maior + 1" (excluir o último lote faria o seguinte repetir o número); persona e dor cortadas por tamanho no nome (cortariam ideias no meio).
**Conferido:** migração `20261130191338_codigo_anuncio` testada numa cópia e aplicada com a trava (Growper · Revisional L1 a L3, UOL Host L1, Atlhetica L1; contagens iguais); `generate` depois sem diferenças; leitura de volta testada com nome com prefixo e sufixo, minúsculas, roteiro inexistente e sem código; troca de sigla testada numa cópia (recusa sem confirmação, recusa sigla de outro cliente e sigla antiga de outro, aceita a troca e a antiga continua achando o roteiro); telas conferidas no navegador. Cópia do banco antes: `data/copias-banco/2026-11-30-1612-antes-fatia3`.
**Não conferido:** um roteiro novo com os mecanismos (pago); a leitura com nomes reais vindos da Meta (sincronização ainda não existe, Fatia 7).
**Custo:** zero.


## D63. Estruturas narrativas separadas do formato (supera em parte a D32) (2026-11-30)

**Contexto:** quarta fatia da tarefa dos conceitos (D60). Com a D32, 34 formatos que são só um jeito de gravar (Falando para câmera, UGC, Tela dividida...) tinham o mesmo esqueleto padrão, uma das raízes da copy igual. A Meta (Andromeda) trata conceitos distintos como anúncios distintos; a forma do conceito precisa variar de verdade.
**Decisão:**
- **Biblioteca de estruturas** na tabela `estruturas` (caminho A da etapa 0): nome, quando usar, partes (toda estrutura termina em CTA) e `formatos_equivalentes`. Nove estruturas, com o texto aprovado pelo Breno: História, Demonstração, Depoimento, Pergunta do público, Comparação, Erro comum, Objeção respondida, Revelação e Lista (a nona, proposta para que os formatos de lista também possam ser sugeridos). Nas que contam itens (Lista, Comparação), em vídeo de 20 a 30 s vale o número mínimo. Editável na seção "Estruturas narrativas" da tela Formatos.
- **Equivalências** (formatos com forma própria que combinam com cada estrutura): História: Storytelling, POV, Encenação, Fofoca. Demonstração: Antes ou Depois, Passo a passo, Papel e Caneta, Estudo Fictício, A + B + C. Depoimento: Depoimento, Estudo de Caso. Pergunta do público: Caixinha de perguntas, Respondendo comentários, Entrevista de rua, Tweet na Tela, Conversa por Chamada, Clone. Comparação: Comparativo; Péssimo, Bom ou Excelente. Erro comum: Erro Comum. Objeção respondida: Mito x Verdade, Respondendo comentários, Conversa por Chamada, Clone. Revelação: Revelação, Fofoca, Reunião. Lista: Lista, Checklist, Ranking, Framework. Todos os 27 formatos de forma própria ficam ligados a pelo menos uma estrutura.
- **Marca "usa a estrutura do conceito"** (`formatos_anuncio.usa_estrutura`), ligada nos 34 formatos cujas partes ainda eram o esqueleto padrão; o Breno muda na configuração do formato.
- **Partes do roteiro** (`partesDoRoteiro`): formato com a marca e conceito com estrutura segue a estrutura; formato com forma própria segue o próprio esqueleto (o cartão avisa quando a estrutura do conceito não é equivalente a ele); conceito sem estrutura segue o esqueleto do formato; conceito antigo sem formato segue a estrutura da D32. A checagem "Estrutura completa" usa a mesma regra.
- **Escolha da estrutura:** a criação de conceitos escolhe uma por conceito de vídeo e só sugere formatos compatíveis (os que usam a estrutura ou os equivalentes); o código tira a sugestão que não combina, sobe a primeira alternativa que combina e avisa nos eventos. O Breno pode trocar no cartão, sem obrigação; a única escolha obrigatória continua sendo o formato (D30). A estrutura substitui o "tipo de conceito" do método (a troca da linha no método é proposta na Fatia 5).
- **Ficha do formato:** nos formatos com a marca, a seção "Como se desenvolvem" sai do pedido do roteiro, porque quem manda no desenvolvimento é a estrutura; os moldes de "Como abrem" continuam.
- **Estruturas da D32** ("Clássica" e "Promessa e CTA antecipado") ficaram inativas; os 28 conceitos antigos continuam apontando para elas e abrindo.
- **Formato Depoimento de acordo com a D58:** o "como executar" e o esqueleto diziam "cliente real", "gravado pelo próprio cliente" e "não invente depoimento". Agora a pessoa pode ser real ou encenada, fala em primeira pessoa, e não ganha nome, empresa, tempo de uso nem resultado que não estejam nas evidências (a mesma regra vale na estrutura Depoimento). Gravado no banco só onde o texto ainda era o antigo.
- **Limite de saída da criação de conceitos de 12 mil para 20 mil tokens** (aprovado na etapa 0): a saída cresce com a estrutura e com os campos da Fatia 5; paga-se só o que for usado.
**Supera:** na D32, a absorção das estruturas pelo esqueleto do formato para os formatos que são só um jeito de gravar.
**Conferido:** migração `20261130193211_estruturas_narrativas` testada numa cópia e aplicada com a trava (9 estruturas com as equivalências, 2 antigas inativas, 34 formatos marcados, Depoimento corrigido, 28 conceitos antigos ainda ligados); `generate` depois sem diferenças; regra das partes testada nos casos de formato de gravação com e sem estrutura, forma própria, conceito antigo e carrossel; ficha de Falando para câmera sem "Como se desenvolvem" e com as outras seções; pedido da criação de conceitos lido com as estruturas e a marca de compatibilidade de cada formato; telas conferidas no navegador. Cópia do banco antes: `data/copias-banco/2026-11-30-1632-antes-fatia4`.
**Não conferido:** uma criação de conceitos real com as estruturas (paga, fica para a validação das Fatias 2 a 5); o aviso de forma própria diferente no cartão (nenhum conceito atual tem estrutura e formato de forma própria ao mesmo tempo).
**Custo:** zero.


## D64. Método em três blocos e conceito completo e variado (2026-11-30)

**Contexto:** quinta fatia da tarefa dos conceitos (D60). O método inteiro ia para a criação de conceitos e para o roteiro; as regras de escrita (travessão, contagem de palavras, formato de entrega, partes do vídeo) só faziam ruído na criação de conceitos. E o conceito não dizia quem fala, que situação acontece, o que se mostra, qual fala do público abre nem a forma do CTA; o redator recebia só o código das evidências, sem dor nem força.
**Decisão: método em três blocos**
- **Blocos:** "Vale para os dois" (o que é um bom criativo, assunto no começo do gancho, a lista dos mecanismos de gancho, saturação, fatos da oferta e encenação, compliance), "Conceito" (promessa, variedade do lote) e "Escrita" (gancho falado, 3 ganchos com mecanismos diferentes, gancho visual, promessa no roteiro, corpo, CTA, partes do vídeo, cara de IA, formato de entrega, estático e carrossel). A criação de conceitos recebe "Vale para os dois" + "Conceito"; o roteiro, "Vale para os dois" + "Escrita". As regras do cliente e o compliance continuam indo para os dois.
- **Divisão do v5 conferida por código:** as 41 linhas de conteúdo do v5 estão num dos blocos, nenhuma repetida; só a linha 15 foi partida (os 3 ganchos em Escrita, a lista dos mecanismos em "Vale para os dois", com o rótulo "Mecanismos de gancho"). A linha 20 (onde a promessa entra no roteiro) foi para Escrita; a 42 (saturação) para "Vale para os dois", a pedido do Breno, porque o redator também pode repetir o que todo concorrente diz.
- **Guardado pelo caminho C:** coluna `metodos.blocos` com os três textos; `metodos.texto` é a junção com os títulos fixos ("# Vale para os dois...", "# Conceito...", "# Escrita..."). Uma numeração só: cada versão guarda os três, e o histórico da tela diz que bloco mudou. Versões anteriores sem blocos vão inteiras para os dois lados. O chat continua salvando o texto inteiro (`salvar_metodo`, sem mudar a definição da ferramenta): o código separa pelos títulos e recusa se faltar algum. Descartados: um bloco por linha com numeração própria (três ids em cada lote e execução) e um texto só separado por títulos sem coluna (frágil).
- **Versão 6, salva a pedido do Breno**, com as cinco trocas aprovadas: Corpo ("começa pelo concreto que a estrutura do conceito pede..."), CTA ("use a forma de CTA do conceito..."), Partes do vídeo (vêm da estrutura do conceito nos formatos de gravação e do esqueleto nos de forma própria; saiu "pauta"), Variedade ("tipo de conceito" virou "estrutura do conceito") e contraste ("no máximo um por roteiro; no gancho, só como forma do mecanismo contrário do esperado"). A tela `/metodo` mostra os três blocos separados e editáveis.
**Decisão: conceito completo e variado**
- **Campos novos** em `ConceitoProposto` e em `conceitos`, todos independentes do formato (D30): `situacao`, `provaAMostrar`, `falaQueAbre` com o código da evidência (`falaQueAbreEvidencia`), `portaVoz`, `formaCta` (lista fixa em `src/lib/formas-cta.ts`: convite direto, pergunta, desafio, continuação da história, fala do porta-voz), `rotuloPersona` e `rotuloDor` (até 3 palavras, para o nome do anúncio) e `exploracao` (coluna criada, usada na Fatia 6). O tipo de gancho passa a ser a chave de um dos 8 mecanismos (`src/lib/mecanismos.ts`); fora da lista, fica o texto que veio e a conferência avisa.
- **Fala que abre conferida pelo código:** só vale como citação se o texto (sem acento, maiúscula e pontuação) estiver no trecho da evidência citada (`conceitos.fala_verificada`). Não achada, o cartão avisa e o redator a recebe como inspiração, não como citação. Fala trocada à mão perde a conferência.
- **Regras de variedade** no pedido, escaladas a partir do lote de 10 (`limitesDeVariedade`): pelo menos 4 estruturas e nenhuma em mais de 2; nenhuma forma de CTA em mais de 3; nenhum mecanismo de gancho principal em mais de 2; mesma dor exige estrutura e situação diferentes. **Conferência por código** depois que os conceitos chegam (`conferirLote`): conta estruturas, formas de CTA e mecanismos, pares de mesma dor e falas não encontradas, e registra avisos nos eventos. Não reescreve nada.
- **Redator** (`pedidoDoRoteiro`): passa a receber dor e força, situação, o que se vê ou se prova, a fala que abre (o texto literal, com o código), quem fala, o mecanismo do gancho principal e a forma do CTA.
- **Nome do anúncio:** entram estrutura, rótulo da persona, rótulo da dor e forma do CTA, na ordem estrutura, persona, dor, força, exploração, formato, forma do CTA e mecanismo do gancho.
- **Tela:** o cartão mostra os campos novos; a edição manual ganhou os campos e as listas de mecanismo e forma do CTA; conceitos antigos continuam abrindo (campos vazios não aparecem).
**Esquema de saída conferido na API** com uma chamada mínima, antes do lote real: aceito (o limite de tamanho da D29 não foi atingido). Custo US$ 0,0101, um pouco acima do "menos de US$ 0,01" estimado (2.462 tokens de entrada).
**Conferido:** migrações `20261130200417_metodo_em_blocos` e `20261130200736_conceito_completo` (só colunas novas), aplicadas com a trava; `generate` sem diferenças; v6 salvo e lido de volta (os três blocos batem com a separação do texto; a criação de conceitos não recebe Corpo nem Variedade de escrita, o roteiro não recebe Variedade); typecheck e lint limpos; telas `/metodo` e cartão/edição do conceito conferidas no navegador. Cópia do banco antes: `data/copias-banco/2026-11-30-1706-antes-metodo-v6`.
**Não conferido:** uma criação de conceitos real com os campos novos e as regras de variedade, e o custo real por lote (a estimativa do relatório era de cerca de US$ 0,05 a mais por lote); é a validação das Fatias 2 a 5, paga, que espera a confirmação do Breno.
**Custo:** US$ 0,0101 (teste do esquema).


## D65. Estimativa com 2,2 caracteres por token e validação das Fatias 2 a 5 no UOL Host (2026-11-30)

**Estimativa de custo:** a conta de tokens de entrada usava 4 caracteres por token e subestimava a entrada pela metade (a tela mostrava cerca de 10 mil tokens numa criação de conceitos que usava de 18 a 27 mil; pendência da D29). Passou a 2,2 caracteres por token, a medida da pesquisa dos roteiros, numa constante única (`CARACTERES_POR_TOKEN` e `tokensDe` em `src/lib/precos.ts`), usada na criação de conceitos, na análise, na extração de material, na escrita e na checagem.
**Validação (paga, confirmada pelo Breno):** lote L2 do UOL Host com o mesmo pedido do L1 (10 vídeos de 45 a 60 s, só Falando para câmera e Caixinha de perguntas, observação "foco em quem já conhece o problema e está perdido com as opções"), rodado antes da Fatia 6 e das mudanças nas personas, para medir só as Fatias 2 a 5.
- **Custo:** US$ 0,458 (máximo estimado US$ 0,472), contra US$ 0,245 do L1. Entrada 21.989 tokens (L1: 18.531); saída 18.523 tokens (L1: 8.527), 93% do limite de 20 mil. O aumento é quase todo de saída (raciocínio e campos novos), muito acima dos cerca de US$ 0,05 estimados no relatório.
- **Variedade, contada pelo código:** L2 com 8 estruturas (nenhuma em mais de 2), 8 mecanismos de gancho (nenhum em mais de 2), 5 formas de CTA (no máximo 3), 4 porta-vozes, 10 situações diferentes e 10 falas que abrem, todas encontradas no trecho da evidência citada. Nenhum aviso de lote concentrado. O L1 não tinha estrutura, forma de CTA, porta-voz, situação nem fala; os tipos de gancho eram texto livre, com 2 repetições.
- **O que não mudou:** as mesmas 2 personas (5 e 5; no L1, 6 e 4), 9 dores fortes e 1 média, a mesma divisão de consciência (5 e 5), 10 dores diferentes.
- **Efeito colateral:** a sugestão de formato concentrou em Falando para câmera (8 de 10; no L1, 5 e 5), porque, com o pedido limitado a dois formatos, a Caixinha só combina com a estrutura Pergunta do público.
**Limite de saída (decisão do Breno depois da validação):** a criação de conceitos passa de 20 mil para 28 mil tokens de saída (`CONCEITOS.maxTokensSaida`), para o lote de 10 não chegar perto do corte. Paga-se só o que for usado; o custo máximo mostrado na tela de um lote de 10 sobe para cerca de US$ 0,65. Descartado: baixar o esforço de alto para médio (mais barato, mas pode tirar variedade dos conceitos).
**Custo:** US$ 0,458 (lote de validação).


## D66. Conceitos de exploração: testar se dor média também vende (supera em parte a D38) (2026-11-30)

**Contexto:** sexta fatia da tarefa dos conceitos (D60). A força da dor é o julgamento da análise sobre quanto e com que intensidade o público fala dela (`SISTEMA` de `src/lib/analise.ts`), não sobre o que converte. Pela D38, dor média entrava no máximo em um quarto do lote, e nunca se sabia se ela também vende.
**Decisão:**
- **A base da D38 continua:** dor fraca não vira conceito (nem como exploração), e a maior parte do lote vai para dor forte.
- **Conceitos de exploração no pedido do lote** (`pedido.exploracao`): padrão de 2 em 10 (arredondado: um lote de 8 também tem 2), editável no formulário "Criar conceitos", no máximo metade do lote. Eles vão para dores, desejos ou objeções de força média que ainda não tiveram conceito neste cliente: o pedido traz a lista das que já tiveram (`doresJaUsadas`). Os outros conceitos seguem a D38.
- **Marca no conceito** (`conceitos.exploracao`, criada na D64): sai da criação de conceitos, aparece como selo "exploração" no cartão e entra como etiqueta no nome do anúncio, junto da força.
- **Conferência por código:** avisa nos eventos quando vieram mais ou menos conceitos de exploração que o pedido, quando um deles não parte de dor média, quando repete uma dor que já teve conceito no cliente e quando algum conceito parte de dor fraca.
- **Sem dado da Meta não há conclusão:** a leitura do resultado por força e exploração é da Fatia 7.
**Supera:** na D38, a regra de que dor média só entra até um quarto do lote e nunca como teste marcado.
**Conferido:** typecheck e lint limpos; conferência testada com um lote bom (nenhum aviso) e um lote montado com todos os problemas (os 8 avisos esperados); campo novo conferido na tela, com o padrão 2 num lote de 8. O chat (`iniciar_conceitos`) recebe o padrão sem mudar a definição da ferramenta. **Não conferido:** um lote real com exploração (pago).
**Custo:** zero.


## D67. Gancho sem rótulo seguido de dois-pontos, e o conceito 8 do L2 descartado (2026-11-30)

**Contexto:** no lote L2 do UOL Host, 7 de 10 começos de gancho abriam com um rótulo e dois-pontos ("E-mail da empresa: ...", "Site de advogada: ..."); no L1 eram 1 a 2 de 10 nos conceitos e 0 a 2 de 9 nos roteiros. É o jeito mais curto de cumprir "o assunto no primeiro segundo", mas não é como alguém fala.
**Decisão:**
- **Nenhum gancho abre com rótulo seguido de dois-pontos.** Vale para o começo do gancho do conceito e para os 3 ganchos de cada roteiro. O assunto continua no começo, dito como fala, numa frase com verbo ("Paguei 5 mil num site de advogada", e não "Site de advogada: me pediram 5 mil").
- **A regra no pedido é sobre a forma, não só sobre a pontuação:** o gancho começa com uma frase falada, com verbo, e nunca com o rótulo do assunto seguido da frase, seja com dois-pontos, vírgula ou travessão (falando só de dois-pontos, o Claude troca por vírgula e o molde continua). Abertura falada como "Olha só" pode vir com vírgula.
- **Onde está:** no `SISTEMA` da criação de conceitos (e na descrição do campo `inicioGancho`), no `SISTEMA_ESCRITA` e no método global v7, bloco "Vale para os dois", logo depois da regra do assunto no primeiro segundo (também na lista inicial `METODO_GLOBAL_INICIAL_BLOCOS`).
- **Checagem pelo Claude:** a pergunta 4 do `SISTEMA_CHECAGEM` (campo `ganchoFalado`) confere se algum gancho começa pelo rótulo do assunto, sem verbo, com qualquer pontuação; vira o item "Gancho começa com frase falada, sem rótulo".
- **Regra de código** (`aberturaComRotulo` em `src/lib/mecanismos.ts`): conta como rótulo o texto antes dos primeiros dois-pontos quando tem até 6 palavras, sem ponto, interrogação ou exclamação antes, e os dois-pontos fora de aspas. Os pedidos dizem ao Claude para não usar dois-pontos nas 6 primeiras palavras, para a regra do pedido e a do código serem a mesma. A conferência dos conceitos (`conferirLote`) avisa nos eventos; a checagem por código do roteiro reprova ("Gancho sem rótulo com dois-pontos"). Roteiros antigos não são checados de novo.
- **Pega também** abertura falada como "Olha só: ..." (aceito: o Claude é avisado da mesma regra).
- **Conceito 8 do L2 descartado:** a fala que o abre é sobre concorrentes, mas o conceito chama atenção para a renovação, ponto em que o UOL Host já tem reclamação (Reclame Aqui: renovação automática sem aviso; comentário em vídeo sobre o UOL Host: renovação de domínio pelo dobro da concorrência). Mesmo com o preço de renovação nas evidências, não vira anúncio. Os conceitos 4 e 10 (olhar o total) ficam: o site do UOL Host mostra o total anual; o roteiro não pode prometer pagamento mês a mês.
**Conferido:** typecheck e lint limpos; a regra de código pega os 7 do L2 e, no L1, "Site:", "Domínio, hospedagem e e-mail profissional:" e "E-mail da empresa é coisa séria:".
**Validação (paga, confirmada pelo Breno):** 3 roteiros do L2 em Falando para câmera, com estruturas diferentes (#1 Comparação, #4 Objeção respondida, #6 Erro comum), escritos com a regra nova, aprovados e marcados fora do aprendizado (não são escolha do Breno). Nenhum gancho com rótulo, pelas duas checagens; ganchos de 11 a 18 palavras (L1: 18 a 21). Falhas da checagem: "produto no início" em dois ganchos (fala do público e filtro com promessa, que tendem a não abrir pelo assunto) e afirmações sobre o produto sem evidência em #1 e #6. Custo US$ 1,398 em duas execuções com cache (0,693 + 0,705), igual ao L1 (US$ 1,395).
**Custo:** US$ 1,398 (roteiros de validação).

## D68. Plano das personas: de onde vêm, editáveis e refeitas sem refazer a análise (2026-11-30)

**Contexto:** as personas saem das falas do público, que mostram quem comenta, não necessariamente quem compra. No UOL Host, nenhum material do cliente entrou na análise; das 5 personas, 3 se apoiam só em comentário e reclamação, e a de força alta "autônomo leigo" é alimentada por tutoriais de site grátis. O L2 usou só as 2 personas de força alta (pela D38), daí o assunto estreito.
**Decisão (ordem aprovada pelo Breno):**
- **P1:** o código conta as evidências de cada persona por fonte (público, material do cliente, site, anúncio) e marca a persona que só se apoia em comentário e reclamação.
- **P2:** personas editáveis por cliente (editar, renomear, desativar); a criação de conceitos usa a versão editada. Análise nova substitui as personas e arquiva as antigas, mas avisa antes quando houver persona editada pelo Breno.
- **P4:** o pedido das personas exige sinal de compra (pagou, paga ou intenção explícita, com o código da evidência) e gatilho de compra; força alta exige sinal de compra; só dúvida não basta.
- **P4, plano ajustado pelo Breno (2026-11-30; não feito ainda):**
  - A persona deixa de nascer da dor ("duas personas não podem ter a mesma dor central") e passa a nascer da motivação central, que pode ser dor, desejo, momento de vida (abrir um MEI, conseguir o primeiro cliente, sair do Gmail) ou status. Cada persona traz o tipo de motivação, e as personas de um cliente não podem ter todas o mesmo tipo.
  - Sinal de compra: separar as falas de quem comprou ou usa ("contratei", "migrei", "uso há dois anos") das de quem só tem dúvida ou reclama. Força alta exige sinal de compra ou intenção explícita.
  - Gatilho de compra: o que faz a pessoa comprar agora.
  - Toda persona é uma hipótese: a que não tem sinal de compra nem dado do cliente aparece marcada como "hipótese"; quem confirma é o resultado na Meta, pela etiqueta da persona no nome do anúncio.
  - Cliente que vende direto pelo site, sem comercial, não sabe quem é a persona: o Estudo mostra uma lista do que pedir ao cliente mesmo assim (o plano mais vendido, as perguntas mais comuns do suporte e do chat do site, os dados do analytics). O que ele mandar entra como material do cliente.
  - Persona de força média pode entrar nos conceitos de exploração (regra no pedido, junto da P4).
- **P2, ajustes do Breno:** a tabela `personas` guarda as evidências pelo id, não pelo código E__ (os códigos mudam a cada análise); a conversão para os códigos da análise atual só acontece ao montar o pedido. Os conceitos guardam `persona_id` além do nome, para a leitura por persona continuar certa depois de renomear.
- **Registrado para a fatia de coleta:** os termos de busca passam a cobrir momentos de vida e de compra, não só dores.
**P2 feita (2026-11-30):** tabela `personas` (migração `20261130213541_personas`, com a cópia das personas da última análise de cada cliente, códigos convertidos em ids, e a ligação `conceitos.persona_id` pelo nome). Funções em `src/lib/personas.ts`; ações em `src/app/acoes-personas.ts`; tela `EditorPersonas` (`src/components/editor-personas.tsx`) na seção Personas da Análise (Estudo): editar (nome, força, consciência, quem, quer, trava), desativar e ativar, ver como veio da análise, reativar arquivada; nome repetido entre as atuais é recusado. A criação de conceitos e a estimativa usam `analiseComPersonasDoCliente`: as ativas, com os ids convertidos nos códigos da análise do pedido (evidência fora dela fica de fora); o conceito guarda nome e `persona_id`, e a edição do conceito também. Análise nova: `aoGuardarAnalise` troca as personas (as atuais vão para arquivadas) se nenhuma foi editada; se houver editada, não troca, avisa nos eventos e a tela mostra "Substituir pelas novas" (`pendenciaDePersonas`). O cartão Criar conceitos mostra só as ativas, com atalho para o Estudo.
**Conferido:** migração testada numa cópia (5 personas do UOL Host, 39 evidências pelo id, nenhum id inválido; os 20 conceitos com persona ligados) e aplicada no banco, com cópia antes (`data/copias-banco/2026-11-30-1836-antes-personas`); o pedido sai com os mesmos nomes e códigos da análise; na tela, editar abre e cancela, desativar e ativar voltam ao estado inicial. **Não conferido:** salvar uma edição no banco real (marcaria a persona como editada) e a troca por análise nova (paga). A ferramenta de leitura da análise no chat ainda mostra as personas da análise, não as editadas (corrigido na P4).
**P4 construída (2026-11-30), sem rodar a análise inteira (pedido do Breno: testar pela P3):**
- Persona ganha motivação central e o tipo (dor, desejo, momento de vida, status), gatilho de compra, sinal de compra (comprou ou usa, intenção explícita, só dúvida ou reclamação) e as falas de compra (`evidenciasCompra`). Regras em `REGRAS_PERSONAS` (`src/lib/analise.ts`), as mesmas na análise e no refazer. Os exemplos de momento de vida no pedido são genéricos (D24).
- O código confere o que dá (`limparPersonas`): sinal de compra declarado sem fala de compra válida vira "só dúvida"; força alta sem sinal de compra cai para média (com aviso); avisa quando todas as personas têm o mesmo tipo de motivação.
- Tabela `personas` com as colunas novas (`motivacao`, `tipo_motivacao`, `gatilho`, `sinal_compra`, `compra_evidencia_ids` pelo id; migração `20261130214445_personas_p4`, testada numa cópia, com cópia antes em `data/copias-banco/2026-11-30-1851-antes-personas-p4`). Editáveis na tela, menos as falas de compra.
- Marca "hipótese" (`ehHipotese`, `src/lib/apoio-persona.ts`): sem fala de compra ou intenção e sem material nem site do cliente. Aparece na Análise e no Criar conceitos. Personas anteriores à P4 não têm sinal: as 3 do UOL Host sem nada do cliente aparecem como hipótese.
- Sem material próprio do cliente (natureza "interno"), a seção Personas mostra o que pedir a ele, lido da seção "Quem compra" de `docs/onboarding-cliente.md` (`pedidosQuemCompra`, `src/lib/onboarding.ts`): mudou o documento, muda a tela.
- Criação de conceitos: persona de força média pode entrar nos conceitos de exploração (pedido e `conferirLote`, que passa a aceitar exploração pela dor média ou pela persona média); a situação do conceito nasce da motivação e do gatilho da persona quando houver. O pedido leva os campos novos por extenso.
- Chat: `ver_analise` devolve as personas ativas da tabela, na versão editada (`analiseComPersonasDoCliente`), para o chat não criar conceito com persona desativada.
**P3 construída (2026-11-30), caminho B:** `src/lib/refazer-personas.ts`, execução `refazer_personas`, Opus 5.5 com esforço médio e saída até 12 mil tokens. Lê os itens e as frases da última análise (sem personas, concorrentes, saturação e anúncios) e as evidências de público, material e site do cliente; evidência mais nova que a análise ganha código novo no pedido. Mesmas regras da P4 e a mesma limpeza. Grava pela mesma função da análise (`gravarPersonas`): as atuais, inclusive as editadas, vão para Arquivadas (a tela avisa antes, no botão de confirmação). Botão "Refazer personas" na seção Personas da Análise, com o custo máximo calculado do próprio pedido (UOL Host: 102 evidências, no máximo US$ 0,37).
**Ajuste do Breno antes do teste:** o refazer leva também um resumo dos 15 anúncios de concorrentes há mais tempo no ar (os mesmos da criação de conceitos: anunciante, dias no ar e o começo da fala ou da legenda, sem código), porque mostram quem os concorrentes tentam atrair. Vale como sinal de possível cliente, mas sozinho não cria persona nem sustenta força alta. Os 83 anúncios completos continuam de fora.
**Teste (pago, confirmado pelo Breno, 2026-11-30):**
- Conferência do esquema da análise inteira com a persona da P4: chamada mínima, aceita, US$ 0,016 (linha `conferencia_esquema` em `execucoes`).
- Refazer personas no UOL Host: US$ 0,238 (entrada 32.387, saída 5.436; máximo US$ 0,37). Saíram 6 personas no lugar de 5: 4 de força alta e 2 de média, 5 com sinal "comprou ou usa" e 1 com intenção explícita, nenhuma marcada como hipótese (todas têm fala de compra; 4 têm depoimento do site do UOL Host). Tipos de motivação: momento de vida, dor (3), status, desejo. As 5 antigas foram para Arquivadas.
- Pontos fracos achados na conferência das falas de compra: na persona "Profissional em início de carreira", as falas são de quem fez o próprio site seguindo tutorial (uma delas no Canva, grátis), não de quem comprou hospedagem; na persona "Quem paga caro no fornecedor atual", uma das falas é de quem saiu do UOL Host para a Locaweb. As reclamações de reajuste dessa persona são contra a HostGator.
- Depois da leitura, o Breno corrigiu à mão "Profissional em início de carreira" para "só dúvida" e força média.
**Duas regras novas de fala de compra (pedido do Breno, 2026-11-30; valem da próxima análise ou refazer, o refazer não rodou de novo):**
- Fala de compra mostra pagamento ou uso pago desta categoria de produto; quem fez sozinho ou de graça (ferramenta gratuita, tutorial) é "só dúvida". Regra no pedido (`REGRAS_PERSONAS`).
- Fala de quem deixou o próprio cliente, e qualquer evidência citada numa reclamação contra o cliente, não é fala de compra. Regra no pedido e no código: `limparPersonas` recebe os códigos das reclamações contra o cliente e das frases marcadas `contraCliente` (`codigosContraCliente`) e os tira de `evidenciasCompra`, com aviso; sem fala de compra restante, o sinal vira "só dúvida" e a força alta cai para média. Conferido na cópia do banco com as personas atuais do UOL Host: sairiam a fala de quem foi para a Locaweb ("Quem paga caro") e a reclamação de quem tem loja há dois anos ("Lojista"). Quem saiu do cliente sem que a fala esteja numa reclamação só é pego pela regra do pedido.
- **P3 por último, caminho B:** "Refazer personas" numa chamada só de personas (Opus), lendo os itens e as frases da análise, as falas do público e o material e o site do cliente, cerca de US$ 0,15 a 0,20, contra cerca de US$ 0,53 da análise inteira. Supera, só para as personas, o descarte da segunda chamada na D29: aqui ela roda só a pedido e custa um terço da análise.
- **Exploração (amplia a D66):** persona de força média pode entrar nos conceitos de exploração.
**Descartado:** refazer a análise inteira para mudar personas (mais caro e apaga as edições); Sonnet no refazer (mais barato, risco de qualidade).
**Custo:** P1, P2 e P4 sem custo para construir; P3 por uso.
**P1 feita (2026-11-30):** `apoioDaPersona` (`src/lib/apoio-persona.ts`, sem banco) conta as evidências citadas por fonte (público, material do cliente, site, anúncio, outras, sem evidência guardada); selo "só comentário e reclamação" quando todas as achadas são do público, "nada do cliente" quando não há material nem site. Aparece na seção Personas da Análise (Estudo) e na lista "Personas da análise" do cartão Criar conceitos (`personasComApoio` em `src/lib/personas.ts`). No UOL Host: 3 das 5 personas só com comentário e reclamação; as 2 de força média têm 2 trechos do site cada. Conferido com prints; typecheck e lint limpos. Ainda não entra no pedido da criação de conceitos.


## D69. Próxima fatia depois das personas: ficha do produto e ligação no conceito (registrada, não começada) (2026-11-30)

**Contexto:** nos 3 roteiros do L2 (D67), o conceito acha a dor e a cena, mas não prova por que o produto resolve aquela dor, e o roteirista inventa a ligação. O #1 vende dois produtos (Criador e hospedagem) e fecha com dois preços e dois caminhos; o #4 depende de um fato que não temos (Plano P cobrado de uma vez ou mês a mês); no #6 o produto não resolve o problema mostrado (e-mail no nome da empresa vale em qualquer provedor) e o roteirista inventou "o login fica comigo".
**O que fazer (pedido do Breno; plano antes de mexer, esperar o ok):**
1. Ficha do produto por cliente: produtos e planos, preço, como é cobrado (mensal, anual, à vista, parcelado), período, renovação, o que vem incluso, como é usar, o que a pessoa encontra depois do clique e o que não se pode prometer. Cada item com fonte (código da evidência ou "cliente") e situação (confirmado ou a confirmar). O que falta vira lista de perguntas para o cliente.
2. Rascunho pago pelo Claude a partir do site e dos materiais do cliente (custo mostrado antes); o Breno confere e edita na pasta Cliente do Estudo.
3. Conceito ganha "produto" (um item da ficha) e "ligação" (por que esse produto resolve essa dor, apontando o item da ficha). Um produto por conceito. Ligação sem item confirmado: a conferência avisa e o cartão mostra "sem ligação".
4. O roteirista só afirma sobre o produto o que está na ficha; a checagem dos fatos da oferta confere contra a ficha e reprova afirmação fora dela.
5. Avaliar à parte o dossiê do conceito: o roteirista recebe a ficha do produto do conceito e as evidências que o conceito cita, no lugar de todas as evidências; mostrar efeito no custo e risco; parte separada, testada à parte.
6. O Estudo avisa, no "Analisar" e no "Montar o estudo", quando o cliente não tem nenhum material próprio: aí as personas e a ficha saem só de fonte pública.
**Perguntas já conhecidas do UOL Host:** Plano P cobrado à vista no ano ou mês a mês; preço de renovação; se o domínio grátis vale no Plano P e por quanto tempo; quantas contas de e-mail vêm; se o Criador de Sites inclui domínio e como é cobrado; se o Plano P aceita WordPress; se o titular controla as senhas das caixas pelo painel.
**Fatos que as personas novas pedem e não temos (Breno, 2026-11-30):** o gatilho do lojista ("a UOL custa metade do concorrente") depende de comparação de preço, e a persona "o e-mail ou o site não pode cair" depende de garantia de funcionamento. Entram na ficha como itens "a confirmar" e viram perguntas ao cliente (preço comparado com quais concorrentes e de quando; se há garantia de disponibilidade, qual e por escrito). Até a ficha existir, nenhum conceito promete preço menor que o concorrente nem garantia de que o site ou o e-mail não cai.
**L3 no UOL Host (2026-11-30, US$ 0,50, só conceitos, pedido do L2 com exploração 0):** as personas novas espalharam os conceitos (5 personas, 4 tipos de motivação, contra 2 personas no L2), mas o assunto quase não abriu: 8 de 10 em preço, 6 em e-mail, 7 dores diferentes (L2: 9). Causas apontadas pelo Breno: o conceito ainda nasce de uma dor da lista da análise, e a motivação da persona não vira o motivo do conceito, então os mesmos itens de preço e de e-mail voltam com outra persona; e a observação do pedido ("perdido com as opções") puxa para comparação de preço (sai dos próximos lotes). Os conceitos #5 e #6 prometem "R$ 0,99 no primeiro mês" da loja virtual, tirado de um anúncio do próprio UOL Host na Meta com 9 dias no ar, sem evidência citada.
**Entram nesta fatia (Breno, 2026-11-30), na mesma migração do conceito:**
7. O campo "dor" do conceito vira "motivo", com tipo (dor, desejo, momento de vida, status ou objeção). O motivo sai de um item da análise (dores, desejos, objeções) ou da motivação e do gatilho de uma persona.
8. Num lote de 10, nenhum motivo se repete. Sem motivos fortes suficientes, a criação usa motivos de força média em vez de repetir, e avisa. **Supera mais um pouco a D38** (que preferia repetir uma dor forte a usar uma média): a variedade de motivo passa a valer mais que a repetição da dor forte; a força ainda ordena (fortes primeiro, médias só para completar).
9. O lote tem pelo menos 3 tipos de motivo.
10. Oferta com validade: "R$ 0,99 no primeiro mês" da loja virtual entra na ficha como "a confirmar", com validade. Conceito não promete oferta de validade desconhecida.
**Plano aprovado (Breno, 2026-11-30):** ficha em tabelas (não texto no cliente); rascunho lendo as páginas do site, teto US$ 0,30; sem motivos suficientes, o lote sai menor com aviso (não usa força baixa); motivo repetido só com aviso e marca no cartão (sem segunda chamada paga). Ajustes do Breno: tipos de item também garantia, diferencial com prova, prova social e página de destino (seção "A oferta" de `docs/onboarding-cliente.md`); item tirado de página lida guarda a URL e o trecho literal, conferido pelo código no texto da página; botão "Confirmar os itens do site lidos hoje", sem as ofertas. Ordem: 1 e 2 sem custo, 3 com teste pago, 4 e 5 com um L4 só de conceitos, 6 e 7 com 3 roteiros.
**Partes 1 e 2 feitas (2026-11-30):**
- Migração `20261130233423_ficha_produto`: tabelas `produtos` e `itens_ficha`; no conceito, `dor`, `forca_dor` e `rotulo_dor` renomeadas para `motivo`, `forca_motivo` e `rotulo_motivo`, e colunas novas `tipo_motivo`, `motivo_origem`, `produto_id`, `ligacao` e `ligacao_itens`. O `generate` (rodado pelo Breno com "renomear") trocou dois pares: `rotulo_dor` ia para `forca_motivo` e `forca_dor` para `tipo_motivo`; corrigido à mão no SQL antes de aplicar (o snapshot estava certo, e um `generate` seguinte não acusou diferença). Testada numa cópia: os 68 conceitos com os mesmos valores (mesmo hash antes e depois). Cópia antes em `data/copias-banco/2026-11-30-2035-antes-ficha-produto`.
- Aba Produto na pasta Cliente do Estudo (`FichaProduto`, `src/app/acoes-ficha.ts`, sem custo): produtos (criar, editar, desativar, excluir com confirmação) e itens (criar, editar, confirmar, voltar a "a confirmar", excluir), agrupados por produto e por tipo; "Vale para todos os produtos" para item sem produto. Lista "perguntar ao cliente" com os itens a confirmar e botão de copiar. Oferta mostra quando foi vista e a validade ("validade desconhecida" quando vazia). Regras em `src/lib/ficha-tipos.ts`: `podePrometer` (confirmado; oferta também com validade vigente; "não prometer" nunca é promessa) e `confirmavelEmBloco` (página lida hoje, trecho conferido, a confirmar, não oferta).
- UOL Host: 3 produtos (Hospedagem Plano P, Criador de Sites, Loja Virtual) e 10 itens a confirmar: a oferta de R$ 0,99 no primeiro mês da Loja Virtual (anúncio da Black November do próprio UOL Host, visto em 28/11, validade desconhecida), "metade do preço dos concorrentes" (só um comentário de 2023), garantia de disponibilidade do site e do e-mail, e as perguntas já conhecidas (cobrança e renovação do Plano P, domínio grátis, contas de e-mail, WordPress, domínio no Criador de Sites, senhas das caixas pelo painel). Conferido com prints, sem erro no navegador; a tela Copy abre normal depois da renomeação.
- **Pendente para a parte 4 (Breno, 2026-11-30):** a coluna virou `motivo`, mas o código ainda usa "dor" para o conceito: `dor`, `forcaDaDor` e `rotuloDor` no esquema da criação (`src/lib/conceitos.ts`), e os nomes nas telas e no nome do anúncio (`copy/page.tsx`, `lista-conceitos.tsx`, `codigo-anuncio.ts`, `chat-ferramentas.ts`). Fecha na parte 4: no fim dela, um grep não acha "dor" ligado a conceito. As fontes e categorias de evidência e o tipo de motivação "dor" continuam.
**Ajustes antes da parte 3 (Breno, 2026-11-30):**
- Editar um item que veio de página e mudar o texto ou a URL tira o "trecho conferido" (`verificado` volta a falso), e ele sai do confirmar em bloco. A origem pode ser trocada na edição para "você" ou "o cliente disse"; página lida e evidência só vêm do sistema (dá para manter, nunca escolher à mão).
- Feito: `salvarItem` (`src/app/acoes-ficha.ts`) e o formulário da aba Produto; item do PagSeguro e pergunta nova da comparação gravados no UOL Host.
- O comentário da "metade do preço" diz também "desvantagem de ficar preso ao pagseguro nos recebimentos. Taxas nas alturas.": item novo a confirmar na Loja Virtual ("A Loja Virtual ainda obriga a receber pelo PagSeguro? Quais as taxas por venda?"); a pergunta do item de comparação passa a pedir também o nome do concorrente e a data da comparação.
**Parte 3 construída (2026-11-30), ainda não rodada:** `src/lib/rascunho-ficha.ts`, execução `rascunho_ficha`, Sonnet 5.5, saída até 12 mil tokens, teto de US$ 0,30.
- Pedido do Breno: o rascunho recebe os itens que já existem (códigos I1, I2...) e, quando a página responde um deles, preenche esse item (texto, URL, trecho, origem "página lida"), que continua a confirmar; não cria item repetido (o código também descarta repetidos pelo texto e pelo trecho). Item já confirmado não é mexido. Lê as condições da página (asterisco, rodapé, letras miúdas, perguntas frequentes): o que o preço promocional exige e o preço de renovação; o que a página não diz vai para as lacunas, nos eventos.
- Páginas: o código lê a home e escolhe pelos links até 10 páginas do próprio site (`escolherPaginas`): as que citam um produto da ficha, as de preço e oferta (inclusive `/lp/`), as que citam o que o cliente vende (cadastro), depois as de primeiro nível; sem blog, login, checkout e institucionais.
- Leitura: direta (grátis); o navegador da Apify só entra numa página bloqueada se, no pior caso (US$ 0,10 por página), ainda couber no teto junto com o máximo do Claude.
- O leitor de páginas (`src/lib/leitor-site.ts`) passou a juntar ao texto as perguntas frequentes que ficam só nos dados estruturados da página (JSON-LD `FAQPage`): no UOL Host é onde estão respostas como "O UOL Host cobra comissão sobre vendas?". Vale para toda leitura de página do sistema.
- O código confere cada trecho no texto da página (`verificado`); item com trecho não achado fica sem a marca e fora do confirmar em bloco. Página fora da lista lida, tipo fora da lista ou sem trecho: descartado. Produto que não está na ficha vira produto novo (aviso nos eventos).
- Tela: na aba Produto, "Rascunho pelo Claude: ver páginas e custo" lê o site só pela leitura direta, sem custo, e mostra as páginas, o tamanho, o custo esperado e o máximo; "Confirmar e montar o rascunho" roda.
- Prévia no UOL Host (sem custo): 11 páginas, todas pela leitura direta; esperado US$ 0,11, máximo US$ 0,19. A página da Black November diz "9 a 30 de novembro" e "R$ 0,99 no 1º mês, após R$ 29,90/mês" (Loja Virtual, plano Start).
**Ajustes antes de rodar (Breno, 2026-11-30):**
- Rodar hoje, sem a Black November. A prévia passou a ter caixas para marcar as páginas (o custo recalcula na hora, `estimarRascunho` em `src/lib/rascunho-custo.ts`) e uma observação para a execução, que vai no fim do pedido. A exclusão da Black November vai na observação desta execução, não no texto de sistema (nome de campanha de um cliente não entra no pedido de todos, como na D24). Nesta execução ficaram fora a página da Black Friday, a de E-mail Marketing e a de UOL Anúncios.
- Regra no texto de sistema do rascunho (vale sempre): preço junto de nome de campanha, data, "de/por", contagem regressiva ou selo de desconto é "oferta" (com validade se a página disser), nunca "preco"; preço com condição fixa ("no plano anual", "total de R$ X por ano") é "preco", com a condição no texto.
- O botão "Confirmar os itens do site lidos hoje" não confirma preço nem oferta: o Breno confere esses um a um, olhando o site (`confirmavelEmBloco`).
- Item confirmado e "não prometer" valem mais que a página: o rascunho não cria item que os contradiga e põe a contradição em lacunas. Motivo: o Breno já confirmou itens do Plano P com o cliente e criou "Não dizer Domínio grátis no Plano P", e a página de hospedagem diz "Domínio Gratuito".
- Contradições (pedido do Breno): a saída do rascunho tem uma lista própria de contradições com item confirmado ou "não prometer", cada uma com o trecho literal, a página e a condição que a página dá (o que vale, por quanto tempo, o que exige). O código confere o trecho e registra cada uma como aviso, com o link da página.
**Primeira execução (2026-11-30): falhou, US$ 0,19, nada gravado.** 8 páginas, entrada de 33 mil tokens; a saída bateu no limite de 12 mil tokens com o JSON cortado em 8,9 mil caracteres. Causa: o Sonnet 5.5 raciocina por padrão (esforço "high") e o raciocínio conta no limite de saída. O erro veio do SDK, em inglês, porque ele tenta ler o JSON antes de devolver a resposta. Correção: esforço "low" (é extração literal), limite de 16 mil tokens e mensagem em português quando a resposta vier cortada. Nova estimativa para as mesmas 8 páginas: esperado US$ 0,12, máximo US$ 0,23 (teto US$ 0,30).
- O Breno trocou o esforço para "medium": separar preço de oferta, ler condições e achar contradição pedem raciocínio, e o código não confere essa parte. O máximo não muda (é calculado pelo limite de 16 mil tokens).
- Observação acrescentada nesta execução: "A lista de extensões da busca de domínio (.com.br | .com | .online...) não é a condição do domínio grátis. Se a página não disser extensão, prazo e exigência de plano anual do domínio grátis, o item fica a confirmar."
- **Melhoria registrada (a fazer):** o rascunho gravar cada item assim que ele fecha na resposta (`leitorDeItens`, como a criação de conceitos na D57), para uma resposta cortada não perder tudo.
**Segunda execução (2026-11-30): US$ 0,10** (entrada 33 mil tokens, saída 3,5 mil; esforço "medium"). 6 itens preenchidos e 10 novos, todos com o trecho conferido na página; nada da Black November gravado como fato. Três contradições, com trecho e link: o "não prometer" do domínio grátis do Plano P (a página de domínios diz "Ganhe 1 ano de domínio grátis, válido para todos os planos anuais"), as 2 caixas de e-mail confirmadas pelo cliente (a página diz 5 caixas) e a cobrança do Plano P (a página só mostra o preço do anual). Lacunas: preço de renovação, período mínimo, preço do plano mensal, validade dos cupons, garantia de disponibilidade, plano e renovação do Criador de Sites, senhas das caixas.
- **Erro achado e corrigido:** 4 dos 6 itens preenchidos não foram respondidos: o rascunho escreveu por cima do texto original uma nota de "a página não diz" (inclusive no "Não dizer Domínio grátis no Plano P" do Breno), com origem "página lida" e trecho conferido de outra frase, o que deixava esses itens confirmáveis em bloco. Os 4 voltaram ao texto, à origem e à pergunta de antes, sem trecho. Correção no código: item "não prometer" nunca é preenchido (o assunto vai para contradições); o pedido diz que item só é preenchido com fato e que o que a página não responde vai para lacunas; e o código descarta como lacuna o texto que começa por "A página não", "Não há na página" e parecidos.
**Decisões do Breno depois da segunda execução (2026-11-30):**
- O confirmar em bloco deixa de fora item com pergunta aberta: confirmar tira o item da lista de perguntas, e a parte em aberto nunca seria perguntada (`confirmavelEmBloco`).
- Antes de confirmar em bloco, a tela lista cada item com o texto e o trecho lado a lado (e o link), e confirma só os itens mostrados ("Li e confirmo estes N"; `confirmarItensDoSiteDeHoje` recebe os ids). Motivo: "trecho conferido" só prova que a frase está na página, não que ela sustenta o item. Na primeira lista do UOL Host, o item "Plano P: SSD 20 GB, 2 sites, cPanel, SSL..." tem trecho que só sustenta "SSD 20 GB, 2 sites".
- Correções na ficha do UOL Host: "2 caixas de e-mail" era teste do Breno e virou "5 caixas de e-mail profissional incluídas no Plano P" (origem página, trecho "E-mail Profissional 5 caixas", a confirmar); o "Não dizer domínio grátis no Plano P" estava errado e virou "O que inclui": "1 ano de domínio grátis, só no plano anual" (trecho de `/registro-de-dominio`, a confirmar), com a lista de extensões do cartão do plano na pergunta; a observação do Breno sobre essa lista estava errada (ela fica no cartão do plano, logo abaixo de "Domínio Gratuito"). Item novo "não prometer" da Loja Virtual, confirmado, do Breno: "Não dizer nem sugerir que vender na Loja Virtual não tem taxa. 'Sem comissão' é do UOL Host; o PagSeguro cobra por venda." Os dois trechos foram conferidos de novo no texto das páginas.
- Os preços o Breno confirma em 2026-12-01, um a um, olhando o site depois do fim da Black November. O L4 roda depois disso.
**Partes 4 e 5 construídas (2026-11-30), sem custo, ainda não rodadas:**
- Motivo (`src/lib/motivos.ts`, sem banco): `montarMotivos` faz a lista numerada M1, M2... com os itens da análise (dores, desejos, objeções) e a motivação e o gatilho das personas ativas; força alta antes de média, força baixa fora. Cada motivo traz tipo (dor, desejo, momento de vida, status, objeção), força, origem, evidências, se já teve conceito no cliente e os motivos "parecidos" (pelo menos metade das evidências do menor em comum, mínimo 2). O Claude aponta o código; o texto, o tipo e a força gravados vêm da lista (`conceitos.motivo`, `forca_motivo`, `tipo_motivo`, `motivo_origem`). Motivo de persona sem persona escolhida fala com a persona do motivo.
- Regras no pedido (texto de sistema dos conceitos): nenhum motivo se repete; fortes primeiro e médios em vez de repetir; sem motivos suficientes, o lote sai menor; pelo menos 3 tipos de motivo quando a lista tiver; dois motivos sobre o mesmo assunto contam como um. Supera a regra da D38 de "um quarto do lote" para força média e a de preferir repetir a dor forte.
- Conferência por código (`conferirLote`, só avisa): motivo repetido; motivo fora da lista; menos de 3 tipos; motivo médio usado com motivo forte sem conceito; motivos parecidos no mesmo lote; conceito sem ligação; exploração que repete motivo já usado; lote menor que o pedido.
- Produto e ligação (`fichaParaPedido` em `src/lib/ficha.ts`): o pedido leva os produtos ativos (PR1...), os itens que podem ser prometidos (IF1..., `podePrometer`) e, por produto, o que não pode ser afirmado (a confirmar, oferta sem validade, "não prometer"). O conceito traz produto, ligação e os itens que a provam; o código só aceita item que pode ser prometido do produto escolhido ou que vale para todos (`produto_id`, `ligacao`, `ligacao_itens`). Fatos da oferta só dos itens confirmados da ficha; sem ficha, da análise, como antes.
- Cartão do conceito: "Motivo do conceito" com tipo e força; "Produto e ligação" com os itens (item que deixou de estar confirmado aparece em âmbar); selos "motivo repetido" e "sem ligação" (só em conceito criado depois da D69). Nome do anúncio: as etiquetas de força viraram "motivo-forte", "motivo-medio" e "motivo-fraco".
- A pendência da renomeação foi fechada: o código não chama mais o motivo do conceito de "dor" (esquema da criação, tela Copy, cartão, nome do anúncio, chat, redator). Continuam com "dor" o tipo de motivo, as dores da análise, as fontes de evidência e as regras de escrita.
- Conferido sem custo no UOL Host: 25 motivos (13 de força alta, 5 tipos); a ficha no pedido com 2 itens que podem ser prometidos hoje (os dois do Plano P), o resto como "a confirmar"; estimativa do L4 (pedido do L3 sem a observação) no máximo US$ 0,66. O esquema da criação mudou (motivo, produto, ligação): antes do L4, uma conferência do esquema de cerca de US$ 0,02.
**Ajustes do Breno na ficha antes do L4 (2026-11-30):** garantia de disponibilidade e senhas pelo painel voltaram para "a confirmar" (sem fonte, confirmados por engano); o Plano Start perdeu "sem taxa de transação sobre as vendas" (esbarra no "não prometer" da Loja Virtual; "sem comissão" já cobre); o domínio do Criador de Sites ficou só com o fato, com a pergunta "O plano 'Crie você mesmo' inclui domínio?"; o preço do Plano P perdeu a nota sobre a renovação. O item "Preço de renovação do Plano P" não existia mais na ficha e voltou como "a confirmar".
**Conferência do esquema e L4 (2026-11-30):** esquema da criação aceito (US$ 0,012). L4 no UOL Host: US$ 0,51 (máximo US$ 0,66), pedido do L3 sem a observação e exploração 0, com 12 itens que podem ser prometidos.
- 10 conceitos, 10 motivos sem repetição: 4 desejos, 3 dores, 2 objeções e 1 status (L3: todos de dor); 7 de força alta e 3 de média; 7 da análise e 3 de persona. As 5 personas com 2 conceitos cada. Produtos: Criador de Sites 4, Plano P 4, Loja Virtual 2. Pela mesma contagem por palavra do L3: preço em 6 (L3: 8), e-mail em 5 (L3: 6).
- Ligações: nenhuma sem ligação. Itens da ligação por tipo: "o que inclui" 10, preço 7, diferencial 6. **7 de 10 ligações usam item de preço** (nenhuma só de preço), acima do limite de 4 em 10 pedido pelo Breno.
- O Breno leu o L4 como bom: o peso de preço nas ligações vem da ficha (só preço, o que inclui e o diferencial da IA estão confirmados), não da ligação; o código não muda por isso.
- Avisos da conferência: M11 e M7 sobre o mesmo assunto (#4 "quem paga caro só pelo e-mail" e #6 "e-mail incluído de verdade"); 3 motivos de força média usados com 6 de força alta sem conceito. Os 6 fortes que ficaram de fora (suporte só com robô, falar com uma pessoa, e-mail fora do ar, renovação "vem a facada", medo de não conseguir cancelar) não têm item confirmado na ficha que os responda.
**Depois do L4 (Breno, 2026-11-30):**
- Perguntas novas na ficha do UOL Host, a confirmar, para todos os produtos, para os motivos fortes sem conceito: "Tem atendimento com uma pessoa (telefone ou chat humano)? Em que horários?" (como é usar) e "Como a pessoa cancela? Tem multa ou fidelidade?" (fidelidade e renovação).
- Palavras internas: "ficha", "conceito", "motivo", "ligação" e "item" (e os plurais) não podem chegar ao anúncio. O pedido de conceitos as proíbe nos campos que vão para o redator e `conferirLote` avisa quando aparecem; o pedido do roteiro as proíbe no texto que vai ao ar; a checagem por código do roteiro reprova ("Sem palavras internas", `palavrasInternas` em `src/lib/palavras-internas.ts`, no texto que vai ao ar e no texto na tela). Efeito conhecido: fala comum como "por esse motivo" também reprova.
**Partes 6 e 7 construídas (2026-11-30), sem custo:**
- Parte 6: o redator recebe, no pedido de cada roteiro, o produto do conceito, a ligação e os fatos do produto que podem ser afirmados (IF1, IF2...; itens confirmados do produto e os que valem para todos, `fatosDoProduto` em `src/lib/roteiro.ts`), mais o que não pode ser afirmado (não prometer, a confirmar). Fatos da oferta só desses itens; `fatosUsados` cita o código IF. A checagem pelo Claude recebe os mesmos fatos como a única fonte de fato da oferta e conta como falta o que afirma ou sugere algo de "não afirme" ou "a confirmar" ("Fatos da oferta sustentados pelos fatos do produto"); as evidências ficam só como contexto de quem fala e da cena (D58 continua). A checagem por código dos números aceita os números dos fatos do produto e das evidências. Conceito sem produto (anterior à D69 ou cliente sem ficha) segue a regra antiga, das evidências. A estimativa da escrita soma até 1.000 tokens do bloco de fatos.
- Parte 7: sem material próprio do cliente (natureza "interno"), os cartões "Coletar pesquisa" (onde fica o "Montar o estudo") e "Analisar" mostram que as personas e a ficha vão sair só de fonte pública e onde está o que pedir. Conferido com print no UOL Host.
**Ajustes do Breno antes dos roteiros do L4 (2026-11-30):**
- Palavras internas no roteiro: a checagem por código reprova só "ficha" e "conceito" (`PALAVRAS_QUE_REPROVAM`). "Motivo", "ligação" e "item" são fala comum ("por esse motivo", "uma ligação resolve", que vai aparecer nos conceitos de atendimento) e passam para a checagem pelo Claude, numa pergunta nova (5, `termoInterno`): "alguma palavra soa como termo interno do sistema, e não como fala do anúncio?" (item "Sem termo interno do sistema"). O pedido do roteiro proíbe "ficha" e "conceito" e as outras três só no sentido de termo da agência. O pedido de conceitos continua proibindo as cinco nos campos.
- Fato de um plano não pode parecer valer para outro: item de preço ou de "o que inclui" que vale só para um plano leva o nome do plano no texto. No UOL Host, o único que faltava era o preço do Criador de Sites, que virou "Plano Crie você mesmo: R$ 19,90/mês no plano anual, total de R$ 238,80/ano" (trecho conferido de novo na página, que traz o nome do plano). O que o texto antigo dizia além do preço virou item próprio, a confirmar: "Plano Crie você mesmo: páginas ilimitadas, IA e mais de 40 templates." (trecho "Páginas ilimitadas" conferido).
**Roteiros do L4 (2026-11-30, aprovado pelo Breno, fila):** conferência do esquema da checagem com a pergunta 5 aceita (US$ 0,005). A fila tem teto de US$ 1 por execução e os 3 davam no máximo US$ 1,39: foram duas execuções, #1 e #5 (US$ 0,75) e #8 (US$ 0,29), total US$ 1,04 com a conferência. Por roteiro: #1 US$ 0,45 (pagou a escrita do cache), #5 US$ 0,30, #8 US$ 0,29. Exportados em `Claude outputs/roteiros-L4.md`.
- Custo: cada checagem pelo Claude relê a lista inteira de evidências sem cache (cerca de 50 mil tokens, perto de US$ 0,20 por roteiro), mais que a própria escrita na fila. Com os fatos do produto como fonte da oferta, as evidências na checagem só servem de contexto: é o ponto do dossiê do conceito (item 5 desta decisão).
- Fatos usados: só itens confirmados da ficha (IF), nenhum "a confirmar". Os redatores puseram nas dúvidas o que estava a confirmar (renovação, cobrança, cancelamento, cupons, templates do Crie você mesmo) e o #1 não usou o domínio grátis para não misturar com o preço do Crie você mesmo.
- Checagem: #1 reprovado em fatos ("Você não instala nada", "você só troca nome, serviços e contato": como é usar não está confirmado). #5 reprovado em fatos por um falso alarme (a própria explicação diz que o preço está sustentado e manda desconsiderar). #8 reprovado em números (4,87 e 4,13, contas feitas a partir das taxas confirmadas numa venda de R$ 100), em produto no início (H2 e H3 só citam "loja virtual" no meio ou no fim) e em fatos ("Susto no extrato, zero"). Nenhuma palavra interna nem termo interno.
- O Breno leu os 3 como bons: o problema do L2 (conceitos parecidos) está resolvido. Os ajustes que vieram da leitura estão na D70.
**Busca sem custo nas páginas do rascunho (2026-12-01, pedido do Breno):** o texto das páginas lidas no rascunho não fica guardado; as 8 páginas foram relidas só pela leitura direta (grátis, sem Claude nem Apify) para achar (a) trechos de "como é usar" do Criador de Sites, da Loja Virtual e da Hospedagem e (b) menção a desconto só no primeiro período. Resultado: as páginas de Loja, Criador e Hospedagem mostram "DESCONTO 50 %", "33%" e "16%" na aba do plano anual, sem dizer se o preço vale só no primeiro ciclo nem o preço da renovação; "no primeiro ano" aparece só no registro de domínio (R$ 0,99 no 1º ano, contratando 2 anos ou mais) e no domínio grátis dos planos. Os trechos foram mostrados ao Breno, que decide o que entra na ficha.
**Leitura do Breno e itens novos (2026-12-01):** as contas batem com um mensal de R$ 29,90 nos três planos de entrada (14,90 é 50%, 19,90 é 33%, 24,90 é 16% a menos), então o selo de desconto é do anual comparado ao mensal, não promoção de primeiro ano; os preços continuam confirmados. Entraram na ficha do UOL Host, origem página, com o trecho literal relido no dia e conferido pelo código (11 de 11 achados), a confirmar pelo lado a lado: Criador, como é usar (a IA cria o site a partir do nome, do que a empresa faz e da área; depois se ajusta texto, cor e imagem) e "cria e edita em tempo real pelo painel"; Criador, depois da compra (SSL automático em até 48h depois de configurar o domínio); Loja, como é usar (monta sem programar, com templates, publica em poucas horas); Loja, o que inclui, em quatro itens (um por trecho: frete calculado sozinho, descrição de produto pela IA, loja adaptada a celular, tablet e computador, PagBank com cartão, boleto e Pix desde o primeiro dia) e o domínio grátis por 1 ano nos mensais Pro e Loja Pronta e em todos os anuais; para todos os produtos, em dois itens (os trechos ficam em lugares diferentes da página), "Suporte 24/7" e "Atendimento por WhatsApp com especialistas". "Não prometer" confirmados, origem Breno: a loja pronta em minutos (Loja); atendimento feito por uma pessoa até o UOL Host confirmar (todos); quanto custa a renovação ou que o preço se mantém depois do primeiro ano (todos). A pergunta do item de renovação passou a ser: "O desconto do plano anual (50% no Start, 33% no Criador, 16% no Plano P) continua na renovação? Qual o preço do plano mensal de cada um?".
**Dossiê do conceito, teste (2026-12-01, aprovado pelo Breno, máximo US$ 0,17):** só a checagem pelo Claude dos roteiros #1, #5 e #8 do L4, com as evidências citadas no conceito (as de base e a da fala que abre, 4 por conceito, cerca de 2,2 mil caracteres) no lugar das 210 da análise (cerca de 105 mil caracteres), sem gravar nos roteiros (`rechecarRoteiro` em `src/lib/roteiro.ts`, execução `teste_checagem`). Custo US$ 0,096 (US$ 0,030 a 0,034 por roteiro); a entrada caiu de cerca de 50,7 mil tokens (contados sem custo) para 4,3 a 4,8 mil, perto de 90% a menos na checagem. A comparação também mudou a checagem (D70: sem a regra do produto no começo, falta sim ou não) e a ficha (itens novos do Criador, "não prometer" novos).
- #1: continua reprovado em fatos pelos mesmos trechos ("Você não instala nada", "você só troca nome, serviços e contato"), agora apontando que o jeito de usar está "a confirmar" (os itens novos).
- #5: fatos passou (o falso alarme virou "apontado e não é falta"). Novo falso alarme em "gancho falado": H1 marcado como rótulo com a própria explicação dizendo que não é (o "ok" vem antes da explicação no esquema).
- #8: fatos passou; as contas 4,87 e 4,13 foram conferidas pela própria checagem e "Susto no extrato, zero" foi lido como veredito, não falta (hoje era falta). A checagem por código dos números não rodou de novo: o roteiro foi escrito antes das contas.
- Sem diferença de veredito que dependa das evidências que saíram: as faltas de hoje e as do dossiê vêm dos fatos do produto.
**Dossiê como padrão e explicação antes do veredito (Breno, 2026-12-01):** a checagem pelo Claude passa a receber o dossiê do conceito (`evidenciasDaChecagem` em `src/lib/roteiro.ts`) em vez de todas as evidências. Conceito sem produto continua com todas, porque nele as evidências são a fonte dos fatos da oferta. A estimativa da escrita usa o maior dossiê do lote. O redator continua lendo todas, que ficam em cache entre os roteiros do lote. Em todos os itens da checagem pelo Claude (`SaidaChecagem`: gancho falado, compliance e fatos; termo interno não tem veredito), a explicação vem antes do veredito, porque o modelo escreve na ordem do esquema. O esquema da checagem e o do roteiro (contas, D70) mudaram: antes da próxima escrita, uma conferência do esquema de cerca de US$ 0,01.

## D70. Checagem do roteiro: falta sim ou não, contas conferidas pelo código e o fim da regra do produto no começo do gancho (2026-12-01)

**Contexto:** na leitura dos roteiros do L4 (D69), o #5 foi reprovado em fatos com a própria explicação mandando desconsiderar; o #8 foi reprovado em números por R$ 4,87 e R$ 4,13, contas certas feitas com as taxas confirmadas do PagSeguro numa venda de R$ 100; e o #8 foi reprovado porque H2 e H3 não diziam "loja virtual" no começo.

**Decisão (Breno):**
1. **Falta: sim ou não.** Cada trecho que a checagem pelo Claude aponta em "Fatos da oferta sustentados" traz `falta` (verdadeiro ou falso). Só a falta reprova; o que foi apontado e não é falta aparece no detalhe como "Apontado e não é falta". (`SaidaChecagem.promessasSemFato` em `src/lib/roteiro.ts`.)
2. **Contas declaradas.** O roteiro declara cada número calculado em `contas`: o resultado como aparece no texto e a conta com os números dos fatos confirmados ("4,47% × 100 + 0,40"). O código refaz a conta (`src/lib/contas.ts`: + − × ÷, porcentagem, parênteses, vírgula decimal; a precisão é a do resultado escrito) e confere que os números da conta estão nos fatos ou no próprio texto. Conta certa: o resultado passa em "Números com fonte"; a regra nova "Contas certas" aparece quando há conta. A checagem pelo Claude recebe as contas certas e conta o resultado como sustentado. Roteiros anteriores não têm contas: nada muda neles.
3. **A regra "produto ou categoria no início do gancho" sai de vez.** Saiu da checagem pelo Claude (era a pergunta 1, `produtoNoInicio`), do pedido do roteiro (`SISTEMA_ESCRITA`), do pedido de conceitos (`SISTEMA` e a descrição de `inicioGancho`), do chat (`SISTEMA_CHAT` e as ferramentas) e do método global: **versão 8**, com a v7 guardada. No método, a seção "Gancho: o assunto no começo" virou "Gancho" e diz que o gancho não precisa nomear o produto ou a categoria no começo; o título do estático perdeu "com o produto ou a categoria no começo". Nunca houve checagem por código desta regra. Continua a D67 (gancho falado, sem rótulo e dois-pontos) e as outras regras do gancho.

**Motivo:** a regra estava dura demais: o gancho que parte da situação da persona já filtra o público. A falta sim ou não e as contas tiram dois alarmes falsos que faziam o Breno ler reprovação onde não havia erro.

**Descartado:** aceitar qualquer número que esteja perto de um fato (sem a conta, o código não sabe de onde veio); deixar a regra do produto só como aviso (o Breno decidiu tirar de vez).

**Fica igual:** roteiros e checagens já gravados (o item "Produto ou categoria no início do gancho" continua neles como histórico). A estrutura Revelação (`ESTRUTURAS_INICIAIS`) ainda pede, na primeira parte do corpo, "já com o assunto no começo": é do corpo, não do gancho, e não foi mexida.

## D71. O chat faz tudo o que as telas fazem, menos excluir (2026-12-01, em andamento)

**Pedido do Breno:** o chat ganha as ações das telas que ainda não tinha, menos excluir, em fatias: primeiro personas e ficha (itens 2 e 3), depois conceitos e roteiros a partir de um gancho, conceito completo, roteiro do chat com checagem pela ficha e o resto do inventário (itens 4 a 7). O inventário das ações que faltavam foi aprovado. Das 13 que ele não tinha pedido, entram as 9 grátis no fim da fatia de 4 a 7 ("substituir personas" e "limpar o aprendizado de formato" só depois de o chat dizer o que muda e o Breno confirmar) e o "Buscar as fontes com o Claude" (pago, com estimativa); ficam para depois a fila de coleta e as duas da Meta. A criação de conceitos com persona e gancho fixos (item 4) também aparece na tela Copy, como dois campos opcionais.

**Fatia 1, construída (itens 2 e 3), sem custo:**
- Confirmação de ação grátis: ferramenta com `confirmar` para o laço como uma paga, e a tela mostra o que muda ("Esta ação muda dados. Confirma?"). Usada para confirmar item da ficha (um ou em bloco); vai servir para substituir personas, limpar o aprendizado e trocar a sigla. Mais forte que "só quando eu pedir": mesmo que o chat chame sem o Breno pedir, nada grava sem o ok na tela.
- Personas: `ver_personas`, `criar_persona`, `editar_persona`, `definir_persona_ativa`, `reativar_persona_arquivada` e `refazer_personas` (paga; estimativa no UOL Host: até US$ 0,37). O chat procura evidências com `buscar_evidencias` e liga as que achar, pelo id. O código (`src/lib/persona-chat.ts`) descarta id que não é do cliente, tira das falas de compra as citadas em reclamação contra o cliente, calcula o sinal de compra (compra ou intenção só com fala de compra; com evidências e sem ela, "só dúvida") e a força pela regra da análise aplicada por código (`forcaPelasEvidencias`): sem evidência, uma só, ou só notícia e mercado, baixa; alta só com fala de compra e 3 evidências ou 2 fontes, sem contar notícia e mercado; o resto, média. Hipótese pela regra de sempre (`ehHipotese`): sem fala de compra nem dado do cliente. A persona do chat nasce "editada" e sem análise de origem; a força só muda à mão se o Breno pedir (`forca` em `editar_persona`).
- Persona hipótese no lote automático: só em conceito de exploração. Lote sem exploração deixa a persona hipótese fora do pedido, com os motivos dela (`motivosEFicha(..., { semHipotese })`); com exploração, ela vai marcada `hipotese: true`, a regra está no pedido e `conferirLote` avisa conceito fora da exploração com persona hipótese. Quando o Breno pedir no chat N conceitos para uma persona (item 4), o pedido dele vale acima dessa regra e da força.
- Ficha: `ver_ficha` (itens com "pode prometer", por que fica fora do conceito, "confirmável em bloco hoje" e a lista "Perguntar ao cliente" pronta para copiar), `salvar_item_ficha` (cria ou edita; na edição, o que não vem fica; origem breno ou cliente; confirmar pede o ok), `confirmar_itens_do_site_de_hoje` (o ok mostra cada item lado a lado com o trecho e a URL), `ver_paginas_rascunho_ficha` (grátis: lê o site e mostra as páginas, o custo esperado e o máximo) e `rascunho_ficha` (paga; o máximo sai sem reler o site, `maximoDoRascunhoSemLer`, nunca acima do teto de US$ 0,30).
- Conferido sem custo no UOL Host, pelas próprias ferramentas: persona sem evidência sai baixa e hipótese; com as 7 evidências e as 3 falas de compra de uma persona existente, alta; com uma fala só, baixa e hipótese; id falso descartado com aviso; tirar as falas de compra derruba para média; nome repetido recusado. As 4 personas de teste foram apagadas. A caixa de confirmação foi conferida com print numa conversa falsa (apagada).
- Efeito notado: a força calculada pode passar da que a análise deu. As evidências de "Profissional em início de carreira" (média, editada pelo Breno) dão alta pela regra do código, porque têm fala de compra e duas fontes.
- Servidor: o Turbopack do `next dev` deixou de recarregar arquivos alterados durante a sessão (o servidor seguia com a versão antiga de `roteiro.ts` e `chat-ferramentas.ts`). Reiniciar resolve.


**Antes da fatia 2 (Breno, 2026-12-01):**
- **Força de persona que já existe só muda se o Breno pedir.** Mudando as evidências, as falas de compra ou o sinal pelo chat, a força de hoje fica; o resultado traz a força de hoje e a calculada para o chat mostrar. Com o pedido do Breno na conversa, `editar_persona` recebe `forca` ("calculada" ou a escolhida) e passa pelo ok na tela, que mostra a força de hoje, a nova e a calculada (`previaDaForca` em `src/lib/persona-chat.ts`). Vale para toda persona que já existe, também as criadas pelo chat: o sistema não distingue edição à mão de edição pelo chat (as duas marcam "editada"). Supera, nessa parte, "a força só muda à mão se o Breno pedir" da fatia 1. Na criação pelo chat, a força continua calculada.
- **"Profissional em início de carreira":** as 3 falas de compra eram comentários em vídeos de site grátis (dois no Canva, um no WordPress com Elementor grátis): fez o próprio site, não comprou hospedagem, então não são fala de compra (D68). Saíram das falas de compra e continuam ligadas como evidência. Sinal "só dúvida", força média (a calculada também é média), sem a marca de hipótese (tem 2 trechos do site do UOL Host). Isso desfaz o "efeito notado" acima: sem essas falas, a calculada não passa de média.
- **Roteiros do L4:** no #5, "carlos" virou "contato" no e-mail (fala, cena e texto na tela), como versão 2, sem chamada paga e com a checagem da versão 1. O #1 foi reescrito (versão 2) com os fatos confirmados de "como é usar" do Criador de Sites (a pessoa informa nome, o que faz e área, a IA cria o site, ela ajusta pelo painel em tempo real; suporte 24/7 e WhatsApp), com três cuidados do Breno no pedido: SSL só com a condição da página (instalado automaticamente em até 48h depois de configurar o domínio), nada sobre DNS e sem "Você não instala nada". Conferência do esquema do roteiro e da checagem antes: aceita, US$ 0,017. Reescrita com checagem: US$ 0,506, acima do máximo estimado de US$ 0,498 (a trava confere o teto antes de cada chamada, não depois). Total US$ 0,523, contra o máximo combinado de US$ 0,52. A checagem passou em tudo; o redator deixou o SSL de fora. `Claude outputs/roteiros-L4.md` exportado de novo, com as versões.

**Versão 3 do #1 do L4 e duas regras da escrita (Breno, 2026-12-01):**
- A versão 2 acertou os fatos, mas virou lista de recursos e passou de 60 s. A versão 3 é só corte da 2, sem chamada paga: saíram "Tinha tanto medo do WordPress que não fui adiante." e "Apaguei tudo." (repetiam o H1) e a frase do suporte 24/7 e do WhatsApp; o CTA perdeu "escolhe um dos mais de 40 templates e"; o Depois termina em "eu mando o link.". Direção de cena, legenda, fatos usados e dúvidas acompanharam os cortes. Gravada por `guardarVersaoEditada` (`src/lib/roteiro.ts`): versão nova com o modo da versão de origem, só a checagem por código e o aviso "Sem checagem pelo Claude". Contagem final: H1 13, H2 12, H3 16, 165 palavras depois dos ganchos (a v2 tinha 208), 3 acima das 162 que cabem em 60 s.
- **Fatos confirmados são o que pode ser dito, não lista para usar inteira.** No pedido do roteiro (`SISTEMA_ESCRITA`), o redator usa os fatos da ligação do conceito e no máximo mais um ou dois; o resto fica de fora. Os fatos da ligação vêm marcados "(da ligação)" na lista IF1... (`fatosDoProduto`, pelos `ligacao_itens` do conceito).
- **Aviso de texto longo.** Em vídeo, a checagem por código avisa, sem reprovar, quando o texto depois dos ganchos passa de 2,7 palavras por segundo da duração máxima do conceito ("45 a 60 s": 162 palavras). `ItemChecagem` ganhou `aviso` (vem com ok verdadeiro); o documento do roteiro mostra os avisos à parte, com borda tracejada, e o título conta "N avisos".

**Fatia 2 (itens 4 a 7), construída e compilando (2026-12-01):**
- **Conceitos a partir de uma persona e de um gancho (item 4).** `PedidoLote` ganhou `personaFixaId` e `ganchoFixo`, pelo chat (`iniciar_conceitos` com `personaId` e `ganchoFixo`) e por dois campos opcionais no formulário "Criar conceitos" da Copy. O pedido do Breno vale acima das regras de força e de exploração: só a persona fixa vai no pedido, com os motivos dela e os da análise, qualquer que seja a força (inclusive hipótese); o lote não tem exploração; os conceitos variam motivo, estrutura e situação, e o código grava o gancho igual em todos. Faltando motivos diferentes, o lote sai menor e os eventos avisam (regra de sempre). Na escrita, o gancho vira o H1 palavra por palavra enquanto o começo do gancho do conceito for ele; a checagem por código reprova H1 diferente (espaços e pontuação do fim não contam) e H2 e H3 seguem com mecanismos diferentes. O fluxo no chat: estimativa, criação, os conceitos mostrados com `ver_lote` antes de qualquer roteiro; aprovar, escolher o formato (ou aceitar o sugerido) e escrever pelo redator do sistema só quando o Breno pedir, com o custo antes.
- **Conceito completo no chat (item 5).** `criar_conceito` e `editar_conceito` recebem todos os campos do conceito de hoje e passam pelas conferências do lote (`src/lib/conceito-chat.ts`). Motivo pelo código da lista (`ver_motivos`), com texto, tipo, força e origem tirados dela; produto e itens da ligação da ficha (só item que pode ser prometido, do produto ou de todos); estrutura (`listar_estruturas`) e formato que combinam. Conceito novo com formato escolhido nasce aprovado; sem formato, proposto. No chat, persona hipótese fora da exploração é só aviso. `ver_lote` mostra motivo, produto, ligação e itens, situação, prova, fala (e se foi encontrada), quem fala, CTA e exploração.
- **Roteiro do chat com a checagem pela ficha (item 6).** `guardar_roteiro` passa a ser paga: roda a checagem pelo Claude do lote (gancho falado, compliance, fatos da oferta pelos fatos do produto, termo interno), com estimativa antes (`estimarChecagem`) e uma linha em `execucoes` (tipo `checagem_chat`). O item "Escrito no chat" virou aviso: as regras foram conferidas, mas o texto não passou pelo redator do sistema. Supera a parte da D33 que deixava o roteiro do chat só com a checagem por código.
- **O resto (item 7 e as 9 aprovadas).** Ferramentas novas: `arquivar_persona` (ação nova `arquivarPersona`, com ok), `substituir_personas` e `limpar_aprendizado_de_formato` (com ok mostrando o que muda), `salvar_produto`, `definir_produto_ativo`, `salvar_estrutura`, `definir_estrutura_ativa`, `definir_referencia_ativa`, `sincronizar_obsidian`, `ver_formatos_sem_referencia`, `ver_nomes_do_anuncio`, `trocar_sigla` (com ok), `comparar_lotes`, `exportar_roteiros` (Markdown em "Claude outputs/"), `ver_fontes_coleta`, `salvar_fontes_coleta` e `buscar_fontes_com_o_claude` (paga, até US$ 0,75). Descartar, reativar e trocar estrutura e formato de conceito ficam em `editar_conceito`; desativar e reativar persona já existiam. Ficam para depois: a fila de coleta e as duas da Meta.
- **Conferido sem custo (2026-12-01), pelas próprias ferramentas no servidor:** as 64 definições aceitas pela API (contagem de tokens, grátis: 22,9 mil tokens, eram 15,1 mil); estimativas: 3 conceitos com a persona "Leigo" e um gancho fixo, até US$ 0,67 (sem fixos, US$ 0,69); guardar roteiro do #1 do L4 com a checagem, até US$ 0,07; buscar as fontes, até US$ 0,75. `ver_motivos` dá 25 motivos no UOL Host (20 com a persona "Leigo"); `ver_lote`, `comparar_lotes` (L3 x L4), `ver_nomes_do_anuncio` (UOL-L4-C01-v3), `ver_formatos_sem_referencia` e `exportar_roteiros` responderam (o arquivo de teste foi apagado). Caixas de ok de arquivar, substituir personas (6 saem, 5 entram da análise de 29/11), limpar aprendizado (13 escolhas), trocar sigla e recalcular força conferidas sem executar. Conferências do conceito: motivo fora da lista, evidência inexistente, item de outro produto, mecanismo fora da lista e persona inexistente recusados; fala não encontrada, rótulo no gancho e palavras internas avisados. Os dois campos novos da Copy conferidos com print. Efeito notado: a força calculada da persona "Leigo" (média hoje) daria alta (fala de compra e 9 evidências de 2 fontes); nada mudou.
- Servidor: travou de novo numa versão antiga do código; o Breno autorizou reiniciar nesta tarefa, sempre conferindo antes que não há execução rodando. Depois do reinício, a aba da Copy aberta no navegador do Breno entrou em laço de recarga; resolveu apagar `.next` e subir de novo.

## D72. Commit do código em cada execução (2026-12-02)

**Pedido do Breno:** o servidor rodou código velho 3 vezes em dois dias. Cada execução paga grava o commit atual em `parametros`, a tela Execuções mostra, e a execução avisa se havia arquivo alterado sem commit.

**Decisão:** toda execução nasce por `novaExecucao` (`src/lib/execucao-util.ts`), que troca os 17 `db.insert(execucoes)` espalhados. Ela lê o git na hora (`git rev-parse --short HEAD` e `git status --porcelain`, `src/lib/versao-codigo.ts`) e grava `commit`, `alteradosSemCommit` (até 20) e `totalAlteradosSemCommit`; com arquivo alterado, grava um evento "aviso" com a lista antes de qualquer outro. Sem git, a execução roda sem a versão. Na tela, o commit aparece ao lado da data e o selo âmbar diz quantos arquivos estavam alterados (a lista vai no texto ao passar o mouse e no aviso do passo a passo). Execuções antigas não têm o commit.

**Limite:** o commit diz o que está no disco quando a execução começa, não o que o servidor carregou na memória. Nos 3 travamentos o disco estava certo e o servidor, velho; o commit sozinho não teria mostrado o problema. Serve para saber com que código cada execução rodou quando o servidor está sadio, e para ver execução rodada com mudança sem commit.

**Descartado:** gravar a versão ao subir o servidor (não pega os commits feitos depois sem reinício) e uma coluna nova (o Breno pediu em `parametros`, e não precisa de migração).

**Conferido sem custo (2026-12-02):** num servidor à parte na porta 3001, com uma cópia do banco, uma execução de teste gravou o commit 7201cc6, os 14 arquivos alterados e o aviso; a tela Execuções mostrou o commit, o selo e o aviso no passo a passo (print). A tela ganhou também os nomes de `checagem_chat`, `conferencia_esquema` e `teste_checagem`, que apareciam crus.

**Causa dos travamentos e correção (Breno aprovou, 2026-12-02):**
- Causa: o Server Fast Refresh do Next 16.4.6, ligado por padrão, atualiza os módulos do servidor na memória em vez de relê-los do disco. A atualização é buscada por rota, só quando a rota é chamada, sobre um cache de módulos comum a todas. As provas: no primeiro travamento as telas e as actions tinham o código novo e as rotas `/api/...` não; uma rota criada depois da edição recebeu o `roteiro.ts` velho, o que só acontece com módulo vindo da memória; no código do Next, cada rota tem a própria base de versão e uma falha na atualização zera todas. O terceiro travamento veio logo depois de dois erros de sintaxe corrigidos; o gatilho exato não foi reproduzido. O vigia de arquivos funcionava.
- Correção: `npm run dev` passa a rodar `next dev --no-server-fast-refresh`; o Next volta a limpar o cache e reler do disco cada rota alterada. Conferido: depois de editar `roteiro.ts`, a rota seguinte já carregou o arquivo novo.
- Descartado: manter e reiniciar quando travar (o commit não mostra o travamento) e atualizar o Next (sem saber se corrige, e mexe em tudo).

**Carga de `roteiro.ts` e `chat.ts` (pedido do Breno, 2026-12-02):** cada um guarda, quando o servidor o avalia, o commit e o conteúdo do próprio arquivo (`cargaDoModulo`). No início de cada execução, `novaExecucao` confere as cargas de quem a roda: a escrita e a checagem passam a do roteiro, e o chat põe a dele em volta de cada ferramenta (`AsyncLocalStorage` no globalThis, `cargasDaChamada`). Se o arquivo no disco mudou depois da carga, o primeiro evento é "Servidor com código velho, reinicie", com o commit da carga e o do disco; `parametros.commitNaCarga` guarda o commit de cada carga e `parametros.servidorVelho` os arquivos velhos (selo vermelho na tela).
- Ajuste ao pedido: a comparação é pelo conteúdo do arquivo, não só pelo commit. Comparar o commit dá alarme falso depois de todo commit feito sem mudar arquivo, porque o módulo não é recarregado e o commit da carga fica para trás; o commit continua gravado e aparece no aviso.
- Conferido sem custo, por uma rota temporária que não grava nada: com o servidor novo, a carga do roteiro não acusa nada; uma carga simulada com outro conteúdo gera o aviso; depois de editar `roteiro.ts`, a carga nova tem hora e conteúdo novos, sem alarme.

## D73. Ajustes do teste do chat de 02/12: fala de outra ferramenta, domínio, tamanho, roteiros do chat e Caixinha (2026-12-02, em andamento)

**Pedido do Breno, depois da conversa de teste no UOL Host (lote de 02/12).** Em três partes, um commit por parte.

**Parte A, teste do chat:**
- **Fala de outra ferramenta virou depoimento.** "sem condições de pagar alguém pra fazer então eu mesmo fiz e estou satisfeita" é de quem fez o site no Canva e entrou como depoimento do UOL Host. Regra nova, nos conceitos (`SISTEMA` de `src/lib/conceitos.ts`, também para prova e porta-voz) e no redator (`SISTEMA_ESCRITA`): fala literal do público pode dar a dor e a situação; fala de resultado ou satisfação só vale como prova ou depoimento quando a evidência é sobre o produto do cliente. Na checagem pelo Claude, pergunta 5: "Alguma fala de resultado ou satisfação vem de quem usou outra ferramenta?" (`resultadoDeOutro`, cada trecho com a explicação antes do `deOutro`; só `deOutro` reprova). O esquema da checagem mudou: a primeira checagem paga depois disto também confere que a API aceita o esquema novo. **Superada pela D75 (2026-12-02):** a regra saiu dos conceitos, do redator e do chat, e a pergunta 5 saiu da checagem.
- **Domínio do Criador de Sites.** Releitura sem custo (só leitura direta) de `/criador-de-sites` e `/registro-de-dominio`: o Criador de Sites hoje só vende o "Crie você mesmo" (R$ 19,90/mês no anual); "Padrão" e "Avançado" não aparecem em nenhuma das duas páginas com preço, nem no HTML bruto. Só a página de domínio os cita ("1 ano de domínio grátis, válido para os planos anuais: Padrão ou Avançado"). Sem fonte, nenhum item de preço foi criado. Criado o item a confirmar do Criador de Sites "Domínio próprio no plano Crie você mesmo", com a pergunta ao cliente: "O Crie você mesmo publica com domínio próprio? O domínio é comprado à parte, e por quanto? Sem domínio, como fica o endereço do site?". Ponto para o Breno: o item confirmado "Domínio grátis por 1 ano nos planos anuais Padrão ou Avançado do Criador de Sites" fala de planos que o site não vende mais; pode levar um roteiro a prometer domínio grátis no Criador.
- **Tamanho antes da escrita.** O pedido do roteiro de vídeo traz o limite: "o texto depois dos 3 ganchos tem no máximo N palavras (X s a 2,7 palavras por segundo)" (`blocoTamanho` em `src/lib/roteiro.ts`), a mesma conta do aviso da checagem por código.

**Parte B, roteiros escritos pelo próprio chat:**
- **Oferecer guardar.** O `SISTEMA_CHAT` (item 7 de "Quando o pedido for um roteiro") manda o chat, ao terminar roteiros escritos na conversa, oferecer guardar: `criar_conceito` de cada um (grátis, com as conferências do lote) e `guardar_roteiro` (paga, com a checagem pela ficha e o custo antes). Só guarda se o Breno aceitar. O item 4 passou a dizer que fato da oferta sai dos itens confirmados da ficha (`ver_ficha`); sem ficha, das evidências.
- **Marca de terceiro.** Pergunta 6 da checagem pelo Claude: "O texto que vai ao ar cita marca de terceiro (Gympass, Canva, Google, concorrentes)?" (`marcaDeTerceiro`, cada trecho com a categoria que deveria entrar; qualquer trecho reprova). A checagem recebe a marca do cliente ("MARCA DO CLIENTE", `Contexto.cliente`), que não conta. Regra igual no redator e no chat: trocar pela categoria. **Superada pela D75 (2026-12-02):** marca de terceiro pode aparecer como parte da cena e da dor; a regra saiu do redator e do chat, e a pergunta 6 saiu da checagem.
- **Pergunta que depende de item a confirmar.** Regra no redator (`SISTEMA_ESCRITA`) e no chat: pergunta ou objeção cuja resposta depende de um fato a confirmar, ou que não está nos fatos, sai do roteiro; responder de lado ou com resposta vaga não vale.
- A regra da fala de outra ferramenta (parte A) também entrou no chat, que escreve roteiros como o redator.
- Custo: o `SISTEMA_CHAT` mudou, então a primeira mensagem de cada conversa já aberta perde o cache uma vez. O esquema da checagem ganhou mais um campo (a primeira checagem paga confere que a API aceita).

**Parte C, Caixinha de perguntas e fichas:**
- **Esqueleto da Caixinha (item 7).** Como executar: a pergunta do público abre o vídeo, lida por quem responde ou mostrada na tela, na voz de quem perguntou; a resposta vem logo em seguida; uma pergunta por vídeo, sequência rápida só quando o conceito pedir. Esqueleto: RESPOSTA (começa respondendo, sem repetir a pergunta: resposta seca, depois o porquê ou a prova) e CTA (o de antes). Gravado no banco e nos iniciais (`formatos-iniciais.ts`, `esqueletos-iniciais.ts`). Era "de três a quatro perguntas", e cinco das seis referências que são de fato Q&A têm uma pergunta só.
- **Ganchos por formato (item 8).** Coluna nova `formatos_anuncio.ganchos` (migração `ganchos_e_curadorias`): `mecanismos` (padrão de hoje) ou `mesma_pergunta`. Campo "Como são os ganchos" no cartão do formato (tela Formatos) e no `salvar_formato` do chat. Com `mesma_pergunta`, o pedido do roteiro diz que os 3 ganchos são a mesma pergunta dita de 3 jeitos e que o corpo começa pela resposta; com gancho fixo, H2 e H3 são a mesma pergunta em outras palavras; a checagem por código não cobra mecanismos diferentes. A Caixinha está em `mesma_pergunta`.
- **Curadoria segue as referências (item 9).** `SISTEMA_FICHA` (`src/lib/curadoria.ts`): os roteiros de referência valem acima da descrição do formato; a ficha segue os roteiros, nunca condena no "O que evitar" o que a maioria faz e aponta cada diferença na seção nova "## Diferenças da descrição". O pedido da ficha passou a levar também as instruções do esqueleto e como são os ganchos.
- **Comparação sem custo (item 10).** Feita por leitura de todos os formatos com referência (24 de 61) depois de sincronizar o Obsidian; a lista foi entregue ao Breno, sem mudar nada. Discordâncias principais: Caixinha (uma pergunta, ficha que condena o que as referências fazem), Respondendo comentários (até 4 dúvidas, comentário dito no gancho), Mito x Verdade (de 1 a 5 afirmações, sem exigir verdade), Storytelling, Antes ou Depois, Revelação, Passo a passo e Erro Comum (partes que faltam ou limites apertados), Narrado (ficha diz 2 roteiros, são 3). Referências no lugar errado: "Consórcio Embracon" segue na Caixinha (a nota está na pasta "Falando para câmera", mas a propriedade `formato` da nota diz Caixinha, e a propriedade vale acima da pasta em `formatoDaNota`); "Uber" (Mito x Verdade) e o Tweet na Tela são estáticos em formato de vídeo.
- **Refazer a ficha (item 11).** Botão por formato na tela Formatos e ferramenta paga `refazer_ficha_formato` no chat (caixa de ok com a estimativa). Prévia grátis: quantos roteiros, quantos ainda sem anotação, custo e teto (estimativa com 30% de folga mais a reserva de US$ 0,04). Roda em segundo plano: copia a ficha de hoje e as notas que vai anotar para `data/copias-obsidian`, anota as que faltam, reescreve a ficha pela regra do item 9 e sincroniza. A curadoria não tem cliente e `execucoes.cliente_id` é obrigatório (deixá-lo opcional quebrava 17 pontos do código): fica numa tabela própria, `curadorias` (status, teto, custo, resumo, erro, cópia, commit), com a última de cada formato mostrada no botão; reiniciar o servidor marca a que estava rodando como interrompida. Descartado: `cliente_id` opcional em `execucoes` e uma execução presa a um cliente qualquer.
- Conserto junto: `salvar_formato` do chat desmarcava "usa a estrutura do conceito" ao editar um formato (o campo não vinha e virava falso). Agora `usaEstrutura` e `ganchos` sem valor ficam como estão.
- Conferido sem custo: migração aplicada (cópia do banco em `data/copias-banco/2026-12-02-antes-ganchos-e-curadorias`), Caixinha gravada com o `usaEstrutura` preservado, prévia da Caixinha (7 roteiros, nenhum sem anotação, US$ 0,03 estimado, teto US$ 0,08), tela Formatos com a prévia e o campo dos ganchos (prints).

## D74. Pedido do redator enxuto, formatos a partir das referências e auditoria das regras (2026-12-02, em andamento)

**Pedido do Breno, depois da D73.** Ajustes imediatos (itens 1 a 4) e três frentes em etapas, cada uma mostrada antes da seguinte: tamanho e cara de lista (item 5), formatos a partir das referências (itens 6 a 8) e auditoria das regras com o pedido enxuto do redator (itens 9 e 10), com teste às cegas (item 11).

**Ajustes imediatos:**
- **Domínio do Criador.** O item "Domínio grátis por 1 ano nos planos anuais Padrão ou Avançado do Criador de Sites" passou a "a confirmar", com a pergunta "Os planos Padrão e Avançado ainda existem? O Crie você mesmo tem domínio grátis?". O site não vende mais esses planos.
- **Embracon.** A propriedade `formato:` da nota passou de "Caixinha de perguntas (Q&A)" a "Falando para câmera" (cópia antes em `data/copias-obsidian/2026-12-02T16-59-01-embracon-uber-tweet`), e o Obsidian foi sincronizado.
- **Uber e Tweet na Tela desativadas** até chegarem os formatos de estático: `usar: "não"` nas duas notas (mesma cópia), que a sincronização leva para `referencias.ativa`. É o jeito do Obsidian; a tela e as actions não mexem em referência do Obsidian.
- **"O que evitar" da ficha.** Regra no `SISTEMA_FICHA`: só entra o que nenhuma referência faz ou o que o Breno marcou; nunca o que dois ou mais roteiros fazem (exemplos: "depende", "recomendo demais", uma pergunta só). Como saber o que o Breno marcou: o `evitar` de nota anotada pela curadoria (`anotado_por`) vai ao pedido como "rascunho do Claude", só sugestão; sem `anotado_por`, como "marcado pelo dono". Hoje todas as notas têm `anotado_por`.
- **Ficha da Caixinha refeita** pelo "Refazer a ficha" (aprovado até US$ 0,08; custou US$ 0,025; 6 roteiros, sem o Embracon; cópia da anterior em `data/copias-obsidian/2026-12-02T16-59-57-197Z-ficha-caixinha-de-perguntas-q-a-`). A ficha nova segue as referências na abertura (pergunta e resposta seca), no desenvolvimento e em "uma pergunta por vídeo". Mas o "O que evitar" ainda condena o que referências fazem (tom de cobrança como "você tem o dever de mudar", repetir a pergunta na abertura, terminar sem CTA): a regra escrita no pedido não bastou numa rodada. Correção proposta ao Breno, sem rodar: o "O que evitar" sai do texto livre e vem como lista estruturada, cada ponto com os roteiros que o fazem, e o código tira os pontos que algum roteiro faz, salvo os marcados pelo Breno.

**Frente 1, tamanho e cara de lista (item 5):**
- O redator usa os fatos da ligação e no máximo mais um (era "mais um ou dois"), em `SISTEMA_ESCRITA`.
- Checagem pelo Claude, pergunta 7 ("Fatos além da ligação", `fatosForaDaLigacao`): lista cada fato do produto usado que não é da ligação, com o código e o trecho. Mais de um vira falta leve: o item "Fatos da ligação e no máximo mais um" vem como aviso, sem reprovar; com um ou nenhum, fica entre os itens certos. Só em conceito com produto.

**"O que evitar" cumprido pelo código (Breno escolheu a opção 1, com ajuste, 2026-12-02):** a ficha passou a vir em campos (`SaidaFicha` em `src/lib/curadoria.ts`; o sistema monta as seções). O "O que evitar" vem em lista, cada ponto com os roteiros que o fazem, se foi marcado pelo dono e se o esqueleto ou o método já exigem o contrário. O código (`evitarFiltrado`) tira o ponto que dois ou mais roteiros fazem, salvo o marcado pelo Breno, e o que o esqueleto ou o método já exigem (como ter CTA). "Marcado pelo dono" só vale se alguma nota tem `evitar` sem `anotado_por`. O método global (bloco de escrita) passou a ir no pedido da ficha; os pontos tirados vão para o resumo da curadoria. `iniciarRefazerFicha` aceita o teto aprovado pelo Breno quando é menor que o da prévia.
- Ficha da Caixinha refeita de novo (aprovado até US$ 0,08; prévia nova com o método: US$ 0,035, teto calculado US$ 0,09, rodada com teto de US$ 0,08; custou US$ 0,032; cópia em `data/copias-obsidian/2026-12-02T17-52-38-807Z-ficha-caixinha-de-perguntas-q-a-`). Tirados pelo código: terminar sem CTA (já exigido), bloco do meio arrastado, repetir a pergunta no gancho e frase que cobra o espectador (feitos por dois ou mais roteiros). Ficou um ponto, que cita um fato de nicho de um exemplo ("dose de remédio").

**Frente 2, primeiros três formatos (Breno aprovou com ajustes, 2026-12-02):**
- **Respondendo comentários:** quem fala responde uma dúvida que o público mandou, dita em voz no gancho (print do comentário opcional), com o produto em uso, de uma a quatro dúvidas do mesmo produto. Esqueleto: RESPOSTA (seca na primeira frase, depois o porquê), PROVA EM USO (detalhe concreto dos fatos do produto ou das evidências; em depoimento encenado, nada de tempo de uso ou resultado inventado, D58; *superado pela D75: nome, empresa e tempo de uso livres, resultado prometido só dos fatos do produto*), OUTRAS DÚVIDAS (opcional, até três), CTA. Saíram "uma objeção por vídeo", o adesivo obrigatório e "começar concordando".
- **Mito x Verdade:** a afirmação perguntada como o público pergunta, ou a promessa de uma lista, no gancho; resposta seca ("É mito.", "Não.", "Depende."), de uma a cinco afirmações no mesmo molde. Esqueleto: RESPOSTA, MAIS AFIRMAÇÕES (opcional, até quatro), O PRODUTO (era "A LIGAÇÃO", termo nosso), CTA. Saíram "de 3 a 5", "pelo menos uma verdade" e a proibição de "depende".
- **Storytelling:** a proposta de 7 partes não foi gravada (com uma referência, viraria regra o que é detalhe daquele vídeo). Esqueleto leve até ter 3 referências: SITUAÇÃO, CONFLITO, VIRADA, DEPOIS (opcional), CTA, sem limites de frases; como executar mantido; marcado provisório.
- **Parte opcional.** A checagem "Estrutura completa" exigia todas as partes e reprovava parte vazia. Agora a parte do esqueleto pode ter `opcional` (tipo `Parte` em `src/lib/estrutura.ts`, `ParteDoFormato`; caixa "opcional" no cartão do formato; o CTA não pode ser opcional). O pedido do roteiro diz "opcional: escreva só se o conceito pedir; se não, deixe a parte fora, sem o rótulo", e a checagem não cobra a parte que não veio, mas cobra a ordem se ela vier. `salvar_formato` do chat aceita `opcional`.
- **Formato provisório (item 7).** Menos de 3 referências ativas (`REFERENCIAS_PARA_FIRMAR` em `src/lib/formato-anuncio.ts`): selo "provisório" na tela Formatos; no pedido do roteiro, "Formato provisório: só N roteiro(s) de referência... apoie-se mais nos roteiros de referência do que na ficha" (sem referência: "siga o esqueleto e o como executar sem tratá-los como fórmula").
- **Pergunta 8 da checagem pelo Claude** ("O corpo continua bem depois de cada um dos 3 ganchos?", `corpoDepoisDoGancho`): um item por gancho; gancho que puxa assunto, pergunta ou promessa que o texto não responde reprova.
- **Ficha da Caixinha:** saiu o ponto "Sugerir que o app define dose de remédio" (nicho, D24), à mão, com cópia antes; o "O que evitar" ficou "Nada além do método e do esqueleto."

**Servidor velho, causa corrigida (2026-12-02).** Depois de gravar os três formatos, o `opcional` não foi salvo: o servidor seguia com o `formato-anuncio.ts` antigo, embora o `roteiro.ts`, gravado pelo mesmo script 1,5 ms antes, tivesse sido recarregado. Uma mudança real no conteúdo do arquivo fez o servidor carregar a versão nova na hora. Causa: o vigia de arquivos do Turbopack no Windows perde o evento de um arquivo quando vários são gravados em rajada (os scripts de edição gravam vários arquivos em milissegundos). Isso explica os travamentos anteriores melhor que o Server Fast Refresh (D72), que fica desligado, mas não era a causa principal. Medidas: os arquivos alterados desde o último reinício foram regravados um por vez, com pausa; os scripts de edição passam a gravar um arquivo por vez com pausa e a conferir depois. Proposto ao Breno, sem construir: estender a carga da D72 a todos os módulos do servidor (hoje só `roteiro.ts` e `chat.ts` avisam).

**Frente 2, mais cinco formatos (Breno aprovou com ajustes, 2026-12-02).** Regra: o que só uma referência faz não vira regra; com uma referência, só saem os limites que ela contradiz.
- **Antes ou Depois** (1 referência, provisório): o antes pode ser cena, foto ou dito em voz; o depois aparece ao vivo. Saíram "mesmo ângulo e mesma luz" e "mesmo enquadramento". Esqueleto igual (ANTES, A MUDANÇA, DEPOIS, CTA). A prova ao vivo e a virada para o público da referência não entraram.
- **Revelação** (2 referências): primeira pessoa, gancho de cena do dia a dia ou convite; o produto aparece logo depois do gancho, e o vídeo vive da reação e dos detalhes. Esqueleto: A REVELAÇÃO, OS DETALHES, OFERTA (opcional, só com oferta vigente nos fatos do produto), CTA. Saíram "só mostra no final" e a parte O SUSPENSE.
- **Passo a passo** (2 referências): de dois a seis passos (era de três a cinco), um verbo por passo, ordem marcada. Esqueleto: PASSOS, O RESULTADO ("E pronto"), DÚVIDAS E OFERTA (opcional: requisito, custo ou condição, depois de demonstrar, só com fatos do produto), CTA.
- **Erro Comum** (1 referência, provisório): pode trazer mais de um erro do mesmo assunto, cada um com o seu jeito certo (os outros entram na parte O JEITO CERTO). A CONSEQUÊNCIA virou opcional. Saiu "um erro só".
- **Ranking** (1 referência, sem o "por quê" do Breno, provisório): as opções são produtos do próprio cliente ou tipos genéricos da categoria, nunca marca de outra empresa (a pergunta 6 da checagem reprovaria); o produto do cliente só fica em posição alta com fato confirmado do produto que sustente, dito junto. "De três a quatro posições" ficou. "5 de 10" e o corte em série da referência não viraram regra; falta mais uma referência.
- **Estrutura "Revelação" renomeada para "O que ninguém conta".** O formato Revelação mostra o produto ao vivo; a estrutura conta um bastidor ou um dado pouco dito. O formato Revelação estava entre as equivalentes dela e saiu (ficam Fofoca e Reunião), no banco e em `ESTRUTURAS_INICIAIS`. Com isso o formato Revelação não tem estrutura equivalente: em conceito de vídeo com estrutura, o código não o sugere mais. Proposto ao Breno: ligá-lo à Demonstração.

**Aviso de servidor velho estendido (2026-12-02, pedido do Breno).** O registro de cargas fica em `src/lib/versao-codigo.ts` (`registrarCarga`, `cargasRegistradas`, no `globalThis`): cada módulo que as execuções pagas usam se registra ao ser avaliado (conceitos, roteiro, análise, material, curadoria, rascunho da ficha, formato-anuncio, ficha, motivos, referência, estrutura, método, chat, ferramentas do chat, conceito-chat, persona-chat, lotes-chat), e `novaExecucao` confere todos, além das cargas passadas por quem chama. Módulo recarregado troca a própria linha; módulo que o servidor deixou de recarregar fica com a carga antiga, que não bate com o disco. `motivos.ts` também vai para o navegador e não pode importar código só do servidor: marca `globalThis.__adboltzAvaliados`, lido na próxima consulta. A "Refazer a ficha" (tabela `curadorias`) grava `servidorVelho` em `parametros` e põe o aviso no começo do resumo. O commit lido do git vale por 3 s, para não chamar o git uma vez por módulo. Conferido com rota temporária: 17 módulos registrados, nenhum velho; uma carga velha simulada gera o aviso.

**Fichas a refazer (item 8), prévia sem custo:**

| Formato | Por quê | Roteiros | Anotar | Estimativa | Teto |
|---|---|---|---|---|---|
| Respondendo comentários | esqueleto novo | 8 | 0 | US$ 0,039 | US$ 0,10 |
| Mito x Verdade | esqueleto novo | 5 | 0 | US$ 0,034 | US$ 0,09 |
| Revelação | esqueleto novo | 2 | 0 | US$ 0,031 | US$ 0,09 |
| Passo a passo | esqueleto novo; a ficha condena o que só uma referência faz | 2 | 0 | US$ 0,030 | US$ 0,08 |
| Narrado | a ficha diz 2 roteiros, são 3 | 3 | 1 | US$ 0,044 | US$ 0,10 |
| Falando para câmera | a ficha condena "recomendo demais", que referências fazem | 10 | 0 | US$ 0,040 | US$ 0,10 |
| Tela dividida | sem ficha, já tem 2 roteiros | 2 | 1 | US$ 0,043 | US$ 0,10 |
| UGC | sem ficha, já tem 5 roteiros | 5 | 4 | US$ 0,090 | US$ 0,16 |

Storytelling, Antes ou Depois, Erro Comum e Ranking têm uma referência só: não há ficha (precisa de duas) e o pedido do roteiro já manda se apoiar na referência. A Caixinha já foi refeita.

**Frente 3, auditoria das regras (item 9, 2026-12-02, sem mudar nada).** Tabela em `docs/auditoria-regras-d74.md`: 57 regras que chegam ao redator ou à checagem, com onde está cada uma, a origem e a categoria (20 travas, 30 de estilo, 21 repetidas, 4 sem origem), mais 2 pontos de contexto. Conflitos achados: tamanho (o método diz 3 palavras por segundo contando ganchos e CTA; o pedido, 2,7 só depois dos ganchos); exclamação proibida no método e usada nas referências; "promessa logo depois do gancho" contra esqueletos em que o produto entra depois; a pergunta 8 reprova o que o redator não ouve; o pedido usa as palavras internas que a checagem reprova; o método ainda descreve um formato de entrega em Markdown que o redator não escreve mais. A coluna "Proposta" e o esboço dos 8 princípios esperam o OK do Breno para o item 10.

**Depois (só registro, pedido do Breno).** Revisão automática limitada: quando a checagem acha falha objetiva (fato fora da ficha, H1 diferente do gancho do Breno, tamanho passado), o redator reescreve uma vez, recebendo só o que falhou. Estilo nunca entra nesse laço.

**Respostas do Breno à Frente 3 e ao item 8 (2026-12-02).** Refazer as 8 fichas; ligar o formato Revelação à estrutura Demonstração; proposta e 8 princípios aprovados, com um ajuste no item 58: o redator recebe o dossiê do conceito e, junto, as frases literais do público que a análise já separa (lista curta), para o princípio 3 ter material; a análise inteira e as 210 evidências saem do pedido enxuto. Renomear "A LIGAÇÃO" da estrutura Lista para "O PRODUTO".

**Fichas refeitas (item 8).** As 8, pela "Refazer a ficha", uma por vez: Respondendo comentários US$ 0,037, Mito x Verdade US$ 0,030, Revelação US$ 0,023, Passo a passo US$ 0,023, Narrado US$ 0,039 (1 roteiro anotado), Falando para câmera US$ 0,040, Tela dividida US$ 0,040 (1 anotado, ficha nova), UGC US$ 0,102 (4 anotados, ficha nova). Total US$ 0,333, nenhuma no teto. O código tirou do "O que evitar" o que duas referências ou mais fazem e o que o método já exige (listado no resumo de cada curadoria). Cópias das fichas de antes em `data/copias-obsidian`.

**Estruturas.** O formato Revelação entrou nas equivalentes da Demonstração; a parte "A LIGAÇÃO" da Lista virou "O PRODUTO" (banco e `ESTRUTURAS_INICIAIS`).

**Pedido enxuto do redator (item 10).**
- **Duas versões** em `parametros.pedido` (`VersaoPedido`): "enxuto", padrão das execuções novas (`ESCRITA.pedidoPadrao`), e "atual", o pedido de antes, intacto (`SISTEMA_ESCRITA`, `pedidoDoRoteiro`, método inteiro, análise e evidências), que vale para execução sem `pedido`. **Superada pela D75:** o "atual" voltou a ser o padrão depois do teste às cegas; o enxuto fica guardado.
- **Método v9:** só o bloco "Escrita" mudou, para os 8 princípios aprovados; "Vale para os dois" e "Conceito" iguais (a criação de conceitos não muda). A v8 fica guardada e é a que o pedido "atual" usa no teste.
- **O que o enxuto leva:** no sistema, o papel, os 8 princípios, regras e compliance do cliente (quando houver) e nome, site e o que vende. No pedido: a ideia (sem o "Por quê", que é a justificativa ao diretor e trazia "motivo"), o formato (como executar, provisório, mesma pergunta, nome da estrutura sem a descrição, partes com a do CTA reescrita sem "conceito", linha do tamanho com o gancho de 12 a 20 palavras e o corpo em 2,7 palavras por segundo), as referências como guia principal (do "O que NÃO imitar" só o escrito pelo Breno; hoje nenhuma nota tem, então sai todo), os padrões do formato (sem a linha de resumo, sem "Diferenças da descrição" e sem "O que evitar" vazio), o que pode e não pode ser afirmado (fatos com "(escolhido)" no lugar de "(da ligação)", mais as linhas de quem fala livre, pergunta a confirmar, fala de outra ferramenta e marca de terceiro) e o dossiê (as evidências citadas na ideia, só código, fonte e trecho, e até 10 frases literais do público, as das evidências da ideia primeiro). As regras de forma ficam na descrição dos campos (`SaidaRoteiroEnxuta`): gancho falado, lista dos mecanismos, gancho visual, dúvidas.
- **Conferido sem custo** (`previaDoPedido`) nos 3 conceitos do teste: o enxuto tem de 4,6 a 7,3 mil tokens de entrada, contra 67 a 71 mil do atual, e nenhuma das palavras internas (ficha, conceito, motivo, ligação, item).
- **Checagem por código, estilo vira aviso** (proposta aprovada): "Sem apresentação no começo" e "Sem travessão" só avisam; mais de um contraste "não é X, é Y" no texto vira aviso. Vale para as duas versões.
- **O que ficou como estava:** a checagem pelo Claude (as 8 perguntas), os textos do método nos blocos "Vale para os dois" e "Conceito", a seed `METODO_GLOBAL_INICIAL_BLOCOS` (banco novo nasce com o método de antes).
- **Incidente:** um `prettier --write` reformatou o `roteiro.ts` inteiro (o projeto não tem configuração do prettier). O arquivo foi refeito a partir do commit com só as mudanças desta etapa.

**Teste às cegas (item 11, 2026-12-02).** O Breno aprovou o teto de US$ 1,31 e pediu o padrão de volta para o pedido "atual" até sair o resultado (se o enxuto ganhar, vira o padrão). Como o "atual" precisa do método de antes, o método global passou a seguir a versão do pedido (`metodoGlobalDoPedido`): o "atual" usa a última versão anterior à v9, o enxuto a mais nova. *Superado pela D75: o enxuto usa a v9 e o "atual" a última versão que não é a v9 (hoje a v10).*
- **Rodado** pela fila, em 4 execuções seguidas (`parametros.testeCego`): L4 #1 e L4 #5 e o #2 do L5 (lote de 02/12), cada um com o pedido "atual" (método v8) e com o enxuto (v9), mais a checagem de sempre. Os 6 roteiros entraram como versões novas dos conceitos.
- **Custo real: US$ 1,006** (estimativa máxima US$ 1,31): "atual" US$ 0,403 (L4) e US$ 0,276 (L5); enxuto US$ 0,225 (L4) e US$ 0,102 (L5).
- **Entrega:** `Claude outputs/teste-cego.md`, com A e B sorteados por ideia e as linhas "Escolha:" e "Por quê:" embaixo de cada par; a chave, com a checagem de cada roteiro, em `Claude outputs/teste-cego-chave.md`.
- **Servidor com código velho no teste:** a primeira execução avisou que o `roteiro.ts` da rota do teste era o carregado às 20:11 UTC, antes da troca do padrão para "atual" (o resto do código, com o pedido enxuto, já estava nele). As telas já tinham a versão nova (o registro mostrava a carga das 20:24). O teste não foi afetado: a rota passava a versão do pedido e o método em cada execução. O servidor tem cópias do módulo por grupo de rotas, e só uma delas recarregou; o aviso da D72 pegou a diferença. Servidor reiniciado depois do teste.


## D75. Depois do teste às cegas: o pedido "atual" fica, duas regras saem e uma limpeza mínima (2026-12-02)

**Decisão do Breno depois do teste às cegas (D74, item 11):** o pedido "atual" volta a ser o padrão, com o bloco Escrita do método v8. O enxuto fica guardado como versão. Motivo dele: o enxuto saiu raso; com a pesquisa inteira, o atual traz os detalhes que dão profundidade.
- `ESCRITA.pedidoPadrao` continua "atual" (já estava desde o teste). O enxuto continua disponível em `parametros.pedido = "enxuto"`.
- `metodoGlobalDoPedido` (`src/lib/metodo.ts`): o enxuto usa a v9 (`VERSAO_METODO_ENXUTO`, os 8 princípios); o "atual" usa a última versão global que não é a v9. A criação de conceitos e o chat continuam no método mais novo (`metodoGlobal`).

**1. Saem duas regras (superam o meio-termo da D58 e a marca de terceiro da D73):**
- **Marca de terceiro pode aparecer** (WordPress, Gmail, Gympass, Canva...) como parte da cena e da dor. Saiu do `SISTEMA_ESCRITA`, do pedido enxuto e do `SISTEMA_CHAT`; a checagem pelo Claude perdeu a pergunta 6 (`marcaDeTerceiro`) e a linha "MARCA DO CLIENTE" (`Contexto.cliente` saiu). A pergunta 2 diz que marca citada como parte da cena ou da dor não é falta. O redator, a criação de conceitos e o chat dizem que a ferramenta ou marca que a pessoa usa ou usava pode aparecer.
- **Pessoa simulada com nome, empresa e tempo de uso** (como "joao@minhaempresa"). Saiu a regra da fala de outra ferramenta (D73, parte A) dos conceitos (`SISTEMA` de `src/lib/conceitos.ts`), do redator (`SISTEMA_ESCRITA` e pedido enxuto) e do chat; a checagem pelo Claude perdeu a pergunta 5 (`resultadoDeOutro`, a do depoimento). "Quem conta não ganha nome, empresa, tempo de uso nem resultado que não estejam nas evidências" virou "Quem conta pode ter nome, empresa e tempo de uso; resultado prometido só dos fatos do produto" nos formatos Depoimento (como executar e esqueleto) e Storytelling (como executar), na estrutura Depoimento e nos iniciais (`formatos-iniciais.ts`, `esqueletos-iniciais.ts`, `ESTRUTURAS_INICIAIS`); a parte PROVA EM USO de Respondendo comentários diz o mesmo.
- A checagem pelo Claude ficou com 6 perguntas: compliance, promessas sem fato, gancho falado, termo interno, fatos além da ligação (era a 7) e corpo depois de cada gancho (era a 8).
- **Mantido:** no Ranking, as opções continuam sendo produtos do cliente ou tipos genéricos da categoria, nunca marca de outra empresa; no Comparativo, nada de atacar marca pelo nome sem evidência. São regras de comparação entre marcas (D74), não de citar a ferramenta que a pessoa usa. Se o Breno quiser soltar também essas, é outra decisão.

**2. Continua:** fato da oferta (preço, prazo, o que inclui, garantia, resultado prometido) só dos fatos confirmados do produto. **Preço sempre com a sua condição**, em qualquer parte, inclusive nos ganchos: regra nova no `SISTEMA_ESCRITA` (e o exemplo de ressalva proibida "isso vale para o ciclo X" saiu, porque contradizia), no pedido enxuto, no `SISTEMA` dos conceitos (começo do gancho) e no `SISTEMA_CHAT`; na checagem pelo Claude, a pergunta 2 conta como falta o preço dito sem a condição que o acompanha nos fatos.

**3. Limpeza mínima no pedido "atual", sem mexer no resto:**
- `SISTEMA_ESCRITA` ganhou: os 3 ganchos abrem o mesmo texto, o corpo continua bem depois de cada um (a checagem já cobrava, pergunta 8 da D74, agora 6).
- **Método global v10** (id `54171818-a73d-445b-b048-829449502b25`): os blocos "Vale para os dois" e "Conceito" da v8 (iguais na v9) e o bloco Escrita da v8 sem a linha "Tamanho pela duração, a cerca de 3 palavras por segundo..." (fica o limite de 2,7 do pedido, D73) e sem a seção "Formato de entrega do vídeo" (Markdown que o redator não escreve mais). v8 e v9 guardadas.

**Custo:** nenhum. O `SISTEMA_CHAT` mudou, então a primeira mensagem de cada conversa já aberta perde o cache uma vez. O esquema da checagem perdeu dois campos (a primeira checagem paga depois disto confere que a API aceita).
**Conferido sem custo:** typecheck e lint limpos; `metodoGlobalDoPedido` devolve a v10 para o "atual" e a v9 para o enxuto; prévia grátis (`previaDoPedido`) do L4 #1 nas duas versões, sem "marca de terceiro", "MARCA DO CLIENTE", "3 palavras por segundo" nem "Formato de entrega", com a regra do preço e a do corpo depois dos ganchos. **Não conferido:** um roteiro escrito e checado com as regras novas (pago).


## D76. Telas Clientes e Estudo refeitas: página do cliente, Painel em cartões, registro próprio de dores, desejos e objeções, "Sugerir personas" (2026-12-03, em andamento)

**Pedido do Breno, em 8 itens, construído em fatias, cada uma mostrada antes da próxima.** Visual do sistema (D39, D55); o wireframe "Estudo em cartões" (artifact Design) é só a organização.

**Fatia 1, tela Clientes e página do cliente (itens 1 e 5, parte da tela):**
- `/clientes` mostra os clientes em cartões: foto ou iniciais, nome, produto principal (o primeiro produto ativo da ficha, pela ordem, com "e mais N") e o site. O formulário da lateral saiu: o botão "Novo cliente" abre o cadastro numa janela sobre a tela (`NovoCliente`). Cadastrar continua levando ao Estudo, onde começa a montagem.
- `/clientes/[id]` deixou de redirecionar para o Estudo e virou a página do cliente: as abas Dados, Produto, Regras e Arquivos, que eram a pasta Cliente do Estudo, iguais por dentro. Abre pelo cartão e pelo nome ou foto no topo das telas do cliente; cada aba abre pelo endereço (`#aba:regras`). No menu, a página marca "Clientes"; o seletor de cliente, nela, troca para a página do outro cliente. Salvar os dados fica na página do cliente.
- O atalho da Copy para as regras aponta para `/clientes/<id>#aba:regras`; os textos que diziam "pasta Cliente, aba Dados" passaram a dizer "página do cliente, aba Dados".
- `Abas` lia o endereço dentro do `useState`, o que quebrava a hidratação numa página inteira (no painel do Estudo não aparecia, porque ele só monta no navegador). Agora lê com `useSyncExternalStore`, e a aba clicada vale acima do endereço.
- Campo `clientes.publico`: o rótulo virou "Público, nas palavras do cliente", com a dica "Opcional. Só o que o próprio cliente disse sobre quem compra" (`src/lib/cliente-campos.ts`), no cadastro e na aba Dados; vazio mostra "O cliente não disse". O aviso de cadastro incompleto não cobra mais o público. Clientes com o campo preenchido hoje: UOL Host, Growper · Revisional e ZoyViagens (o Breno decide se limpa). O uso do campo no "Sugerir personas" vem na fatia dele.
- Conferido sem custo: typecheck e lint limpos; prints da lista, da janela de cadastro, das abas Dados e Produto do ZoyViagens e do Estudo sem a pasta Cliente, sem erro no navegador (depois de reiniciar o servidor, que não tinha carregado o componente novo).

**Ajustes aprovados depois da fatia 1 (2026-12-03):**
- Público, nas palavras do cliente: limpo no ZoyViagens e no UOL Host, que não vieram do cliente. O da Growper · Revisional fica, porque veio do cliente.
- "Analisar ao terminar" vem marcada na coleta e volta marcada depois de cada coleta (`PainelColeta`). A estimativa já somava a análise: no ZoyViagens, só com o YouTube marcado, "cerca de US$ 1,54" = até US$ 0,89 do YouTube + cerca de US$ 0,65 da análise (conferido na tela).
- O endereço `/estudo` vai redirecionar para `/painel` (fatia 3).

**Fatia 2, registro próprio de dores, desejos, objeções e reclamações (item 3, parte do banco; Breno escolheu a opção A, uma tabela com o tipo):**
- Tabela `itens_analise` (migração `20261203205729_itens_analise`): `tipo` (dor, desejo, objecao, reclamacao), ordem, título, explicação, força, `como_responder` (só na reclamação, para poder ser editado), evidências pelo id, `original`, `editado`, `arquivado_em`. A reclamação contra o cliente entrou a pedido do Breno: não vira motivo, aparece no Painel junto dos alertas e é editada e arquivada como os outros.
- A migração copia os itens da análise mais recente de cada cliente, na ordem dela, convertendo os códigos E__ em ids na ordem em que vieram, sem repetir. Ensaiada antes numa cópia: UOL Host 24 itens + 5 reclamações, ZoyViagens 19, Growper · Revisional 23, Atlhetica 19 + 6 reclamações, iguais à análise, nenhuma evidência perdida. Cópia do banco antes, com o servidor parado: `data/copias-banco/2026-12-03-antes-itens-analise`.
- Código: `src/lib/itens-analise.ts`. `analiseComPersonasDoCliente` passou a trocar também esses itens pelos da tabela, então o pedido dos conceitos, a lista de motivos (`motivosEFicha`), o chat (`ver_analise`, `ver_motivos`) e as conferências do conceito pelo chat leem da tabela. Análise nova grava os itens novos, a não ser que algum atual esteja editado: aí avisa nos eventos e espera o "Substituir pelos novos" (`pendenciaDeItens`, `importarItensDaAnalise`; o botão vem com o Painel). Fica para conferir: o "Refazer personas" e a persona criada pelo chat continuam lendo as reclamações da própria análise para separar as falas contra o cliente.
- **Conferido sem custo:** os motivos do UOL Host (26; 25 sem as personas hipótese) e do ZoyViagens (22; 21) são idênticos antes e depois, campo por campo (texto, detalhe, tipo, força, origem, evidências, já usado, parecidos, código e ordem). A diferença entre itens e motivos da análise é só a força baixa: UOL Host 24 itens − 5 de força baixa = 19 motivos (E-mail profissional caindo no spam; Controle dos e-mails dos funcionários; Saber o próximo passo depois do site pronto; Site feito por IA fica "uma porcaria"; Desconfiança de review com link de afiliado); ZoyViagens 19 − 3 = 16 (Ver as saídas com antecedência; Letras miúdas do seguro; Voo longo, mobilidade e documentos); os títulos que sobram são os mesmos dos motivos. Typecheck e lint limpos; Estudo, Copy e Chat dos dois clientes abrem.

**Fatia 3, o Painel (itens 2 e 3, parte da tela; 2026-12-03).** Organização do wireframe "Estudo em cartões", visual do sistema (D39, D55).
- **Menu e endereço:** "Estudo" virou "Painel" (`/clientes/<id>/painel`); `/estudo` redireciona (o `#` vai junto). Cadastrar cliente leva ao Painel. Os textos da Copy que diziam "Estudo" dizem "Painel" (o do chat fica para a fatia do chat, para mudar o texto de sistema uma vez só).
- **Topo:** produto em foco (coluna nova `clientes.produto_foco_id`, migração `produto_foco`, cópia do banco antes em `data/copias-banco/2026-12-03-antes-produto-foco`; ainda não muda nada na criação de conceitos, isso é a fatia 5) e "Coletar pesquisa", que abre o mesmo painel da coleta de antes. O cartão "Analisar" saiu; quando entram evidências depois da análise, o Resumo da pesquisa mostra o aviso e "Refazer a análise" com a estimativa. O aviso de cliente sem material próprio ficou um só, no topo, com o que pedir ao cliente ao abrir (antes aparecia também dentro das personas). "Sugerir personas" entra na fatia 4.
- **Público:** personas em cartões com avatar ilustrado sem custo (desenho montado pelo id, sempre igual para a mesma persona; pele e cabelo em cores fixas do tema que não invertem no escuro), selos de força, hipótese e proposta (proposta só existe a partir da fatia 4), evidências e quantos conceitos usaram, filtros (todas, força alta, hipóteses, propostas), "Nova persona", "Refazer as personas pela pesquisa" (pago, com o custo antes, como era) e as arquivadas com "Reativar".
- **Três colunas** de dores, desejos e objeções (da tabela `itens_analise`), cada cartão com força, evidências e quantos conceitos usaram (pelo motivo de origem do conceito ou pelo texto do motivo); "+" cria um item novo.
- **Rodapé:** Resumo da pesquisa, Alertas (as reclamações contra o cliente, editáveis e arquiváveis como os outros itens, e o aviso de arquivo sem extrair), Concorrentes, Saturação, Frases do público e Lacunas (4 à vista, o resto ao abrir) e "Evidências (N)" recolhida, com busca no texto e filtro por fonte (com busca ou filtro, os grupos abrem sozinhos).
- **Gaveta lateral:** clicar num cartão abre a edição ao lado, com as evidências que sustentam o item (trecho, código, fonte e link) e "Como veio da análise" quando foi editado. Persona: nome, quem é, motivação, gatilho, o que quer, o que trava, força, tipo de motivação, sinal de compra e nível de consciência; Salvar, Ativar ou Desativar, Arquivar e Apagar. Item: título, explicação, força e, na reclamação, "como responder"; Salvar, Arquivar e Apagar.
- **Apagar** (item 3): sempre pede confirmação. Item ou persona usado em conceito diz em quantos e oferece "Arquivar em vez de apagar"; apagar mesmo assim não muda os conceitos (guardam o nome e o texto do motivo; a persona perde só a ligação). Persona nova pela tela segue a regra da criada pelo chat: sem evidência ligada, força baixa e hipótese.
- **Ligados à tabela nova** (pedido do Breno): o "Refazer personas" (`montarEntradaRefazer`) lê dores, desejos, objeções e reclamações atuais da tabela, e a persona criada ou editada pelo chat (`idsContraCliente`) separa as falas contra o cliente pelas reclamações atuais da tabela. Reclamação editada ou arquivada no Painel vale nos dois.
- Saíram os componentes que o Painel substituiu: `EditorPersonas` e `VisaoAnalise`.
- **Incidente:** o CSS das cores novas do avatar não foi gerado depois da edição do `globals.css`, nem com o servidor reiniciado (a cópia velha do CSS ficou em cache); regravar o arquivo resolveu. É o mesmo vigia de arquivos da D74.
- **Conferido sem custo:** typecheck e lint limpos; prints do Painel do ZoyViagens e do UOL Host (inteiro, gaveta da persona, da dor e da reclamação, confirmação de apagar com "usada em 1 conceito", nova dor, filtro de hipóteses, painel da coleta, busca de evidências, produto em foco aberto, tema claro), sem erro no navegador. Testado de verdade no ZoyViagens e desfeito: criar uma dor de teste e apagá-la; trocar o produto em foco para "Brasileiros Primavera no Japão" e voltar para todos.

**Fatia 4, "Sugerir personas" e ligação automática de evidências (itens 3, 4 e 5; 2026-12-03).**
- **Banco** (migração `personas_propostas`, cópia antes em `data/copias-banco/2026-12-03-antes-personas-propostas`): `personas.proposta`, `personas.produto_id`, `personas.do_publico_cliente`, `personas.forca_anterior` e `itens_analise.forca_anterior`.
- **Ligação automática de evidências** (pedido do Breno junto da fatia 4): ao criar ou editar persona, dor, desejo ou objeção pela tela, a caixa "Procurar as evidências ao salvar e recalcular a força" vem marcada, com o custo máximo ao lado; dá para desmarcar (correção de texto não precisa gastar). Também pelo botão "Procurar evidências de novo" da gaveta. Uma chamada ao Sonnet 5.5 com as evidências do cliente, sem notícia e mercado (que não sustentam força), cada trecho cortado em 700 caracteres, num bloco em cache; devolve os códigos e as falas de compra (persona). O código liga pelo id e recalcula a força pela regra de sempre: persona pela regra da análise já aplicada por código (`apoioCalculado`, que também tira das falas de compra as citadas em reclamação contra o cliente); dor, desejo e objeção pela regra da análise para itens, aplicada pelo código pela primeira vez (`forcaDoItemPelasEvidencias`: 3 ou mais falas do público, ou 3 evidências de 2 fontes, é alta; nenhuma, uma só ou só contexto, baixa; a "dor intensa" da regra fica para o Breno ajustar). A força de antes fica em `forca_anterior` e a gaveta mostra as duas. Na gaveta, as falas ligadas têm "Tirar", "marcar compra" (persona) e uma busca sem custo para acrescentar uma fala que a ligação não achou; cada mudança recalcula a força. Se outra execução estiver rodando, salva sem buscar e avisa. Modelo: Sonnet 5.5, escolhido pelo Breno (o Haiku 5.5 custaria cerca de US$ 0,005 o item, mas julga pior se a fala mostra mesmo o item). Custo máximo de um item no ZoyViagens: US$ 0,10 (sem cache aproveitado).
- **"Sugerir personas"** (botão no topo do Painel, com o custo máximo antes): duas etapas no Sonnet 5.5. Primeira: lê o cadastro, o público nas palavras do cliente (hipótese entre outras: pelo menos metade de outros públicos, cada sugestão marcada), o produto em foco com os fatos confirmados e as personas atuais, e propõe pelo menos 10 mais amplas, sem repetir motivação; o código tira motivação repetida, renomeia nome repetido e avisa se mais da metade veio do público do cliente. Segunda: a ligação de evidências de todas numa chamada; sem evidência, hipótese. Chegam como propostas (desativadas, fora dos conceitos), ligadas ao produto em foco, com "Aprovar" e "Descartar" no cartão e na gaveta; descartar apaga. O limite de saída da primeira etapa foi de 9 mil para 6 mil tokens, para o máximo caber no que o Breno aprovou (estimativa na tela: de US$ 0,24 para US$ 0,21).
- **Rodado no ZoyViagens** (aprovado até cerca de US$ 0,20, com "Brasileiros Primavera no Japão" em foco; o público do cadastro estava vazio, limpo na fatia 1, então nenhuma veio marcada como do público do cliente). **Custo real: US$ 0,179** (máximo US$ 0,21), em 1 minuto. 11 propostas, nenhuma descartada pelo código:
  - Com evidência: Profissional sem tempo para planejar (4, força alta), Quem já conhece a Europa e quer o próximo destino (2, alta), Viajante solo que não quer ir sozinho (3, média), Quem quer parcelar com antecedência (3, média), Casal em lua de mel ou segunda lua de mel (1, baixa; não é hipótese porque a evidência é do material do cliente).
  - Hipótese: Fã de cultura japonesa, Descendente de japoneses em busca das origens, Grupo de amigos que combinam de viajar juntos, Quem precisa de uma pausa e de renovação, Quem quer mostrar uma conquista com uma viagem rara (nenhuma evidência) e Aposentado recente com tempo livre (1, baixa).
  - Qualidade a olhar: algumas ligações são fracas (no "Profissional sem tempo", a fala de compra é de cliente de outra agência, e um item da ficha, "Passagem aérea embarcando em São Paulo", entrou como evidência). É para isso que a gaveta tem "Tirar".
- **Conferido:** typecheck e lint limpos; prints do botão com a estimativa, das propostas (filtro "Propostas 11"), da gaveta de uma proposta com as falas ligadas e da busca de falas. Corrigido depois dos prints: a gaveta da proposta mostrava "Ativar" (o caminho é "Aprovar").

**Reestruturação do Obsidian (pedido do Breno entre as fatias 4 e 5, 2026-12-03).** Estrutura nova da pasta `formatos`: `Vídeo/<formatos de vídeo>`, `Estático/Único/<formatos de estático>` (era a pasta "Estáticos", com o Mito x Verdade do Uber e o Tweet), `Estático/Carrossel/` (vazia por enquanto) e, na raiz, `Gerais` e os arquivos de apoio.
- **Id na nota:** a sincronização grava `adboltz_id: "<id da referência>"` como primeira propriedade de cada nota (cria o topo se não houver), com cópia da nota antes em `data/copias-obsidian/<data>-ids`, e reconhece a nota por ele; sem id, pelo caminho (a primeira vez); senão, é nova (e o id da nota é aproveitado se for válido e livre). Nota movida ou renomeada continua a mesma referência, com o "dados" (inclusive o mecanismo classificado, D61) e o caminho atualizado. Duas notas com o mesmo id: a segunda vira referência nova. A regra "o sistema nunca altera nota de roteiro" da D34 ficou superada em parte.
- **Formato e mídia:** o formato é a pasta mais próxima da nota; a propriedade "formato" vale mais e pode trazer a mídia como prefixo ("Estático / Mito x Verdade"). Vídeo, Estático, Único e Carrossel (e "Estáticos", o nome antigo) são só agrupadores e dizem a mídia: Vídeo = vídeo, Único = estático, Carrossel = carrossel. Vale também para as fichas "_Ficha do formato". Nome igual em mídias diferentes são formatos diferentes: a busca exige a mídia do agrupador (ou "ambos"); sem agrupador (estrutura antiga), o único com o nome, ou o de vídeo. Pasta de formato que o sistema não tem vira formato novo na sincronização, já com a mídia certa e "como executar" vazio para o Breno completar (aviso na sincronização).
- **Carrossel como mídia de formato:** `formatos_anuncio.midia` aceita "carrossel" (texto, sem migração); `formatoServeMidia` em `src/lib/formatos-iniciais.ts` vale na tela e no servidor: "ambos" serve a tudo, conceito de vídeo usa formato de vídeo, de estático usa de estático e de carrossel usa de carrossel (antes, carrossel contava como estático). Telas Formatos (filtro Carrossel), formulário de conceitos, cartão do conceito e `salvar_formato` do chat aceitam. Formato de carrossel, como o de estático, não tem esqueleto de vídeo nem ganchos falados. Na lista de formatos das referências, o nome repetido em outra mídia aparece com a mídia (`nomeComMidia`).
- **Uber e Tweet** voltaram a ficar ativos (`usar: "sim"` nas duas notas), como estáticos: formatos novos "Mito x Verdade" (estático) e "Tweet" (estático), criados pela pasta. "Tweet na Tela" (vídeo) e "Mito x Verdade" (vídeo) continuam como estão, sem essas notas.
- **Teste numa cópia** (só as notas, sem os vídeos), com `sincronizarObsidian(pasta, { simular: true })`, que não grava no banco: estrutura de hoje, 55 notas reconhecidas pelo caminho, 0 removidas, só Uber e Tweet mudando de formato; depois de mover as pastas na cópia, 55 reconhecidas pelo id, os mesmos formatos, 0 removidas; o resto de cada nota idêntico, só com a linha do id a mais.
- **Feito de verdade:** cópia de segurança da pasta inteira, com os vídeos (601 MB, idêntica), em `data/copias-obsidian/2026-12-03-antes-reestruturacao`; `usar: "sim"` no Uber e no Tweet; sincronização na estrutura de hoje (55 notas, 2 atualizadas, 2 formatos novos, 55 ids gravados com 55 cópias); 21 pastas movidas para `Vídeo/` e "Estáticos" para `Estático/Único/`, com `Estático/Carrossel/` criada; sincronização de novo (55 notas, 0 novas, 55 atualizadas só no caminho, 0 removidas, nenhum aviso).
- **Resultado:** referências antes 55, depois 55, os mesmos ids; com mecanismo classificado antes 48, depois 48 (nenhuma perdeu); ativas antes 53, depois 55 (Uber e Tweet); as 9 fichas no mesmo formato. As pastas Institucional e POV estão vazias e "Oferta Direta" (em Único) só tem imagem, sem nota: nenhuma virou formato.

