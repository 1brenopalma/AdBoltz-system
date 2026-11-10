import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Fonte da marca: só no nome AdBoltz do cabeçalho.
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: "700",
});

export const metadata: Metadata = {
  title: "AdBoltz",
  description: "Pesquisa e criação de anúncios da AdBoltz",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900">
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
            <Link href="/" className={`${bricolage.className} flex items-center gap-0.5 text-xl tracking-tight`}>
              <Image src="/logo-adboltz.png" alt="" width={113} height={144} className="h-7 w-auto" priority />
              AdBoltz
            </Link>
            <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
              Clientes
            </Link>
            <Link href="/metodo" className="text-sm text-zinc-600 hover:text-zinc-900">
              Método
            </Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
