/**
 * Moteur de coût de revient (miroir TypeScript des fonctions SQL recipe_unit_cost,
 * item_unit_cost, v_menu_item_costing, set_menu_theoretical_cost).
 * Utilisé pour le calcul en temps réel dans l'éditeur de fiches techniques,
 * le simulateur de hausse de prix et le mode démo.
 */
import type { CarteData, ConsumptionMode, MenuItem, Recipe, SetMenu, SizeCode, Unit } from "./types";

export function unitFactor(from: Unit, to: Unit): number | null {
  if (from === to) return 1;
  const k = `${from}>${to}`;
  const table: Record<string, number> = {
    "g>kg": 0.001, "kg>g": 1000, "ml>l": 0.001, "cl>l": 0.01, "l>ml": 1000, "l>cl": 100, "ml>cl": 0.1, "cl>ml": 10,
    // densité ≈ 1 (crèmes, laits, bouillons)
    "ml>kg": 0.001, "cl>kg": 0.01, "l>kg": 1, "g>l": 0.001, "kg>l": 1,
  };
  return table[k] ?? null;
}

export interface CostEngineOptions {
  /** Prix d'achat simulés (centimes par unité) : ingrédient → prix. */
  priceOverrides?: Map<string, number>;
  /** Objectif global (settings.food_cost_target). */
  globalFoodCostTarget?: number;
}

export interface ItemCostingRow {
  item: MenuItem;
  sizeId: string | null;
  sizeCode: SizeCode;
  sizeLabel: string;
  priceSurPlaceCents: number | null;
  priceEmporterCents: number | null;
  vatRate: number;
  costCents: number | null;
  foodCostPct: number | null;
  foodCostTarget: number;
  marginHtCents: number | null;
  coefficient: number | null;
  suggestedPriceCents: number | null;
  overTarget: boolean;
}

export interface RecipeLineCost {
  lineId: string;
  label: string;
  kind: "ingredient" | "preparation";
  refId: string;
  quantity: number;
  unit: Unit;
  costCents: number | null;
  incompatibleUnit: boolean;
}

