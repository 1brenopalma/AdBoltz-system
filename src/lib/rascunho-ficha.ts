import "server-only";
import { registrarCarga } from "@/lib/versao-codigo";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { eq, max } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { clientes, execucoes, itensFicha, produtos } from "@/db/schema";
import { criarRegistro, mensagemDeErro, normalizar, usd } from "@/lib/execucao-util";
import { liberarExecucao, registrarExecucao } from "@/lib/execucoes-ativas";
import { hojeLocal, TIPOS_ITEM, tipoItemValido } from "@/lib/ficha-tipos";
import { LEITOR, lerPagina, type LinkDaPagina } from "@/lib/leitor-site";
import { custoUsd, type Consumo } from "@/lib/precos";
import { custoMaximoClaude, RASCUNHO_FICHA, type PaginaPrevista, type PreviaRascunho } from "@/lib/rascunho-custo";

// Rascunho da ficha do produto pelo Claude (D69, parte 3). O código lê a home do site do cliente, escolhe as páginas
// de produto, preço e oferta pelos links e lê cada uma (leitura direta, grátis; se bloquear, o navegador da Apify,
// pago, só enquanto couber no teto). Uma chamada ao Sonnet devolve os itens com o trecho literal de cada um; o
// código confere o trecho no texto da página. Item que já existe na ficha é preenchido, não repetido. Tudo sai
// "a confirmar".

const SaidaRascunho = z.object({
  itens: z.array(
    z.object({
      item: z.string().describe("Código do item da ficha que esta página responde (ex.: I3), ou texto vazio se é item novo."),
      produto: z.string().describe("Nome exato de um produto da lista; nome de produto novo só se a página vende algo fora da lista; vazio se vale para todos."),
      tipo: z.string().describe(`Exatamente uma destas chaves: ${Object.keys(TIPOS_ITEM).join(", ")}.`),
      texto: z.string().describe("O fato, curto, como pode ser dito num anúncio, só com o que a página diz."),
      trecho: z.string().describe("Trecho copiado literalmente da página, sem mudar nenhuma palavra, que sustenta o fato."),
      pagina: z.string().describe("Código da página de onde veio o trecho (ex.: P2)."),
      validoAte: z.string().describe("Só em oferta: a data em que acaba (AAAA-MM-DD) se a página disser; senão vazio."),
      pergunta: z.string().describe("O que perguntar ao cliente para confirmar, quando a página deixa dúvida; senão vazio."),
    }),
  ),
  contradicoes: z
    .array(
      z.object({
        item: z.string().describe("Código do item confirmado ou nao_prometer que a página contradiz (ex.: I4)."),
        trecho: z.string().describe("Trecho copiado literalmente da página que contradiz o item."),
        pagina: z.string().describe("Código da página (ex.: P3)."),
        condicao: z.string().describe("A condição que a página dá para o que diz (o que vale, por quanto tempo, o que exige), só com o que a página diz; vazio se não der nenhuma."),
      }),
    )
    .describe("Cada ponto em que uma página contradiz um item confirmado ou um item nao_prometer."),
  lacunas: z.array(z.string()).describe("O que a ficha precisa e as páginas não dizem (ex.: preço de renovação, período mínimo)."),
});

