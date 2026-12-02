import { LayoutList, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getCarte, getCarteSettings } from "@/lib/data/carte";
import { createCostEngine } from "@/lib/carte/costing";
import { GlassCard, GlassCardHeader } from "@/components/glass";
import { PriceTag } from "@/components/carte/price-tag";
import { StatusBadge } from "@/components/data/status-badge";
import { formatCents, formatDate, formatMenuPrice, formatPercent } from "@/lib/format";
import { SERVICE_LABELS, SIZE_LABELS } from "@/lib/carte/labels";
import type { CarteData, SetMenu, SetMenuStepChoice } from "@/lib/carte/types";
import { cn } from "@/lib/utils";

export const metadata = { title: "Carte — menus" };

function choiceLabel(carte: CarteData, ch: SetMenuStepChoice) {
  if (ch.labelOverride) return ch.labelOverride;
  if (ch.menuItemId) {
    const it = carte.items.find((i) => i.id === ch.menuItemId);
    const size = ch.sizeCode !== "unique" ? ` (${SIZE_LABELS[ch.sizeCode].toLowerCase()})` : "";
    return (it?.name ?? "?") + size;
  }
  const cat = carte.categories.find((c) => c.id === ch.categoryId);
  return `Au choix : ${cat?.name.toLowerCase() ?? "catégorie"}`;
}

export default async function MenusPage() {
  const user = await requireUser("carte");
  const [carte, settings] = await Promise.all([getCarte(), getCarteSettings()]);
  const engine = createCostEngine(carte, { globalFoodCostTarget: settings.foodCostTarget });
  const showCosts = user.role === "gerant" || user.role === "chef";
  const today = new Date().toISOString().slice(0, 10);
  const currentWeek = carte.weeklySpecials.find((w) => w.status === "publiee" && w.validFrom <= today && w.validTo >= today);

  const menus = carte.setMenus
    .filter((m) => m.active && (m.kind !== "formule_suggestion" || m.weeklySpecialId === currentWeek?.id))
    .sort((a, b) => a.position - b.position);

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      {menus.map((m) => (
        <MenuCard key={m.id} menu={m} carte={carte} costs={showCosts ? engine.setMenuCost(m) : null} target={settings.foodCostTarget} />
      ))}
      {currentWeek && (
        <p className="text-sm text-muted-foreground xl:col-span-2">
          Formules de la semaine valables du {formatDate(currentWeek.validFrom)} au {formatDate(currentWeek.validTo)}, uniquement le midi.
        </p>
      )}
    </div>
  );
}

function MenuCard({
  menu,
  carte,
  costs,
  target,
}: {
  menu: SetMenu;
  carte: CarteData;
  costs: ReturnType<ReturnType<typeof createCostEngine>["setMenuCost"]> | null;
  target: number;
}) {
  const steps = [...menu.steps].sort((a, b) => a.position - b.position);
  return (
    <GlassCard accent="cuisine">
      <GlassCardHeader
        icon={menu.kind === "formule_suggestion" ? Sparkles : LayoutList}
        accent={menu.kind === "formule_suggestion" ? "brand" : "cuisine"}
        title={<span className="font-serif text-lg">{menu.name}</span>}
        description={[
          menu.services.map((s) => SERVICE_LABELS[s]).join(" & "),
          menu.maxAge ? `jusqu'à ${menu.maxAge} ans` : null,
          menu.takeawayAvailable ? "sur place & à emporter" : "sur place",
        ].filter(Boolean).join(" · ")}
        action={menu.kind === "formule_suggestion" ? <StatusBadge label="Semaine" tone="brand" /> : undefined}
      />
      {menu.description && <p className="-mt-2 mb-3 text-sm text-muted-foreground">{menu.description}</p>}

      <div className="mb-4 flex flex-wrap gap-2">
        {menu.variants.map((v) => (
          <div key={v.id} className="rounded-xl border border-glass-border bg-glass px-3 py-2">
            <p className="text-xs text-muted-foreground">{v.label}</p>
            <PriceTag dineInCents={v.priceSurPlaceCents} takeawayCents={menu.takeawayAvailable ? v.priceEmporterCents : undefined} size="md" />
            {menu.takeawayAvailable && v.priceEmporterCents == null && <p className="text-[11px] text-warn">prix à emporter à définir</p>}
          </div>
        ))}
      </div>

      <ol className="space-y-3">
        {steps.map((st, i) => (
          <li key={st.id} className="flex gap-3">
            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-cuisine/15 text-xs font-semibold text-cuisine">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{st.label}</p>
              <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
                {st.choices.map((ch) => {
                  const it = ch.menuItemId ? carte.items.find((x) => x.id === ch.menuItemId) : undefined;
                  return (
                    <li key={ch.id} className={cn(it?.is86 && "line-through opacity-60")}>
                      {choiceLabel(carte, ch)}
                      {ch.surchargeCents > 0 && <span className="ml-1 text-cuisine">+{formatMenuPrice(ch.surchargeCents)} €</span>}
                      {it?.is86 && <span className="ml-1 text-xs text-alert no-underline">rupture</span>}
                    </li>
                  );
                })}
              </ul>
              {menu.variants.some((v) => v.stepIds && !v.stepIds.includes(st.id)) && (
                <p className="mt-0.5 text-[11px] text-muted-foreground/70">
                  Uniquement : {menu.variants.filter((v) => !v.stepIds || v.stepIds.includes(st.id)).map((v) => v.label).join(", ")}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>

      {menu.supplements.length > 0 && (
        <div className="mt-4 rounded-xl border border-dashed border-glass-border p-3">
          <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Suppléments</p>
          <ul className="space-y-0.5 text-sm">
            {menu.supplements.map((s) => {
              const it = carte.items.find((x) => x.id === s.menuItemId);
              const step = menu.steps.find((x) => x.id === s.replacesStepId);
              return (
                <li key={s.id}>
                  {it?.name} <span className="text-cuisine">+{formatMenuPrice(s.surchargeCents)} €</span>
                  {step && <span className="text-xs text-muted-foreground"> — remplace « {step.label} »</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {costs && (
        <div className="mt-4 grid gap-2 border-t border-glass-border pt-3">
          {costs.map((c) => (
            <div key={c.variant.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">Coût théorique {menu.variants.length > 1 ? `— ${c.variant.label}` : ""}</span>
              <span className="flex items-center gap-2 tabular">
                <span title="moyenne des choix">{formatCents(Math.round(c.avgCostCents))}</span>
                <span className="text-xs text-muted-foreground">({formatCents(Math.round(c.minCostCents))} – {formatCents(Math.round(c.maxCostCents))})</span>
                <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium", c.foodCostPct > target ? "bg-alert/15 text-alert" : "bg-ok/12 text-ok")}>
                  {formatPercent(c.foodCostPct)}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}
