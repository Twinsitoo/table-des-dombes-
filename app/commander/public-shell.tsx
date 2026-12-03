import Link from "next/link";
import { AnimatedBackground } from "@/components/glass";
import { Logo } from "@/components/layout/logo";
import { cn } from "@/lib/utils";

/**
 * Habillage commun des pages publiques (commande, réservation).
 * `embed` : version widget intégrée en iframe sur le site du restaurant (sans en-tête).
 */
export function PublicShell({ children, nav = { href: "/commander", label: "Nouvelle commande" }, embed = false }: {
  children: React.ReactNode;
  nav?: { href: string; label: string };
  embed?: boolean;
}) {
  return (
    <div className="relative min-h-dvh">
      {!embed && <AnimatedBackground />}
      {!embed && (
        <header className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 pt-5 sm:px-6">
          <Link href="/menu" aria-label="La carte"><Logo /></Link>
          <Link href={nav.href} className="glass rounded-full px-3 py-1.5 text-sm font-medium">{nav.label}</Link>
        </header>
      )}
      <main className={cn("mx-auto max-w-2xl px-4 sm:px-6", embed ? "py-4" : "pt-10 pb-16")}>{children}</main>
    </div>
  );
}
