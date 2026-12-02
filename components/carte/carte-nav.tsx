"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { BookOpen, CalendarDays, ChefHat, FlaskConical, LayoutList, QrCode, Soup } from "lucide-react";
import { useSession } from "@/lib/auth/session-context";
import type { Role } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

const LINKS: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; roles?: Role[] }[] = [
  { href: "/carte", label: "Articles", icon: BookOpen },
  { href: "/carte/menus", label: "Menus", icon: LayoutList },
  { href: "/carte/suggestions", label: "Suggestions", icon: CalendarDays },
  { href: "/carte/fiches-techniques", label: "Fiches techniques", icon: ChefHat, roles: ["gerant", "manager", "chef"] },
  { href: "/carte/preparations", label: "Préparations de base", icon: Soup, roles: ["gerant", "manager", "chef"] },
  { href: "/carte/simulateur", label: "Simulateur", icon: FlaskConical, roles: ["gerant", "chef"] },
  { href: "/carte/qr-code", label: "QR code", icon: QrCode, roles: ["gerant", "manager"] },
];

export function CarteNav() {
  const pathname = usePathname();
  const { role } = useSession();
  const active = [...LINKS].sort((a, b) => b.href.length - a.href.length).find((l) => pathname === l.href || pathname.startsWith(l.href + "/"));
  return (
    <nav className="-mx-1 mb-6 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {LINKS.filter((l) => !l.roles || l.roles.includes(role)).map((l) => {
        const on = active?.href === l.href;
        return (
          <Link
            key={l.href}
            href={l.href}
            className={cn(
              "relative inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors",
              on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {on && (
              <motion.span layoutId="carte-nav" className="glass absolute inset-0 rounded-xl" transition={{ type: "spring", stiffness: 400, damping: 32 }} />
            )}
            <l.icon className={cn("relative size-4", on && "text-cuisine")} />
            <span className="relative">{l.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
