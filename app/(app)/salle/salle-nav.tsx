import Link from "next/link";
import { cn } from "@/lib/utils";

/** Bascule Plan de salle / Accueil (tablette de l'hôte·sse). */
export function SalleNav({ current, waiting }: { current: "plan" | "accueil"; waiting?: number }) {
  const items = [
    { key: "plan", href: "/salle", label: "Plan de salle" },
    { key: "accueil", href: "/salle/accueil", label: "Accueil" },
  ] as const;
  return (
    <nav className="glass inline-flex rounded-xl p-1" aria-label="Vues de la salle">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          aria-current={current === i.key ? "page" : undefined}
          className={cn("rounded-lg px-4 py-1.5 text-sm font-medium transition-colors", current === i.key ? "bg-salle/15 text-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          {i.label}
          {i.key === "accueil" && !!waiting && <span className="ml-1.5 rounded-full bg-warn px-1.5 text-[11px] font-bold text-black tabular">{waiting}</span>}
        </Link>
      ))}
    </nav>
  );
}
