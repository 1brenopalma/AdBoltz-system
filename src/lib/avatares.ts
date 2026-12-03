import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { getDb } from "@/db";
import { registrarCarga } from "@/lib/versao-codigo";
import { avatares, personas } from "@/db/schema";
import { estiloCombina, perfilDaPersona, pontosDaPessoa, type FaixaIdade, type Genero } from "@/lib/avatar-tipos";
import { chaveDoNome, escolherNome, perfilDoNome } from "@/lib/nomes-ficticios";

// Banco de avatares (D76). Quando a persona nasce (análise, "Refazer personas", "Sugerir personas", tela, chat), o
// sistema escolhe o avatar que mais combina com o perfil dela, lido das palavras (perfilDaPersona), e grava a escolha;
// depois ela só muda pelo Breno, na gaveta. Sem avatar no banco, fica o desenho montado pelo id.

export type Avatar = typeof avatares.$inferSelect;

export async function listarAvatares(): Promise<Avatar[]> {
  const db = await getDb();
  return db.select().from(avatares).orderBy(asc(avatares.criadoEm));
}

// Endereço da imagem; muda quando o arquivo muda.
export const enderecoDoAvatar = (a: { id: string; arquivo: string }) => `/api/avatares/${a.id}?v=${encodeURIComponent(a.arquivo)}`;

function numeroDe(texto: string): number {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

type PersonaParaAvatar = { id: string; nome: string; quem: string; motivacao: string | null; quer: string };

// O avatar para a persona, com rodízio (D76), em camadas:
// 1. candidatos: os que mais combinam em gênero e idade (pontosDaPessoa);
// 2. entre eles, o menos usado pelas personas atuais do cliente, para personas com o mesmo perfil não ficarem com o
//    mesmo rosto; depois o de estilo que combina; por fim, um sorteio fixo pelo id;
// 3. se todos os candidatos já foram usados no cliente e a persona tem idade no texto, entram também os da idade
//    vizinha que ainda estejam livres. Sem idade no texto, repete o adulto menos usado (abrir para jovem e idoso dava o
//    rapaz de 19 anos a "Quem quer parcelar com antecedência"). Gênero diferente nunca entra quando a persona tem gênero.
// Nulo sem avatares.
export function melhorAvatar(p: PersonaParaAvatar, lista: Avatar[], usos: Map<string, number>): string | null {
  if (lista.length === 0) return null;
  const perfil = perfilDaPersona(p);
  const pontos = new Map(lista.map((a) => [a.id, pontosDaPessoa(perfil, a)]));
  const melhor = Math.max(...pontos.values());
  const uso = (a: Avatar) => usos.get(a.id) ?? 0;
  let candidatos = lista.filter((a) => pontos.get(a.id) === melhor);
  if (perfil.faixaIdade && candidatos.every((a) => uso(a) > 0)) {
    const vizinhos = lista.filter((a) => pontos.get(a.id)! >= melhor - 2 && pontos.get(a.id)! > -2 && uso(a) === 0);
    if (vizinhos.length) candidatos = vizinhos;
  }
  return candidatos.sort(
    (a, b) =>
      uso(a) - uso(b) ||
      pontos.get(b.id)! - pontos.get(a.id)! ||
      Number(estiloCombina(perfil, b)) - Number(estiloCombina(perfil, a)) ||
      numeroDe(p.id + a.id) - numeroDe(p.id + b.id),
  )[0].id;
}

// Quantas personas atuais (não arquivadas) do cliente usam cada avatar.
async function usosNoCliente(clienteId: string): Promise<Map<string, number>> {
  const db = await getDb();
  const linhas = await db
    .select({ avatarId: personas.avatarId })
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), isNull(personas.arquivadaEm), isNotNull(personas.avatarId)));
  const usos = new Map<string, number>();
  for (const l of linhas) usos.set(l.avatarId!, (usos.get(l.avatarId!) ?? 0) + 1);
  return usos;
}

// Nomes fictícios já usados no cliente (todas as personas, inclusive arquivadas, para não repetir ao reativar).
async function nomesNoCliente(clienteId: string): Promise<Set<string>> {
  const db = await getDb();
  const linhas = await db.select({ n: personas.nomeFicticio }).from(personas).where(and(eq(personas.clienteId, clienteId), isNotNull(personas.nomeFicticio)));
  return new Set(linhas.map((l) => chaveDoNome(l.n!)));
}

// Gênero e faixa para o nome: os do avatar; sem eles, os lidos do texto da persona.
function perfilParaNome(p: PersonaParaAvatar, avatar: Avatar | null | undefined): { genero: Genero | null; faixa: FaixaIdade | null } {
  const lido = perfilDaPersona(p);
  return {
    genero: (avatar?.genero as Genero | null) ?? lido.genero,
    faixa: (avatar?.faixaIdade as FaixaIdade | null) ?? lido.faixaIdade,
  };
}

