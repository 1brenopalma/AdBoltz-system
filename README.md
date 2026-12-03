# AdBoltz: plataforma de pesquisa e criação

Plataforma local para pesquisar mercado e público de um cliente e, depois, criar roteiros de anúncio.
Por enquanto roda só no computador do Breno.

## Como rodar

1. Tenha o Node.js 18 ou mais novo instalado.
2. Na pasta do projeto, instale as dependências (só na primeira vez):
   ```
   npm install
   ```
3. Configure a chave da API do Claude:
   - Copie o arquivo `.env.example` para um arquivo novo chamado `.env.local`.
   - Abra o `.env.local` num editor de texto e cole a chave depois de `ANTHROPIC_API_KEY=`.
   - A chave é criada em platform.claude.com, em API Keys. O `.env.local` nunca vai para o git.
4. Suba a plataforma:
   ```
   npm run dev
   ```
5. Abra http://localhost:3000 no navegador. A primeira tela é o Chat; os clientes ficam em "Clientes", no menu, em cartões; "Novo cliente" abre o cadastro. Clicar num cliente abre a página dele, com as abas Dados, Produto, Regras e Arquivos.

Para os anúncios da Meta, coloque também a chave da Apify no `.env.local`, em `APIFY_TOKEN=` (console.apify.com, Settings, API & Integrations). Não cole chaves no chat.

Para coletar comentários do YouTube (Painel, "Coletar pesquisa"), coloque no `.env.local` a chave da YouTube Data API v3, em `YOUTUBE_API_KEY=` (console.cloud.google.com: ative a API, crie uma chave de API para dados públicos e restrinja a chave a essa API). É grátis, com cota diária. Na mesma seção ficam as coletas pagas do Reclame Aqui e das avaliações do Google (Apify, com o custo máximo mostrado antes). Toda coleta vira um material de "falas do público"; use "Extrair evidências" nele para minerar.

Para a tela Desempenho (campanhas do cliente na Meta), coloque no `.env.local` o token do usuário do sistema do Business Manager da AdBoltz, em `META_ACCESS_TOKEN=` (permissão `ads_read`, validade "Nunca"). Se o app da Meta exigir a chave secreta, coloque também `META_APP_SECRET=`. O cliente precisa compartilhar a conta de anúncios com o Business Manager da AdBoltz, e a conta precisa estar atribuída ao usuário do sistema. Depois de mudar o `.env.local`, reinicie o `npm run dev`.

## O que já funciona

- Cadastro de cliente (nome, site, o que vende, concorrentes conhecidos, público imaginado).
- Coleta de sites e notícias: o Claude busca e lê o site do cliente, concorrentes e notícias, e guarda cada trecho com o link.
  Antes de rodar, a tela mostra a estimativa de custo e pede confirmação. A coleta nunca passa de US$ 1,00: antes de cada chamada ao Claude, se não couber no teto, ela para e guarda o que tiver. Roda em 5 etapas (site, concorrentes, falas do público, notícias, mercado), com até 5 buscas por etapa.
