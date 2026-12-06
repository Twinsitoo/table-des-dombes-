import { QuickBar } from "@/components/actions/quick-bar";
import { getCarteTasks } from "@/lib/data/quick-tasks";
import { requireUser } from "@/lib/auth/session";
import { getCarte, getCarteSettings } from "@/lib/data/carte";
import { createCostEngine } from "@/lib/carte/costing";
import { ArticlesView, type ArticleRow } from "./articles-view";

export const metadata = { title: "Carte — articles" };

export default async function CartePage() {
  const user = await requireUser("carte");
  const [carte, settings] = await Promise.all([getCarte(), getCarteSettings()]);
  const engine = createCostEngine(carte, { globalFoodCostTarget: settings.foodCostTarget });
  const showCosts = user.role === "gerant" || user.role === "chef";

  const categories = [...carte.categories].sort((a, b) => a.position - b.position);
  const rows: ArticleRow[] = carte.items
    .filter((i) => i.active && i.kind !== "suggestion")
    .sort((a, b) => a.position - b.position)
    .map((item) => ({
      item,
      sizes: engine.itemCosting(item).map((r) => ({
        sizeId: r.sizeId,
        sizeCode: r.sizeCode,
        sizeLabel: r.sizeLabel,
        priceSurPlaceCents: r.priceSurPlaceCents,
        priceEmporterCents: r.priceEmporterCents,
        costCents: showCosts ? r.costCents : null,
        foodCostPct: showCosts ? r.foodCostPct : null,
        foodCostTarget: r.foodCostTarget,
        suggestedPriceCents: showCosts ? r.suggestedPriceCents : null,
        overTarget: showCosts && r.overTarget,
      })),
    }));

  const tasks = user.role === "serveur" || user.role === "commis" ? [] : await getCarteTasks();
  return (
    <>
    <QuickBar data={{ tasks }} />
    <ArticlesView
      rows={rows}
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      takeawayRuleCents={settings.takeawayRuleCents}
      showCosts={showCosts}
    />
    </>
  );
}
