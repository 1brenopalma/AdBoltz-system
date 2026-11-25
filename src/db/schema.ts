import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const clientes = pgTable("clientes", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  site: text("site"),
  // O que o cliente vende, nas palavras do Breno.
  descricao: text("descricao"),
  // Concorrentes que o Breno já conhece, um por linha.
  concorrentes: text("concorrentes"),
  // Público que o Breno imagina, se souber.
  publico: text("publico"),
  // Regras de compliance do cliente (ex.: política da Meta, conselho de classe). Vazio = sem regra (D24).
  // Entra na direção, na escrita e na checagem dos roteiros.
  compliance: text("compliance"),
  // Nome do arquivo da foto em data/fotos (muda a cada troca, o que também renova o cache do navegador).
  foto: text("foto"),
  // Conta de anúncios do cliente na Meta, no formato act_123 (compartilhada com o Business Manager da AdBoltz).
  metaContaId: text("meta_conta_id"),
  // O que a Meta devolveu no último teste de conexão: { nome, moeda, fuso, status, conferidaEm }.
  metaConta: jsonb("meta_conta"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Toda chamada que gasta dinheiro vira uma execução, com custo registrado.
// Tipos previstos: coleta_web, coleta_meta, descoberta_meta, coleta_comentarios, coleta_reviews, analise
// (e, no futuro, roteiro, geracao_imagem, geracao_video...).
export const execucoes = pgTable("execucoes", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  tipo: text("tipo").notNull(),
  // rodando | concluida | erro | interrompida
  status: text("status").notNull(),
  modelo: text("modelo"),
  parametros: jsonb("parametros"),
  custoUsd: doublePrecision("custo_usd").notNull().default(0),
  tokensEntrada: integer("tokens_entrada").notNull().default(0),
  tokensSaida: integer("tokens_saida").notNull().default(0),
  tokensCacheEscrita: integer("tokens_cache_escrita").notNull().default(0),
  tokensCacheLeitura: integer("tokens_cache_leitura").notNull().default(0),
  buscas: integer("buscas").notNull().default(0),
  leituras: integer("leituras").notNull().default(0),
  // Resumo final escrito pelo Claude e observações da execução.
  resumo: text("resumo"),
  // Saída estruturada da execução quando ela não vira evidência (ex.: ranking da descoberta de anunciantes).
  resultado: jsonb("resultado"),
  erro: text("erro"),
  iniciadoEm: timestamp("iniciado_em", { withTimezone: true }).notNull().defaultNow(),
  concluidoEm: timestamp("concluido_em", { withTimezone: true }),
});

// Passo a passo de uma execução, para acompanhar na tela em tempo real.
// Tipos: inicio | busca | resultado | leitura | pagina | evidencia | nota | aviso | erro | fim
export const eventosExecucao = pgTable("eventos_execucao", {
  id: serial("id").primaryKey(),
  execucaoId: uuid("execucao_id")
    .notNull()
    .references(() => execucoes.id, { onDelete: "cascade" }),
  tipo: text("tipo").notNull(),
  texto: text("texto").notNull(),
  url: text("url"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Material bruto coletado, sempre com o link de origem.
export const evidencias = pgTable("evidencias", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  execucaoId: uuid("execucao_id").references(() => execucoes.id, { onDelete: "set null" }),
  // site_cliente | concorrente | noticia | mercado | publico | anuncio_meta | material
  fonte: text("fonte").notNull(),
  url: text("url").notNull(),
  titulo: text("titulo"),
  // Trecho copiado da página, sem paráfrase.
  trecho: text("trecho").notNull(),
  // true quando o código encontrou o trecho no texto da página que o Claude leu.
  verificado: boolean("verificado").notNull().default(false),
  observacao: text("observacao"),
  // Dados extras da fonte (ex.: anúncio da Meta: id, dias no ar, vídeo, transcrição).
  metadados: jsonb("metadados"),
  coletadoEm: timestamp("coletado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Campanha pontual do cliente (Black Friday, aniversário, lançamento): oferta e regras que valem só no período.
// Um lote de criativos pode ser de uma campanha; a base do Estudo continua valendo por baixo.
export const campanhas = pgTable("campanhas", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  nome: text("nome").notNull(),
  inicio: date("inicio", { mode: "string" }),
  fim: date("fim", { mode: "string" }),
  // O que muda na oferta: preço, condição, prazo, bônus. Vale acima da base quando conflitar.
  oferta: text("oferta").notNull().default(""),
  // O que dizer e o que não dizer nesta campanha: mensagem central, CTA, urgência, proibições.
  regras: text("regras").notNull().default(""),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Material enviado pelo Breno (transcrição da call de onboarding, briefing, apresentação...).
// O texto é extraído no computador e guardado aqui; o Claude só lê quando o Breno manda extrair evidências.
export const materiais = pgTable("materiais", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  // Preenchido = material de uma campanha (entra inteiro nos lotes dela, sem extração). Nulo = material do Estudo.
  campanhaId: uuid("campanha_id").references(() => campanhas.id, { onDelete: "cascade" }),
  nome: text("nome").notNull(), // nome do arquivo, ou "Texto colado"
  descricao: text("descricao"), // o que é, nas palavras do Breno (ex.: "Call de onboarding, 05/11")
  // Nome do arquivo original em data/materiais; nulo quando o texto foi colado.
  arquivo: text("arquivo"),
  tipo: text("tipo").notNull(), // pdf | docx | txt | md | texto
  texto: text("texto").notNull(),
  // Última extração de evidências feita com este material.
  execucaoId: uuid("execucao_id").references(() => execucoes.id, { onDelete: "set null" }),
  extraidoEm: timestamp("extraido_em", { withTimezone: true }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Resultado de cada análise da pesquisa (a mais recente é a que vale; as antigas ficam como histórico).
// O formato do conteúdo está em src/lib/analise.ts (tipo AnaliseGuardada).
export const analises = pgTable("analises", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  execucaoId: uuid("execucao_id").references(() => execucoes.id, { onDelete: "set null" }),
  conteudo: jsonb("conteudo").notNull(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Método de escrita, editável na tela e versionado. clienteId nulo = método global da agência;
// preenchido = regras daquele cliente. A versão mais alta de cada escopo é a que vale.
export const metodos = pgTable("metodos", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id").references(() => clientes.id, { onDelete: "cascade" }),
  versao: integer("versao").notNull(),
  texto: text("texto").notNull(),
  nota: text("nota"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Estrutura de anúncio de vídeo: as partes que vêm depois dos 3 ganchos, em ordem, cada uma com a instrução
// de como escrevê-la. Editável na tela "Método". Arquivar em vez de apagar: direções antigas apontam para ela.
export const estruturas = pgTable("estruturas", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  descricao: text("descricao").notNull().default(""), // quando usar
  partes: jsonb("partes").notNull(), // [{ rotulo: "PROMESSA", instrucao: "..." }]
  ativa: boolean("ativa").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Um lote de criativos: primeiro as direções (aprovadas pelo Breno), depois os roteiros.
export const lotes = pgTable("lotes", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  execucaoId: uuid("execucao_id").references(() => execucoes.id, { onDelete: "set null" }),
  analiseId: uuid("analise_id").references(() => analises.id, { onDelete: "set null" }),
  // Campanha do lote (nula = criativos da base, sem campanha).
  campanhaId: uuid("campanha_id").references(() => campanhas.id, { onDelete: "set null" }),
  // Versões do método usadas, para saber depois com que regras o lote foi feito.
  metodoGlobalId: uuid("metodo_global_id").references(() => metodos.id, { onDelete: "set null" }),
  metodoClienteId: uuid("metodo_cliente_id").references(() => metodos.id, { onDelete: "set null" }),
  pedido: jsonb("pedido").notNull(), // quantidade, formatos, durações, observação do Breno
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Direção de um criativo: o que será escrito, antes de escrever.
export const direcoes = pgTable("direcoes", {
  id: uuid("id").primaryKey().defaultRandom(),
  loteId: uuid("lote_id")
    .notNull()
    .references(() => lotes.id, { onDelete: "cascade" }),
  ordem: integer("ordem").notNull(),
  formato: text("formato").notNull(), // video_falado | video_narrado | estatico | carrossel
  duracao: text("duracao"), // ex.: "20 a 30 s"; nulo para estático e carrossel
  publico: text("publico").notNull(),
  consciencia: text("consciencia").notNull(),
  angulo: text("angulo").notNull(),
  tipoGancho: text("tipo_gancho").notNull(),
  inicioGancho: text("inicio_gancho").notNull(),
  promessa: text("promessa").notNull(),
  evidencias: jsonb("evidencias").notNull(), // códigos E1, E2... da análise usada
  porque: text("porque").notNull(),
  // Estrutura do vídeo (nula em estático e carrossel; nula em vídeo antigo = estrutura clássica).
  estruturaId: uuid("estrutura_id").references(() => estruturas.id, { onDelete: "set null" }),
  // proposta | aprovada | descartada
  status: text("status").notNull().default("proposta"),
  editada: boolean("editada").notNull().default(false),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Roteiro escrito a partir de uma direção aprovada. Reescrever cria uma versão nova (a mais alta vale).
export const roteiros = pgTable("roteiros", {
  id: uuid("id").primaryKey().defaultRandom(),
  direcaoId: uuid("direcao_id")
    .notNull()
    .references(() => direcoes.id, { onDelete: "cascade" }),
  execucaoId: uuid("execucao_id").references(() => execucoes.id, { onDelete: "set null" }),
  versao: integer("versao").notNull(),
  // lote (Batch API) | imediato
  modo: text("modo").notNull(),
  // Saída estruturada do Claude (ganchos, corpo, CTA, direção de cena, legenda, fatos usados, dúvidas).
  conteudo: jsonb("conteudo").notNull(),
  // Texto final no formato de entrega do Breno, montado pelo código a partir do conteúdo.
  texto: text("texto").notNull(),
  // Resultado da checagem automática de regras: [{ regra, ok, detalhe }].
  checagem: jsonb("checagem").notNull(),
  instrucao: text("instrucao"), // pedido do Breno ao reescrever
  // a_revisar | aprovado | reprovado
  status: text("status").notNull().default("a_revisar"),
  motivo: text("motivo"),
  custoUsd: doublePrecision("custo_usd").notNull().default(0),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  avaliadoEm: timestamp("avaliado_em", { withTimezone: true }),
});

// Campanhas da conta de anúncios do cliente na Meta (não confundir com `campanhas`, que são ofertas pontuais da Copy).
// O id é o da Meta. Atualizadas a cada teste de conexão e a cada sincronização.
export const metaCampanhas = pgTable("meta_campanhas", {
  id: text("id").primaryKey(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  contaId: text("conta_id").notNull(),
  nome: text("nome").notNull(),
  // Objetivo da campanha na Meta (ex.: OUTCOME_LEADS, OUTCOME_SALES, OUTCOME_ENGAGEMENT).
  objetivo: text("objetivo"),
  // Situação efetiva na Meta (ACTIVE, PAUSED, ARCHIVED...).
  status: text("status"),
  criadaNaMeta: timestamp("criada_na_meta", { withTimezone: true }),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Números de cada anúncio por dia, como a Meta devolve no Insights. Uma linha por anúncio e dia;
// sincronizar de novo o mesmo dia substitui a linha (a Meta ainda ajusta os números por alguns dias).
export const metaMetricas = pgTable(
  "meta_metricas",
  {
    id: serial("id").primaryKey(),
    clienteId: uuid("cliente_id")
      .notNull()
      .references(() => clientes.id, { onDelete: "cascade" }),
    contaId: text("conta_id").notNull(),
    campanhaId: text("campanha_id").notNull(),
    conjuntoId: text("conjunto_id").notNull(),
    conjuntoNome: text("conjunto_nome"),
    anuncioId: text("anuncio_id").notNull(),
    // O nome do anúncio leva o código do roteiro (ex.: UOL-L3-R07), que liga o desempenho ao roteiro.
    anuncioNome: text("anuncio_nome"),
    data: date("data", { mode: "string" }).notNull(),
    gasto: doublePrecision("gasto").notNull().default(0), // na moeda da conta
    impressoes: integer("impressoes").notNull().default(0),
    alcance: integer("alcance"),
    cliques: integer("cliques").notNull().default(0), // todos os cliques
    cliquesLink: integer("cliques_link").notNull().default(0),
    // Lista de ações da Meta ([{ action_type, value }]): leads, compras, conversas iniciadas...
    // Guardada inteira para o resultado de cada campanha ser escolhido na leitura, sem sincronizar de novo.
    acoes: jsonb("acoes"),
    // Valor das ações ([{ action_type, value }]), para receita e ROAS.
    valores: jsonb("valores"),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("meta_metricas_anuncio_data").on(t.anuncioId, t.data), index("meta_metricas_cliente_data").on(t.clienteId, t.data)],
);

export type Cliente = typeof clientes.$inferSelect;
export type MetaCampanha = typeof metaCampanhas.$inferSelect;
export type MetaMetrica = typeof metaMetricas.$inferSelect;
export type Roteiro = typeof roteiros.$inferSelect;
export type Metodo = typeof metodos.$inferSelect;
export type Estrutura = typeof estruturas.$inferSelect;
export type Lote = typeof lotes.$inferSelect;
export type Direcao = typeof direcoes.$inferSelect;
export type Execucao = typeof execucoes.$inferSelect;
export type Evidencia = typeof evidencias.$inferSelect;
export type Material = typeof materiais.$inferSelect;
export type Campanha = typeof campanhas.$inferSelect;
export type EventoExecucao = typeof eventosExecucao.$inferSelect;