export function createCostEngine(data: CarteData, opts: CostEngineOptions = {}) {
  const ingredients = new Map(data.ingredients.map((i) => [i.id, i]));
  const recipes = new Map(data.recipes.map((r) => [r.id, r]));
  const retail = new Map(data.retailProducts.map((p) => [p.id, p]));
  const items = new Map(data.items.map((i) => [i.id, i]));
  const categories = new Map(data.categories.map((c) => [c.id, c]));
  const vatProfiles = new Map(data.vatProfiles.map((v) => [v.id, v]));
  const recipeCache = new Map<string, number | null>();
  const globalTarget = opts.globalFoodCostTarget ?? 0.3;

  const ingredientPrice = (id: string) => opts.priceOverrides?.get(id) ?? ingredients.get(id)?.priceCentsPerUnit ?? 0;

  function lineCost(line: Recipe["lines"][number], depth: number): { cost: number | null; incompatible: boolean } {
    if (line.ingredientId) {
      const ing = ingredients.get(line.ingredientId);
      if (!ing) return { cost: null, incompatible: false };
      const f = unitFactor(line.unit, ing.unit);
      if (f == null) return { cost: null, incompatible: true };
      return { cost: ((line.quantity * f) / (1 - line.lossPct) / ing.usableYield) * ingredientPrice(ing.id), incompatible: false };
    }
    const sub = line.subRecipeId ? recipes.get(line.subRecipeId) : undefined;
    if (!sub) return { cost: null, incompatible: false };
    const f = unitFactor(line.unit, sub.yieldUnit);
    if (f == null) return { cost: null, incompatible: true };
    return { cost: ((line.quantity * f) / (1 - line.lossPct)) * (recipeUnitCost(sub.id, depth + 1) ?? 0), incompatible: false };
  }

  /** Coût HT (centimes) d'une unité de rendement (1 portion, 1 kg, 1 l…). */
  function recipeUnitCost(recipeId: string, depth = 0): number | null {
    if (depth > 8) throw new Error("Recette récursive détectée");
    if (recipeCache.has(recipeId)) return recipeCache.get(recipeId)!;
    const r = recipes.get(recipeId);
    if (!r) return null;
    let total = 0;
    for (const line of r.lines) total += lineCost(line, depth).cost ?? 0;
    const unit = total / (r.yieldQty * (1 - r.lossPct));
    recipeCache.set(recipeId, unit);
    return unit;
  }

  /** Détail ligne à ligne d'une fiche technique (pour une unité de rendement × facteur). */
  function recipeBreakdown(recipe: Recipe): { lines: RecipeLineCost[]; totalCents: number; unitCostCents: number } {
    const lines = recipe.lines.map((line): RecipeLineCost => {
      const { cost, incompatible } = lineCost(line, 0);
      const ing = line.ingredientId ? ingredients.get(line.ingredientId) : undefined;
      const sub = line.subRecipeId ? recipes.get(line.subRecipeId) : undefined;
      return {
        lineId: line.id, label: ing?.name ?? sub?.name ?? "?", kind: ing ? "ingredient" : "preparation",
        refId: (line.ingredientId ?? line.subRecipeId)!, quantity: line.quantity, unit: line.unit, costCents: cost, incompatibleUnit: incompatible,
      };
    });
    const totalCents = lines.reduce((s, l) => s + (l.costCents ?? 0), 0);
    return { lines, totalCents, unitCostCents: totalCents / (recipe.yieldQty * (1 - recipe.lossPct)) };
  }

  /** Coût HT d'une portion d'article (taille, variante) ; vente au poids : coût au kg. */
  function itemUnitCost(itemId: string, sizeCode: SizeCode = "unique", optionId?: string | null): number | null {
    const it = items.get(itemId);
    if (!it) return null;
    const size = it.sizes.find((s) => s.code === sizeCode);
    const option = optionId ? it.options.find((o) => o.id === optionId) : undefined;
    const retailId = option?.retailProductId ?? it.retailProductId;
    if (retailId) return retail.get(retailId)?.purchasePriceCents ?? null;
    if (!it.recipeId) {
      // épicerie avec variantes : coût moyen des variantes
      const costs = it.options.map((o) => (o.retailProductId ? retail.get(o.retailProductId)?.purchasePriceCents : undefined)).filter((x): x is number => x != null);
      return costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : null;
    }
    const base = recipeUnitCost(it.recipeId);
    return base == null ? null : base * (size?.portionCoef ?? 1);
  }

  function vatRate(item: MenuItem, mode: ConsumptionMode): number {
    const profileId = item.vatProfileId ?? categories.get(item.categoryId)?.vatProfileId;
    const rules = profileId ? vatProfiles.get(profileId)?.rules.filter((r) => r.mode === mode) : undefined;
    if (!rules?.length) return mode === "au_kilo" ? 0.055 : 0.1;
    return rules.reduce((s, r) => s + r.rate * r.share, 0);
  }

  function foodCostTarget(item: MenuItem) {
    return categories.get(item.categoryId)?.foodCostTarget ?? globalTarget;
  }

  function price(item: MenuItem, sizeId: string | null, mode: ConsumptionMode) {
    return item.prices.find((p) => p.sizeId === sizeId && p.mode === mode)?.priceCents ?? null;
  }

  /** Une ligne par article × taille (unique, petite, grande, enfant). */
  function itemCosting(item: MenuItem): ItemCostingRow[] {
    const hasPG = item.sizes.some((s) => s.code === "petite" || s.code === "grande");
    const variants: { id: string | null; code: SizeCode; label: string }[] = [
      ...(hasPG ? [] : [{ id: null, code: "unique" as SizeCode, label: "" }]),
      ...item.sizes.map((s) => ({ id: s.id, code: s.code, label: s.label })),
    ];
    const vat = vatRate(item, item.kind === "vente_poids" ? "au_kilo" : "sur_place");
    const target = foodCostTarget(item);
    return variants.map((v) => {
      const sp = price(item, v.id, item.kind === "vente_poids" ? "au_kilo" : "sur_place");
      const em = price(item, v.id, "emporter");
      const cost = itemUnitCost(item.id, v.code);
      const ht = sp != null ? sp / (1 + vat) : null;
      const fc = cost != null && ht ? cost / ht : null;
      return {
        item, sizeId: v.id, sizeCode: v.code, sizeLabel: v.label, priceSurPlaceCents: sp, priceEmporterCents: em, vatRate: vat,
        costCents: cost, foodCostPct: fc, foodCostTarget: target,
        marginHtCents: cost != null && ht != null ? ht - cost : null,
        coefficient: cost && ht ? ht / cost : null,
        suggestedPriceCents: cost ? Math.ceil(((cost / target) * (1 + vat)) / 50) * 50 : null,
        overTarget: fc != null && fc > target,
      };
    });
  }

  /** Coût théorique d'un menu par variante (moyenne / min / max selon les choix possibles). */
  function setMenuCost(menu: SetMenu) {
    const stepCosts = new Map<string, { avg: number; min: number; max: number }>();
    for (const step of menu.steps) {
      const costs: number[] = [];
      for (const ch of step.choices) {
        if (ch.menuItemId) {
          const c = itemUnitCost(ch.menuItemId, ch.sizeCode);
          if (c != null) costs.push(c);
        } else if (ch.categoryId) {
          for (const it of data.items) {
            if (it.categoryId !== ch.categoryId || !it.active || it.excludedFromSetMenus || it.kind === "suggestion" || it.kind === "gourmand") continue;
            const c = itemUnitCost(it.id, ch.sizeCode);
            if (c != null) costs.push(c);
          }
        }
      }
      if (costs.length) {
        stepCosts.set(step.id, { avg: costs.reduce((a, b) => a + b, 0) / costs.length, min: Math.min(...costs), max: Math.max(...costs) });
      }
    }
    return menu.variants.map((v) => {
      const steps = menu.steps.filter((s) => !v.stepIds || v.stepIds.includes(s.id));
      const sum = (k: "avg" | "min" | "max") => steps.reduce((s, st) => s + (stepCosts.get(st.id)?.[k] ?? 0), 0);
      const ht = v.priceSurPlaceCents / 1.1;
      return {
        variant: v, avgCostCents: sum("avg"), minCostCents: sum("min"), maxCostCents: sum("max"),
        foodCostPct: sum("avg") / ht, foodCostMaxPct: sum("max") / ht,
      };
    });
  }

  return { recipeUnitCost, recipeBreakdown, itemUnitCost, itemCosting, setMenuCost, vatRate, foodCostTarget, ingredientPrice };
}

export type CostEngine = ReturnType<typeof createCostEngine>;
