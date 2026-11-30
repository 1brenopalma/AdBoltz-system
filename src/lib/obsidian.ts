import "server-only";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { formatosAnuncio, referencias, type FormatoAnuncio } from "@/db/schema";
import { listarFormatosAnuncio } from "@/lib/formato-anuncio";
import { baseDoTexto, CHAVES_DO_SISTEMA, validarReferencia } from "@/lib/referencia";

// Base de roteiros no Obsidian (D34). Um cofre do Obsidian é só uma pasta com notas .md: o Breno escreve e
// organiza os roteiros lá, e o sistema LÊ a pasta e atualiza as referências (tabela `referencias`, origem
// "obsidian"). O sentido é um só: o sistema nunca altera nem apaga uma nota de roteiro. Ele só escreve os
// arquivos de apoio que começam com "_" (modelo, instruções e a lista de formatos), que a leitura ignora.
// Tudo local e sem custo.

const ARQUIVO_CONFIG = path.join(process.cwd(), "data", "configuracao.json");
export const PASTA_SUGERIDA = path.join(process.cwd(), "..", "Roteiros");
const PASTA_GERAIS = "Gerais";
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

// O formato de uma nota: a propriedade "formato" ou, sem ela, a primeira pasta. Devolve o id, null para "geral"
// e undefined quando o nome não corresponde a nenhum formato.
export function formatoDaNota(relativo: string, propriedades: Record<string, string>, formatos: FormatoAnuncio[]): string | null | undefined {
  const pasta = relativo.includes("/") ? relativo.split("/")[0] : "";
  const pedido = (propriedades.formato ?? "").trim() || pasta;
  if (!pedido || ["geral", "gerais"].includes(chave(pedido))) return null;
  const nome = chave(pedido).replace(/^estaticos?\s*\/\s*/, "");
  const alvo = OUTROS_NOMES[nome] ?? nome;
  return formatos.find((f) => chave(f.nome) === nome)?.id ?? formatos.find((f) => chave(f.nome) === alvo)?.id;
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

- formato: o nome do formato de anúncio, igual ao da nota "_Formatos" (maiúsculas e acentos não importam). Vazio ou "geral" = serve a qualquer formato. Se você não preencher, vale o nome da primeira pasta onde a nota está (uma nota em "Depoimento/" é do formato Depoimento; em "Gerais/", é geral).
- porque: o que este roteiro tem de bom. É o que o Claude tenta imitar. Uma frase já ajuda muito.
- evitar: o que neste roteiro NÃO deve ser imitado.
- usar: "não" tira o roteiro da escrita sem apagar a nota.
- nicho, cliente, gasto, ctr, fonte e qualquer outra propriedade que você criar: ficam guardadas junto do roteiro no sistema.

## Anotações e fichas feitas pelo Claude

- A curadoria (paga, pedida por você) acrescenta em cada nota as propriedades porque, evitar, gancho_tipo, angulo e consciencia, e uma seção "## Roteiro anotado" no fim, com as partes marcadas. É rascunho: corrija à vontade. Quando a seção existe, é ela que o sistema usa como texto do roteiro.
- Em cada pasta de formato com dois roteiros ou mais, a curadoria cria a nota "_Ficha do formato": o que os roteiros daquele formato têm em comum. Ela entra em todo roteiro que o sistema escreve nesse formato. Edite a ficha aqui e sincronize; apagar a nota tira a ficha do sistema.

## Regras

- A sincronização só lê: nunca altera nem apaga uma nota de roteiro. Só a curadoria escreve nas notas, e só acrescenta (com cópia de segurança antes).
- Apagou a nota aqui e sincronizou: o roteiro sai do sistema.
- Notas e pastas que começam com "_" ou "." são ignoradas. As notas "_Modelo de roteiro", "_Como usar" e "_Formatos" são do sistema; a "_Formatos" é reescrita a cada sincronização.
- Cada roteiro pode ter até 8.000 caracteres e precisa de pelo menos algumas frases.
`;

// Cria a pasta e os arquivos de apoio que faltarem. A lista de formatos é reescrita sempre.
async function prepararCofre(raiz: string, nomesDosFormatos: string[]) {
  await mkdir(path.join(raiz, PASTA_GERAIS), { recursive: true });
  const seFaltar = async (nome: string, conteudo: string) => {
    const alvo = path.join(raiz, nome);
    if (!(await stat(alvo).catch(() => null))) await writeFile(alvo, conteudo, "utf-8");
  };
  await seFaltar("_Modelo de roteiro.md", MODELO);
  await seFaltar("_Como usar.md", COMO_USAR);
  await writeFile(
    path.join(raiz, "_Formatos.md"),
    `# Formatos de anúncio da AdBoltz\n\nLista gerada pelo sistema a cada sincronização. Use um destes nomes na propriedade "formato" (ou como nome de pasta).\n\n${nomesDosFormatos.map((n) => `- ${n}`).join("\n")}\n`,
    "utf-8",
  );
}