const SISTEMA = `Você monta o rascunho da ficha do produto de um cliente, para uma agência de criativos de anúncio no Brasil. A ficha é o que os anúncios podem afirmar sobre o produto: só fatos que as páginas do site dizem.

Você recebe os produtos da ficha, os itens que já existem (códigos I1, I2...; muitos são perguntas ainda sem resposta) e o texto das páginas lidas (códigos P1, P2...).

Regras:
- Use só o que as páginas dizem. Não traga conhecimento de fora, não compare com concorrente, não complete com o que é comum no mercado.
- Cada item é um fato só, curto, escrito como pode ser dito num anúncio, com um trecho copiado literalmente da página (o código confere o trecho no texto; trecho que não está na página é descartado) e o código da página.
- Item que já existe: se uma página responde um item da lista com um fato, devolva o fato com item = código dele. Não crie item novo para o que já está na lista. Se a página não responde o item, não o devolva: diga em lacunas o que faltou. Nunca escreva no texto de um item que a página não diz algo.
- Itens "nao_prometer" da lista nunca são preenchidos: se a página trata do assunto, ponha em contradicoes.
- Item confirmado e item "nao_prometer" valem mais que a página: não crie item que os contradiga. Se a página contradiz um deles, ponha em contradicoes: o código do item, o trecho literal, a página e a condição que a página dá para o que diz (o que vale exatamente, por quanto tempo, o que exige; por exemplo, quais opções, qual prazo, se exige um plano ou período), tudo só com o que a página diz.
- Leia as condições: asterisco, notas de rodapé, letras miúdas, "total de", "no plano anual", "no primeiro ano", "a partir de", perguntas frequentes. Para cada preço promocional, diga o que ele exige (pagamento anual, período mínimo, só no primeiro período, só para cliente novo) e o preço de renovação, quando a página disser. Se a página não disser o preço de renovação ou o período mínimo, não invente: ponha em lacunas.
- Preço ou oferta: preço que aparece junto de nome de campanha, data, "de/por", contagem regressiva ou selo de desconto é "oferta" (com validoAte se a página disser a data), nunca "preco". Preço com condição fixa ("no plano anual", "total de R$ X por ano") é "preco", com a condição no texto.
- Preço: diga o valor, o período e como é cobrado, se a página disser (por exemplo, valor por mês no plano anual e o total cobrado no ano). Um item por plano.
- Oferta (promoção, cupom, campanha): tipo "oferta"; validoAte só se a página disser a data.
- Se o pedido trouxer uma observação do Breno, siga-a (por exemplo, o que deixar de fora da ficha).
- Produto: use o nome exato da lista. Planos diferentes do mesmo produto vão no produto da lista que mais se aproxima, com o nome do plano no texto. Produto novo só se a página vende algo que não está na lista e que pode virar anúncio. Vazio se o fato vale para todos os produtos.
- "nao_prometer": só quando a página diz uma restrição que o anúncio não pode contrariar.
- Tipos: ${Object.entries(TIPOS_ITEM)
  .map(([k, v]) => `${k} (${v.nome}: ${v.dica})`)
  .join("; ")}.`;

// Texto que só diz que a página não responde ("A página não diz...", "Não há na página..."): não é fato da ficha.
const SEM_RESPOSTA = /^(a p[aá]gina n[aã]o|n[aã]o h[aá] na p[aá]gina|a p[aá]gina s[oó] |n[aã]o consta|nenhuma p[aá]gina)/i;

const PALAVRAS_DE_PRECO = /(preco|precos|plano|planos|oferta|promo|black|cupom|desconto|assinatura|\/lp\/)/;
const FORA = /(\/blog|login|\/conta|checkout|carrinho|cadastro|\/ajuda|politica|privacidade|termos|trabalhe|imprensa)/;
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Escolhe as páginas do próprio site pelos links da home: primeiro as que citam um produto da ficha ou o que o cliente
// vende (cadastro), depois preço e oferta, depois as de primeiro nível. Sem blog, login, checkout e institucionais.
const palavrasDe = (textos: string[]) => [
  ...new Set(textos.flatMap((n) => semAcento(n).split(/[^a-z0-9]+/).filter((p) => p.length >= 4 && !["plano", "sites", "para", "com"].includes(p)))),
];
export function escolherPaginas(home: string, links: LinkDaPagina[], nomesProdutos: string[], oQueVende = ""): string[] {
  const dominio = new URL(home).hostname.replace(/^www\./, "");
  const palavrasProduto = palavrasDe(nomesProdutos);
  const palavrasVende = palavrasDe([oQueVende.replace(/e-mail/gi, "email")]);
  const pontos = new Map<string, number>();
  for (const l of links) {
    let url: URL;
    try {
      url = new URL(l.url);
    } catch {
      continue;
    }
    if (url.hostname.replace(/^www\./, "") !== dominio) continue;
    url.search = "";
    const chave = url.toString().replace(/\/$/, "");
    if (chave === home.replace(/\/$/, "") || /\.(png|jpe?g|webp|gif|svg|pdf|zip)$/i.test(url.pathname)) continue;
    const alvo = semAcento(`${url.pathname} ${l.texto}`).replace(/e-mail/g, "email");
    if (FORA.test(alvo)) continue;
    let p = 0;
    if (palavrasProduto.some((w) => alvo.includes(w))) p += 3;
    else if (palavrasVende.some((w) => alvo.includes(w))) p += 2;
    if (PALAVRAS_DE_PRECO.test(alvo)) p += 4;
    if (url.pathname.split("/").filter(Boolean).length === 1) p += 1;
    if (p > 0) pontos.set(chave, Math.max(p, pontos.get(chave) ?? 0));
  }
  return [...pontos].sort((a, b) => b[1] - a[1]).slice(0, RASCUNHO_FICHA.maxPaginas).map(([u]) => u);
}

