import { Suspense } from "react";
import { connection } from "next/server";
import { and, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { personas } from "@/db/schema";
import { enderecoDoAvatar, listarAvatares, personasSemAvatar } from "@/lib/avatares";
import { darAvatarAsPersonasSemAvatar, excluirAvatar, salvarEtiquetaAvatar } from "@/app/acoes-avatares";
import { TelaAvatares } from "@/components/tela-avatares";

// Banco de avatares das personas (D76): subir as imagens e pôr as etiquetas que a escolha automática compara com o
// perfil de cada persona.
export default function PaginaAvatares() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Avatares das personas</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">
          Quando uma persona nasce, o sistema escolhe o avatar que mais combina com o perfil dela (gênero, idade e estilo lidos do
          texto da persona) e grava a escolha. Depois ela só muda se você trocar, na gaveta da persona no Painel. Sem avatar aqui,
          continua o desenho de hoje.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando...</p>}>
        <Conteudo />
      </Suspense>
    </div>
  );
}

async function Conteudo() {
  await connection();
  const db = await getDb();
  const lista = await listarAvatares();
  const usados = await db
    .select({ avatarId: personas.avatarId })
    .from(personas)
    .where(and(isNull(personas.arquivadaEm), isNotNull(personas.avatarId)));
  const usos = new Map<string, number>();
  for (const u of usados) usos.set(u.avatarId!, (usos.get(u.avatarId!) ?? 0) + 1);
  return (
    <TelaAvatares
      avatares={lista.map((a) => ({ id: a.id, url: enderecoDoAvatar(a), genero: a.genero, faixaIdade: a.faixaIdade, estilo: a.estilo, usos: usos.get(a.id) ?? 0 }))}
      semAvatar={(await personasSemAvatar()).length}
      acoes={{ salvarEtiqueta: salvarEtiquetaAvatar, excluir: excluirAvatar, darAvatares: darAvatarAsPersonasSemAvatar }}
    />
  );
}
