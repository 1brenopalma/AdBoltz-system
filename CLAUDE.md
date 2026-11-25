@AGENTS.md

# AdBoltz: plataforma de pesquisa e criação de anúncios

Plataforma com interface visual para a operação criativa da AdBoltz (agência de criativos de anúncio feitos com IA).
Escopo atual: pesquisa de mercado, pesquisa de público e, depois, criação de roteiros e textos de estático.
Fora do escopo agora: produção de imagem, vídeo e voz. A arquitetura deve permitir incluir isso depois sem refazer.

O usuário é o Breno, dono da AdBoltz. Fale com ele em português do Brasil.

## Como trabalhar com o Breno

- Decisão importante: mostrar 2 ou 3 caminhos com vantagem, desvantagem, custo e complexidade, recomendar um e esperar a resposta.
- Perguntar aos poucos. Construir em fatias pequenas, mostrar funcionando e perguntar antes da próxima.
- Discordar com argumento quando achar que algo é má ideia.
- **Antes de qualquer ação que gaste dinheiro ou envie dados para fora** (chamada à API do Claude, Apify, criar conta paga): avisar com estimativa e esperar confirmação.
- Toda decisão vai para `docs/decisoes.md` (data, decisão, descartado, motivo). Nunca apagar decisão antiga; marcar como superada.
- Sempre que mudar estrutura de pastas, arquitetura, fluxo ou integrações, atualizar este arquivo e o README na mesma tarefa.
- Não usar nada da pasta da versão anterior (`../adboltz-system`) sem pedido explícito do Breno.

## Arquitetura (ver `docs/decisoes.md` para o porquê)

- Next.js 16 (App Router, TypeScript, Tailwind), com `cacheComponents` ligado. Leituras do banco ficam em componentes dentro de `<Suspense>`, com `await connection()` antes.
- Banco: PGlite (Postgres embutido) em `data/banco`, via Drizzle ORM. Schema em `src/db/schema.ts`; migrações em `drizzle/` (gerar com `npx drizzle-kit generate --name <nome>`; aplicadas sozinhas ao abrir o banco).
- Claude: API direto com `@anthropic-ai/sdk` (não Agent SDK). Busca e leitura de páginas pelas ferramentas de servidor `web_search_20260209` e `web_fetch_20260209`.
- Tarefas longas rodam com `after()` depois da resposta; a página acompanha pelo banco (tabela `execucoes`).
- Toda chamada paga vira uma linha em `execucoes` com tokens, buscas e custo estimado (`src/lib/precos.ts`, preços oficiais conferidos em 2026-11-09).
- Acompanhamento em tempo real: a execução usa streaming da API e grava cada passo em `eventos_execucao`; o componente `src/components/painel-execucao.tsx` consulta `/api/execucoes/[id]?depois=<id>` a cada 1,5 s. Toda execução nova deve registrar eventos legíveis do mesmo jeito.
- Navegação: menu lateral global (`src/components/menu-lateral.tsx`, no `src/app/layout.tsx`), recolhível só com ícones, com seletor de cliente no topo e os itens Estudo, Copy, Desempenho e Execuções daquele cliente, depois Clientes e Método. O estado recolhido e o último cliente ficam no localStorage (só conveniência).
- Telas do cliente: `/clientes/[id]/estudo` (dados, materiais, coletas, evidências e análise: a base fixa do cliente), `/clientes/[id]/copy` (regras do cliente, campanhas, direção dos criativos e roteiros), `/clientes/[id]/desempenho` (campanhas do cliente na Meta) e `/clientes/[id]/execucoes`. `/clientes/[id]` abre o Estudo. O layout do cliente (`src/app/clientes/[id]/layout.tsx`) mostra nome, foto e a faixa ao vivo (`src/components/aviso-execucao.tsx`). Seções recolhíveis em `Secao` (`src/components/bloco.tsx`), todas começam fechadas. Leituras comuns em `src/lib/cliente-dados.ts`. As actions revalidam com `revalidatePath("/clientes/[id]", "layout")`; mudanças em nome ou foto também revalidam `"/", "layout"` (menu lateral).
- Visual (D20, "Painel elétrico"): cores da marca em `src/app/globals.css` (as escalas `zinc` e `sky` do Tailwind foram trocadas pelas da marca; use essas classes, não hex soltos), Bricolage Grotesque nos títulos e IBM Plex Sans no texto. Telas que são sequência usam `Trilho` e `Secao` com `numero`, `situacao` e `ancora` (`src/components/bloco.tsx`); toda seção com ação paga leva `pago`. O azul (Faísca) é só para etapa atual, ação principal e o que está rodando; o âmbar é só para custo e alerta.
- Foto do cliente: upload na tela de dados, arquivo em `data/fotos` (coluna `clientes.foto`), servido e trocado pela rota `/api/clientes/[id]/foto` (PNG, JPG, WEBP, GIF até 3 MB; SVG recusado). Sem foto, `src/components/avatar-cliente.tsx` mostra as iniciais.
- Coleta de sites e notícias: 5 etapas por categoria, até 5 buscas e 4 páginas por etapa, nunca mais de US$ 1,00 por coleta (trava antes de cada chamada). Configuração em `COLETA_WEB` e `CATEGORIAS` (`src/lib/coleta-web.ts`).
- Materiais do cliente: tabela `materiais`, arquivos em `data/materiais`. Upload, abrir e excluir pela rota `/api/clientes/[id]/materiais` (texto lido no computador com `unpdf` e `mammoth`). A extração paga de evidências (fonte `material`) fica em `src/lib/material.ts`, com a action `iniciarExtracaoMaterial`. Material com `campanha_id` é da campanha e não passa por extração.
- Campanhas: tabela `campanhas` (`src/lib/campanha.ts`), editadas na tela Copy. `lotes.campanha_id` liga o lote à campanha. `blocoCampanha` monta o texto (oferta, regras e materiais) que entra na direção (`textoDoPedido`) e na escrita (`montarContexto`, junto das evidências usadas na checagem).
- Botão "Parar": `src/lib/execucoes-ativas.ts` guarda um AbortController por execução rodando; a action `pararExecucao` corta a chamada.

