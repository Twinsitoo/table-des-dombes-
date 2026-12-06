"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { ALL_NAV_ITEMS } from "@/lib/navigation";
import { canAccess, type ModuleKey, type Role } from "@/lib/auth/roles";
import { useSession } from "@/lib/auth/session-context";
import { cn } from "@/lib/utils";

/** Raccourcis du pouce, par rôle (4 maximum). */
const SHORTCUTS: Record<Role, ModuleKey[]> = {
  gerant: ["dashboard", "salle", "reservations", "cuisine"],
  manager: ["salle", "reservations", "emporter", "cuisine"],
  serveur: ["salle", "reservations", "emporter", "carte"],
  chef: ["cuisine", "emporter", "stocks", "hygiene"],
  commis: ["hygiene", "stocks"],
};

const SHORT_LABELS: Partial<Record<ModuleKey, string>> = {
  dashboard: "Tableau", salle: "Salle", cuisine: "Cuisine", reservations: "Résa", emporter: "Emporter", carte: "Carte", stocks: "Stocks", hygiene: "HACCP",
};

/** Barre d'onglets en bas d'écran sur téléphone (serveurs en salle, cuisine). */
export function MobileTabbar() {
  const { role } = useSession();
  const pathname = usePathname();
  const items = SHORTCUTS[role].filter((k) => canAccess(role, k)).map((k) => ALL_NAV_ITEMS.find((i) => i.key === k)!).filter(Boolean);
  if (items.length < 2) return null;
  return (
    <nav aria-label="Navigation rapide" className="glass-strong fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex rounded-2xl p-1 lg:hidden">
      {items.map((i) => {
        const active = pathname === i.href || pathname.startsWith(`${i.href}/`);
        return (
          <Link key={i.key} href={i.href} aria-current={active ? "page" : undefined} className={cn("relative flex flex-1 flex-col items-center gap-0.5 rounded-xl py-2 text-[11px] font-medium transition-colors", active ? "text-foreground" : "text-muted-foreground")}>
            {active && <motion.span layoutId="tabbar-active" className="absolute inset-0 rounded-xl bg-brand/15" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <i.icon className={cn("relative size-5", active && "text-brand")} />
            <span className="relative">{SHORT_LABELS[i.key] ?? i.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
