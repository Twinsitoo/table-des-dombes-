import { PageHeader } from "@/components/data/page-header";
import { requireUser } from "@/lib/auth/session";
import { getHygiene } from "@/lib/data/hygiene";
import { getCarte } from "@/lib/data/carte";
import { parisParts } from "@/lib/menu/service";
import type { AllergenCode } from "@/lib/constants/allergens";
import { HygieneView, type HygieneTab } from "./hygiene-view";

export const metadata = { title: "Hygiène HACCP" };
export const dynamic = "force-dynamic";

const TABS: HygieneTab[] = ["releves", "nettoyage", "tracabilite", "non-conformites", "registre"];

export default async function HygienePage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const user = await requireUser("hygiene");
  const sp = await searchParams;
  const { date: today, time } = parisParts(new Date());
  const [data, carte] = await Promise.all([getHygiene(), getCarte()]);
  // Préparations de la carte proposées pour les étiquettes rapides (avec leurs allergènes)
  const ingById = new Map(carte.ingredients.map((i) => [i.id, i]));
  const recById = new Map(carte.recipes.map((r) => [r.id, r]));
  const allergensOf = (id: string, seen = new Set<string>()): AllergenCode[] => {
    const r = recById.get(id);
    if (!r || seen.has(id)) return [];
    seen.add(id);
    return r.lines.flatMap((l) => (l.ingredientId ? ingById.get(l.ingredientId)?.allergens ?? [] : l.subRecipeId ? allergensOf(l.subRecipeId, seen) : []));
  };
  const recipes = carte.recipes
    .filter((r) => r.isBase)
    .map((r) => ({ id: r.id, name: r.name, shelfLifeDays: r.shelfLifeDays ?? 3, allergens: [...new Set(allergensOf(r.id))] }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));

  return (
    <>
      <PageHeader
        eyebrow="Équipe & conformité"
        title="Hygiène & HACCP"
        description="Relevés de température, plan de nettoyage, traçabilité des productions maison, étiquettes, non-conformités et registre pour les contrôles DDPP."
      />
      <HygieneView
        initialTab={TABS.includes(sp.onglet as HygieneTab) ? (sp.onglet as HygieneTab) : "releves"}
        role={user.role}
        today={today}
        time={time}
        recipes={recipes}
        {...data}
      />
    </>
  );
}
