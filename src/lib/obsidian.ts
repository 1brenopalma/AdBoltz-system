import "server-only";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { formatosAnuncio, referencias, type FormatoAnuncio } from "@/db/schema";
import { listarFormatosAnuncio } from "@/lib/formato-anuncio";
import { formatoDeImagem, type MidiaDoFormato } from "@/lib/formatos-iniciais";
import { ESQUELETO_PADRAO } from "@/lib/esqueletos-iniciais";
import { baseDoTexto, CHAVES_DO_SISTEMA, validarReferencia } from "@/lib/referencia";

// Base de roteiros no Obsidian (D34). Um cofre do Obsidian é só uma pasta com notas .md: o Breno escreve e
// organiza os roteiros lá, e o sistema LÊ a pasta e atualiza as referências (tabela `referencias`, origem
// "obsidian"). O sistema nunca apaga uma nota de roteiro e só escreve nela uma linha: o id da referência
// (propriedade `adboltz_id`, D76), com cópia da nota antes; é por ele que a nota é reconhecida, e mover ou renomear
// a nota não cria outra referência. Além disso escreve os arquivos de apoio que começam com "_" (modelo, instruções
// e a lista de formatos), que a leitura ignora. Tudo local e sem custo.
// Estrutura (D76): Vídeo/<formato>/, Estático/Único/<formato>/, Estático/Carrossel/<formato>/ e Gerais/. Vídeo,
// Estático, Único e Carrossel são só agrupadores: dizem a mídia; o formato é a pasta mais próxima da nota.

const ARQUIVO_CONFIG = path.join(process.cwd(), "data", "configuracao.json");
export const PASTA_SUGERIDA = path.join(process.cwd(), "..", "Roteiros");
const PASTA_GERAIS = "Gerais";
// Propriedade com o id da referência gravada na nota (D76).
export const PROP_ID = "adboltz_id";
// Pastas que só agrupam (a chave já sem acento): a mídia de quem está dentro. "Estaticos" é o nome antigo de "Único".
const AGRUPADORES: Record<string, MidiaDoFormato> = {
  video: "video",
  videos: "video",
  estatico: "estatico",
  estaticos: "estatico",
  unico: "estatico",
  carrossel: "carrossel",
};
const NOME_MIDIA: Record<string, string> = { video: "vídeo", estatico: "estático", carrossel: "carrossel", ambos: "vídeo e estático" };
// Nota com a ficha de padrões de um formato, dentro da pasta dele (D37). Começa com "_": não é lida como roteiro.
export const NOTA_FICHA = "_Ficha do formato.md";
// Seção com o roteiro já com as partes marcadas (escrita pela curadoria ou pelo Breno). Quando existe, é ela que vale.
export const SECAO_ANOTADO = "Roteiro anotado";

export type ResultadoSincronia = {
  em: string;
  notas: number;
  criadas: number;
  atualizadas: number;
  removidas: number;
  avisos: string[];
};
type Configuracao = { pastaRoteiros?: string; ultimaSincronia?: ResultadoSincronia };

export async function lerConfiguracao(): Promise<Configuracao> {
  try {
    return JSON.parse(await readFile(ARQUIVO_CONFIG, "utf-8")) as Configuracao;
  } catch {
    return {};
  }
}

async function gravarConfiguracao(c: Configuracao) {
  await mkdir(path.dirname(ARQUIVO_CONFIG), { recursive: true });
  await writeFile(ARQUIVO_CONFIG, JSON.stringify(c, null, 2), "utf-8");
}

// Comparação de nomes sem diferença de maiúsculas, acentos e espaços sobrando.
export const chaveDeNome = (t: string) => chave(t);
const chave = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

// O banco devolve as chaves do JSON em outra ordem: compara com as chaves ordenadas.
const emOrdem = (o: unknown) => JSON.stringify(Object.entries((o ?? {}) as Record<string, string>).sort(([a], [b]) => a.localeCompare(b)));