// Preparação, sem custo: lê a home e as páginas escolhidas só pela leitura direta, para mostrar quais são, o tamanho
// e o custo antes de rodar. Página que bloquear a leitura direta será lida pelo navegador na execução, se couber no teto.
export async function prepararRascunho(clienteId: string): Promise<PreviaRascunho> {
  const db = await getDb();
  const [cliente] = await db.select().from(clientes).where(eq(clientes.id, clienteId));
  if (!cliente?.site) throw new Error("Preencha o site do cliente (página do cliente, aba Dados).");
  const nomes = (await db.select({ nome: produtos.nome }).from(produtos).where(eq(produtos.clienteId, clienteId))).map((p) => p.nome);
  const sinal = AbortSignal.timeout(90_000);
  const home = await lerPagina(cliente.site, sinal, { soDireta: true });
  const escolhidas = escolherPaginas(home.url, home.links, nomes, cliente.descricao ?? "");
  const paginas: PaginaPrevista[] = [{ url: home.url, titulo: home.titulo, caracteres: home.texto.length, lida: true }];
  for (const url of escolhidas) {
    try {
      const p = await lerPagina(url, sinal, { soDireta: true });
      paginas.push({ url: p.url, titulo: p.titulo, caracteres: p.texto.length, lida: true });
    } catch (erro) {
      paginas.push({ url, titulo: url, caracteres: 0, lida: false, motivo: mensagemDeErro(erro) });
    }
  }
  // Parte fixa do pedido: o texto de sistema e a ficha atual (cerca de 200 caracteres por item).
  const itens = await db.select({ id: itensFicha.id }).from(itensFicha).where(eq(itensFicha.clienteId, clienteId));
  return {
    paginas,
    fixoCaracteres: SISTEMA.length + 500 + itens.length * 200,
    navegador: { estimado: LEITOR.custoEstimadoNavegadorUsd, teto: LEITOR.tetoNavegadorUsd },
  };
}

// Máximo do rascunho sem ler as páginas (o chat confirma sem reler o site): cada página no corte máximo, mais a
// parte fixa do pedido, nunca acima do teto. Página bloqueada lida pelo navegador também fica dentro do teto.
export async function maximoDoRascunhoSemLer(clienteId: string, paginas: number): Promise<number> {
  const db = await getDb();
  const itens = await db.select({ id: itensFicha.id }).from(itensFicha).where(eq(itensFicha.clienteId, clienteId));
  const caracteres = SISTEMA.length + 500 + itens.length * 200 + paginas * RASCUNHO_FICHA.caracteresPorPagina;
  return Math.min(RASCUNHO_FICHA.tetoUsd, custoMaximoClaude(caracteres));
}

