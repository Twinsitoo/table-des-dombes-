"use client";

import * as React from "react";
import { FlaskConical, Plus, TrendingUp, X } from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { DataTable, type Column } from "@/components/data/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createCostEngine, type ItemCostingRow } from "@/lib/carte/costing";
import { formatCents, formatPercent } from "@/lib/format";
import type { CarteData } from "@/lib/carte/types";
import { cn } from "@/lib/utils";

type Target = { key: string; kind: "ingredient" | "categorie" | "fournisseur"; id: string; label: string; pct: number };

interface ImpactRow {
  key: string;
  name: string;
  size: string;
  priceCents: number;
  before: ItemCostingRow;
  after: ItemCostingRow;
}

export function Simulator({ carte, foodCostTarget }: { carte: CarteData; foodCostTarget: number }) {
  const [targets, setTargets] = React.useState<Target[]>([]);
  const [pick, setPick] = React.useState("");
  const [pct, setPct] = React.useState("10");

  const ingCategories = [...new Set(carte.ingredients.map((i) => i.category).filter(Boolean))].sort();

  const overrides = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const ing of carte.ingredients) {
      let factor = 1;
      for (const t of targets) {
        const hit =
          (t.kind === "ingredient" && t.id === ing.id) ||
          (t.kind === "categorie" && t.id === ing.category) ||
          (t.kind === "fournisseur" && t.id === ing.supplierId);
        if (hit) factor *= 1 + t.pct / 100;
      }
      if (factor !== 1) m.set(ing.id, ing.priceCentsPerUnit * factor);
    }
    return m;
  }, [carte, targets]);

  const rows = React.useMemo(() => {
    const before = createCostEngine(carte, { globalFoodCostTarget: foodCostTarget });
    const after = createCostEngine(carte, { globalFoodCostTarget: foodCostTarget, priceOverrides: overrides });
    const out: ImpactRow[] = [];
    for (const it of carte.items) {
      if (!it.active || !it.recipeId) continue;
      const b = before.itemCosting(it);
      const a = after.itemCosting(it);
      b.forEach((row, i) => {
        if (row.priceSurPlaceCents == null || row.costCents == null) return;
        if (Math.abs((a[i].costCents ?? 0) - row.costCents) < 0.5) return;
        out.push({ key: `${it.id}:${row.sizeCode}`, name: it.name, size: row.sizeLabel, priceCents: row.priceSurPlaceCents, before: row, after: a[i] });
      });
    }
    return out;
  }, [carte, overrides, foodCostTarget]);

  const newlyOver = rows.filter((r) => r.after.overTarget && !r.before.overTarget).length;
  const avgDelta = rows.length ? rows.reduce((s, r) => s + ((r.after.foodCostPct ?? 0) - (r.before.foodCostPct ?? 0)), 0) / rows.length : 0;

  function add() {
    const p = Number(pct.replace(",", "."));
    if (!pick || !Number.isFinite(p) || p === 0) return;
    const [kind, id] = pick.split("|") as [Target["kind"], string];
    const label =
      kind === "ingredient" ? carte.ingredients.find((i) => i.id === id)?.name
      : kind === "fournisseur" ? carte.suppliers.find((s) => s.id === id)?.name
      : `Catégorie ${id}`;
    setTargets((ts) => [...ts.filter((t) => t.key !== pick), { key: pick, kind, id, label: label ?? id, pct: p }]);
    setPick("");
  }

  const columns: Column<ImpactRow>[] = [
    { key: "name", header: "Article", sortable: true, value: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}{r.size && <span className="text-muted-foreground"> — {r.size}</span>}</span> },
    { key: "price", header: "Prix", align: "right", hideBelow: "sm", value: (r) => r.priceCents, cell: (r) => <span className="tabular">{formatCents(r.priceCents)}</span> },
    {
      key: "cost", header: "Coût matière", align: "right", sortable: true, value: (r) => (r.after.costCents ?? 0) - (r.before.costCents ?? 0),
      cell: (r) => (
        <span className="tabular">
          {formatCents(Math.round(r.before.costCents ?? 0))} → <strong>{formatCents(Math.round(r.after.costCents ?? 0))}</strong>
        </span>
      ),
    },
    {
      key: "fc", header: "Food cost", align: "right", sortable: true, value: (r) => r.after.foodCostPct,
      cell: (r) => (
        <span className="flex items-center justify-end gap-1.5 tabular">
          <span className="text-muted-foreground">{formatPercent(r.before.foodCostPct)}</span>→
          <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium", r.after.overTarget ? "bg-alert/15 text-alert" : "bg-ok/12 text-ok")}>
            {formatPercent(r.after.foodCostPct)}
          </span>
        </span>
      ),
    },
    {
      key: "suggested", header: "Prix pour tenir l'objectif", align: "right", hideBelow: "md", value: (r) => r.after.suggestedPriceCents,
      cell: (r) => r.after.overTarget
        ? <span className="font-medium text-cuisine tabular">{formatCents(r.after.suggestedPriceCents)}</span>
        : <span className="text-muted-foreground">inchangé</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <GlassCard>
        <GlassCardHeader
          icon={FlaskConical}
          accent="cuisine"
          title="Simuler une hausse des prix d'achat"
          description="Par ingrédient, catégorie ou fournisseur. Rien n'est enregistré : c'est une simulation."
        />
        <div className="flex flex-wrap items-center gap-2">
          <select value={pick} onChange={(e) => setPick(e.target.value)} className="h-8 min-w-60 flex-1 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30 sm:flex-none">
            <option value="">Choisir…</option>
            <optgroup label="Fournisseurs">
              {carte.suppliers.map((s) => <option key={s.id} value={`fournisseur|${s.id}`}>{s.name}</option>)}
            </optgroup>
            <optgroup label="Catégories d'ingrédients">
              {ingCategories.map((c) => <option key={c} value={`categorie|${c}`}>{c}</option>)}
            </optgroup>
            <optgroup label="Ingrédients">
              {[...carte.ingredients].sort((a, b) => a.name.localeCompare(b.name, "fr")).map((i) => <option key={i.id} value={`ingredient|${i.id}`}>{i.name}</option>)}
            </optgroup>
          </select>
          <div className="flex items-center gap-1">
            <Input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" className="w-20 tabular" aria-label="Variation en %" />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
          <Button onClick={add} disabled={!pick}><Plus /> Ajouter</Button>
        </div>
        {targets.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {targets.map((t) => (
              <span key={t.key} className="inline-flex items-center gap-1.5 rounded-full border border-cuisine/30 bg-cuisine/10 px-3 py-1 text-sm">
                {t.label} <strong className={t.pct > 0 ? "text-alert" : "text-ok"}>{t.pct > 0 ? "+" : ""}{t.pct} %</strong>
                <button onClick={() => setTargets((ts) => ts.filter((x) => x.key !== t.key))} aria-label={`Retirer ${t.label}`} className="text-muted-foreground hover:text-foreground">
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </GlassCard>

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Articles impactés" value={rows.length} format={(v) => String(Math.round(v))} icon={FlaskConical} accent="cuisine" />
        <KpiCard label="Food cost moyen" value={avgDelta} format={(v) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1).replace(".", ",")} pt`} icon={TrendingUp} accent={avgDelta > 0.01 ? "alert" : "ok"} hint="variation moyenne des articles impactés" />
        <KpiCard label="Passent au-dessus de l'objectif" value={newlyOver} format={(v) => String(Math.round(v))} icon={TrendingUp} accent={newlyOver ? "alert" : "ok"} hint={`objectif global ${formatPercent(foodCostTarget)}`} />
      </div>

      <GlassCard padding="md">
        <DataTable
          data={rows}
          columns={columns}
          rowKey={(r) => r.key}
          initialSort={{ key: "fc", dir: "desc" }}
          empty={<p className="py-10 text-center text-sm text-muted-foreground">Ajoutez une hausse (ex. « Beurre +15 % » ou « Fumet des Dombes +5 % ») pour voir son impact sur la carte.</p>}
        />
      </GlassCard>
    </div>
  );
}
