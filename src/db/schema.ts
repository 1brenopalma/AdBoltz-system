import {
  type AnyPgColumn,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { FontesColeta } from "@/lib/fontes-coleta";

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
  // Entra na criação de conceitos, na escrita e na checagem dos roteiros.
  compliance: text("compliance"),
  // Nome do arquivo da foto em data/fotos (muda a cada troca, o que também renova o cache do navegador).
  foto: text("foto"),
  // Conta de anúncios do cliente na Meta, no formato act_123 (compartilhada com o Business Manager da AdBoltz).
  metaContaId: text("meta_conta_id"),
  // O que a Meta devolveu no último teste de conexão: { nome, moeda, fuso, status, conferidaEm }.
  metaConta: jsonb("meta_conta"),
  // Endereços e termos das fontes de fala do público, guardados para coletar de novo sem digitar (D45).
  fontesColeta: jsonb("fontes_coleta").$type<FontesColeta>(),
  // Sigla do cliente no código do anúncio (D62, ex.: UOL em UOL-L3-C07-v2-H1). Única entre os clientes, contando as
  // anteriores. Trava depois do primeiro roteiro; trocar guarda a antiga em siglasAnteriores, que a leitura aceita.
  sigla: text("sigla").unique(),
  siglasAnteriores: jsonb("siglas_anteriores").$type<string[]>().notNull().default([]),
  // Último número de lote dado neste cliente: o próximo lote é este + 1, e um número nunca volta (D62).
  ultimoLote: integer("ultimo_lote").notNull().default(0),
  // Produto em foco do Painel (D76): um dos produtos da ficha; nulo = todos. Guia o "Sugerir personas" e a criação de
  // conceitos (só personas e motivos que combinam com ele).
  produtoFocoId: uuid("produto_foco_id").references((): AnyPgColumn => produtos.id, { onDelete: "set null" }),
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
  tipo: text("tipo").notNull(), // pdf | docx | txt | md | csv | texto
  // interno = material do cliente (call, briefing); publico = falas do público (reviews, depoimentos, comentários).
  // Muda a extração: as evidências de "publico" entram com a fonte "publico", como fala de consumidor.
  natureza: text("natureza").notNull().default("interno"),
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
  // Método global em três blocos (D64): { comum, conceito, escrita }. Nulo nas versões antigas e nas regras de cliente.
  blocos: jsonb("blocos"),
  nota: text("nota"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Estrutura narrativa do conceito (D63): as partes que vêm depois dos 3 ganchos, em ordem, cada uma com a instrução
// de como escrevê-la. Vale nos formatos que usam a estrutura do conceito. Arquivar em vez de apagar: conceitos
// antigos apontam para ela (as da D32, "Clássica" e "Promessa e CTA antecipado", estão inativas).
export const estruturas = pgTable("estruturas", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  descricao: text("descricao").notNull().default(""), // quando usar
  partes: jsonb("partes").notNull(), // [{ rotulo: "PROMESSA", instrucao: "..." }]
  // Formatos com forma própria equivalentes a esta estrutura (ids): com eles não há aviso no cartão do conceito.
  formatosEquivalentes: jsonb("formatos_equivalentes").$type<string[]>().notNull().default([]),
  ativa: boolean("ativa").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Formato de anúncio no vocabulário da AdBoltz (Falando para câmera, Depoimento, Tela Verde...): quem aparece
// e como o criativo é executado. Diferente da mídia (vídeo, estático, carrossel) e da estrutura
// (as partes do roteiro). Editável na tela "Formatos". Arquivar em vez de apagar: conceitos antigos apontam para ele.
export const formatosAnuncio = pgTable("formatos_anuncio", {
  id: uuid("id").primaryKey().defaultRandom(),
  numero: integer("numero"), // número na lista da AdBoltz, quando veio dela
  nome: text("nome").notNull(),
  // Em que mídia o formato serve: video | estatico | ambos
  midia: text("midia").notNull().default("video"),
  comoExecutar: text("como_executar").notNull().default(""),
  // Esqueleto próprio do formato: as partes do vídeo depois dos 3 ganchos ([{ rotulo, instrucao }]).
  // Preenchido = o roteiro segue estas partes em vez das da estrutura do lote (D31). Nulo = usa a estrutura.
  partes: jsonb("partes"),
  // true = formato que é só um jeito de gravar: o roteiro usa as partes da estrutura do conceito (D63); as partes
  // acima ficam para conceitos sem estrutura. false = forma própria: vale o esqueleto acima.
  usaEstrutura: boolean("usa_estrutura").notNull().default(false),
  // Como são os 3 ganchos (D73): mecanismos (3 mecanismos diferentes, o padrão) | mesma_pergunta (a mesma pergunta
  // do público dita de 3 jeitos; o corpo começa pela resposta).
  ganchos: text("ganchos").notNull().default("mecanismos"),
  // Ficha de padrões do formato (D37): o que os roteiros de referência dele têm em comum na forma.
  // Vem da nota "_Ficha do formato" da pasta do formato no Obsidian, pela sincronização. Entra em todo roteiro do formato.
  ficha: text("ficha"),
  ativa: boolean("ativa").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Roteiros de referência: textos que o Breno considera bons, usados como exemplo de ritmo e jeito de falar
// na escrita (D31). Podem ser de qualquer nicho: o Claude imita a forma, não copia fato nem assunto.
export const referencias = pgTable("referencias", {
  id: uuid("id").primaryKey().defaultRandom(),
  titulo: text("titulo").notNull(),
  // Formato de anúncio do exemplo (nulo = serve de exemplo geral, para qualquer formato).
  formatoAnuncioId: uuid("formato_anuncio_id").references(() => formatosAnuncio.id, { onDelete: "set null" }),
  texto: text("texto").notNull(),
  // O que este roteiro tem de bom, nas palavras do Breno: é o que o Claude deve imitar.
  porque: text("porque").notNull().default(""),
  ativa: boolean("ativa").notNull().default(true),
  // Exemplar (D78): o Breno marcou como roteiro modelo. Só as exemplares entram no pedido "corrido" do redator (até 4
  // do mesmo formato). As do Obsidian vêm da propriedade "exemplar: true" da nota; as da tela, do botão.
  exemplar: boolean("exemplar").notNull().default(false),
  // De onde veio: "tela" (subido ou colado no sistema) ou "obsidian" (nota da pasta do Obsidian, D34).
  // As do Obsidian são só leitura aqui: mudam na nota e chegam pela sincronização.
  origem: text("origem").notNull().default("tela"),
  // Caminho da nota dentro da pasta do Obsidian (ex.: "Depoimento/Cliente que quase desistiu.md"). Identifica a nota.
  arquivo: text("arquivo"),
  // Outras propriedades da nota (nicho, cliente, gasto, ctr, fonte...), como texto.
  dados: jsonb("dados"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Um lote de criativos: primeiro os conceitos (aprovados pelo Breno), depois os roteiros.
export const lotes = pgTable(
  "lotes",
  {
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
    // quantidade, midias, formatosAnuncio, durações, estruturas (só lotes antigos), observação do Breno
    pedido: jsonb("pedido").notNull(),
    // Número do lote dentro do cliente (L1, L2...), dado pela ordem de criação (D62). Vai no código do anúncio.
    numero: integer("numero"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("lotes_cliente_numero").on(t.clienteId, t.numero)],
);

// Personas do cliente (D68, P2): copiadas da análise e editáveis pelo Breno. A criação de conceitos usa as ativas.
// Análise nova arquiva as atuais e traz as novas, mas não troca sozinha se houver persona editada (a tela pergunta).
// Banco de avatares das personas (D76): imagem em data/avatares (fora do git), servida por /api/avatares/[id], e as
// etiquetas que a escolha automática compara com o perfil da persona (src/lib/avatares.ts). Etiqueta nula = qualquer.
export const avatares = pgTable("avatares", {
  id: uuid("id").primaryKey().defaultRandom(),
  arquivo: text("arquivo").notNull(),
  genero: text("genero"), // feminino | masculino
  faixaIdade: text("faixa_idade"), // jovem | adulto | meia_idade | idoso
  estilo: text("estilo"), // casual | profissional | esportivo | familia | aventura | elegante
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const personas = pgTable("personas", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  // Análise de onde a persona veio.
  analiseId: uuid("analise_id").references(() => analises.id, { onDelete: "set null" }),
  ordem: integer("ordem").notNull().default(0),
  nome: text("nome").notNull(),
  quem: text("quem").notNull(),
  quer: text("quer").notNull(),
  trava: text("trava").notNull(),
  forca: text("forca").notNull(), // alta | media | baixa
  consciencia: text("consciencia").notNull(),
  // P4 (D68), nulos nas personas anteriores: motivação central e o tipo (dor | desejo | momento | status), gatilho de
  // compra, sinal de compra (compra | intencao | duvida) e as falas de compra ou intenção, pelo id.
  motivacao: text("motivacao"),
  tipoMotivacao: text("tipo_motivacao"),
  gatilho: text("gatilho"),
  sinalCompra: text("sinal_compra"),
  compraEvidenciaIds: jsonb("compra_evidencia_ids").$type<string[]>().notNull().default([]),
  // Evidências pelo id (não pelo código E__, que muda a cada análise). O pedido converte para os códigos da análise atual.
  evidenciaIds: jsonb("evidencia_ids").$type<string[]>().notNull().default([]),
  // A persona como veio da análise, para mostrar o que o Breno mudou.
  original: jsonb("original"),
  // Desativada pelo Breno: não entra na criação de conceitos.
  ativa: boolean("ativa").notNull().default(true),
  editada: boolean("editada").notNull().default(false),
  // Sugerida pelo "Sugerir personas" (D76) e ainda não aprovada: nasce desativada e só entra nos conceitos depois do
  // "Aprovar". Descartar apagava até 2026-12-03; agora marca `descartada_em`.
  proposta: boolean("proposta").notNull().default(false),
  // Produto da ficha a que a persona está ligada (sugerida com produto em foco, D76); nula = vale para todos.
  produtoId: uuid("produto_id").references((): AnyPgColumn => produtos.id, { onDelete: "set null" }),
  // Só nas sugeridas com o público do cadastro preenchido: true se nasceu do que o cliente disse sobre quem compra.
  doPublicoCliente: boolean("do_publico_cliente"),
  // Força antes da última ligação automática de evidências (D76), para a tela mostrar a de antes e a nova.
  forcaAnterior: text("forca_anterior"),
  // Avatar do banco (D76), escolhido quando a persona nasce e trocado só pelo Breno; nulo = o desenho montado pelo id.
  avatarId: uuid("avatar_id").references(() => avatares.id, { onDelete: "set null" }),
  // Nome fictício (D76): só para mostrar ("Seu Antônio"), escolhido pelo código ao nascer, combinando com o gênero e a
  // idade do avatar, sem repetir no cliente. O `nome` (o resumo) continua sendo a chave nos conceitos e motivos.
  // `nome_ficticio_editado`: o Breno escreveu à mão; trocar o avatar não refaz.
  nomeFicticio: text("nome_ficticio"),
  nomeFicticioEditado: boolean("nome_ficticio_editado").notNull().default(false),
  // Preenchida quando uma análise nova trouxe outras personas; arquivada não entra na criação nem na lista principal.
  arquivadaEm: timestamp("arquivada_em", { withTimezone: true }),
  // Proposta descartada pelo Breno (D76): fica guardada, com `arquivada_em` também preenchida (fora do Painel, dos
  // conceitos e das contagens, mas não na lista de arquivadas), para o "Sugerir personas" não propor de novo.
  // "Recuperar" limpa as duas e ela volta a ser proposta.
  descartadaEm: timestamp("descartada_em", { withTimezone: true }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Dores, desejos, objeções e reclamações do cliente (D76), como as personas (D68): copiados da análise, editados pelo
// Breno, e é daqui que sai a lista de motivos dos conceitos (sem as reclamações). Análise nova arquiva os atuais e grava os novos, a não ser que algum
// tenha sido editado (aí a tela mostra "Substituir pelos novos").
export const itensAnalise = pgTable("itens_analise", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  // Análise de onde o item veio; nulo quando o Breno criou.
  analiseId: uuid("analise_id").references(() => analises.id, { onDelete: "set null" }),
  // dor | desejo | objecao | reclamacao (reclamação pública contra o próprio cliente: não vira motivo, aparece junto
  // dos alertas do Painel).
  tipo: text("tipo").notNull(),
  ordem: integer("ordem").notNull().default(0),
  titulo: text("titulo").notNull(),
  explicacao: text("explicacao").notNull().default(""),
  forca: text("forca").notNull(), // alta | media | baixa
  // Só na reclamação: como a oferta ou o anúncio pode responder, com fatos do próprio cliente.
  comoResponder: text("como_responder"),
  // Evidências pelo id (os códigos E__ mudam a cada análise); o pedido converte para os da análise atual.
  evidenciaIds: jsonb("evidencia_ids").$type<string[]>().notNull().default([]),
  // O item como veio da análise, para mostrar o que o Breno mudou.
  original: jsonb("original"),
  editado: boolean("editado").notNull().default(false),
  // Força antes da última ligação automática de evidências (D76), para a tela mostrar a de antes e a nova.
  forcaAnterior: text("forca_anterior"),
  // Arquivado pelo Breno ou por uma análise nova: não entra nos motivos nem na lista principal.
  arquivadoEm: timestamp("arquivado_em", { withTimezone: true }),
  // Hipótese (D79): item sem evidência, proposto para uma persona hipótese ou sem nada que o sustente. Vira motivo só em
  // conceito de exploração, como a persona hipótese (D71).
  hipotese: boolean("hipotese").notNull().default(false),
  // Item novo proposto pelo "Sugerir personas" junto de uma persona proposta (D79): só vale quando o Breno aprova a
  // persona; ao descartar a persona, o item vai junto para os descartados (descartado_em e arquivado_em).
  proposta: boolean("proposta").notNull().default(false),
  personaPropostaId: uuid("persona_proposta_id").references((): AnyPgColumn => personas.id, { onDelete: "set null" }),
  descartadoEm: timestamp("descartado_em", { withTimezone: true }),
  // Personas que o Breno desligou deste item (D79): a ligação automática por evidência não religa.
  desligadas: jsonb("desligadas").$type<string[]>().notNull().default([]),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Dores, desejos, objeções e reclamações ligados a personas (D79), muitos para muitos: o conceito só usa os itens
// ligados à persona dele. `proposta`: ligação sugerida pelo "Ligar com o Claude", que espera o Breno aprovar.
// `origem`: evidencias (as duas partilham evidência, ligação automática sem custo), claude, sugerir ou breno.
export const itensPersonas = pgTable(
  "itens_personas",
  {
    itemId: uuid("item_id")
      .notNull()
      .references(() => itensAnalise.id, { onDelete: "cascade" }),
    personaId: uuid("persona_id")
      .notNull()
      .references((): AnyPgColumn => personas.id, { onDelete: "cascade" }),
    proposta: boolean("proposta").notNull().default(false),
    origem: text("origem").notNull().default("breno"),
    porque: text("porque"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.personaId] })],
);

// Ficha do produto (D69): os produtos e planos de cada cliente. O conceito aponta para um (produtoId).
export const produtos = pgTable("produtos", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  nome: text("nome").notNull(),
  descricao: text("descricao"),
  ordem: integer("ordem").notNull().default(0),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Cada fato da ficha (D69). Tipos em TIPOS_ITEM (src/lib/ficha.ts). Só item confirmado pode ser prometido; oferta
// precisa também de validade conhecida e vigente. Sem produto = vale para todos os produtos do cliente.
export const itensFicha = pgTable("itens_ficha", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id")
    .notNull()
    .references(() => clientes.id, { onDelete: "cascade" }),
  produtoId: uuid("produto_id").references(() => produtos.id, { onDelete: "cascade" }),
  tipo: text("tipo").notNull(),
  texto: text("texto").notNull(),
  // Diferencial: a prova (print, número, certificação). Prova social: a fonte do número.
  prova: text("prova"),
  // De onde veio: pagina (lida pelo rascunho) | evidencia | cliente | breno.
  origem: text("origem").notNull().default("breno"),
  evidenciaId: uuid("evidencia_id").references(() => evidencias.id, { onDelete: "set null" }),
  // Item tirado de página lida: a URL, o trecho literal e se o código achou o trecho no texto da página.
  url: text("url"),
  trecho: text("trecho"),
  verificado: boolean("verificado").notNull().default(false),
  lidoEm: timestamp("lido_em", { withTimezone: true }),
  // confirmado | a_confirmar
  situacao: text("situacao").notNull().default("a_confirmar"),
  confirmadoEm: timestamp("confirmado_em", { withTimezone: true }),
  // Oferta: quando foi vista e até quando vale (nulo = validade desconhecida).
  vistoEm: date("visto_em", { mode: "string" }),
  validoAte: date("valido_ate", { mode: "string" }),
  // O que perguntar ao cliente enquanto está a confirmar.
  pergunta: text("pergunta"),
  ordem: integer("ordem").notNull().default(0),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Conceito de um criativo: o que será escrito, antes de escrever (nome antigo na D60).
export const conceitos = pgTable("conceitos", {
  id: uuid("id").primaryKey().defaultRandom(),
  loteId: uuid("lote_id")
    .notNull()
    .references(() => lotes.id, { onDelete: "cascade" }),
  ordem: integer("ordem").notNull(),
  // A mídia do criativo: video | estatico | carrossel (D43). O formato de anúncio fica em formatoAnuncioId.
  midia: text("midia").notNull(),
  // Formato de anúncio ESCOLHIDO pelo Breno na revisão (D30). Nulo = ainda não escolheu (ou conceito antigo,
  // ou nenhum formato serve à mídia). O roteiro é escrito para este.
  formatoAnuncioId: uuid("formato_anuncio_id").references(() => formatosAnuncio.id, { onDelete: "set null" }),
  // O que o Claude sugeriu: um formato e até duas alternativas (ids). A diferença entre o sugerido e o
  // escolhido é o que alimenta o aprendizado (src/lib/aprendizado-formato.ts).
  formatoSugeridoId: uuid("formato_sugerido_id").references(() => formatosAnuncio.id, { onDelete: "set null" }),
  formatosAlternativos: jsonb("formatos_alternativos"),
  // true = esta escolha não entra mais no aprendizado (o Breno limpou o histórico).
  foraDoAprendizado: boolean("fora_do_aprendizado").notNull().default(false),
  // Nome da persona da análise a que o criativo fala (nulo em conceitos antigos ou análise sem personas).
  persona: text("persona"),
  // A persona da tabela personas (D68): a leitura por persona continua certa depois de renomear. Nula em conceitos
  // anteriores cuja persona não estava nas personas do cliente.
  personaId: uuid("persona_id").references(() => personas.id, { onDelete: "set null" }),
  // O motivo do conceito (D69, era "dor" na D38): um item da análise (dor, desejo, objeção) ou a motivação e o
  // gatilho de uma persona, e a força dele: alta | media | baixa. Nulos em conceitos anteriores à D38.
  motivo: text("motivo"),
  forcaMotivo: text("forca_motivo"),
  // dor | desejo | momento | status | objecao. Nulo em conceitos anteriores à D69.
  tipoMotivo: text("tipo_motivo"),
  // De onde saiu o motivo: { tipo: "analise", item } ou { tipo: "persona", personaId }. Nulo antes da D69.
  motivoOrigem: jsonb("motivo_origem"),
  // O produto da ficha que o conceito vende e por que ele atende o motivo, com os itens da ficha que provam (D69).
  produtoId: uuid("produto_id").references(() => produtos.id, { onDelete: "set null" }),
  ligacao: text("ligacao"),
  ligacaoItens: jsonb("ligacao_itens").notNull().default([]),
  // Quantas das evidências do conceito são fala do público (fonte "publico"). Contado pelo código, não pelo Claude.
  falasPublico: integer("falas_publico"),
  duracao: text("duracao"), // ex.: "20 a 30 s"; nulo para estático e carrossel
  publico: text("publico").notNull(),
  consciencia: text("consciencia").notNull(),
  angulo: text("angulo").notNull(),
  tipoGancho: text("tipo_gancho").notNull(),
  inicioGancho: text("inicio_gancho").notNull(),
  promessa: text("promessa").notNull(),
  evidencias: jsonb("evidencias").notNull(), // códigos E1, E2... da análise usada
  porque: text("porque").notNull(),
  // Campos da D64 (nulos em conceitos anteriores). Todos independem do formato (D30).
  // A situação real que a persona vive, em uma frase.
  situacao: text("situacao"),
  // O que se vê ou se prova: demonstração, número de evidência, caso.
  provaAMostrar: text("prova_a_mostrar"),
  // A fala literal do público que ancora o conceito, o código da evidência e se o código achou a fala no trecho dela.
  falaQueAbre: text("fala_que_abre"),
  falaQueAbreEvidencia: text("fala_que_abre_evidencia"),
  falaVerificada: boolean("fala_verificada"),
  // Quem fala em primeira pessoa (dono, especialista, funcionário, cliente encenado, pessoa comum).
  portaVoz: text("porta_voz"),
  // Forma do CTA, chave de src/lib/formas-cta.ts.
  formaCta: text("forma_cta"),
  // Conceito de exploração (Fatia 6, D38 superada em parte): testa um motivo de força média.
  exploracao: boolean("exploracao").notNull().default(false),
  // Rótulos curtos (até 3 palavras) da persona e do motivo, para o nome do anúncio.
  rotuloPersona: text("rotulo_persona"),
  rotuloMotivo: text("rotulo_motivo"),
  // Estrutura do vídeo (nula em estático e carrossel; nula em vídeo antigo = estrutura clássica).
  estruturaId: uuid("estrutura_id").references(() => estruturas.id, { onDelete: "set null" }),
  // proposto | aprovado | descartado
  status: text("status").notNull().default("proposto"),
  editado: boolean("editado").notNull().default(false),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Roteiro escrito a partir de um conceito aprovado. Reescrever cria uma versão nova (a mais alta vale).
export const roteiros = pgTable("roteiros", {
  id: uuid("id").primaryKey().defaultRandom(),
  conceitoId: uuid("conceito_id")
    .notNull()
    .references(() => conceitos.id, { onDelete: "cascade" }),
  execucaoId: uuid("execucao_id").references(() => execucoes.id, { onDelete: "set null" }),
  versao: integer("versao").notNull(),
  // lote (Batch API) | imediato | chat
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

// Conversa do chat (tela /chat): o Breno fala com o Claude, que lê e opera o sistema por ferramentas (D33).
// O custo das chamadas do chat fica aqui, não em `execucoes` (a conversa pode não ter cliente).
export const conversas = pgTable("conversas", {
  id: uuid("id").primaryKey().defaultRandom(),
  titulo: text("titulo").notNull().default("Nova conversa"),
  // Cliente em foco na última mensagem (nulo = nenhum). Só contexto: as ferramentas recebem o cliente a cada uso.
  clienteId: uuid("cliente_id").references(() => clientes.id, { onDelete: "set null" }),
  // Modelo da última mensagem (o Breno pode trocar a cada mensagem).
  modelo: text("modelo").notNull(),
  custoUsd: doublePrecision("custo_usd").notNull().default(0),
  tokensEntrada: integer("tokens_entrada").notNull().default(0),
  tokensSaida: integer("tokens_saida").notNull().default(0),
  tokensCacheEscrita: integer("tokens_cache_escrita").notNull().default(0),
  tokensCacheLeitura: integer("tokens_cache_leitura").notNull().default(0),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Mensagens da conversa, na ordem. O conteúdo são os blocos da API do Claude, guardados sem alteração
// (inclusive os de raciocínio, que a API confere na volta: o histórico nunca é editado, só cresce).
// Anexo binário (imagem, PDF sem texto) fica em data/chat e entra aqui como { type: "anexo", nome, midia, arquivo }.
export const mensagensChat = pgTable(
  "mensagens_chat",
  {
    id: serial("id").primaryKey(),
    conversaId: uuid("conversa_id")
      .notNull()
      .references(() => conversas.id, { onDelete: "cascade" }),
    papel: text("papel").notNull(), // user | assistant
    conteudo: jsonb("conteudo").notNull(),
    modelo: text("modelo"), // só nas respostas
    custoUsd: doublePrecision("custo_usd").notNull().default(0),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mensagens_chat_conversa").on(t.conversaId, t.id)],
);

// Curadoria paga da base de roteiros, sem cliente (D73): hoje, refazer a ficha de um formato. Fica fora de
// `execucoes`, que é por cliente; a tela Formatos mostra a última de cada formato.
export const curadorias = pgTable("curadorias", {
  id: uuid("id").primaryKey().defaultRandom(),
  formatoAnuncioId: uuid("formato_anuncio_id").references(() => formatosAnuncio.id, { onDelete: "set null" }),
  tipo: text("tipo").notNull(), // ficha_formato
  // rodando | concluida | erro | interrompida
  status: text("status").notNull(),
  modelo: text("modelo"),
  tetoUsd: doublePrecision("teto_usd").notNull().default(0),
  custoUsd: doublePrecision("custo_usd").notNull().default(0),
  // Commit do código e arquivos alterados, como em execucoes.parametros (D72).
  parametros: jsonb("parametros"),
  resumo: text("resumo"),
  erro: text("erro"),
  // Pasta em data/copias-obsidian com a cópia da ficha de antes.
  copia: text("copia"),
  iniciadoEm: timestamp("iniciado_em", { withTimezone: true }).notNull().defaultNow(),
  concluidoEm: timestamp("concluido_em", { withTimezone: true }),
});

export type Curadoria = typeof curadorias.$inferSelect;
export type Cliente = typeof clientes.$inferSelect;
export type Conversa = typeof conversas.$inferSelect;
export type MensagemChat = typeof mensagensChat.$inferSelect;
export type MetaCampanha = typeof metaCampanhas.$inferSelect;
export type MetaMetrica = typeof metaMetricas.$inferSelect;
export type Roteiro = typeof roteiros.$inferSelect;
export type Metodo = typeof metodos.$inferSelect;
export type Estrutura = typeof estruturas.$inferSelect;
export type FormatoAnuncio = typeof formatosAnuncio.$inferSelect;
export type Referencia = typeof referencias.$inferSelect;
export type Lote = typeof lotes.$inferSelect;
export type Conceito = typeof conceitos.$inferSelect;
export type Execucao = typeof execucoes.$inferSelect;
export type Evidencia = typeof evidencias.$inferSelect;
export type Material = typeof materiais.$inferSelect;
export type Campanha = typeof campanhas.$inferSelect;
export type EventoExecucao = typeof eventosExecucao.$inferSelect;