export async function sincronizarObsidian(pastaNova?: string): Promise<ResultadoSincronia> {
  const config = await lerConfiguracao();
  const informada = (pastaNova ?? config.pastaRoteiros ?? "").trim() || PASTA_SUGERIDA;
  if (!path.isAbsolute(informada)) throw new Error("Informe o caminho completo da pasta (por exemplo, C:\\Users\\voce\\Documentos\\Roteiros).");
  const raiz = path.resolve(informada);
  const formatos = await listarFormatosAnuncio();
  await prepararCofre(
    raiz,
    formatos.filter((f) => f.ativa).map((f) => f.nome),
  );

  const db = await getDb();
  const existentes = (await db.select().from(referencias)).filter((r) => r.origem === "obsidian");
  const porArquivo = new Map(existentes.map((r) => [r.arquivo ?? "", r]));
  const r: ResultadoSincronia = { em: new Date().toISOString(), notas: 0, criadas: 0, atualizadas: 0, removidas: 0, avisos: [] };
  const vistos = new Set<string>();

  for (const inteiro of await notasDaPasta(raiz)) {
    const relativo = path.relative(raiz, inteiro).split(path.sep).join("/");
    r.notas++;
    // Nota com problema continua contando como presente: um erro de digitação não pode apagar o roteiro do sistema.
    vistos.add(relativo);
    try {
      const { propriedades, corpo } = lerNota(await readFile(inteiro, "utf-8"));
      const formatoAnuncioId = formatoDaNota(relativo, propriedades, formatos);
      if (formatoAnuncioId === undefined) {
        throw new Error(`o formato "${propriedades.formato || relativo.split("/")[0]}" não existe (veja a nota _Formatos)`);
      }
      const reservadas = new Set(["formato", "porque", "por que e bom", "motivo", "usar", "titulo"]);
      const semValor = new Set(["null", "nd", "n/d", "-"]);
      const prop = (k: string) => (propriedades[k] && !semValor.has(chave(propriedades[k])) ? propriedades[k] : "");
      // Nome do roteiro: a propriedade "titulo"; sem ela, anunciante e tema; sem eles, o nome do arquivo.
      const titulo =
        prop("titulo") || [prop("anunciante"), prop("tema").replace(/-/g, " ")].filter(Boolean).join(": ") || path.basename(relativo, path.extname(relativo));
      const dados = Object.fromEntries(Object.entries(propriedades).filter(([k, v]) => v && !reservadas.has(k) && !semValor.has(chave(v))));
      const novo = {
        ...validarReferencia({
          titulo,
          formatoAnuncioId,
          texto: corpo,
          porque: propriedades.porque ?? propriedades["por que e bom"] ?? propriedades.motivo ?? "",
        }),
        ativa: !["nao", "no", "false"].includes(chave(propriedades.usar ?? "sim")),
        dados,
      };
      const atual = porArquivo.get(relativo);
      // Chaves gravadas pelo sistema (o mecanismo de gancho classificado, D61) não vêm da nota: ficam enquanto o
      // texto for o mesmo que foi classificado; se o texto mudou, saem e a referência volta a ficar sem classificação.
      const doSistema = Object.fromEntries(
        Object.entries((atual?.dados ?? {}) as Record<string, string>).filter(([k]) => (CHAVES_DO_SISTEMA as readonly string[]).includes(k)),
      );
      if (doSistema.mecanismo_sistema_base === baseDoTexto(novo.texto)) Object.assign(novo.dados, doSistema);
      if (!atual) {
        await db.insert(referencias).values({ ...novo, origem: "obsidian", arquivo: relativo });
        r.criadas++;
      } else if (
        atual.titulo !== novo.titulo ||
        atual.texto !== novo.texto ||
        atual.porque !== novo.porque ||
        atual.formatoAnuncioId !== novo.formatoAnuncioId ||
        atual.ativa !== novo.ativa ||
        emOrdem(atual.dados) !== emOrdem(dados)
      ) {
        await db.update(referencias).set({ ...novo, atualizadoEm: new Date() }).where(eq(referencias.id, atual.id));
        r.atualizadas++;
      }
    } catch (erro) {
      r.avisos.push(`${relativo}: ${erro instanceof Error ? erro.message : "não foi possível ler"}`);
    }
  }

  // Nota apagada no Obsidian sai do sistema. Pasta sem nenhuma nota não apaga nada: pode ser a pasta errada.
  const sumidas = existentes.filter((e) => !vistos.has(e.arquivo ?? ""));
  if (sumidas.length && r.notas === 0) {
    r.avisos.push(`A pasta não tem nenhuma nota de roteiro, mas o sistema tem ${sumidas.length} vindas do Obsidian. Nada foi removido: confira se a pasta é a certa.`);
  } else {
    for (const e of sumidas) await db.delete(referencias).where(eq(referencias.id, e.id));
    r.removidas = sumidas.length;
  }

  // Fichas de padrões (D37): a nota da pasta do formato é a fonte. Ficha apagada no Obsidian sai do sistema.
  const fichas = await fichasDaPasta(raiz, formatos);
  for (const f of formatos) {
    const nova = fichas.get(f.id) ?? null;
    if ((f.ficha ?? null) !== nova) await db.update(formatosAnuncio).set({ ficha: nova, atualizadoEm: new Date() }).where(eq(formatosAnuncio.id, f.id));
  }

  await gravarConfiguracao({ pastaRoteiros: raiz, ultimaSincronia: r });
  return r;
}
