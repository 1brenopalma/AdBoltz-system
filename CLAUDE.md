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
- Telas do cliente: `src/app/clientes/[id]/layout.tsx` tem o menu lateral (`src/components/menu-cliente.tsx`) com o estado de cada etapa e a faixa ao vivo (`src/components/aviso-execucao.tsx`) enquanto algo roda. Uma tela por etapa: `/clientes/[id]` (dados), `/pesquisa`, `/analise`, `/criativos`, `/roteiros`, `/execucoes`. Leituras comuns em `src/lib/cliente-dados.ts`; cartões em `src/components/bloco.tsx`. As actions revalidam com `revalidatePath("/clientes/[id]", "layout")` para atualizar o menu e todas as telas. Tudo recolhível começa fechado.
- Foto do cliente: upload na tela de dados, arquivo em `data/fotos` (coluna `clientes.foto`), servido e trocado pela rota `/api/clientes/[id]/foto` (PNG, JPG, WEBP, GIF até 3 MB; SVG recusado). Sem foto, `src/components/avatar-cliente.tsx` mostra as iniciais.
- Coleta de sites e notícias: 5 etapas por categoria, até 5 buscas e 4 páginas por etapa, nunca mais de US$ 1,00 por coleta (trava antes de cada chamada). Configuração em `COLETA_WEB` e `CATEGORIAS` (`src/lib/coleta-web.ts`).
- Botão "Parar": `src/lib/execucoes-ativas.ts` guarda um AbortController por execução rodando; a action `pararExecucao` corta a chamada.

## Pesquisa

Coletar primeiro, analisar depois. Cada fonte grava evidências (trecho literal + link) na tabela `evidencias`.
Um trecho só é marcado `verificado` quando o código o encontra no texto da página que o Claude leu.

| Fonte | Como | Estado |
|---|---|---|
| Sites, concorrentes, notícias | Claude com busca e leitura (`src/lib/coleta-web.ts`) | rodando (2 coletas no UOL Host) |
| Anúncios da Meta | Apify, ator memo23 (`src/lib/apify.ts`, `src/lib/coleta-meta.ts`) | construído, não rodado; transcrição a fazer |
| Comentários | YouTube API oficial; Instagram e TikTok via Apify | a fazer |
| Reclame Aqui e reviews | Apify | a fazer |
| Análise (dores, concorrentes, saturação, frases) | Claude sobre as evidências, saída estruturada (`src/lib/analise.ts`, tabela `analises`) | construída, não rodada |

## Criativos

- Método de escrita versionado na tabela `metodos` (global e por cliente), editado nas telas `/metodo` e na página do cliente (`src/lib/metodo.ts`).
- Direção do lote: `src/lib/direcao.ts` (uma chamada, saída estruturada) grava em `lotes` e `direcoes`; ações em `src/app/acoes-criativos.ts`.
- Escrita dos roteiros: `src/lib/roteiro.ts` (saída estruturada, texto montado pelo código, checagem por código e por Claude, modos fila e imediato). Tabela `roteiros` com versões. Filas pendentes são retomadas ao abrir o banco (`src/db/index.ts`).
- A fazer: transformar motivos de reprovação em regras sugeridas para o método.

## Segurança

- A chave da API fica só em `.env.local` (ignorado pelo git). Nunca ler, imprimir ou registrar a chave.
- A pasta `data/` tem dados de clientes e não vai para o git.
- Sem login enquanto só o Breno usa, localmente. Ao publicar para a equipe, toda Server Action passa a conferir o usuário.
