"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ChefHat, Clock, Plus, RotateCcw, Save, Scale, Trash2 } from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { AllergenList } from "@/components/carte/allergen-badge";
import { PriceTag } from "@/components/carte/price-tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createCostEngine, unitFactor } from "@/lib/carte/costing";
import { SIZE_LABELS, STATION_LABELS, UNIT_LABELS } from "@/lib/carte/labels";
import { formatCents, formatNumber, formatPercent } from "@/lib/format";
import type { AllergenCode } from "@/lib/constants/allergens";
import type { CarteData, RecipeLine, Unit } from "@/lib/carte/types";
import { cn } from "@/lib/utils";
import { saveRecipe } from "../../actions";

const UNITS: Unit[] = ["g", "kg", "ml", "cl", "l", "piece", "portion"];

export function RecipeEditor({
  recipeId,
  carte,
  foodCostTarget,
  showCosts,
  canEdit,
}: {
  recipeId: string;
  carte: CarteData;
  foodCostTarget: number;
  showCosts: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const original = carte.recipes.find((r) => r.id === recipeId)!;
  const [lines, setLines] = React.useState<RecipeLine[]>(original.lines);
  const [yieldQty, setYieldQty] = React.useState(original.yieldQty);
  const [pending, startTransition] = React.useTransition();
  const dirty = yieldQty !== original.yieldQty || JSON.stringify(lines) !== JSON.stringify(original.lines);

  const live = React.useMemo(() => {
    const data: CarteData = { ...carte, recipes: carte.recipes.map((r) => (r.id === recipeId ? { ...r, lines, yieldQty } : r)) };
    return { data, engine: createCostEngine(data, { globalFoodCostTarget: foodCostTarget }) };
  }, [carte, recipeId, lines, yieldQty, foodCostTarget]);
  const recipe = live.data.recipes.find((r) => r.id === recipeId)!;
  const breakdown = live.engine.recipeBreakdown(recipe);
  const items = live.data.items.filter((i) => i.recipeId === recipeId && i.active);
  const usedIn = live.data.recipes.filter((r) => r.lines.some((l) => l.subRecipeId === recipeId));

  const allergens = React.useMemo(() => {
    const out = new Set<AllergenCode>();
    const seen = new Set<string>();
    const walk = (rid: string) => {
      if (seen.has(rid)) return;
      seen.add(rid);
      const r = live.data.recipes.find((x) => x.id === rid);
      for (const l of r?.lines ?? []) {
        if (l.ingredientId) live.data.ingredients.find((i) => i.id === l.ingredientId)?.allergens.forEach((a) => out.add(a));
        if (l.subRecipeId) walk(l.subRecipeId);
      }
    };
    walk(recipeId);
    return [...out];
  }, [live.data, recipeId]);

  const updLine = (id: string, patch: Partial<RecipeLine>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  function addLine(value: string) {
    if (!value) return;
    const [kind, refId] = value.split(":");
    const ing = kind === "i" ? carte.ingredients.find((i) => i.id === refId) : undefined;
    const sub = kind === "r" ? carte.recipes.find((r) => r.id === refId) : undefined;
    const unit: Unit = ing ? (ing.unit === "kg" ? "g" : ing.unit === "l" ? "cl" : ing.unit) : sub!.yieldUnit === "kg" ? "g" : sub!.yieldUnit === "l" ? "cl" : sub!.yieldUnit;
    setLines((ls) => [
      ...ls,
      { id: `new-${Date.now()}`, ingredientId: ing?.id ?? null, subRecipeId: sub?.id ?? null, quantity: unit === "g" || unit === "ml" ? 50 : 1, unit, lossPct: 0 },
    ]);
  }

  function save() {
    startTransition(async () => {
      const res = await saveRecipe(
        recipeId,
        lines.map((l) => ({ id: l.id.startsWith("new-") ? undefined : l.id, ingredientId: l.ingredientId, subRecipeId: l.subRecipeId, quantity: l.quantity, unit: l.unit, lossPct: l.lossPct })),
        yieldQty,
      );
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Fiche technique enregistrée — coûts recalculés");
      router.refresh();
    });
  }

  const unitLabel = recipe.yieldUnit === "portion" ? "portion" : UNIT_LABELS[recipe.yieldUnit];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href={recipe.isBase ? "/carte/preparations" : "/carte/fiches-techniques"} className={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label="Retour">
            <ArrowLeft />
          </Link>
          <div>
            <h2 className="font-serif text-2xl font-semibold">{recipe.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <StatusBadge label={recipe.isBase ? "Préparation de base" : "Fiche technique"} tone={recipe.isBase ? "salle" : "cuisine"} dot={false} />
              <span>Poste {STATION_LABELS[recipe.station]}</span>
              {recipe.prepMinutes && <span className="flex items-center gap-1"><Clock className="size-3" /> {recipe.prepMinutes} min</span>}
              {recipe.shelfLifeDays && <span>DLC {recipe.shelfLifeDays} j</span>}
            </div>
          </div>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            {dirty && (
              <Button variant="ghost" onClick={() => { setLines(original.lines); setYieldQty(original.yieldQty); }}>
                <RotateCcw /> Annuler
              </Button>
            )}
            <Button onClick={save} disabled={!dirty || pending}><Save /> {pending ? "Enregistrement…" : "Enregistrer"}</Button>
          </div>
        )}
      </div>

      {showCosts && (
        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard label="Coût du lot (HT)" value={breakdown.totalCents} format={(v) => formatCents(Math.round(v))} icon={Scale} accent="cuisine" hint={`pour ${formatNumber(yieldQty, 2)} ${unitLabel}`} />
          <KpiCard label={`Coût par ${unitLabel}`} value={breakdown.unitCostCents} format={(v) => formatCents(Math.round(v))} icon={ChefHat} accent="brand" hint={recipe.lossPct ? `perte cuisson ${formatPercent(recipe.lossPct)}` : "hors perte"} />
          <KpiCard
            label="Food cost (prix carte)"
            value={(() => {
              const row = items.flatMap((i) => live.engine.itemCosting(i)).find((r) => r.foodCostPct != null);
              return row?.foodCostPct ?? 0;
            })()}
            format={(v) => formatPercent(v)}
            icon={Scale}
            accent={items.flatMap((i) => live.engine.itemCosting(i)).some((r) => r.overTarget) ? "alert" : "ok"}
            hint={recipe.isBase ? "préparation intermédiaire" : `objectif ${formatPercent(foodCostTarget)}`}
          />
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <GlassCard padding="none" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-glass-border px-5 py-4">
            <div>
              <p className="text-sm font-semibold">Composition</p>
              <p className="text-xs text-muted-foreground">Quantités nettes pour le lot ; les pertes et le rendement matière sont pris en compte.</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              Rendement
              <Input
                type="number"
                min={0.1}
                step="any"
                value={yieldQty}
                disabled={!canEdit}
                onChange={(e) => setYieldQty(Math.max(0.1, Number(e.target.value) || 0.1))}
                className="w-20 tabular"
              />
              <span className="text-muted-foreground">{unitLabel}</span>
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-5 py-2 font-medium">Élément</th>
                  <th className="px-2 py-2 font-medium">Quantité</th>
                  <th className="px-2 py-2 font-medium">Perte</th>
                  {showCosts && <th className="px-2 py-2 text-right font-medium">Coût</th>}
                  {showCosts && <th className="hidden px-2 py-2 font-medium sm:table-cell">Part</th>}
                  {canEdit && <th className="w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-glass-border">
                {breakdown.lines.map((b) => {
                  const line = lines.find((l) => l.id === b.lineId)!;
                  const share = breakdown.totalCents ? (b.costCents ?? 0) / breakdown.totalCents : 0;
                  const refUnit = line.ingredientId
                    ? carte.ingredients.find((i) => i.id === line.ingredientId)?.unit
                    : carte.recipes.find((r) => r.id === line.subRecipeId)?.yieldUnit;
                  return (
                    <tr key={b.lineId}>
                      <td className="px-5 py-2">
                        {b.kind === "preparation" ? (
                          <Link href={`/carte/fiches-techniques/${b.refId}`} className="font-medium text-salle hover:underline">{b.label}</Link>
                        ) : (
                          <span className="font-medium">{b.label}</span>
                        )}
                        {b.kind === "preparation" && <span className="ml-1.5 text-[11px] text-muted-foreground">préparation</span>}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-1">
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            value={line.quantity}
                            disabled={!canEdit}
                            onChange={(e) => updLine(line.id, { quantity: Number(e.target.value) || 0 })}
                            className="h-7 w-20 tabular"
                          />
                          <select
                            value={line.unit}
                            disabled={!canEdit}
                            onChange={(e) => updLine(line.id, { unit: e.target.value as Unit })}
                            className={cn("h-7 rounded-md border border-input bg-transparent px-1 text-xs dark:bg-input/30", b.incompatibleUnit && "border-alert text-alert")}
                          >
                            {UNITS.filter((u) => refUnit && unitFactor(u, refUnit) != null).map((u) => <option key={u} value={u}>{UNIT_LABELS[u]}</option>)}
                          </select>
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          min={0}
                          max={95}
                          value={Math.round(line.lossPct * 100)}
                          disabled={!canEdit}
                          onChange={(e) => updLine(line.id, { lossPct: Math.min(0.95, Math.max(0, Number(e.target.value) / 100)) })}
                          className="h-7 w-14 tabular"
                          aria-label="Perte en %"
                        />
                      </td>
                      {showCosts && <td className="px-2 py-2 text-right tabular">{formatCents(b.costCents == null ? null : Math.round(b.costCents))}</td>}
                      {showCosts && (
                        <td className="hidden px-2 py-2 sm:table-cell">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-cuisine" style={{ width: `${Math.round(share * 100)}%` }} />
                          </div>
                        </td>
                      )}
                      {canEdit && (
                        <td className="pr-3">
                          <Button variant="ghost" size="icon-xs" onClick={() => setLines((ls) => ls.filter((l) => l.id !== line.id))} aria-label={`Retirer ${b.label}`}>
                            <Trash2 />
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {canEdit && (
            <div className="flex items-center gap-2 border-t border-glass-border px-5 py-3">
              <Plus className="size-4 text-muted-foreground" />
              <select
                value=""
                onChange={(e) => addLine(e.target.value)}
                className="h-8 w-full max-w-sm rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
              >
                <option value="">Ajouter un ingrédient ou une préparation…</option>
                <optgroup label="Préparations de base">
                  {carte.recipes.filter((r) => r.isBase && r.id !== recipeId).map((r) => <option key={r.id} value={`r:${r.id}`}>{r.name}</option>)}
                </optgroup>
                <optgroup label="Ingrédients">
                  {[...carte.ingredients].sort((a, b) => a.name.localeCompare(b.name, "fr")).map((i) => (
                    <option key={i.id} value={`i:${i.id}`}>{i.name}</option>
                  ))}
                </optgroup>
              </select>
            </div>
          )}
        </GlassCard>

        <div className="space-y-5">
          {items.length > 0 && (
            <GlassCard>
              <GlassCardHeader title="Articles vendus" description="Coût par taille (coefficient de portion)" icon={ChefHat} accent="cuisine" />
              <div className="space-y-3">
                {items.map((it) => (
                  <div key={it.id}>
                    <p className="mb-1 text-sm font-medium">{it.name}</p>
                    {live.engine.itemCosting(it).map((r) => (
                      <div key={r.sizeCode} className="flex items-center justify-between gap-2 py-0.5 text-sm">
                        <span className="text-muted-foreground">{r.sizeLabel || SIZE_LABELS[r.sizeCode]}</span>
                        <span className="flex items-center gap-2">
                          {r.priceSurPlaceCents != null ? <PriceTag dineInCents={r.priceSurPlaceCents} size="sm" /> : <span className="text-xs text-muted-foreground">menu</span>}
                          {showCosts && <span className="w-16 text-right tabular text-muted-foreground">{formatCents(r.costCents == null ? null : Math.round(r.costCents))}</span>}
                          {showCosts && r.foodCostPct != null && (
                            <span
                              className={cn("w-14 rounded-md px-1.5 py-0.5 text-center text-xs font-medium tabular", r.overTarget ? "bg-alert/15 text-alert" : "bg-ok/12 text-ok")}
                              title={r.overTarget ? `Prix conseillé : ${formatCents(r.suggestedPriceCents)}` : undefined}
                            >
                              {formatPercent(r.foodCostPct)}
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </GlassCard>
          )}

          {usedIn.length > 0 && (
            <GlassCard>
              <GlassCardHeader title="Utilisée dans" icon={ChefHat} accent="salle" />
              <ul className="space-y-1 text-sm">
                {usedIn.map((r) => (
                  <li key={r.id}><Link className="text-salle hover:underline" href={`/carte/fiches-techniques/${r.id}`}>{r.name}</Link></li>
                ))}
              </ul>
            </GlassCard>
          )}

          <GlassCard>
            <GlassCardHeader title="Allergènes (déduits des ingrédients)" icon={ChefHat} accent="cuisine" />
            {allergens.length ? <AllergenList codes={allergens} /> : <p className="text-sm text-muted-foreground">Aucun allergène majeur identifié.</p>}
          </GlassCard>

          {recipe.steps.length > 0 && (
            <GlassCard>
              <GlassCardHeader title="Progression" icon={ChefHat} accent="cuisine" />
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
                {recipe.steps.map((s, i) => <li key={i}>{s}</li>)}
              </ol>
            </GlassCard>
          )}
        </div>
      </div>
    </div>
  );
}