// Nomes que as notas usam para formatos que, no sistema, têm outro nome (já sem acento e em minúsculas).
// Os formatos do sistema seguem os nomes das pastas do Breno (D36); aqui fica só o que ainda difere.
// Um prefixo "Estáticos / " é ignorado antes da busca.
const OUTROS_NOMES: Record<string, string> = {
  tweet: "tweet na tela",
};

// Seções da nota que são o roteiro em si, da que mais vale para a que menos vale. Havendo uma delas, só ela é
// guardada (o resto, como os segmentos com tempo, repete o mesmo texto). Sem nenhuma, vale a nota inteira.
const SECOES_DO_ROTEIRO = ["roteiro anotado", "roteiro", "transcricao", "texto do criativo"];

function secaoDoRoteiro(corpo: string): string {
  const linhas = corpo.split("\n");
  const titulos = linhas.map((l) => {
    const m = l.match(/^##\s+(.*)$/);
    return m ? chave(m[1]) : null;
  });
  const escolhida = SECOES_DO_ROTEIRO.find((sec) => titulos.includes(sec));
  const inicio = escolhida ? titulos.indexOf(escolhida) : -1;
  if (inicio < 0) return corpo;
  const resto = linhas.slice(inicio + 1);
  const fim = resto.findIndex((l) => /^#{1,2}\s+/.test(l));
  return (fim < 0 ? resto : resto.slice(0, fim)).join("\n").trim();
}

const semAspas = (v: string) => v.trim().replace(/^["']|["']$/g, "").trim();

// Lê as propriedades do topo da nota (entre linhas "---") e o corpo. Só "chave: valor" e listas simples.
export function lerNota(conteudo: string): { propriedades: Record<string, string>; corpo: string } {
  const texto = conteudo.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const propriedades: Record<string, string> = {};
  let corpo = texto;
  const m = texto.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (m) {
    corpo = texto.slice(m[0].length);
    let ultima: string | null = null;
    for (const linha of m[1].split("\n")) {
      const item = linha.match(/^\s*-\s+(.*)$/);
      const par = linha.match(/^([^:#\s-][^:]*):\s*(.*)$/);
      if (item && ultima) propriedades[ultima] = [propriedades[ultima], semAspas(item[1])].filter(Boolean).join(", ");
      else if (par) {
        ultima = chave(par[1]);
        propriedades[ultima] = semAspas(par[2]).replace(/^\[(.*)\]$/, "$1");
      }
    }
  }
  // Um título no começo da nota repete o nome do arquivo: não faz parte do roteiro.
  corpo = secaoDoRoteiro(corpo.replace(/^\s*#\s+[^\n]*\n/, "").trim());
  return { propriedades, corpo };
}

export type LocalDoFormato = {
  // Nome do formato pedido (pasta mais próxima ou propriedade "formato"); null = geral.
  nome: string | null;
  // Mídia pelos agrupadores do caminho (ou pelo prefixo da propriedade); null = caminho sem agrupador (estrutura antiga).
  midia: MidiaDoFormato | null;
};

// Onde a nota está (D76): o formato é a pasta mais próxima que não é agrupador; a mídia vem do agrupador. A propriedade
// "formato" vale mais que a pasta, e pode trazer a mídia como prefixo ("Estático / Mito x Verdade").
export function localDaNota(relativo: string, propriedades: Record<string, string>): LocalDoFormato {
  const pastas = relativo.split("/").slice(0, -1);
  let midia: MidiaDoFormato | null = null;
  let pasta: string | null = null;
  for (const p of pastas) {
    const agrupa = AGRUPADORES[chave(p)];
    if (agrupa) midia = agrupa;
    else pasta = p;
  }
  const pedido = (propriedades.formato ?? "").trim();
  let nome = pedido || pasta;
  if (pedido) {
    const partes = pedido.split("/").map((x) => x.trim()).filter(Boolean);
    for (const x of partes.slice(0, -1)) if (AGRUPADORES[chave(x)]) midia = AGRUPADORES[chave(x)];
    nome = partes[partes.length - 1] ?? "";
  }
  if (!nome || ["geral", "gerais"].includes(chave(nome))) return { nome: null, midia };
  return { nome, midia };
}

// O formato que atende o local: mesmo nome (ou o outro nome conhecido) e que serve à mídia do agrupador. Nome igual em
// mídias diferentes são formatos diferentes (D76). Sem agrupador (estrutura antiga): o único com o nome, ou o de vídeo.
export function formatoDoLocal(local: LocalDoFormato, formatos: FormatoAnuncio[]): FormatoAnuncio | null | undefined {
  if (!local.nome) return null;
  const nome = chave(local.nome);
  const alvos = [nome, OUTROS_NOMES[nome]].filter(Boolean);
  const comNome = formatos.filter((f) => alvos.includes(chave(f.nome)));
  const doNome = (lista: FormatoAnuncio[]) => lista.find((f) => chave(f.nome) === nome) ?? lista[0];
  if (local.midia) {
    const certos = comNome.filter((f) => f.midia === local.midia);
    if (certos.length) return doNome(certos);
    const ambos = comNome.filter((f) => f.midia === "ambos");
    return ambos.length ? doNome(ambos) : undefined;
  }
  if (comNome.length <= 1) return comNome[0];
  return doNome(comNome.filter((f) => f.midia === "video")) ?? doNome(comNome);
}

// O formato de uma nota: devolve o id, null para "geral" e undefined quando não há formato com esse nome e mídia.
export function formatoDaNota(relativo: string, propriedades: Record<string, string>, formatos: FormatoAnuncio[]): string | null | undefined {
  const f = formatoDoLocal(localDaNota(relativo, propriedades), formatos);
  return f === null ? null : f?.id;
}

// Grava o id na nota, como primeira propriedade (cria o topo se não houver), com cópia da nota antes.
async function gravarIdNaNota(inteiro: string, bruto: string, id: string, pastaCopia: string | null) {
  if (pastaCopia) {
    await mkdir(pastaCopia, { recursive: true });
    await copyFile(inteiro, path.join(pastaCopia, `${randomUUID().slice(0, 8)}-${path.basename(inteiro)}`));
  }
  const quebra = bruto.includes("\r\n") ? "\r\n" : "\n";
  const linha = `${PROP_ID}: "${id}"`;
  const semBom = bruto.replace(/^\uFEFF/, "");
  const bom = bruto.length !== semBom.length ? "\uFEFF" : "";
  const comId = /^---\r?\n/.test(semBom)
    ? semBom.replace(/^---\r?\n/, `---${quebra}${linha}${quebra}`)
    : `---${quebra}${linha}${quebra}---${quebra}${quebra}${semBom}`;
  await writeFile(inteiro, bom + comId, "utf-8");
}

// Acha as notas "_Ficha do formato" da pasta, com o formato de cada uma.
async function fichasDaPasta(raiz: string, formatos: FormatoAnuncio[]): Promise<Map<string, string>> {
  const fichas = new Map<string, string>();
  const andar = async (pasta: string) => {
    for (const e of await readdir(pasta, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const inteiro = path.join(pasta, e.name);
      if (e.isDirectory()) await andar(inteiro);
      else if (e.name === NOTA_FICHA) {
        const relativo = path.relative(raiz, inteiro).split(path.sep).join("/");
        const { propriedades, corpo } = lerNota(await readFile(inteiro, "utf-8"));
        const id = formatoDaNota(relativo, propriedades, formatos);
        if (id && corpo.trim()) fichas.set(id, corpo.trim().slice(0, 6000));
        else if (id === undefined && corpo.trim()) fichas.set(`?${relativo}`, "");
      }
    }
  };
  await andar(raiz);
  return fichas;
}

export async function notasDaPasta(raiz: string): Promise<string[]> {
  const achadas: string[] = [];
  const andar = async (pasta: string) => {
    for (const e of await readdir(pasta, { withFileTypes: true })) {
      // ".obsidian", ".trash" e os arquivos de apoio ("_...") ficam de fora.
      if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
      const inteiro = path.join(pasta, e.name);
      if (e.isDirectory()) await andar(inteiro);
      else if (e.name.toLowerCase().endsWith(".md")) achadas.push(inteiro);
    }
  };
  await andar(raiz);
  return achadas.sort();
}

const MODELO = `---
formato:
porque:
nicho:
cliente:
gasto:
ctr:
fonte:
usar: sim
---
Cole aqui o roteiro, como foi ao ar.
`;

const COMO_USAR = `# Como usar esta base de roteiros

Cada nota desta pasta é um roteiro de referência. O sistema da AdBoltz lê a pasta quando você clica em "Sincronizar" na tela Formatos e usa os roteiros como exemplo de ritmo e jeito de falar na escrita.

## Como criar um roteiro

1. Crie uma nota. O nome do roteiro no sistema é a propriedade "titulo"; sem ela, anunciante e tema; sem eles, o nome da nota.
2. Copie o topo da nota "_Modelo de roteiro" (o trecho entre as linhas ---) e preencha.
3. Cole o roteiro embaixo. Se a nota tiver uma seção "## Transcrição", "## Texto do criativo" ou "## Roteiro", o sistema guarda só essa seção.
4. No sistema, tela Formatos, clique em "Sincronizar".

## As propriedades do topo

- formato: o nome do formato de anúncio, igual ao da nota "_Formatos" (maiúsculas e acentos não importam). Vazio ou "geral" = serve a qualquer formato. Se você não preencher, vale a pasta mais próxima da nota (uma nota em "Vídeo/Depoimento/" é do formato Depoimento; em "Gerais/", é geral).

## Pastas

- Vídeo/<formato>/, Estático/Único/<formato>/ e Estático/Carrossel/<formato>/: as pastas Vídeo, Estático, Único e Carrossel só agrupam e dizem a mídia (vídeo, estático, carrossel). Nunca são formato.
- O mesmo nome em mídias diferentes são formatos diferentes ("Mito x Verdade" de vídeo e de estático não se misturam).
- Pasta de formato que o sistema ainda não tem vira um formato novo na sincronização, já com a mídia do agrupador; a descrição dele você completa na tela Formatos.
- adboltz_id: o sistema grava o id de cada roteiro na nota. É por ele que a nota é reconhecida: mover ou renomear não cria outro roteiro. Não apague nem copie essa linha para outra nota.
- porque: o que este roteiro tem de bom. É o que o Claude tenta imitar. Uma frase já ajuda muito.
- evitar: o que neste roteiro NÃO deve ser imitado.
- usar: "não" tira o roteiro da escrita sem apagar a nota.
- exemplar: "true" marca o roteiro como modelo. Só os exemplares entram no pedido "corrido" do redator (até 4 do mesmo formato).
- nicho, cliente, gasto, ctr, fonte e qualquer outra propriedade que você criar: ficam guardadas junto do roteiro no sistema.

## Anotações e fichas feitas pelo Claude

- A curadoria (paga, pedida por você) acrescenta em cada nota as propriedades porque, evitar, gancho_tipo, angulo e consciencia, e uma seção "## Roteiro anotado" no fim, com as partes marcadas. É rascunho: corrija à vontade. Quando a seção existe, é ela que o sistema usa como texto do roteiro.
- Em cada pasta de formato com dois roteiros ou mais, a curadoria cria a nota "_Ficha do formato": o que os roteiros daquele formato têm em comum. Ela entra em todo roteiro que o sistema escreve nesse formato. Edite a ficha aqui e sincronize; apagar a nota tira a ficha do sistema.

## Regras

- A sincronização nunca apaga uma nota de roteiro; nela, só grava a linha adboltz_id (com cópia antes). A curadoria acrescenta as anotações (com cópia de segurança antes).
- Apagou a nota aqui e sincronizou: o roteiro sai do sistema.
- Notas e pastas que começam com "_" ou "." são ignoradas. As notas "_Modelo de roteiro", "_Como usar" e "_Formatos" são do sistema; a "_Formatos" é reescrita a cada sincronização.
- Cada roteiro pode ter até 8.000 caracteres e precisa de pelo menos algumas frases.
`;

// Cria a pasta e os arquivos de apoio que faltarem. A lista de formatos e o "Como usar" são reescritos sempre.
async function prepararCofre(raiz: string, formatos: Pick<FormatoAnuncio, "nome" | "midia">[]) {
  await mkdir(path.join(raiz, PASTA_GERAIS), { recursive: true });
  const seFaltar = async (nome: string, conteudo: string) => {
    const alvo = path.join(raiz, nome);
    if (!(await stat(alvo).catch(() => null))) await writeFile(alvo, conteudo, "utf-8");
  };
  await seFaltar("_Modelo de roteiro.md", MODELO);
  await writeFile(path.join(raiz, "_Como usar.md"), COMO_USAR, "utf-8");
  const grupo = (titulo: string, pasta: string, lista: Pick<FormatoAnuncio, "nome" | "midia">[]) =>
    `## ${titulo} (pasta ${pasta})\n\n${lista.length ? lista.map((f) => `- ${f.nome}`).join("\n") : "- (nenhum ainda)"}`;
  await writeFile(
    path.join(raiz, "_Formatos.md"),
    `# Formatos de anúncio da AdBoltz\n\nLista gerada pelo sistema a cada sincronização. Use um destes nomes como pasta, dentro do agrupador da mídia, ou na propriedade "formato". "Vídeo e estático" serve nos dois agrupadores.\n\n${[
      grupo("Vídeo", "Vídeo/", formatos.filter((f) => f.midia === "video" || f.midia === "ambos")),
      grupo("Estático", "Estático/Único/", formatos.filter((f) => f.midia === "estatico" || f.midia === "ambos")),
      grupo("Carrossel", "Estático/Carrossel/", formatos.filter((f) => f.midia === "carrossel")),
    ].join("\n\n")}\n`,
    "utf-8",
  );
}

// O que a sincronização fez (ou faria, simulando) com cada nota: para o teste da reestruturação (D76).
export type PlanoDaNota = { arquivo: string; referenciaId: string | null; reconhecidaPor: "id" | "caminho" | "nova"; formato: string | null; midia: string | null };

// `simular`: não grava nada no banco nem na configuração; só grava o id nas notas da pasta informada (use numa cópia)
// e devolve o plano. Formato novo criado por pasta aparece como "(novo)".
export async function sincronizarObsidian(
  pastaNova?: string,
  opcoes: { simular?: boolean } = {},
): Promise<ResultadoSincronia & { plano?: PlanoDaNota[]; formatosNovos?: string[] }> {
  const simular = Boolean(opcoes.simular);
  const config = await lerConfiguracao();
  const informada = (pastaNova ?? config.pastaRoteiros ?? "").trim() || PASTA_SUGERIDA;
  if (!path.isAbsolute(informada)) throw new Error("Informe o caminho completo da pasta (por exemplo, C:\\Users\\voce\\Documentos\\Roteiros).");
  const raiz = path.resolve(informada);
  let formatos = await listarFormatosAnuncio();

  const db = await getDb();
  const existentes = (await db.select().from(referencias)).filter((r) => r.origem === "obsidian");
  const porId = new Map(existentes.map((r) => [r.id, r]));
  const porArquivo = new Map(existentes.map((r) => [r.arquivo ?? "", r]));
  const r: ResultadoSincronia = { em: new Date().toISOString(), notas: 0, criadas: 0, atualizadas: 0, removidas: 0, avisos: [] };
  const plano: PlanoDaNota[] = [];
  const formatosNovos: string[] = [];
  // Ids de referência vistos nesta leitura (nota presente, mesmo com problema).
  const vistos = new Set<string>();
  const pastaCopia = simular ? null : path.join(process.cwd(), "data", "copias-obsidian", `${new Date().toISOString().replace(/[:.]/g, "-")}-ids`);

  // Formato novo pela pasta (D76): nasce com a mídia do agrupador; a descrição o Breno completa na tela.
  const criarFormato = async (nome: string, midia: MidiaDoFormato): Promise<FormatoAnuncio> => {
    formatosNovos.push(`${nome} (${NOME_MIDIA[midia] ?? midia})`);
    const valores = { nome, midia, comoExecutar: "", partes: formatoDeImagem(midia) ? null : ESQUELETO_PADRAO, ativa: true };
    if (simular) {
      const falso = { ...(formatos[0] as FormatoAnuncio), ...valores, id: `novo:${nome}:${midia}`, ficha: null } as FormatoAnuncio;
      formatos = [...formatos, falso];
      return falso;
    }
    const [novo] = await db.insert(formatosAnuncio).values(valores).returning();
    formatos = [...formatos, novo];
    r.avisos.push(`Formato novo criado pela pasta: ${nome} (${NOME_MIDIA[midia] ?? midia}). Complete "como executar" na tela Formatos.`);
    return novo;
  };

  for (const inteiro of await notasDaPasta(raiz)) {
    const relativo = path.relative(raiz, inteiro).split(path.sep).join("/");
    r.notas++;
    let referenciaId: string | null = null;
    try {
      const bruto = await readFile(inteiro, "utf-8");
      const { propriedades, corpo } = lerNota(bruto);
      // Reconhece a nota pelo id gravado nela; sem id (ou id de outra nota já vista), pelo caminho; senão, é nova.
      const idDaNota = (propriedades[PROP_ID] ?? "").trim();
      const peloId = idDaNota && !vistos.has(idDaNota) ? porId.get(idDaNota) : undefined;
      const peloCaminho = porArquivo.get(relativo);
      const atual = peloId ?? (peloCaminho && !vistos.has(peloCaminho.id) ? peloCaminho : undefined);
      const reconhecidaPor: PlanoDaNota["reconhecidaPor"] = peloId ? "id" : atual ? "caminho" : "nova";
      if (atual) {
        referenciaId = atual.id;
        vistos.add(atual.id);
      }

      const local = localDaNota(relativo, propriedades);
      let formato = formatoDoLocal(local, formatos);
      if (formato === undefined && local.nome && local.midia) formato = await criarFormato(local.nome, local.midia);
      if (formato === undefined) {
        throw new Error(`o formato "${local.nome}"${local.midia ? ` de ${NOME_MIDIA[local.midia]}` : ""} não existe (veja a nota _Formatos)`);
      }
      const formatoAnuncioId = formato?.id ?? null;
      const reservadas = new Set(["formato", "porque", "por que e bom", "motivo", "usar", "titulo", "exemplar", PROP_ID]);
      const semValor = new Set(["null", "nd", "n/d", "-"]);
      const prop = (k: string) => (propriedades[k] && !semValor.has(chave(propriedades[k])) ? propriedades[k] : "");
      // Nome do roteiro: a propriedade "titulo"; sem ela, anunciante e tema; sem eles, o nome do arquivo.
      const titulo =
        prop("titulo") || [prop("anunciante"), prop("tema").replace(/-/g, " ")].filter(Boolean).join(": ") || path.basename(relativo, path.extname(relativo));
      const dados = Object.fromEntries(Object.entries(propriedades).filter(([k, v]) => v && !reservadas.has(k) && !semValor.has(chave(v))));
      const novo = {
        ...validarReferencia({
          titulo,
          formatoAnuncioId: formatoAnuncioId?.startsWith("novo:") ? null : formatoAnuncioId,
          texto: corpo,
          porque: propriedades.porque ?? propriedades["por que e bom"] ?? propriedades.motivo ?? "",
        }),
        ativa: !["nao", "no", "false"].includes(chave(propriedades.usar ?? "sim")),
        // Exemplar (D78): "exemplar: true" (ou sim) na nota; sem a propriedade, não é.
        exemplar: ["true", "sim", "yes", "s"].includes(chave(propriedades.exemplar ?? "")),
        dados,
      };
      // Chaves gravadas pelo sistema (o mecanismo de gancho classificado, D61) não vêm da nota: ficam enquanto o
      // texto for o mesmo que foi classificado; se o texto mudou, saem e a referência volta a ficar sem classificação.
      const doSistema = Object.fromEntries(
        Object.entries((atual?.dados ?? {}) as Record<string, string>).filter(([k]) => (CHAVES_DO_SISTEMA as readonly string[]).includes(k)),
      );
      if (doSistema.mecanismo_sistema_base === baseDoTexto(novo.texto)) Object.assign(novo.dados, doSistema);
      plano.push({ arquivo: relativo, referenciaId, reconhecidaPor, formato: formato ? formato.nome : null, midia: formato ? formato.midia : null });
      if (simular) {
        if (referenciaId && idDaNota !== referenciaId) await gravarIdNaNota(inteiro, bruto, referenciaId, null);
        continue;
      }
      if (!atual) {
        // O id da nota é aproveitado quando é um id válido que ainda não existe (nota copiada de outro cofre, banco novo).
        const idNovo = /^[0-9a-f-]{36}$/i.test(idDaNota) && !porId.has(idDaNota) && !vistos.has(idDaNota) ? idDaNota : randomUUID();
        await db.insert(referencias).values({ ...novo, id: idNovo, origem: "obsidian", arquivo: relativo });
        referenciaId = idNovo;
        vistos.add(idNovo);
        r.criadas++;
      } else if (
        atual.titulo !== novo.titulo ||
        atual.texto !== novo.texto ||
        atual.porque !== novo.porque ||
        atual.formatoAnuncioId !== novo.formatoAnuncioId ||
        atual.ativa !== novo.ativa ||
        atual.exemplar !== novo.exemplar ||
        atual.arquivo !== relativo ||
        emOrdem(atual.dados) !== emOrdem(novo.dados)
      ) {
        await db.update(referencias).set({ ...novo, arquivo: relativo, atualizadoEm: new Date() }).where(eq(referencias.id, atual.id));
        r.atualizadas++;
      }
      if (referenciaId && idDaNota !== referenciaId) await gravarIdNaNota(inteiro, bruto, referenciaId, pastaCopia);
    } catch (erro) {
      // Nota com problema continua contando como presente: um erro de digitação não pode apagar o roteiro do sistema.
      if (referenciaId) vistos.add(referenciaId);
      r.avisos.push(`${relativo}: ${erro instanceof Error ? erro.message : "não foi possível ler"}`);
    }
  }

  // Nota apagada no Obsidian sai do sistema. Pasta sem nenhuma nota não apaga nada: pode ser a pasta errada.
  const sumidas = existentes.filter((e) => !vistos.has(e.id));
  if (simular) {
    r.removidas = sumidas.length;
    return { ...r, plano, formatosNovos };
  }
  if (sumidas.length && r.notas === 0) {
    r.avisos.push(`A pasta não tem nenhuma nota de roteiro, mas o sistema tem ${sumidas.length} vindas do Obsidian. Nada foi removido: confira se a pasta é a certa.`);
  } else {
    for (const e of sumidas) await db.delete(referencias).where(eq(referencias.id, e.id));
    r.removidas = sumidas.length;
  }

  // Fichas de padrões (D37): a nota da pasta do formato é a fonte. Ficha apagada no Obsidian sai do sistema.
  const fichas = await fichasDaPasta(raiz, formatos);
  for (const chaveFicha of fichas.keys()) if (chaveFicha.startsWith("?")) r.avisos.push(`${chaveFicha.slice(1)}: ficha de um formato que não existe.`);
  for (const f of formatos) {
    const nova = fichas.get(f.id) ?? null;
    if ((f.ficha ?? null) !== nova) await db.update(formatosAnuncio).set({ ficha: nova, atualizadoEm: new Date() }).where(eq(formatosAnuncio.id, f.id));
  }

  await prepararCofre(raiz, formatos.filter((f) => f.ativa));
  await gravarConfiguracao({ pastaRoteiros: raiz, ultimaSincronia: r });
  return r;
}
