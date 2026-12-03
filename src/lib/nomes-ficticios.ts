import type { FaixaIdade, Genero } from "@/lib/avatar-tipos";

// Nome fictício da persona (D76): só para mostrar no cartão, no chat e nas listas. Nomes brasileiros comuns de cada
// geração, por gênero e faixa de idade (pessoa de 65 anos não se chama Enzo). Idoso leva "Seu" ou "Dona", como se fala.
// Sem banco e sem custo.

export const NOMES: Record<FaixaIdade, Record<Genero, string[]>> = {
  jovem: {
    masculino: ["Gabriel", "Lucas", "Matheus", "Guilherme", "Pedro", "Gustavo", "Felipe", "Vinícius", "Kauã", "Davi", "João Pedro", "Leonardo", "Enzo", "Arthur", "Caio"],
    feminino: ["Júlia", "Beatriz", "Larissa", "Gabriela", "Letícia", "Amanda", "Isabela", "Ana Clara", "Bianca", "Yasmin", "Giovanna", "Vitória", "Laura", "Manuela", "Lívia"],
  },
  adulto: {
    masculino: ["Rodrigo", "Thiago", "Diego", "Leandro", "Fábio", "Marcelo", "André", "Daniel", "Fernando", "Ricardo", "Alexandre", "Renato", "Eduardo", "Rafael", "Bruno"],
    feminino: ["Juliana", "Fernanda", "Patrícia", "Aline", "Priscila", "Vanessa", "Tatiane", "Daniela", "Carolina", "Renata", "Luciana", "Camila", "Michele", "Natália", "Mariana"],
  },
  meia_idade: {
    masculino: ["Carlos", "Paulo", "Marcos", "Sérgio", "Luiz", "Roberto", "Márcio", "Cláudio", "Jorge", "Wagner", "Edson", "Luciano", "Mauro", "Reinaldo", "Gilberto"],
    feminino: ["Cláudia", "Márcia", "Sandra", "Adriana", "Silvana", "Rosângela", "Eliane", "Vera", "Regina", "Ângela", "Cristina", "Sônia", "Denise", "Kátia", "Mônica"],
  },
  idoso: {
    masculino: ["Seu Antônio", "Seu José", "Seu João", "Seu Francisco", "Seu Sebastião", "Seu Manoel", "Seu Geraldo", "Seu Raimundo", "Seu Benedito", "Seu Osvaldo", "Seu Joaquim", "Seu Valdir", "Seu Armando", "Seu Nelson", "Seu Alcides"],
    feminino: ["Dona Maria", "Dona Aparecida", "Dona Terezinha", "Dona Lourdes", "Dona Neusa", "Dona Conceição", "Dona Iracema", "Dona Zilda", "Dona Irene", "Dona Marlene", "Dona Dalva", "Dona Cleusa", "Dona Lúcia", "Dona Helena", "Dona Odete"],
  },
};

function numeroDe(texto: string): number {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

const chave = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/^(seu|dona) /, "").trim();

// Escolhe um nome que ainda não está no cliente (`usados`, comparado sem "Seu"/"Dona" e sem acento), pelo gênero e
// pela faixa (os do avatar; sem eles, os lidos do texto; sem gênero, sorteia o gênero pelo id; sem faixa, adulto).
// Começa num ponto fixo pelo id, para a mesma persona tender ao mesmo nome. Acabando a lista, tenta as faixas vizinhas.
export function escolherNome(personaId: string, genero: Genero | null, faixa: FaixaIdade | null, usados: Set<string>): string {
  const n = numeroDe(personaId);
  const g: Genero = genero ?? (n % 2 === 0 ? "feminino" : "masculino");
  const ordem: FaixaIdade[] = ["jovem", "adulto", "meia_idade", "idoso"];
  const i = ordem.indexOf(faixa ?? "adulto");
  const tentativas = [ordem[i], ordem[i + 1], ordem[i - 1], ordem[i + 2], ordem[i - 2], ordem[i + 3], ordem[i - 3]].filter((f): f is FaixaIdade => Boolean(f));
  for (const f of tentativas) {
    const lista = NOMES[f][g];
    for (let k = 0; k < lista.length; k++) {
      const nome = lista[(n + k) % lista.length];
      if (!usados.has(chave(nome))) return nome;
    }
  }
  // Mais de 60 personas do mesmo gênero no cliente: repete com um número.
  return `${NOMES[ordem[i]][g][n % 15]} ${usados.size + 1}`;
}

export const chaveDoNome = chave;

// Gênero e faixa de um nome da lista (para saber se trocar o avatar pede outro nome). Nulo se o nome não é da lista.
export function perfilDoNome(nome: string): { genero: Genero; faixa: FaixaIdade } | null {
  const k = chave(nome.replace(/ \d+$/, ""));
  for (const [faixa, porGenero] of Object.entries(NOMES) as [FaixaIdade, Record<Genero, string[]>][]) {
    for (const [genero, lista] of Object.entries(porGenero) as [Genero, string[]][]) {
      if (lista.some((n) => chave(n) === k)) return { genero, faixa };
    }
  }
  return null;
}