export async function executarRascunhoFicha(execucaoId: string): Promise<void> {
  const db = await getDb();
  const [execucao] = await db.select().from(execucoes).where(eq(execucoes.id, execucaoId));
  if (!execucao) return;
  const clienteId = execucao.clienteId;
  const { urls, tetoUsd, observacao } = execucao.parametros as { urls: string[]; tetoUsd: number; observacao?: string };
  const controle = registrarExecucao(execucaoId);
  const { registrar, aguardar } = criarRegistro(db, execucaoId);
  const consumo: Consumo = { entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0, buscas: 0 };
  let gastoLeituras = 0;
  const gasto = () => custoUsd(RASCUNHO_FICHA.modelo, consumo) + gastoLeituras;
  let streamAtual: ReturnType<Anthropic["messages"]["stream"]> | null = null;
  const salvarConsumo = async (extra: Partial<typeof execucoes.$inferInsert> = {}) => {
    await db
      .update(execucoes)
      .set({
        custoUsd: gasto(),
        tokensEntrada: consumo.entrada,
        tokensSaida: consumo.saida,
        tokensCacheEscrita: consumo.cacheEscrita,
        tokensCacheLeitura: consumo.cacheLeitura,
        ...extra,
      })
      .where(eq(execucoes.id, execucaoId));
  };
  const somarUso = (u: Anthropic.Usage) => {
    consumo.entrada += u.input_tokens;
    consumo.saida += u.output_tokens;
    consumo.cacheEscrita += u.cache_creation_input_tokens ?? 0;
    consumo.cacheLeitura += u.cache_read_input_tokens ?? 0;
  };

  try {
    const [cliente] = await db.select().from(clientes).where(eq(clientes.id, clienteId));
    if (!cliente) throw new Error("Cliente não encontrado.");
    registrar("inicio", `Lendo ${urls.length} páginas do site de ${cliente.nome} para o rascunho da ficha do produto.`);

    // 1. Leitura das páginas. O navegador pago só entra se, no pior caso, ainda couber no teto com o Claude.
    const reservaClaude = custoMaximoClaude(SISTEMA.length + urls.length * RASCUNHO_FICHA.caracteresPorPagina);
    const lidas: { codigo: string; url: string; titulo: string; texto: string }[] = [];
    for (const url of urls) {
      if (controle.signal.aborted) throw new Error("parada");
      const podeNavegador = gastoLeituras + LEITOR.tetoNavegadorUsd + reservaClaude <= tetoUsd;
      try {
        const p = await lerPagina(url, controle.signal, { soDireta: !podeNavegador });
        gastoLeituras += p.custoUsd;
        const codigo = `P${lidas.length + 1}`;
        lidas.push({ codigo, url: p.url, titulo: p.titulo, texto: p.texto.slice(0, RASCUNHO_FICHA.caracteresPorPagina) });
        registrar(
          "pagina",
          p.via === "direta"
            ? `Página lida: ${p.titulo} (${Math.round(p.texto.length / 100) / 10} mil caracteres)`
            : `Página lida pelo navegador: ${p.titulo} (a leitura direta falhou: ${p.motivoNavegador}; custo ${usd(p.custoUsd)})`,
          p.url,
        );
      } catch (erro) {
        if (controle.signal.aborted) throw erro;
        gastoLeituras += (erro as { custoUsd?: number }).custoUsd ?? 0;
        registrar("aviso", `${mensagemDeErro(erro)}${podeNavegador ? "" : " O navegador pago não foi usado: passaria do teto."}`, url);
      }
    }
    await salvarConsumo();
    if (lidas.length === 0) throw new Error("Nenhuma página do site pôde ser lida. Nada foi gravado.");

    // 2. A ficha atual, com códigos para o Claude apontar o item que a página responde.
    const listaProdutos = await db.select().from(produtos).where(eq(produtos.clienteId, clienteId));
    const atuais = await db.select().from(itensFicha).where(eq(itensFicha.clienteId, clienteId));
    const porCodigo = new Map(atuais.map((i, n) => [`I${n + 1}`, i]));
    const nomeProduto = (id: string | null) => listaProdutos.find((p) => p.id === id)?.nome ?? "todos";
    const linhas = [
      `Cliente: ${cliente.nome}`,
      cliente.descricao ? `O que vende: ${cliente.descricao}` : "",
      "",
      "# PRODUTOS DA FICHA",
      ...listaProdutos.map((p) => `- ${p.nome}${p.descricao ? `: ${p.descricao}` : ""}`),
      "",
      "# ITENS QUE JÁ EXISTEM",
      ...[...porCodigo].map(
        ([c, i]) => `[${c}] ${nomeProduto(i.produtoId)} | ${i.tipo} | ${i.situacao} | ${i.texto}${i.pergunta ? ` | pergunta: ${i.pergunta}` : ""}`,
      ),
      "",
      "# PÁGINAS LIDAS",
      ...lidas.flatMap((p) => ["", `[${p.codigo}] ${p.titulo} | ${p.url}`, p.texto]),
      ...(observacao ? ["", "# OBSERVAÇÃO DO BRENO", observacao] : []),
    ];
    const pedido = linhas.filter((l, n) => l !== "" || linhas[n - 1] !== "").join("\n");

    registrar("nota", `O Claude está montando o rascunho com ${lidas.length} páginas e ${atuais.length} itens que já existem. Leva cerca de 1 minuto.`);
    const anthropic = new Anthropic();
    const stream = anthropic.messages.stream(
      {
        model: RASCUNHO_FICHA.modelo,
        max_tokens: RASCUNHO_FICHA.maxTokensSaida,
        system: SISTEMA,
        output_config: { effort: RASCUNHO_FICHA.esforco, format: zodOutputFormat(SaidaRascunho) },
        messages: [{ role: "user", content: pedido }],
      },
      { signal: controle.signal },
    );
    streamAtual = stream;
    const resposta = await stream.finalMessage();
    streamAtual = null;
    somarUso(resposta.usage);
    await salvarConsumo();
    if (resposta.stop_reason === "max_tokens") throw new Error("A resposta passou do limite de saída e veio cortada. Nada foi gravado.");
    const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
    const lida = SaidaRascunho.safeParse(JSON.parse(texto));
    if (!lida.success) throw new Error("O rascunho veio num formato inesperado. Nada foi gravado.");

    // 3. Grava: preenche item existente (só os ainda a confirmar), cria os novos sem repetir, confere cada trecho.
    const hoje = hojeLocal();
    const agora = new Date();
    const paginaDe = new Map(lidas.map((p) => [p.codigo, p]));
    const produtoPorNome = new Map(listaProdutos.map((p) => [normalizar(p.nome), p.id]));
    const [ultimo] = await db.select({ ordem: max(itensFicha.ordem) }).from(itensFicha).where(eq(itensFicha.clienteId, clienteId));
    let ordem = (ultimo?.ordem ?? -1) + 1;
    const conta = { preenchidos: 0, novos: 0, conferidos: 0, semConferir: 0, repetidos: 0, invalidos: 0, jaConfirmados: 0, semResposta: 0 };
    const produtosNovos: string[] = [];
    const preenchidos = new Set<string>();
    const vistos = new Set(atuais.map((i) => `${i.produtoId ?? ""}|${i.tipo}|${normalizar(i.texto)}`));
    const trechosVistos = new Set(atuais.filter((i) => i.trecho).map((i) => `${i.produtoId ?? ""}|${normalizar(i.trecho!)}`));

    for (const it of lida.data.itens) {
      const pagina = paginaDe.get(it.pagina.trim().toUpperCase());
      const tipo = it.tipo.trim();
      const fato = it.texto.trim();
      const trecho = it.trecho.trim();
      if (!pagina || !tipoItemValido(tipo) || !fato || !trecho) {
        conta.invalidos++;
        continue;
      }
      const verificado = trecho.length >= 8 && normalizar(pagina.texto).includes(normalizar(trecho));
      const validoAte = /^\d{4}-\d{2}-\d{2}$/.test(it.validoAte.trim()) ? it.validoAte.trim() : null;
      const daPagina = {
        texto: fato,
        trecho,
        url: pagina.url,
        verificado,
        lidoEm: agora,
        origem: "pagina",
        atualizadoEm: agora,
        ...(validoAte ? { validoAte } : {}),
        ...(it.pergunta.trim() ? { pergunta: it.pergunta.trim() } : {}),
      };
      const existente = porCodigo.get(it.item.trim().toUpperCase());
      // Item novo ou preenchido que só diz que a página não responde não é fato: vira lacuna, nada é gravado.
      if (SEM_RESPOSTA.test(fato)) {
        registrar("nota", `Lacuna: ${fato}`);
        conta.semResposta++;
        continue;
      }
      if (existente) {
        // "Não prometer" é regra do Breno ou do cliente: o rascunho nunca escreve por cima (2026-11-30).
        if (existente.tipo === "nao_prometer") {
          conta.jaConfirmados++;
          continue;
        }
        if (existente.situacao === "confirmado") {
          conta.jaConfirmados++;
          continue;
        }
        if (preenchidos.has(existente.id)) {
          conta.repetidos++;
          continue;
        }
        preenchidos.add(existente.id);
        await db
          .update(itensFicha)
          .set({ ...daPagina, ...(tipo === "oferta" ? { vistoEm: hoje } : {}) })
          .where(eq(itensFicha.id, existente.id));
        conta.preenchidos++;
        conta[verificado ? "conferidos" : "semConferir"]++;
        continue;
      }
      // Produto: o da lista pelo nome; novo, se a página vende algo fora da lista; vazio = todos.
      const nome = it.produto.trim();
      let produtoId: string | null = null;
      if (nome) {
        produtoId = produtoPorNome.get(normalizar(nome)) ?? null;
        if (!produtoId) {
          const [novo] = await db
            .insert(produtos)
            .values({ clienteId, nome, ordem: listaProdutos.length + produtosNovos.length })
            .returning({ id: produtos.id });
          produtoId = novo.id;
          produtoPorNome.set(normalizar(nome), novo.id);
          produtosNovos.push(nome);
        }
      }
      const chave = `${produtoId ?? ""}|${tipo}|${normalizar(fato)}`;
      const chaveTrecho = `${produtoId ?? ""}|${normalizar(trecho)}`;
      if (vistos.has(chave) || trechosVistos.has(chaveTrecho)) {
        conta.repetidos++;
        continue;
      }
      vistos.add(chave);
      trechosVistos.add(chaveTrecho);
      await db.insert(itensFicha).values({
        clienteId,
        produtoId,
        tipo,
        ...daPagina,
        situacao: "a_confirmar",
        vistoEm: tipo === "oferta" ? hoje : null,
        validoAte,
        pergunta: it.pergunta.trim() || null,
        ordem: ordem++,
      });
      conta.novos++;
      conta[verificado ? "conferidos" : "semConferir"]++;
    }

    if (produtosNovos.length) registrar("nota", `Produtos novos na ficha: ${produtosNovos.join(", ")}. Dá para excluir ou desativar na aba Produto.`);
    if (conta.semConferir) registrar("aviso", `${conta.semConferir} item(ns) com trecho que o código não achou no texto da página: ficam sem a marca de conferido e fora do confirmar em bloco.`);
    if (conta.invalidos) registrar("aviso", `${conta.invalidos} item(ns) descartados (sem página lida, tipo fora da lista ou sem trecho).`);
    if (conta.repetidos) registrar("nota", `${conta.repetidos} item(ns) repetidos não foram gravados.`);
    if (conta.jaConfirmados) registrar("nota", `${conta.jaConfirmados} item(ns) confirmados ou de "não prometer" não foram mexidos.`);
    if (conta.semResposta) registrar("nota", `${conta.semResposta} resposta(s) só diziam que a página não responde: viraram lacuna, nada foi gravado.`);
    // Contradições com item confirmado ou "não prometer": cada uma com o trecho e o link, para o Breno conferir.
    for (const c of lida.data.contradicoes) {
      const item = porCodigo.get(c.item.trim().toUpperCase());
      const pagina = paginaDe.get(c.pagina.trim().toUpperCase());
      if (!item || !pagina || !c.trecho.trim()) continue;
      const conferido = normalizar(pagina.texto).includes(normalizar(c.trecho.trim()));
      registrar(
        "aviso",
        `Contradição com "${item.texto}" (${item.tipo === "nao_prometer" ? "não prometer" : "confirmado"}): a página diz "${c.trecho.trim()}"${conferido ? "" : " (trecho não achado no texto da página)"}.${c.condicao.trim() ? ` Condição na página: ${c.condicao.trim()}` : ""}`,
        pagina.url,
      );
    }
    for (const l of lida.data.lacunas) registrar("nota", `Lacuna: ${l}`);

    const resumo = `${conta.preenchidos} itens preenchidos e ${conta.novos} novos, todos a confirmar; ${conta.conferidos} com o trecho conferido na página. ${lidas.length} páginas lidas.`;
    registrar("fim", `${resumo} Custo ${usd(gasto())}.`);
    await aguardar();
    await salvarConsumo({ status: "concluida", concluidoEm: new Date(), resumo });
  } catch (erro) {
    const parcial = streamAtual?.currentMessage;
    if (parcial?.usage) somarUso(parcial.usage);
    const parada = controle.signal.aborted;
    // O SDK tenta ler o JSON antes de devolver a resposta: cortada no limite de saída, o erro vem dele, em inglês.
    const cortada = parcial?.stop_reason === "max_tokens";
    const mensagem = parada
      ? "Parada por você. Nada foi gravado."
      : cortada
        ? "A resposta passou do limite de saída e veio cortada. Nada foi gravado."
        : mensagemDeErro(erro);
    registrar(parada ? "aviso" : "erro", mensagem);
    await aguardar();
    await salvarConsumo(parada ? { status: "interrompida", concluidoEm: new Date(), resumo: mensagem } : { status: "erro", concluidoEm: new Date(), erro: mensagem });
  } finally {
    liberarExecucao(execucaoId);
  }
}

// Carga do módulo (D72, D74): o aviso "servidor com código velho" das execuções pagas confere este arquivo.
registrarCarga("src/lib/rascunho-ficha.ts");