- Botão "Parar" durante a coleta.
- Acompanhamento em tempo real: o que o Claude está fazendo agora, cada busca, página aberta e trecho salvo, contadores e custo contra o teto.
- Formatos: cada um diz como são os 3 ganchos (3 mecanismos diferentes ou 3 jeitos da mesma pergunta) e tem o botão pago "Refazer a ficha", que reescreve a ficha de padrões a partir dos roteiros de referência do Obsidian.
- Registro de cada execução: tokens, buscas, páginas lidas, custo estimado e o commit do código (com aviso quando havia arquivo alterado sem commit), na tela "Execuções" de cada cliente.
- Menu lateral com ícones (recolhível) e seletor de cliente. Cada cliente tem a página do cliente (Dados, Produto, Regras, Arquivos) e três telas: Painel (era o Estudo: o produto em foco e "Coletar pesquisa" no topo, com a análise rodando no fim da coleta; as personas em cartões compactos, com o avatar do banco ou um desenho, selos e as contagens de evidências e conceitos, e filtros; dores, desejos e objeções em três colunas; resumo, alertas com as reclamações contra o cliente, concorrentes, saturação, frases do público, lacunas e as evidências com busca. Clicar num cartão abre a edição ao lado, com as evidências; dá para criar, editar, arquivar e apagar personas, dores, desejos, objeções e reclamações), Copy (cartões de ação para criar campanha, conceitos e roteiros, e as pastas Conceitos, Roteiros e Arquivados com o que já foi produzido) e Desempenho (campanhas na Meta), mais Execuções.
- Foto do cliente (upload na tela de dados), guardada em `data/fotos`.
- Tela Avatares (menu, na parte da agência): você sobe as imagens dos avatares, várias de uma vez, e põe em cada uma gênero, faixa de idade e estilo. Quando uma persona nasce, o sistema escolhe o avatar que mais combina com o texto dela e grava; depois só muda se você trocar, na edição da persona no Painel. Sem avatar no banco, fica o desenho. Imagens em `data/avatares`. Sem custo. Cada persona ganha também um nome fictício ("Seu Antônio"), que combina com o gênero e a idade do avatar e não se repete no cliente; ele aparece no cartão, no chat e nas listas como "Nome · resumo", e dá para editar na edição da persona. O resumo continua sendo o nome da persona nos conceitos.
- Produto em foco na criação de conceitos: o formulário "Criar conceitos" (e o chat) vem com o produto em foco do Painel. Com ele, os conceitos vendem só esse produto, e as personas ligadas a outro produto ficam de fora, com os motivos delas; dá para escolher outro ou "Todos os produtos".
- Método de escrita, editável e versionado na tela Método. O redator recebe o pedido completo, com a pesquisa inteira (análise e evidências), e o método v10. O pedido enxuto (só a ideia, o formato, as referências, o que pode ser afirmado e as evidências da ideia, com o método v9 de 8 princípios) ficou guardado como versão depois do teste às cegas (D75).
- Base de roteiros no Obsidian: na tela Formatos você escolhe a pasta do cofre e clica em "Sincronizar". Cada nota é um roteiro de referência, com o formato e o motivo no topo. As pastas Vídeo, Estático/Único e Estático/Carrossel dizem a mídia; dentro delas, a pasta é o formato (pasta nova vira formato novo). A sincronização grava em cada nota só a linha adboltz_id, que reconhece o roteiro mesmo se a nota for movida ou renomeada; apagar a nota tira o roteiro do sistema. A curadoria (paga) anota cada roteiro e escreve uma ficha de padrões por formato, direto nas notas, para você corrigir no Obsidian; a ficha entra em todo roteiro escrito naquele formato.
- Modo escuro: botão no rodapé do menu lateral; a escolha fica guardada no navegador.
- Tela Chat: conversa com o Claude que lê e opera o sistema (clientes, evidências, análise, conceitos, roteiros, formatos, método). Você escolhe o modelo a cada mensagem, anexa arquivos e pede roteiros; ações pagas mostram a estimativa e esperam a sua confirmação; ações grátis que mudam algo importante (confirmar item da ficha, por exemplo) mostram o que muda e também esperam. Pelo chat dá para fazer o que as telas fazem, menos excluir: criar e editar personas a partir de uma ideia (o sistema liga as evidências e calcula a força), mexer na ficha do produto, pedir conceitos para uma persona com um gancho seu (o gancho vira o primeiro de cada roteiro), criar e editar conceitos completos, guardar um roteiro escrito na conversa com a checagem pela ficha, comparar lotes, exportar roteiros para "Claude outputs/", trocar a sigla, sincronizar o Obsidian e o resto. Excluir continua só pelas telas. O custo de cada conversa aparece no topo dela. O modelo é escolhido na pílula do canto de cima; numa conversa nova, os atalhos e os cartões de exemplo só preenchem o campo de pedido.
- Tela Formatos: os formatos de anúncio (Falando para câmera, Depoimento, Tela Verde...), cada um com o "como executar", o esqueleto do vídeo e os roteiros de referência que você sobe (PDF, DOCX, TXT, MD ou texto colado). Os roteiros novos imitam o ritmo e o jeito de falar das referências do mesmo formato; cada roteiro recebe 3 referências com ganchos de mecanismos diferentes, em giro pelo lote.
- Estruturas narrativas (na tela Formatos): História, Demonstração, Depoimento, Pergunta do público, Comparação, Erro comum, Objeção respondida, O que ninguém conta e Lista. A criação de conceitos escolhe uma por conceito; nos formatos que são só um jeito de gravar (Falando para câmera, UGC...), o roteiro segue as partes dela, e nos formatos com forma própria vale o esqueleto do formato. Você pode trocar a estrutura no cartão do conceito.
- Criação de conceitos com diversidade em três eixos: persona (vem da análise), mensagem e formato de anúncio. No pedido do lote você marca as mídias (estático, carrossel, vídeo) e os formatos que valem. O Claude propõe os conceitos e sugere um formato para cada um; você escolhe o formato na revisão, antes de aprovar. As suas escolhas servem de exemplo para as sugestões dos lotes seguintes (painel "O que ele aprendeu" na tela Copy).
- Cada conceito diz a situação que a persona vive, o que se vê ou se prova, a fala do público que abre (conferida no trecho da evidência), quem fala e a forma do CTA. O lote respeita limites de variedade (estruturas, formas de CTA e mecanismos de gancho), e o sistema avisa quando fica concentrado. O método tem três blocos na tela Método: o que vale para os dois, o que vale só na criação de conceitos e o que vale só na escrita.
- Conceitos de exploração: no pedido do lote (padrão de 2 em 10) vão conceitos para dores de força média que ainda não tiveram conceito no cliente. Eles levam o selo "exploração" e a etiqueta no nome do anúncio, para o resultado na Meta dizer se essas dores também vendem.
- Persona e gancho fixos: no formulário "Criar conceitos" da Copy, dois campos opcionais. Com a persona fixa, todos os conceitos falam com ela; com o gancho fixo, todos abrem com ele, que vira o primeiro gancho de cada roteiro, palavra por palavra. Os conceitos variam motivo, estrutura e situação, e o lote não tem exploração.
- De onde vem cada persona: a edição da persona no Painel e o cartão "Criar conceitos" mostram quantas evidências de cada fonte (público, material do cliente, site, anúncio) sustentam cada persona, e marcam a que só se apoia em comentário e reclamação.
- Personas editáveis: no Painel dá para criar, editar, renomear, desativar, arquivar e apagar cada persona; a criação de conceitos usa só as ativas, na versão editada. Uma análise nova troca as personas e guarda as antigas como arquivadas, mas pergunta antes se alguma foi editada.
- Ficha do produto (aba Produto da página do cliente): os produtos e planos do cliente e cada fato da oferta, com a fonte e a situação. Só o que está confirmado pode entrar em conceito; oferta precisa também de validade. O que falta vira lista de perguntas para o cliente.
- Cada conceito parte de um motivo (dor, desejo, momento de vida, status ou objeção, da análise ou de uma persona), sem repetir no lote, e vende um produto da ficha com a ligação: por que o produto atende aquele motivo, provada por itens confirmados. Sem item confirmado, o cartão marca "sem ligação". O roteiro só afirma sobre o produto os fatos confirmados da ficha, e a checagem reprova o que passar disso e as palavras internas da agência (ficha, conceito, motivo, ligação, item).
- Cada persona traz motivação central, gatilho e sinal de compra; a que não tem fala de compra nem dado do cliente aparece como "hipótese". "Refazer personas" refaz só as personas, mais barato que a análise inteira. Sem material do cliente, o Estudo mostra o que pedir a ele (lista de `docs/onboarding-cliente.md`).
- Materiais e falas do público (página do cliente, aba Arquivos): suba a transcrição da call de onboarding, briefings e apresentações, ou a exportação de reviews, depoimentos e comentários marcada como "Falas do público" (PDF, DOCX, TXT, MD, CSV ou texto colado). Guardar é grátis; "Extrair evidências" é pago e mostra a estimativa antes. Os arquivos ficam em `data/materiais`. A extração das evidências (paga) começa sozinha ao guardar um arquivo e ao fim de cada coleta de fala; o formulário mostra o custo máximo antes. No cartão "Coletar pesquisa", marque as fontes, organizadas em três grupos (o que o público diz: YouTube, Reclame Aqui, Google; o que o mercado promete: site do cliente, sites dos concorrentes, anúncios da Meta; contexto: notícias, mercado) e colete todas com um clique: rodam uma depois da outra, e os termos e endereços ficam guardados no cliente. Quem preenche os termos e endereços é o Claude, pelo botão "Buscar as fontes com o Claude" (pago, até US$ 0,75); você só confere. Cliente novo: preencha os dados, clique em "Montar o estudo", confira o que vai ser coletado e o custo, e confirme; o sistema coleta em fila e roda a análise no fim.
- Compliance (página do cliente, aba Regras): campo opcional por cliente (política da Meta para a categoria, conselho de classe, termos proibidos). Quando preenchido, os conceitos e os roteiros seguem, e a checagem de cada roteiro confere.
- Campanhas (Copy): Black Friday e outras datas com oferta, regras e materiais próprios. No pedido do lote, escolha a campanha.
- Anúncios da Meta (Painel, "Coletar pesquisa"): "Descobrir anunciantes por tema" busca os anúncios mais vistos de até 5 termos do nicho, junta por página e mede o total de anúncios ativos das 15 que mais aparecem (cerca de US$ 0,11, teto de US$ 0,50, sem salvar evidência). No ranking, marque quem é do nicho e clique em "Buscar anúncios dos marcados": os anúncios deles viram evidência (até 8 páginas, teto de US$ 1,00). Quem não apareceu pode ser buscado pelo nome. Tudo mostra a estimativa antes de gastar.
- Código no nome do anúncio: cada roteiro tem um código (ex.: UOL-L1-C07-v2) e o documento do roteiro mostra o nome sugerido de cada gancho, com botão de copiar. A sigla do cliente fica na página do cliente (aba Dados) e trava depois do primeiro roteiro; os lotes aparecem como L1, L2... na tela Copy.
- Desempenho: dashboard com investimento, resultados por tipo (leads, conversas, compras) e custo de cada um, gráficos por dia e tabelas de campanhas e anúncios (com o código do roteiro). Embaixo, ligue a conta de anúncios do cliente na Meta (número `act_...`) e teste a conexão. Só leitura, sem custo. Enquanto a sincronização dos números não existe, a dashboard mostra números de exemplo, avisados na tela.

## Onde ficam as coisas

- `data/banco/`: banco de dados local com os dados dos clientes. Faça uma cópia desta pasta de vez em quando (com a plataforma desligada).
- `docs/decisoes.md`: todas as decisões do projeto e o motivo de cada uma.
- `src/lib/coleta-web.ts`: instrução e regras da coleta de sites e notícias.
- `src/lib/coleta-meta.ts`: busca de anúncios da Meta, por anunciante e por tema (descoberta).
- `src/lib/meta-ads.ts`: leitura da conta de anúncios na Meta (Marketing API).
- `src/lib/precos.ts`: preços usados para calcular o custo estimado. A fatura oficial está na Claude Console.

## Próximos passos

Análise da pesquisa (dores e desejos, concorrentes, saturação, frases do público), depois anúncios da Meta, comentários e reviews.
