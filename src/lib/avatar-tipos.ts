// Etiquetas do banco de avatares (D76) e a leitura do perfil da persona por palavras, sem banco e sem custo: vale na
// tela e no servidor. A escolha do avatar (src/lib/avatares.ts) compara as duas coisas.

export const GENEROS = { feminino: "Feminino", masculino: "Masculino" } as const;
export const FAIXAS_IDADE = { jovem: "Jovem (até 29)", adulto: "Adulto (30 a 44)", meia_idade: "Meia-idade (45 a 59)", idoso: "Idoso (60 ou mais)" } as const;
export const ESTILOS = {
  casual: "Casual",
  profissional: "Profissional",
  esportivo: "Esportivo",
  familia: "Família",
  aventura: "Aventura",
  elegante: "Elegante",
} as const;

export type Genero = keyof typeof GENEROS;
export type FaixaIdade = keyof typeof FAIXAS_IDADE;
export type Estilo = keyof typeof ESTILOS;
export type PerfilAvatar = { genero: Genero | null; faixaIdade: FaixaIdade | null; estilo: Estilo | null };

const ORDEM_FAIXAS = Object.keys(FAIXAS_IDADE) as FaixaIdade[];

const limpo = (t: string) =>
  ` ${t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, " ")} `;
const tem = (texto: string, termos: string[]) => termos.filter((t) => texto.includes(` ${t}`)).length;

// Palavras que dizem o gênero de quem é a persona. Masculino genérico ("aposentado", "filhos") não conta: em português
// ele vale para os dois; adjetivo feminino também não ("pessoa aposentada"). Achou dos dois lados ("filho ou
// filha"): sem gênero.
const FEMININO = ["mulher", "mulheres", "mae ", "maes ", "esposa", "filha ", "filhas ", "noiva", "senhora", "gravida", "gestante", "dona de casa", "ela ", "empresaria", "advogada", "medica "];
const MASCULINO = ["homem", "homens", "pai ", "marido", "filho ", "noivo", "senhor ", "rapaz", "ele "];
const IDOSO = ["aposentad", "idoso", "idosa", "terceira idade", "melhor idade", "avo ", "avos ", "60+", "65+", "70 anos"];
const MEIA_IDADE = ["maduro", "madura", "meia idade", "filhos adultos", "filhos crescidos", "bodas", "50 anos", "50+"];
const JOVEM = ["jovem", "jovens", "universitari", "estudante", "recem formad", "primeiro emprego", "adolescente", "20 e poucos", "geracao z", "faculdade"];
const PALAVRAS_ESTILO: Record<Exclude<Estilo, "casual">, string[]> = {
  profissional: ["empres", "executiv", "profissional", "negocio", "gestor", "advogad", "empreendedor", "escritorio", "carreira", "clt ", "freelancer", "loja ", "e commerce", "ecommerce", "dono de", "dona de negocio"],
  esportivo: ["academia", "treino", "atleta", "corrida", "esporte", "fitness", "musculacao", "suplement", "hipertrofia", "maratona", "crossfit"],
  familia: ["familia", "filhos", "filho ", "filha ", "crianca", "casal", "mae ", "pai ", "pais ", "bebe", "marido", "esposa"],
  aventura: ["aventura", "mochil", "trilha", "exotic", "explorar", "radical", "desbravar"],
  elegante: ["luxo", "premium", "sofistic", "resort", "alto padrao", "exclusiv", "requint", "lua de mel"],
};

// O perfil da persona lido das palavras: gênero e idade só do nome e do "quem é" (a motivação fala de outras pessoas,
// como os pais ou os filhos); estilo de tudo. O que o texto não diz fica nulo.
export function perfilDaPersona(p: { nome: string; quem?: string | null; motivacao?: string | null; quer?: string | null }): PerfilAvatar {
  // "os pais idosos" fala dos pais, não da persona.
  const quem = limpo(`${p.nome} ${p.quem ?? ""}`).replace(/ (os |seus |dos |aos )?pais (idosos|idosas|aposentados) /g, " pais ");
  const tudo = `${quem} ${limpo(`${p.motivacao ?? ""} ${p.quer ?? ""}`)}`;
  const f = tem(quem, FEMININO);
  const m = tem(quem, MASCULINO);
  const genero: Genero | null = f && !m ? "feminino" : m && !f ? "masculino" : null;

  let faixaIdade: FaixaIdade | null = null;
  const anos = quem.match(/ (\d{2}) (?:a \d{2} )?anos /);
  if (anos) {
    const n = Number(anos[1]);
    faixaIdade = n < 30 ? "jovem" : n < 45 ? "adulto" : n < 60 ? "meia_idade" : "idoso";
  } else if (tem(quem, IDOSO)) faixaIdade = "idoso";
  else if (tem(quem, MEIA_IDADE)) faixaIdade = "meia_idade";
  else if (tem(quem, JOVEM)) faixaIdade = "jovem";

  let estilo: Estilo | null = null;
  let melhor = 0;
  for (const [e, termos] of Object.entries(PALAVRAS_ESTILO) as [Exclude<Estilo, "casual">, string[]][]) {
    const n = tem(tudo, termos);
    if (n > melhor) {
      melhor = n;
      estilo = e;
    }
  }
  return { genero, faixaIdade, estilo };
}

// Quanto o avatar combina com o perfil. Etiqueta nula, no avatar ou no perfil, não soma nem tira.
// Gênero diferente pesa mais que tudo; idade vizinha ainda soma um pouco; persona sem estilo combina com o casual.
export function pontosDoAvatar(perfil: PerfilAvatar, avatar: { genero: string | null; faixaIdade: string | null; estilo: string | null }): number {
  let pontos = 0;
  if (perfil.genero && avatar.genero) pontos += perfil.genero === avatar.genero ? 4 : -6;
  if (perfil.faixaIdade && avatar.faixaIdade) {
    const d = Math.abs(ORDEM_FAIXAS.indexOf(perfil.faixaIdade) - ORDEM_FAIXAS.indexOf(avatar.faixaIdade as FaixaIdade));
    pontos += d === 0 ? 3 : d === 1 ? 1 : -3;
  }
  if (avatar.estilo) pontos += avatar.estilo === (perfil.estilo ?? "casual") ? 2 : 0;
  return pontos;
}

export function textoDoPerfil(perfil: PerfilAvatar): string {
  const partes = [
    perfil.genero ? GENEROS[perfil.genero] : null,
    perfil.faixaIdade ? FAIXAS_IDADE[perfil.faixaIdade] : null,
    perfil.estilo ? ESTILOS[perfil.estilo] : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ").toLowerCase() : "o texto não diz gênero, idade nem estilo";
}

// Carga do módulo (D72, D74). Este arquivo também vai para o navegador (tela Avatares, gaveta da persona), então não
// importa versao-codigo: no servidor, marca que foi avaliado, como em src/lib/motivos.ts.
if (typeof window === "undefined") ((globalThis as { __adboltzAvaliados?: string[] }).__adboltzAvaliados ??= []).push("src/lib/avatar-tipos.ts");
