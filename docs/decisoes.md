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
