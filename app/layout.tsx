import type { Metadata } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import { LogOut, SlidersHorizontal, UserRound } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { azureAuthEnabled, currentUser, LOGOUT_URL } from "@/lib/auth";
import { aiMode, MODEL } from "@/lib/extract";
import { archiveTarget } from "@/lib/notion";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["opsz"] });

export const metadata: Metadata = {
  title: "Pièces — réception et vérification des factures",
  description: "Réception, extraction IA, vérification humaine et archivage des pièces comptables.",
};

function ModeBadge({ label, value, live }: { label: string; value: string; live: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/75 ring-1 ring-white/15">
      <span className="relative flex size-2">
        {live && <span className="absolute inset-0 animate-ping rounded-full bg-lime opacity-60" />}
        <span className={`relative size-2 rounded-full ${live ? "bg-lime" : "bg-amber-300"}`} />
      </span>
      {label}
      <span className="font-medium text-white">{value}</span>
    </span>
  );
}

/**
 * Badges lus à chaque requête : les variables d'environnement d'Azure (App
 * Settings) ne sont connues qu'à l'exécution, pas au moment du build.
 */
async function HeaderStatus() {
  await connection();
  const ai = aiMode();
  const target = archiveTarget();
  return (
    <>
      <ModeBadge label="IA" value={ai === "claude" ? MODEL : "démo"} live={ai === "claude"} />
      <ModeBadge label="Archivage" value={target === "notion" ? "Notion" : "local"} live={target === "notion"} />
      <UserBadge />
    </>
  );
}

/** Personne connectée (Entra ID sur Azure, REVIEWER_NAME en local). */
async function UserBadge() {
  const user = await currentUser().catch(() => null);
  if (!user) return null;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white/10 py-1 pr-1 pl-3 text-xs text-white ring-1 ring-white/15">
      <UserRound className="size-3.5 text-lime" />
      <span className="font-medium" title={user.email}>
        {user.name}
      </span>
      {azureAuthEnabled() ? (
        <a
          href={LOGOUT_URL}
          title="Se déconnecter"
          className="grid size-6 place-items-center rounded-full text-white/70 transition hover:bg-white/15 hover:text-white"
        >
          <LogOut className="size-3.5" />
        </a>
      ) : (
        <span className="pr-2 text-white/50">local</span>
      )}
    </span>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr-CH"
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-paper font-sans text-ink">
        <header className="header-glow text-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
            <Link href="/" className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-lime font-display text-xl font-semibold text-brand-950 shadow-[0_0_0_4px_rgb(201_242_107/0.15)]">
                P
              </span>
              <span className="leading-tight">
                <span className="block font-display text-xl font-semibold tracking-tight">Pièces</span>
                <span className="block text-xs text-white/65">Réception · Extraction IA · Vérification · Archivage</span>
              </span>
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/parametres"
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white/80 ring-1 ring-white/15 transition hover:bg-white/10 hover:text-white"
              >
                <SlidersHorizontal className="size-3.5 text-lime" /> Paramètres IA
              </Link>
              <Suspense fallback={null}>
                <HeaderStatus />
              </Suspense>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">{children}</main>
        <footer className="border-t border-line py-4 text-center text-xs text-ink-faint">
          Prototype · données fictives · L&apos;IA propose, le code vérifie, l&apos;humain décide.
        </footer>
      </body>
    </html>
  );
}
