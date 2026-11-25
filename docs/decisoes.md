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
