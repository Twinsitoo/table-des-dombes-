import {
  LayoutDashboard, CalendarDays, LayoutGrid, BookOpen, ShoppingBag, Wine, Package,
  Users, HeartHandshake, Receipt, Workflow, Settings,
  type LucideIcon,
} from "lucide-react";
import type { ModuleKey } from "@/lib/auth/roles";

export type Accent = "brand" | "salle" | "cuisine" | "emporter" | "cave" | "ok" | "alert";

export interface NavItem {
  key: ModuleKey;
  label: string;
  href: string;
  icon: LucideIcon;
  accent: Accent;
  badge?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Aujourd’hui",
    items: [
      { key: "dashboard", label: "Tableau de bord", href: "/dashboard", icon: LayoutDashboard, accent: "brand" },
      { key: "reservations", label: "Réservations", href: "/reservations", icon: CalendarDays, accent: "salle" },
      { key: "salle", label: "Salle & commandes", href: "/salle", icon: LayoutGrid, accent: "salle" },
      { key: "emporter", label: "À emporter", href: "/emporter", icon: ShoppingBag, accent: "emporter" },
    ],
  },
  {
    label: "Ma carte",
    items: [
      { key: "carte", label: "Carte & menus", href: "/carte", icon: BookOpen, accent: "cuisine" },
      { key: "cave", label: "Cave", href: "/cave", icon: Wine, accent: "cave" },
      { key: "stocks", label: "Stocks & fournisseurs", href: "/stocks", icon: Package, accent: "cuisine" },
    ],
  },
  {
    label: "Gestion",
    items: [
      { key: "personnel", label: "Équipe", href: "/personnel", icon: Users, accent: "brand" },
      { key: "clients", label: "Clients & avis", href: "/clients", icon: HeartHandshake, accent: "emporter" },
      { key: "facturation", label: "Facturation", href: "/facturation", icon: Receipt, accent: "ok" },
      { key: "automatisations", label: "Automatisations", href: "/automatisations", icon: Workflow, accent: "brand" },
      { key: "parametres", label: "Paramètres", href: "/parametres", icon: Settings, accent: "brand" },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function findNavItem(pathname: string) {
  const seg = pathname.split("/")[1];
  return ALL_NAV_ITEMS.find((i) => i.href === `/${seg}`);
}

/** Classes Tailwind par accent (écrites en entier pour être détectées par Tailwind). */
export const ACCENT_CLASSES: Record<Accent, { text: string; bg: string; border: string; glow: string; dot: string }> = {
  brand: { text: "text-brand", bg: "bg-brand/15", border: "border-brand/30", glow: "hover:shadow-[0_0_40px_-12px_var(--brand)]", dot: "bg-brand" },
  salle: { text: "text-salle", bg: "bg-salle/15", border: "border-salle/30", glow: "hover:shadow-[0_0_40px_-12px_var(--salle)]", dot: "bg-salle" },
  cuisine: { text: "text-cuisine", bg: "bg-cuisine/15", border: "border-cuisine/30", glow: "hover:shadow-[0_0_40px_-12px_var(--cuisine)]", dot: "bg-cuisine" },
  emporter: { text: "text-emporter", bg: "bg-emporter/15", border: "border-emporter/30", glow: "hover:shadow-[0_0_40px_-12px_var(--emporter)]", dot: "bg-emporter" },
  cave: { text: "text-cave", bg: "bg-cave/15", border: "border-cave/30", glow: "hover:shadow-[0_0_40px_-12px_var(--cave)]", dot: "bg-cave" },
  ok: { text: "text-ok", bg: "bg-ok/15", border: "border-ok/30", glow: "hover:shadow-[0_0_40px_-12px_var(--ok)]", dot: "bg-ok" },
  alert: { text: "text-alert", bg: "bg-alert/15", border: "border-alert/30", glow: "hover:shadow-[0_0_40px_-12px_var(--alert)]", dot: "bg-alert" },
};
