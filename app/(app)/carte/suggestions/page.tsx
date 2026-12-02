import { requireUser } from "@/lib/auth/session";
import { getCarte, getCarteSettings } from "@/lib/data/carte";
import type { Course } from "@/lib/carte/types";
import { SuggestionsView, type WeekView } from "./suggestions-view";

export const metadata = { title: "Carte — suggestions de la semaine" };

export default async function SuggestionsPage() {
  await requireUser("carte");
  const [carte, settings] = await Promise.all([getCarte(), getCarteSettings()]);
  const itemName = new Map(carte.items.map((i) => [i.id, i.name]));

  const weeks: WeekView[] = [...carte.weeklySpecials]
    .sort((a, b) => b.validFrom.localeCompare(a.validFrom))
    .map((w) => ({
      id: w.id,
      title: w.title,
      validFrom: w.validFrom,
      validTo: w.validTo,
      services: w.services,
      excludePublicHolidays: w.excludePublicHolidays,
      status: w.status,
      items: [...w.items].sort((a, b) => a.position - b.position).map((it) => ({
        menuItemId: it.menuItemId,
        name: itemName.get(it.menuItemId) ?? "?",
        course: it.course,
        priceSurPlaceCents: it.priceSurPlaceCents,
        priceEmporterCents: it.priceEmporterCents,
      })),
      formulas: carte.setMenus
        .filter((m) => m.weeklySpecialId === w.id)
        .map((m) => ({
          label: m.name,
          courses: [...m.steps].sort((a, b) => a.position - b.position).map((s) => s.course as Course),
          priceSurPlaceCents: m.variants[0]?.priceSurPlaceCents ?? 0,
          priceEmporterCents: m.variants[0]?.priceEmporterCents ?? null,
        })),
    }));

  const library = carte.items
    .filter((i) => i.kind === "suggestion")
    .map((i) => ({ id: i.id, name: i.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));

  return <SuggestionsView weeks={weeks} library={library} takeawayRuleCents={settings.takeawayRuleCents} />;
}
