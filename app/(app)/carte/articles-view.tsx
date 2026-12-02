"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { AlertTriangle, Ban, Leaf, Pencil, Search, ShoppingBag } from "lucide-react";
import { GlassCard } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { EmptyState } from "@/components/data/empty-state";
import { PriceTag } from "@/components/carte/price-tag";
import { AllergenList } from "@/components/carte/allergen-badge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/auth/session-context";
import { formatCents, formatPercent } from "@/lib/format";
import { KIND_LABELS } from "@/lib/carte/labels";
import type { MenuItem, SizeCode } from "@/lib/carte/types";
import { cn } from "@/lib/utils";
import { toggle86 } from "./actions";
import { ItemEditor } from "./item-editor";

export interface ArticleSizeRow {
  sizeId: string | null;
  sizeCode: SizeCode;
  sizeLabel: string;
  priceSurPlaceCents: number | null;
  priceEmporterCents: number | null;
  costCents: number | null;
  foodCostPct: number | null;
  foodCostTarget: number;
  suggestedPriceCents: number | null;
  overTarget: boolean;
}

export interface ArticleRow {
  item: MenuItem;
  sizes: ArticleSizeRow[];
}

export function ArticlesView({
  rows,
  categories,
  takeawayRuleCents,
  showCosts,
}: {
  rows: ArticleRow[];
  categories: { id: string; name: string }[];
  takeawayRuleCents: number;
  showCosts: boolean;
}) {
  const { role } = useSession();
  const can86 = role === "gerant" || role === "manager" || role === "chef";
  const canEdit = role === "gerant" || role === "chef";
  const [cat, setCat] = React.useState<string | "all">("all");
  const [query, setQuery] = React.useState("");
  const [only86, setOnly86] = React.useState(false);
  const [editing, setEditing] = React.useState<ArticleRow | null>(null);
  const [pending, startTransition] = React.useTransition();
  const [optimistic86, setOptimistic86] = React.useState<Record<string, boolean>>({});

  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const visible = rows.filter((r) => {
    if (cat !== "all" && r.item.categoryId !== cat) return false;
    const is86 = optimistic86[r.item.id] ?? r.item.is86;
    if (only86 && !is86) return false;
    return !query || norm(r.item.name + " " + (r.item.description ?? "")).includes(norm(query));
  });
  const count86 = rows.filter((r) => optimistic86[r.item.id] ?? r.item.is86).length;
  const toConfirm = rows.filter((r) => r.item.priceToConfirm).length;

  function on86(item: MenuItem, value: boolean) {
    setOptimistic86((s) => ({ ...s, [item.id]: value }));
    startTransition(async () => {
      const res = await toggle86(item.id, value);
      if (!res.ok) {
        setOptimistic86((s) => ({ ...s, [item.id]: !value }));
        toast.error(res.error);
      } else {
        toast.success(value ? `« ${item.name} » en rupture — retiré de la carte et des menus` : `« ${item.name} » de nouveau disponible`);
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          <Chip active={cat === "all"} onClick={() => setCat("all")}>
            Tout <span className="text-muted-foreground">{rows.length}</span>
          </Chip>
          {categories.map((c) => {
            const n = rows.filter((r) => r.item.categoryId === c.id).length;
            if (!n) return null;
            return (
              <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}>
                {c.name} <span className="text-muted-foreground">{n}</span>
              </Chip>
            );
          })}
        </div>
        <div className="flex items-center gap-3">
          <div className="relative w-full lg:w-64">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un plat…" className="pl-8" />
          </div>
          <label className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
            <Switch checked={only86} onCheckedChange={setOnly86} size="sm" />
            Ruptures ({count86})
          </label>
        </div>
      </div>

      {toConfirm > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>
            {toConfirm} article{toConfirm > 1 ? "s" : ""} avec un prix <strong>à confirmer</strong> (ex. Croque des Dombes : deux prix
            différents sur la carte papier). Ouvrez l&apos;article pour valider le prix définitif.
          </p>
        </div>
      )}

      {categories.map((c) => {
        const list = visible.filter((r) => r.item.categoryId === c.id);
        if (!list.length) return null;
        return (
          <section key={c.id}>
            <h2 className="mb-2 px-1 font-serif text-xl font-semibold">{c.name}</h2>
            <GlassCard padding="none" className="divide-y divide-glass-border overflow-hidden">
              <AnimatePresence initial={false}>
                {list.map((r) => {
                  const is86 = optimistic86[r.item.id] ?? r.item.is86;
                  return (
                    <motion.div key={r.item.id} layout className={cn("flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center", is86 && "opacity-60")}>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={cn("font-medium", is86 && "line-through decoration-alert/70")}>{r.item.name}</p>
                          {is86 && <StatusBadge label="Rupture" tone="alert" pulse />}
                          {r.item.priceToConfirm && <StatusBadge label="Prix à confirmer" tone="warn" />}
                          {r.item.kind !== "plat" && <StatusBadge label={KIND_LABELS[r.item.kind]} tone="neutral" dot={false} />}
                          {r.item.excludedFromSetMenus && <StatusBadge label="Hors menus" tone="neutral" dot={false} />}
                          {r.item.isHomemade && <Leaf className="size-3.5 text-ok" aria-label="Fait maison" />}
                        </div>
                        {r.item.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{r.item.description}</p>}
                        {r.item.sides.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground/80">Accompagnement : {r.item.sides.join(", ")}</p>}
                        {r.item.options.length > 0 && (
                          <p className="mt-0.5 text-xs text-muted-foreground/80">{r.item.options[0].groupLabel} : {r.item.options.map((o) => o.label).join(" · ")}</p>
                        )}
                        <div className="mt-1.5"><AllergenList codes={r.item.allergens} compact /></div>
                      </div>

                      <div className="flex flex-col gap-1 sm:items-end">
                        {r.sizes.map((s) => (
                          <div key={s.sizeCode} className="flex items-center gap-3">
                            {s.sizeLabel && <span className="text-xs text-muted-foreground">{s.sizeLabel}</span>}
                            {r.item.kind === "vente_poids" ? (
                              <PriceTag dineInCents={r.item.prices.find((p) => p.mode === "au_kilo")?.priceCents ?? null} perKg size="sm" />
                            ) : s.priceSurPlaceCents == null ? (
                              <span className="text-xs text-muted-foreground italic">compris dans le menu</span>
                            ) : (
                              <PriceTag dineInCents={s.priceSurPlaceCents} takeawayCents={r.item.takeawayAvailable ? s.priceEmporterCents : null} size="sm" />
                            )}
                            {showCosts && s.foodCostPct != null && (
                              <span
                                title={`Coût matière ${formatCents(Math.round(s.costCents ?? 0))} HT — objectif ${formatPercent(s.foodCostTarget)}${s.overTarget ? ` — prix conseillé ${formatCents(s.suggestedPriceCents)}` : ""}`}
                                className={cn(
                                  "w-14 rounded-md px-1.5 py-0.5 text-center text-xs font-medium tabular",
                                  s.overTarget ? "bg-alert/15 text-alert" : "bg-ok/12 text-ok",
                                )}
                              >
                                {formatPercent(s.foodCostPct)}
                              </span>
                            )}
                          </div>
                        ))}
                        {!r.item.takeawayAvailable && r.item.kind !== "vente_poids" && (
                          <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Ban className="size-3" /> sur place uniquement</span>
                        )}
                        {r.item.kind === "vente_poids" && (
                          <span className="flex items-center gap-1 text-[11px] text-emporter"><ShoppingBag className="size-3" /> sur commande J+{r.item.minLeadDays ?? 7}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 sm:pl-3">
                        {can86 && (
                          <label className="flex items-center gap-2 text-xs text-muted-foreground" title="Rupture (86)">
                            86
                            <Switch checked={is86} disabled={pending} onCheckedChange={(v) => on86(r.item, v)} />
                          </label>
                        )}
                        {canEdit && (
                          <Button variant="ghost" size="icon-sm" onClick={() => setEditing(r)} aria-label={`Modifier ${r.item.name}`}>
                            <Pencil />
                          </Button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </GlassCard>
          </section>
        );
      })}

      {!visible.length && (
        <GlassCard>
          <EmptyState icon={Search} title="Aucun article" description="Aucun article ne correspond à ces filtres." />
        </GlassCard>
      )}

      {editing && (
        <ItemEditor
          row={editing}
          takeawayRuleCents={takeawayRuleCents}
          showCosts={showCosts}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function Chip({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors",
        active ? "border-cuisine/40 bg-cuisine/15 text-foreground" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
