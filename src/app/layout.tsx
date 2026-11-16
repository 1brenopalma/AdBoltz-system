import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import { getDb } from "@/db";
import { clientes } from "@/db/schema";
import { MenuLateral } from "@/components/menu-lateral";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Fonte da marca: só no nome AdBoltz do menu.
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: "700",
});

export const metadata: Metadata = {
  title: "AdBoltz",
  description: "Pesquisa e criação de anúncios da AdBoltz",
};

const logo = (
  <Link href="/" className={`${bricolage.className} flex items-center gap-2 text-xl tracking-tight`}>
    <Image src="/logo-adboltz.svg" alt="" width={28} height={28} className="size-7" priority />
    AdBoltz
  </Link>
);

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full bg-zinc-50 text-zinc-900">
        <Suspense
          // Esqueleto sem hooks: o menu de verdade lê a URL e precisa ficar dentro do Suspense.
          fallback={<aside className="sticky top-0 h-screen w-60 shrink-0 border-r border-zinc-200 bg-white" />}
        >
          <Menu />
        </Suspense>
        <main className="min-w-0 flex-1 px-4 py-8 sm:px-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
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
