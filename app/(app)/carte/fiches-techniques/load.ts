import "server-only";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getCarte, getCarteSettings } from "@/lib/data/carte";
import { createCostEngine } from "@/lib/carte/costing";
import type { RecipeListRow } from "./recipe-list";

export async function loadRecipeRows(base: boolean): Promise<{ rows: RecipeListRow[]; showCosts: boolean }> {
  const user = await requireUser("carte");
  if (user.role === "serveur") redirect("/carte");
  const [carte, settings] = await Promise.all([getCarte(), getCarteSettings()]);
  const engine = createCostEngine(carte, { globalFoodCostTarget: settings.foodCostTarget });
  const showCosts = user.role === "gerant" || user.role === "chef";
  const rows = carte.recipes
    .filter((r) => r.isBase === base)
    .map((r): RecipeListRow => {
      const items = carte.items.filter((i) => i.recipeId === r.id && i.active);
      const usedIn = carte.recipes.filter((x) => x.lines.some((l) => l.subRecipeId === r.id)).map((x) => x.name);
      const costing = items.flatMap((i) => engine.itemCosting(i)).find((c) => c.priceSurPlaceCents != null);
      return {
        id: r.id,
        name: r.name,
        station: r.station,
        yieldLabel: `${r.yieldQty} ${r.yieldUnit}`,
        lines: r.lines.length,
        unitCostCents: showCosts ? engine.recipeUnitCost(r.id) : null,
        yieldUnit: r.yieldUnit,
        items: items.map((i) => i.name),
        usedIn,
        foodCostPct: showCosts ? costing?.foodCostPct ?? null : null,
        overTarget: showCosts ? costing?.overTarget ?? false : false,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return { rows, showCosts };
}