// Dá avatar e nome fictício às personas indicadas que ainda não têm (as que acabaram de nascer, ou as antigas pelo
// botão da tela Avatares). Nunca troca um avatar escolhido nem um nome dado. Sem avatares no banco, dá só o nome.
// Devolve quantas receberam avatar e quantas receberam nome.
export async function darAvatares(clienteId: string, ids: string[]): Promise<{ avatares: number; nomes: number }> {
  if (ids.length === 0) return { avatares: 0, nomes: 0 };
  const lista = await listarAvatares();
  const porId = new Map(lista.map((a) => [a.id, a]));
  const db = await getDb();
  const alvo = await db
    .select({
      id: personas.id,
      nome: personas.nome,
      quem: personas.quem,
      motivacao: personas.motivacao,
      quer: personas.quer,
      avatarId: personas.avatarId,
      nomeFicticio: personas.nomeFicticio,
    })
    .from(personas)
    .where(and(eq(personas.clienteId, clienteId), inArray(personas.id, ids)))
    .orderBy(asc(personas.ordem), asc(personas.criadoEm));
  const usos = await usosNoCliente(clienteId);
  const nomes = await nomesNoCliente(clienteId);
  let comAvatar = 0;
  let comNome = 0;
  for (const p of alvo) {
    let avatarId = p.avatarId;
    if (!avatarId && lista.length) {
      avatarId = melhorAvatar(p, lista, usos);
      if (avatarId) {
        usos.set(avatarId, (usos.get(avatarId) ?? 0) + 1);
        comAvatar++;
      }
    }
    let nomeFicticio = p.nomeFicticio;
    if (!nomeFicticio) {
      const perfil = perfilParaNome(p, avatarId ? porId.get(avatarId) : null);
      nomeFicticio = escolherNome(p.id, perfil.genero, perfil.faixa, nomes);
      nomes.add(chaveDoNome(nomeFicticio));
      comNome++;
    }
    if (avatarId !== p.avatarId || nomeFicticio !== p.nomeFicticio) {
      await db.update(personas).set({ avatarId, nomeFicticio }).where(eq(personas.id, p.id));
    }
  }
  return { avatares: comAvatar, nomes: comNome };
}

// Troca do avatar pelo Breno (D76). O nome fictício é refeito quando o avatar novo é de outro gênero ou de outra faixa
// de idade que o nome atual, a não ser que o Breno tenha escrito o nome à mão. Devolve o nome novo, se mudou.
export async function trocarAvatar(personaId: string, avatarId: string | null): Promise<string | null> {
  const db = await getDb();
  const [p] = await db.select().from(personas).where(eq(personas.id, personaId));
  if (!p) throw new Error("Persona não encontrada.");
  const novo = avatarId ? (await db.select().from(avatares).where(eq(avatares.id, avatarId)))[0] : null;
  if (avatarId && !novo) throw new Error("Avatar não encontrado.");
  let nomeFicticio = p.nomeFicticio;
  const doNome = p.nomeFicticio ? perfilDoNome(p.nomeFicticio) : null;
  const mudou =
    novo &&
    !p.nomeFicticioEditado &&
    (!doNome || (novo.genero && novo.genero !== doNome.genero) || (novo.faixaIdade && novo.faixaIdade !== doNome.faixa));
  if (mudou) {
    const usados = await nomesNoCliente(p.clienteId);
    if (p.nomeFicticio) usados.delete(chaveDoNome(p.nomeFicticio));
    const perfil = perfilParaNome(p, novo);
    nomeFicticio = escolherNome(p.id + (novo?.id ?? ""), perfil.genero, perfil.faixa, usados);
  }
  await db.update(personas).set({ avatarId, nomeFicticio, atualizadoEm: new Date() }).where(eq(personas.id, personaId));
  return nomeFicticio !== p.nomeFicticio ? nomeFicticio : null;
}

// Nome escrito pelo Breno na gaveta (marca como editado); vazio volta ao automático, escolhido de novo pelo avatar.
export async function definirNomeFicticio(personaId: string, nome: string): Promise<void> {
  const db = await getDb();
  const [p] = await db.select().from(personas).where(eq(personas.id, personaId));
  if (!p) throw new Error("Persona não encontrada.");
  const limpo = nome.replace(/\s+/g, " ").trim().slice(0, 60);
  const usados = await nomesNoCliente(p.clienteId);
  if (p.nomeFicticio) usados.delete(chaveDoNome(p.nomeFicticio));
  if (limpo) {
    if (usados.has(chaveDoNome(limpo))) throw new Error(`Já há uma persona chamada “${limpo}” neste cliente.`);
    await db.update(personas).set({ nomeFicticio: limpo, nomeFicticioEditado: true, atualizadoEm: new Date() }).where(eq(personas.id, personaId));
    return;
  }
  const avatar = p.avatarId ? (await db.select().from(avatares).where(eq(avatares.id, p.avatarId)))[0] : null;
  const perfil = perfilParaNome(p, avatar);
  await db
    .update(personas)
    .set({ nomeFicticio: escolherNome(p.id, perfil.genero, perfil.faixa, usados), nomeFicticioEditado: false, atualizadoEm: new Date() })
    .where(eq(personas.id, personaId));
}

// Personas atuais, de todos os clientes, ainda sem avatar ou sem nome fictício (para o botão da tela Avatares).
export async function personasSemAvatar(): Promise<{ clienteId: string; id: string; semAvatar: boolean }[]> {
  const db = await getDb();
  const linhas = await db
    .select({ clienteId: personas.clienteId, id: personas.id, avatarId: personas.avatarId, nome: personas.nomeFicticio })
    .from(personas)
    .where(and(isNull(personas.arquivadaEm), or(isNull(personas.avatarId), isNull(personas.nomeFicticio))));
  return linhas.map((l) => ({ clienteId: l.clienteId, id: l.id, semAvatar: !l.avatarId }));
}

// Carga do módulo (D72, D74): usado pelas execuções que criam personas.
registrarCarga("src/lib/avatares.ts");
