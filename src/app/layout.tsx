import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { Bricolage_Grotesque, IBM_Plex_Sans } from "next/font/google";
import { getDb } from "@/db";
import { clientes } from "@/db/schema";
import { MenuLateral } from "@/components/menu-lateral";
import { ScriptEmLinha } from "@/components/script-em-linha";
import "./globals.css";

// Texto: IBM Plex Sans (números em coluna para custos e métricas).
const plex = IBM_Plex_Sans({
  variable: "--font-texto",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

// Títulos e marca: Bricolage Grotesque, a fonte do nome AdBoltz.
const bricolage = Bricolage_Grotesque({
  variable: "--font-titulo",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AdBoltz",
  description: "Pesquisa e criação de anúncios da AdBoltz",
};

const logo = (
  <Link href="/" className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
    <Image src="/logo-adboltz.svg" alt="" width={28} height={28} className="size-7" priority />
    AdBoltz
  </Link>
);

// Modo escuro (D35): aplica a escolha guardada antes da primeira pintura, para a tela não piscar clara.
// O escuro é o padrão (D39): só não entra se a escolha guardada for "claro".
const TEMA_ANTES_DE_PINTAR = `try{if(localStorage.getItem("adboltz:tema")!=="claro")document.documentElement.classList.add("dark")}catch(e){document.documentElement.classList.add("dark")}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // A classe "dark" entra pelo script abaixo, antes do React: por isso o aviso de diferença fica desligado aqui.
    <html lang="pt-BR" className={`${plex.variable} ${bricolage.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <ScriptEmLinha html={TEMA_ANTES_DE_PINTAR} />
      </head>
      <body className="flex min-h-full bg-zinc-50 text-zinc-900">
        <Suspense
          // Esqueleto sem hooks: o menu de verdade lê a URL e precisa ficar dentro do Suspense.
          fallback={<aside className="sticky top-0 h-screen w-64 shrink-0 border-r border-zinc-200 bg-white max-md:w-[4.5rem]" />}
        >
          <Menu />
        </Suspense>
        <main className="min-w-0 flex-1 px-4 py-8 sm:px-8">
          {/* Tela que marca data-tela-cheia (o chat) ocupa a largura toda; as outras ficam na coluna de leitura
              (.coluna-conteudo em globals.css: só vale a tela cheia que está à vista). */}
          <div className="coluna-conteudo mx-auto w-full">{children}</div>
        </main>
      </body>
    </html>
  );
}

async function Menu() {
  await connection();
  const db = await getDb();
  const lista = await db
    .select({ id: clientes.id, nome: clientes.nome, foto: clientes.foto })
    .from(clientes)
    .orderBy(asc(clientes.nome));
  return <MenuLateral clientes={lista} logo={logo} />;
}