## Pesquisa

Coletar primeiro, analisar depois. Cada fonte grava evidências (trecho literal + link) na tabela `evidencias`.
Um trecho só é marcado `verificado` quando o código o encontra no texto da página que o Claude leu.

| Fonte | Como | Estado |
|---|---|---|
| Sites, concorrentes, notícias | Claude com busca e leitura (`src/lib/coleta-web.ts`) | rodando (2 coletas no UOL Host) |
| Anúncios da Meta | Apify, ator memo23 (`src/lib/apify.ts`, `src/lib/coleta-meta.ts`). Descoberta por tema (`descoberta_meta`, D22 e D23): descobrir (frase exata, mais vistos) e medir (total de anúncios ativos por página, `onlyTotal`); ranking em `execucoes.resultado`, sem evidência. Os marcados no ranking (`src/components/ranking-anunciantes.tsx`) são coletados pelo código da página | busca por anunciante rodada; descoberta rodada uma vez na versão de D22, a de duas etapas ainda não; transcrição a fazer |
| Materiais do cliente (call de onboarding, briefing) | Upload na tela; o Claude extrai trechos literais (`src/lib/material.ts`) | construído, não rodado |
| Comentários | YouTube API oficial; Instagram e TikTok via Apify | a fazer |
| Reclame Aqui e reviews | Apify | a fazer |
| Análise (dores, concorrentes, saturação, frases) | Claude sobre as evidências, saída estruturada (`src/lib/analise.ts`, tabela `analises`) | construída, não rodada |

## Criativos

- Método de escrita versionado na tabela `metodos` (global e por cliente), editado nas telas `/metodo` e na página do cliente (`src/lib/metodo.ts`).
- Direção do lote: `src/lib/direcao.ts` (uma chamada, saída estruturada) grava em `lotes` e `direcoes`; ações em `src/app/acoes-criativos.ts`.
- Escrita dos roteiros: `src/lib/roteiro.ts` (saída estruturada, texto montado pelo código, checagem por código e por Claude, modos fila e imediato). Tabela `roteiros` com versões. Filas pendentes são retomadas ao abrir o banco (`src/db/index.ts`).
- Estruturas de vídeo: tabela `estruturas` (`src/lib/estrutura.ts`), editadas em `/metodo` (`src/components/editor-estruturas.tsx`). Cada direção de vídeo aponta para uma (`direcoes.estrutura_id`; nula = a primeira, clássica). O pedido do lote diz quais valem; o roteiro segue as partes dela e a checagem confere.
- A escrita usa sempre o método atual; a execução guarda `metodoGlobalId` e `metodoClienteId` em `parametros`.
- O método global não cita exemplos de nicho (D24). Compliance é por cliente (`clientes.compliance`, tela Copy): quando preenchido, entra na direção e na escrita como obrigatório e vira regra da checagem; vazio, não há regra de compliance.
- A fazer: transformar motivos de reprovação em regras sugeridas para o método.

## Desempenho (acompanhamento das campanhas na Meta)

- Marketing API oficial, só leitura (`ads_read`), versão em `META_API` (`src/lib/meta-ads.ts`). Token de usuário do sistema do Business Manager da AdBoltz em `META_ACCESS_TOKEN` (`.env.local`), no cabeçalho Authorization; `META_APP_SECRET` opcional gera o `appsecret_proof`. Sem custo, então não vira linha em `execucoes`.
- O cliente compartilha a conta de anúncios com o Business Manager da AdBoltz como parceiro. A conta fica em `clientes.meta_conta_id` (`act_...`); o último teste de conexão guarda nome, moeda e fuso em `clientes.meta_conta`.
- Tabelas: `meta_campanhas` (campanhas da conta, id da Meta; não confundir com `campanhas`, as ofertas pontuais da Copy) e `meta_metricas` (uma linha por anúncio e dia, com `acoes` e `valores` inteiros da Meta para escolher o resultado de cada campanha na leitura).
- Ações em `src/app/acoes-desempenho.ts`. Estado: conexão e lista de campanhas construídas, não testadas com conta real; sincronização diária dos números a fazer.
- Dashboard (D21): leitura e contas em `src/lib/desempenho.ts` (`resumir`, `TIPOS` de resultado por objetivo, `exemplo` enquanto não há números), gráfico em `src/components/grafico-diario.tsx`. Sem números da conta, a tela usa o exemplo com aviso; o exemplo nunca vai para o banco.
- Cada roteiro vai ganhar um código no nome do anúncio, para ligar o desempenho ao roteiro, à direção e à estrutura (D18).

## Segurança

- As chaves (Claude, Apify, token da Meta) ficam só em `.env.local` (ignorado pelo git). Nunca ler, imprimir ou registrar.
- A pasta `data/` tem dados de clientes e não vai para o git.
- Sem login enquanto só o Breno usa, localmente. Ao publicar para a equipe, toda Server Action passa a conferir o usuário.
