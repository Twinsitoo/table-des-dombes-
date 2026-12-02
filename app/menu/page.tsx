import type { Metadata } from "next";
import { getPublicCarte } from "@/lib/data/carte";
import { getServiceCalendar } from "@/lib/data/calendar";
import { buildPublicMenu, type PublicLang, type PublicMode } from "@/lib/menu/public";
import { nextService } from "@/lib/menu/service";
import type { Service } from "@/lib/carte/types";
import { PublicMenuView } from "./public-menu-view";

// Dépend de l'heure (service en cours, suggestions de la semaine) : rendu à chaque visite.
export const dynamic = "force-dynamic";

type SP = Promise<{ lang?: string; service?: string; mode?: string; table?: string }>;

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const { lang } = await searchParams;
  const en = lang === "en";
  return {
    title: en ? "Menu" : "La carte",
    description: en
      ? "The menu of La Table des Dombes: starters, mains, set menus and this week's specials."
      : "La carte de La Table des Dombes : entrées, plats, menus et suggestions de la semaine.",
    alternates: { languages: { fr: "/menu", en: "/menu?lang=en" } },
  };
}

export default async function PublicMenuPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const lang: PublicLang = sp.lang === "en" ? "en" : "fr";
  const mode: PublicMode = sp.mode === "emporter" ? "emporter" : "sur_place";
  const wanted: Service | undefined = sp.service === "midi" || sp.service === "soir" ? sp.service : undefined;
  const table = sp.table && /^[\w-]{1,12}$/.test(sp.table) ? sp.table : undefined;

  const [carte, cal] = await Promise.all([getPublicCarte(), getServiceCalendar()]);
  const now = new Date();
  const current = nextService(cal, now);
  const slot = wanted ? nextService(cal, now, wanted) : current;
  const menu = buildPublicMenu(carte, cal, { slot, mode, lang });
  const services = (["midi", "soir"] as const).filter((s) => cal.periods.some((p) => p.service === s));

  return (
    <PublicMenuView
      menu={menu}
      slot={slot ? { date: slot.date, service: slot.service, now: slot.now, opensAt: slot.period.opensAt, closesAt: slot.period.closesAt } : null}
      services={[...services]}
      selectedService={wanted ?? null}
      table={table ?? null}
    />
  );
}
