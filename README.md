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
5. Abra http://localhost:3000 no navegador.

Para os anúncios da Meta, coloque também a chave da Apify no `.env.local`, em `APIFY_TOKEN=` (console.apify.com, Settings, API & Integrations). Não cole chaves no chat.

Para a tela Desempenho (campanhas do cliente na Meta), coloque no `.env.local` o token do usuário do sistema do Business Manager da AdBoltz, em `META_ACCESS_TOKEN=` (permissão `ads_read`, validade "Nunca"). Se o app da Meta exigir a chave secreta, coloque também `META_APP_SECRET=`. O cliente precisa compartilhar a conta de anúncios com o Business Manager da AdBoltz, e a conta precisa estar atribuída ao usuário do sistema. Depois de mudar o `.env.local`, reinicie o `npm run dev`.

## O que já funciona

- Cadastro de cliente (nome, site, o que vende, concorrentes conhecidos, público imaginado).
- Coleta de sites e notícias: o Claude busca e lê o site do cliente, concorrentes e notícias, e guarda cada trecho com o link.
  Antes de rodar, a tela mostra a estimativa de custo e pede confirmação. A coleta nunca passa de US$ 1,00: antes de cada chamada ao Claude, se não couber no teto, ela para e guarda o que tiver. Roda em 5 etapas (site, concorrentes, falas do público, notícias, mercado), com até 5 buscas por etapa.
- Botão "Parar" durante a coleta.
- Acompanhamento em tempo real: o que o Claude está fazendo agora, cada busca, página aberta e trecho salvo, contadores e custo contra o teto.
- Registro de cada execução: tokens, buscas, páginas lidas e custo estimado, na tela "Execuções" de cada cliente.
- Menu lateral com ícones (recolhível) e seletor de cliente. Cada cliente tem três telas: Estudo (dados, pesquisa e análise, a base fixa), Copy (regras, criativos e roteiros) e Desempenho (campanhas na Meta), mais Execuções.
- Foto do cliente (upload na tela de dados), guardada em `data/fotos`.
- Método de escrita e biblioteca de estruturas de vídeo, editáveis na tela Método.
- Materiais do cliente (Estudo): suba a transcrição da call de onboarding, briefings e apresentações (PDF, DOCX, TXT, MD ou texto colado). Guardar é grátis; "Extrair evidências" é pago e mostra a estimativa antes. Os arquivos ficam em `data/materiais`.
- Compliance (Copy, seção 1): campo opcional por cliente (política da Meta para a categoria, conselho de classe, termos proibidos). Quando preenchido, a direção e os roteiros seguem, e a checagem de cada roteiro confere.
- Campanhas (Copy): Black Friday e outras datas com oferta, regras e materiais próprios. No pedido do lote, escolha a campanha.
- Anúncios da Meta (Estudo): "Descobrir anunciantes por tema" busca os anúncios mais vistos de até 5 termos do nicho, junta por página e mede o total de anúncios ativos das 15 que mais aparecem (cerca de US$ 0,11, teto de US$ 0,50, sem salvar evidência). No ranking, marque quem é do nicho e clique em "Buscar anúncios dos marcados": os anúncios deles viram evidência (até 8 páginas, teto de US$ 1,00). Quem não apareceu pode ser buscado pelo nome. Tudo mostra a estimativa antes de gastar.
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
