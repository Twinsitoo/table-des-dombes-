import Link from "next/link";
import { AnimatedBackground } from "@/components/glass";
import { Logo } from "@/components/layout/logo";

/** Habillage commun des pages publiques de commande. */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh">
      <AnimatedBackground />
      <header className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 pt-5 sm:px-6">
        <Link href="/menu" aria-label="La carte"><Logo /></Link>
        <Link href="/commander" className="glass rounded-full px-3 py-1.5 text-sm font-medium">Nouvelle commande</Link>
      </header>
      <main className="mx-auto max-w-2xl px-4 pt-10 pb-16 sm:px-6">{children}</main>
    </div>
  );
}
