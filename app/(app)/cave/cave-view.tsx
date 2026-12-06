"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, Check, Euro, GlassWater, Minus, PackagePlus, Percent, Plus, RefreshCw, Sparkles, Trash2, UtensilsCrossed, Wine as WineIcon,
} from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { DataTable, type Column } from "@/components/data/data-table";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCents, formatDate, formatDateTime } from "@/lib/format";
import {
  COLOR_META, KIND_LABELS, MOVEMENT_LABELS, REGIONS, advisedPrice, coefficient, draftDescription, glassEconomics, marginCents, openBottles, reorderLevel, reorderQty, wineStats,
  type Wine, type WineColor, type WineKind, type WineMovement,
} from "@/lib/cave/engine";
import { cn } from "@/lib/utils";
import { openBottleAction, saveWineAction, wineMoveAction } from "./actions";

interface Dish { id: string; name: string; category: string }
interface Props {
  wines: Wine[];
  movements: WineMovement[];
  dishes: Dish[];
  suppliers: { id: string; name: string }[];
  canEdit: boolean;
  showCosts: boolean;
  now: number;
}
type Tab = "cave" | "verre" | "accords" | "reassort";
const TARGET_COEF = 3;
const euros = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
const parseCents = (v: string) => (v.trim() === "" ? null : Math.round(Number(v.replace(",", ".")) * 100));
const wineLabel = (w: Wine) => `${w.name}${w.vintage ? ` ${w.vintage}` : ""}`;

export function CaveView(props: Props) {
  const { wines, movements, showCosts, now } = props;
  const [tab, setTab] = React.useState<Tab>("cave");
  const [editing, setEditing] = React.useState<Wine | "new" | null>(null);
  const stats = React.useMemo(() => new Map(wines.map((w) => [w.id, wineStats(w, movements, now)])), [wines, movements, now]);
  const value = wines.reduce((s, w) => s + Math.max(0, w.stock) * w.purchasePriceCents, 0);
  const bottles = wines.reduce((s, w) => s + Math.max(0, w.stock), 0);
  const toOrder = wines.filter((w) => reorderLevel(w) !== "ok");
  const coefs = wines.filter((w) => w.kind === "vin" || w.kind === "champagne").map(coefficient).filter((c): c is number => c != null);
  const avgCoef = coefs.length ? coefs.reduce((a, b) => a + b, 0) / coefs.length : null;
  const open = openBottles(wines, movements, now);

  const TABS: { key: Tab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { key: "cave", label: "Références", icon: WineIcon },
    { key: "verre", label: "Au verre", icon: GlassWater, badge: open.filter((o) => o.stale).length || undefined },
    { key: "accords", label: "Accords mets-vins", icon: UtensilsCrossed },
    { key: "reassort", label: "Réassort", icon: RefreshCw, badge: toOrder.length || undefined },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {showCosts ? (
          <KpiCard label="Valeur de la cave" value={value / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Euro} accent="cave" hint={`${bottles} bouteilles au prix d’achat HT`} />
        ) : (
          <KpiCard label="Bouteilles en cave" value={bottles} format={(v) => String(Math.round(v))} icon={WineIcon} accent="cave" />
        )}
        <KpiCard label="Références" value={wines.length} format={(v) => String(Math.round(v))} icon={WineIcon} accent="brand" hint={`${wines.filter((w) => w.soldByGlass).length} servies au verre`} />
        <KpiCard label="À réassortir" value={toOrder.length} format={(v) => String(Math.round(v))} icon={AlertTriangle} accent={toOrder.length ? "alert" : "ok"} hint={`${toOrder.filter((w) => w.stock <= 0).length} en rupture`} onClick={() => setTab("reassort")} />
        {showCosts ? (
          <KpiCard label="Coefficient moyen" value={avgCoef ?? 0} format={(v) => (avgCoef == null ? "—" : `× ${v.toFixed(2).replace(".", ",")}`)} icon={Percent} accent={avgCoef && avgCoef >= TARGET_COEF ? "ok" : "cuisine"} hint={`objectif × ${TARGET_COEF} sur l’achat HT`} />
        ) : (
          <KpiCard label="Bouteilles ouvertes" value={open.length} format={(v) => String(Math.round(v))} icon={GlassWater} accent="salle" onClick={() => setTab("verre")} />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Sections de la cave">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)} aria-current={tab === t.key ? "page" : undefined} className={cn("relative inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {tab === t.key && <motion.span layoutId="cave-tab" className="glass absolute inset-0 rounded-xl" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              <t.icon className={cn("relative size-4", tab === t.key && "text-cave")} />
              <span className="relative">{t.label}</span>
              {t.badge && <span className="relative rounded-full bg-warn px-1.5 text-[11px] font-bold text-black tabular">{t.badge}</span>}
            </button>
          ))}
        </nav>
        {props.canEdit && <Button size="sm" onClick={() => setEditing("new")}><Plus /> Nouvelle référence</Button>}
      </div>

      {tab === "cave" && <WineList {...props} stats={stats} onOpen={setEditing} />}
      {tab === "verre" && <ByGlass {...props} />}
      {tab === "accords" && <Pairings {...props} onOpen={setEditing} />}
      {tab === "reassort" && <Restock {...props} stats={stats} />}

      {editing && <WineDialog wine={editing === "new" ? null : editing} {...props} onClose={() => setEditing(null)} />}
    </div>
  );
}

// ================================================================== Liste
function WineList({ wines, showCosts, stats, onOpen }: Props & { stats: Map<string, ReturnType<typeof wineStats>>; onOpen: (w: Wine) => void }) {
  const [kind, setKind] = React.useState<"" | WineKind>("");
  const [color, setColor] = React.useState<"" | WineColor>("");
  const [region, setRegion] = React.useState("");
  const rows = wines.filter((w) => (!kind || w.kind === kind) && (!color || w.color === color) && (!region || w.region === region));
  const regions = [...new Set(wines.map((w) => w.region).filter(Boolean))] as string[];

  const columns: Column<Wine>[] = [
    {
      key: "name", header: "Référence", sortable: true, value: (w) => `${w.region} ${w.name}`,
      cell: (w) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="size-3 shrink-0 rounded-full border border-white/20" style={{ background: w.color ? COLOR_META[w.color].swatch : "var(--muted)" }} aria-label={w.color ? COLOR_META[w.color].label : KIND_LABELS[w.kind]} />
          <div className="min-w-0">
            <p className="truncate font-medium">{wineLabel(w)}</p>
            <p className="truncate text-xs text-muted-foreground">{[w.domain, w.appellation, w.region].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
      ),
    },
    {
      key: "stock", header: "Stock", align: "right", sortable: true, value: (w) => w.stock,
      cell: (w) => {
        const lvl = reorderLevel(w);
        const s = stats.get(w.id);
        return (
          <div className="text-right">
            <p className={cn("font-medium tabular", lvl === "rupture" && "text-alert", lvl === "bas" && "text-warn")}>{w.stock} btl</p>
            <p className="text-xs text-muted-foreground">{s?.coverDays != null ? `${s.coverDays} j` : "—"}{w.location ? ` · ${w.location}` : ""}</p>
          </div>
        );
      },
    },
    { key: "bottle", header: "Bouteille", align: "right", sortable: true, value: (w) => w.bottlePriceCents ?? 0, cell: (w) => <span className="tabular">{w.bottlePriceCents ? formatCents(w.bottlePriceCents) : "—"}</span> },
    { key: "glass", header: "Verre", align: "right", hideBelow: "sm", value: (w) => w.glassPriceCents ?? 0, cell: (w) => <span className="tabular">{w.glassPriceCents ? formatCents(w.glassPriceCents) : "—"}</span> },
    ...(showCosts
      ? ([
          { key: "purchase", header: "Achat HT", align: "right", hideBelow: "md", sortable: true, value: (w) => w.purchasePriceCents, cell: (w) => <span className="text-muted-foreground tabular">{formatCents(w.purchasePriceCents)}</span> },
          {
            key: "coef", header: "Coef.", align: "right", sortable: true, value: (w) => coefficient(w) ?? 0,
            cell: (w) => {
              const c = coefficient(w);
              return <span className={cn("tabular", c != null && c < 2.5 && "text-warn")}>{c == null ? "—" : `× ${c.toFixed(1).replace(".", ",")}`}</span>;
            },
          },
          { key: "rot", header: "Rotation", align: "right", hideBelow: "lg", sortable: true, value: (w) => stats.get(w.id)?.rotation ?? 0, cell: (w) => <span className="text-muted-foreground tabular">{stats.get(w.id)?.rotation != null ? `${stats.get(w.id)!.rotation!.toFixed(1).replace(".", ",")} / an` : "—"}</span> },
        ] as Column<Wine>[])
      : []),
  ];

  return (
    <GlassCard padding="none" className="overflow-hidden">
      <DataTable
        data={rows}
        columns={columns}
        rowKey={(w) => w.id}
        onRowClick={onOpen}
        pageSize={40}
        searchPlaceholder="Domaine, appellation, cépage…"
        initialSort={{ key: "name", dir: "asc" }}
        toolbar={
          <div className="flex flex-wrap gap-2">
            <NativeSelect className="w-auto" value={kind} onChange={(e) => setKind(e.target.value as WineKind | "")} aria-label="Type">
              <option value="">Tous les types</option>
              {Object.entries(KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </NativeSelect>
            <NativeSelect className="w-auto" value={color} onChange={(e) => setColor(e.target.value as WineColor | "")} aria-label="Couleur">
              <option value="">Toutes les couleurs</option>
              {Object.entries(COLOR_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </NativeSelect>
            <NativeSelect className="w-auto" value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Région">
              <option value="">Toutes les régions</option>
              {regions.map((r) => <option key={r}>{r}</option>)}
            </NativeSelect>
          </div>
        }
      />
    </GlassCard>
  );
}

// ================================================================== Au verre
function ByGlass({ wines, movements, now, showCosts }: Props) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [opening, setOpening] = React.useState("");
  const open = openBottles(wines, movements, now);
  const byGlass = wines.filter((w) => w.soldByGlass);
  const since = new Date(now - 30 * 86_400_000).toISOString();
  const lost30 = movements.filter((m) => m.type === "ouverture_verre" && m.createdAt >= since);
  const served = lost30.reduce((s, m) => s + (m.glassesSold ?? 0), 0);
  const lost = lost30.reduce((s, m) => s + (m.glassesLost ?? 0), 0);

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) {
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? "Erreur");
      toast.success(msg);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <GlassCard>
        <GlassCardHeader
          title="Bouteilles ouvertes"
          description={`30 derniers jours : ${served} verres servis, ${lost} perdus (${served + lost ? Math.round((lost / (served + lost)) * 100) : 0} %)`}
          icon={GlassWater}
          accent="cave"
          action={
            <div className="flex gap-2">
              <NativeSelect className="w-44" value={opening} onChange={(e) => setOpening(e.target.value)} aria-label="Ouvrir une bouteille">
                <option value="">Ouvrir une bouteille…</option>
                {byGlass.filter((w) => w.stock > 0).map((w) => <option key={w.id} value={w.id}>{wineLabel(w)}</option>)}
              </NativeSelect>
              <Button size="sm" disabled={!opening || pending} onClick={() => act(async () => { const r = await wineMoveAction(opening, "ouverture_verre", 1); setOpening(""); return r; }, "Bouteille ouverte")}><Plus /> Ouvrir</Button>
            </div>
          }
        />
        {open.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {open.map((o) => {
              const w = wines.find((x) => x.id === o.wineId);
              const left = Math.max(0, o.glasses - o.glassesSold - o.glassesLost);
              return (
                <div key={o.movementId} className={cn("rounded-xl border p-3", o.stale ? "border-warn/50 bg-warn/10" : "border-glass-border bg-glass")}>
                  <p className="truncate font-medium">{w ? wineLabel(w) : "?"}</p>
                  <p className="text-xs text-muted-foreground">Ouverte {o.ageDays ? `il y a ${o.ageDays} j` : "aujourd’hui"} · {formatDateTime(o.openedAt)}</p>
                  <div className="my-2 flex gap-1" aria-label={`${o.glassesSold} verres servis, ${o.glassesLost} perdus, ${left} restants`}>
                    {Array.from({ length: o.glasses }, (_, i) => (
                      <span key={i} className={cn("h-2 flex-1 rounded-full", i < o.glassesSold ? "bg-[var(--series-1)]" : i < o.glassesSold + o.glassesLost ? "bg-alert" : "bg-muted")} />
                    ))}
                  </div>
                  <p className="mb-2 text-xs">{left} verre{left > 1 ? "s" : ""} restant{left > 1 ? "s" : ""}{o.stale && <span className="text-warn"> · à écouler ou jeter</span>}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" disabled={pending || !left} onClick={() => act(() => openBottleAction(o.movementId, { served: 1 }), "Verre servi")}><Plus /> Verre servi</Button>
                    <Button size="sm" variant="outline" disabled={pending || !left} onClick={() => act(() => openBottleAction(o.movementId, { lost: 1 }), "Verre perdu noté")}><Minus /> Perte</Button>
                    {/* Bouteille vide : le reste a été servi (on ne coche pas chaque verre en plein service). La perte n'est jamais comptée d'office. */}
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => openBottleAction(o.movementId, { close: true, served: left }), "Bouteille terminée")}>Terminée</Button>
                    {o.stale && left > 0 && (
                      <Button size="sm" variant="ghost" className="text-alert" disabled={pending}
                        onClick={() => window.confirm(`Jeter les ${left} verre${left > 1 ? "s" : ""} restant${left > 1 ? "s" : ""} ? Ils seront comptés en perte.`) && act(() => openBottleAction(o.movementId, { close: true, lost: left }), `${left} verre${left > 1 ? "s" : ""} jeté${left > 1 ? "s" : ""}`)}>Jeter le reste</Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Aucune bouteille ouverte.</p>
        )}
      </GlassCard>

      {showCosts && (
        <GlassCard>
          <GlassCardHeader title="Rentabilité au verre" description="Recette HT d’une bouteille vendue entièrement au verre" icon={Percent} accent="ok" />
          <ul className="divide-y divide-glass-border text-sm">
            {byGlass.map((w) => {
              const e = glassEconomics(w);
              const bottle = coefficient(w);
              return (
                <li key={w.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 truncate">{wineLabel(w)}</span>
                  <span className="hidden text-xs text-muted-foreground sm:inline">{e?.glasses ?? "—"} verres de {w.glassCl} cl à {formatCents(w.glassPriceCents ?? 0)}</span>
                  <span className="w-20 text-right tabular">{e ? formatCents(e.revenueHtCents) : "—"}</span>
                  <span className={cn("w-24 text-right tabular", e?.coefficient && bottle && e.coefficient > bottle ? "text-ok" : "text-muted-foreground")}>{e?.coefficient ? `× ${e.coefficient.toFixed(1).replace(".", ",")}` : "—"}</span>
                </li>
              );
            })}
          </ul>
        </GlassCard>
      )}
    </div>
  );
}

// ================================================================== Accords
function Pairings({ wines, dishes, onOpen }: Props & { onOpen: (w: Wine) => void }) {
  const groups = [...new Set(dishes.map((d) => d.category))];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {groups.map((g) => (
        <GlassCard key={g}>
          <GlassCardHeader title={g} icon={UtensilsCrossed} accent="cuisine" />
          <ul className="space-y-3">
            {dishes.filter((d) => d.category === g).map((d) => {
              const ws = wines.filter((w) => w.pairings.includes(d.id));
              return (
                <li key={d.id}>
                  <p className="text-sm font-medium">{d.name}</p>
                  {ws.length ? (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {ws.map((w) => (
                        <button key={w.id} onClick={() => onOpen(w)} className="inline-flex items-center gap-1.5 rounded-full border border-glass-border bg-glass px-2.5 py-1 text-xs hover:border-cave/50">
                          <span className="size-2 rounded-full" style={{ background: w.color ? COLOR_META[w.color].swatch : "var(--muted)" }} />
                          {wineLabel(w)}{w.glassPriceCents ? <span className="text-muted-foreground">· verre {formatCents(w.glassPriceCents)}</span> : null}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">Pas encore d’accord proposé.</p>
                  )}
                </li>
              );
            })}
          </ul>
        </GlassCard>
      ))}
    </div>
  );
}

// ================================================================== Réassort
function Restock({ wines, suppliers, stats, showCosts, canEdit }: Props & { stats: Map<string, ReturnType<typeof wineStats>> }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const list = wines
    .map((w) => ({ w, s: stats.get(w.id)!, qty: reorderQty(w, stats.get(w.id)!) }))
    .filter((x) => reorderLevel(x.w) !== "ok" || x.qty > 0 && x.s.coverDays != null && x.s.coverDays < 21)
    .sort((a, b) => a.w.stock - b.w.stock);
  const bySupplier = [...new Set(list.map((x) => x.w.supplierId))];

  return (
    <div className="space-y-4">
      {list.length === 0 && <GlassCard><p className="text-sm text-muted-foreground">La cave est bien garnie : rien à commander.</p></GlassCard>}
      {bySupplier.map((sid) => {
        const rows = list.filter((x) => x.w.supplierId === sid);
        const total = rows.reduce((s, x) => s + x.qty * x.w.purchasePriceCents, 0);
        return (
          <GlassCard key={sid ?? "none"}>
            <GlassCardHeader title={suppliers.find((s) => s.id === sid)?.name ?? "Sans fournisseur"} description={showCosts ? `Commande proposée : ${formatCents(total)} HT` : undefined} icon={RefreshCw} accent="cave" />
            <ul className="divide-y divide-glass-border">
              {rows.map(({ w, s, qty }) => (
                <li key={w.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{wineLabel(w)}</span>
                  <StatusBadge label={w.stock <= 0 ? "Rupture" : `${w.stock} btl`} tone={w.stock <= 0 ? "alert" : "warn"} dot={false} />
                  <span className="text-xs text-muted-foreground">{s.sold} vendues / 90 j</span>
                  <span className="w-16 text-right font-medium tabular">+{qty}</span>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending || !qty}
                      onClick={() => start(async () => {
                        const res = await wineMoveAction(w.id, "achat", qty, "Réassort reçu");
                        if (!res.ok) return void toast.error(res.error);
                        toast.success(`${qty} bouteilles de ${w.name} entrées en cave`);
                        router.refresh();
                      })}
                    >
                      <PackagePlus /> Reçu
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </GlassCard>
        );
      })}
    </div>
  );
}

// ================================================================== Fiche
function WineDialog({ wine, dishes, suppliers, movements, canEdit, showCosts, onClose }: Props & { wine: Wine | null; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState(() => ({
    kind: wine?.kind ?? ("vin" as WineKind), name: wine?.name ?? "", domain: wine?.domain ?? "", appellation: wine?.appellation ?? "", region: wine?.region ?? "Bugey",
    vintage: wine?.vintage ? String(wine.vintage) : "", color: (wine?.color ?? "rouge") as WineColor | "", grapes: (wine?.grapes ?? []).join(", "),
    bottleCl: String(wine?.bottleCl ?? 75), glassCl: wine?.glassCl ? String(wine.glassCl) : "12", purchase: euros(wine?.purchasePriceCents ?? null), bottle: euros(wine?.bottlePriceCents ?? null),
    glass: euros(wine?.glassPriceCents ?? null), takeaway: euros(wine?.takeawayPriceCents ?? null), supplierId: wine?.supplierId ?? "", minStock: String(wine?.minStock ?? 6),
    stock: "", location: wine?.location ?? "", description: wine?.description ?? "", tastingNotes: wine?.tastingNotes ?? "", onList: wine?.onList ?? true,
    soldByGlass: wine?.soldByGlass ?? false, pairings: wine?.pairings ?? [],
  }));
  const [moveQty, setMoveQty] = React.useState("6");
  const history = wine ? movements.filter((m) => m.wineId === wine.id).slice(0, 8) : [];
  const draft: Wine = {
    id: wine?.id ?? "new", kind: v.kind, name: v.name, domain: v.domain, appellation: v.appellation, region: v.region, vintage: v.vintage ? Number(v.vintage) : null,
    color: v.color || null, grapes: v.grapes.split(",").map((g) => g.trim()).filter(Boolean), bottleCl: Number(v.bottleCl) || 75, glassCl: v.soldByGlass ? Number(v.glassCl) || 12 : null,
    purchasePriceCents: parseCents(v.purchase) ?? 0, bottlePriceCents: parseCents(v.bottle), glassPriceCents: v.soldByGlass ? parseCents(v.glass) : null, takeawayPriceCents: parseCents(v.takeaway),
    supplierId: v.supplierId || null, stock: wine?.stock ?? 0, minStock: Number(v.minStock) || 0, location: v.location, description: v.description, tastingNotes: v.tastingNotes,
    onList: v.onList, soldByGlass: v.soldByGlass, usedInMenuItemId: wine?.usedInMenuItemId ?? null, pairings: v.pairings, active: true,
  };
  const coef = coefficient(draft);
  const margin = marginCents(draft);

  function save() {
    start(async () => {
      const { id: _id, stock: _stock, active: _active, ...rest } = draft;
      void _id; void _stock; void _active;
      const res = await saveWineAction({ ...rest, id: wine?.id, stock: wine ? undefined : Number(v.stock) || 0, domain: v.domain || undefined, appellation: v.appellation || undefined, location: v.location || undefined, description: v.description || undefined, tastingNotes: v.tastingNotes || undefined });
      if (!res.ok) return void toast.error(res.error);
      toast.success(wine ? "Référence mise à jour" : "Référence ajoutée");
      onClose();
      router.refresh();
    });
  }

  function move(type: "achat" | "vente_bouteille" | "casse") {
    if (!wine) return;
    start(async () => {
      const res = await wineMoveAction(wine.id, type, Number(moveQty) || 1);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${MOVEMENT_LABELS[type]} enregistré${type === "casse" ? "e" : ""}`);
      onClose();
      router.refresh();
    });
  }

  const ro = !canEdit;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{wine ? wineLabel(wine) : "Nouvelle référence"}</DialogTitle>
          <DialogDescription>{wine ? `${wine.stock} bouteille${wine.stock > 1 ? "s" : ""} en cave${wine.location ? ` · ${wine.location}` : ""}` : "Vin, champagne ou autre boisson de la carte."}</DialogDescription>
        </DialogHeader>
        <fieldset disabled={ro} className="grid gap-3 sm:grid-cols-6">
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-kind">Type</Label>
            <NativeSelect id="w-kind" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as WineKind })}>{Object.entries(KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect>
          </div>
          <div className="space-y-1 sm:col-span-4"><Label htmlFor="w-name">Cuvée</Label><Input id="w-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-3"><Label htmlFor="w-domain">Domaine</Label><Input id="w-domain" value={v.domain} onChange={(e) => setV({ ...v, domain: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-3"><Label htmlFor="w-app">Appellation</Label><Input id="w-app" value={v.appellation} onChange={(e) => setV({ ...v, appellation: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-region">Région</Label>
            <NativeSelect id="w-region" value={v.region} onChange={(e) => setV({ ...v, region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</NativeSelect>
          </div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-color">Couleur</Label>
            <NativeSelect id="w-color" value={v.color} onChange={(e) => setV({ ...v, color: e.target.value as WineColor | "" })}><option value="">—</option>{Object.entries(COLOR_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</NativeSelect>
          </div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-vintage">Millésime</Label><Input id="w-vintage" inputMode="numeric" value={v.vintage} onChange={(e) => setV({ ...v, vintage: e.target.value })} placeholder="NM" /></div>
          <div className="space-y-1 sm:col-span-4"><Label htmlFor="w-grapes">Cépages</Label><Input id="w-grapes" value={v.grapes} onChange={(e) => setV({ ...v, grapes: e.target.value })} placeholder="Gamay, Pinot noir" /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-sup">Fournisseur</Label>
            <NativeSelect id="w-sup" value={v.supplierId} onChange={(e) => setV({ ...v, supplierId: e.target.value })}><option value="">—</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</NativeSelect>
          </div>
          {showCosts && <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-purchase">Achat HT (€)</Label><Input id="w-purchase" inputMode="decimal" value={v.purchase} onChange={(e) => setV({ ...v, purchase: e.target.value })} /></div>}
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-bottle">Bouteille TTC (€)</Label><Input id="w-bottle" inputMode="decimal" value={v.bottle} onChange={(e) => setV({ ...v, bottle: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-take">À emporter TTC (€)</Label><Input id="w-take" inputMode="decimal" value={v.takeaway} onChange={(e) => setV({ ...v, takeaway: e.target.value })} /></div>
          {showCosts && (
            <p className="text-xs text-muted-foreground sm:col-span-6">
              Coefficient {coef ? `× ${coef.toFixed(2).replace(".", ",")}` : "—"} · marge {margin != null ? formatCents(margin) : "—"} HT par bouteille
              {draft.purchasePriceCents > 0 && <> · prix conseillé à × {TARGET_COEF} : <button type="button" className="underline underline-offset-2" onClick={() => setV({ ...v, bottle: euros(advisedPrice(draft.purchasePriceCents, TARGET_COEF)) })}>{formatCents(advisedPrice(draft.purchasePriceCents, TARGET_COEF))}</button></>}
            </p>
          )}
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={v.soldByGlass} onCheckedChange={(c) => setV({ ...v, soldByGlass: c })} /> Servi au verre</label>
          {v.soldByGlass && (
            <>
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-gcl">Verre (cl)</Label><Input id="w-gcl" inputMode="numeric" value={v.glassCl} onChange={(e) => setV({ ...v, glassCl: e.target.value })} /></div>
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-glass">Prix du verre TTC (€)</Label><Input id="w-glass" inputMode="decimal" value={v.glass} onChange={(e) => setV({ ...v, glass: e.target.value })} /></div>
            </>
          )}
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-min">Stock minimum (btl)</Label><Input id="w-min" inputMode="numeric" value={v.minStock} onChange={(e) => setV({ ...v, minStock: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-loc">Emplacement</Label><Input id="w-loc" value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} placeholder="Casier A1" /></div>
          {!wine && <div className="space-y-1 sm:col-span-2"><Label htmlFor="w-stock">Stock initial (btl)</Label><Input id="w-stock" inputMode="numeric" value={v.stock} onChange={(e) => setV({ ...v, stock: e.target.value })} /></div>}
          <label className="flex items-center gap-2 text-sm sm:col-span-6"><Switch checked={v.onList} onCheckedChange={(c) => setV({ ...v, onList: c })} /> Affiché sur la carte des vins</label>
          <div className="space-y-1 sm:col-span-6"><Label htmlFor="w-notes">Notes de dégustation</Label><Input id="w-notes" value={v.tastingNotes} onChange={(e) => setV({ ...v, tastingNotes: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-6">
            <div className="flex items-center justify-between">
              <Label htmlFor="w-desc">Description pour la carte</Label>
              <button type="button" className="inline-flex items-center gap-1 text-xs text-cave hover:underline" onClick={() => setV({ ...v, description: draftDescription(draft, dishes.filter((d) => v.pairings.includes(d.id)).map((d) => d.name)) })}>
                <Sparkles className="size-3" /> Proposer une description
              </button>
            </div>
            <Textarea id="w-desc" rows={3} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} placeholder="Texte court affiché sur la carte des vins" />
          </div>
          <div className="space-y-1 sm:col-span-6">
            <Label>Accords mets-vins</Label>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
              {dishes.map((d) => {
                const on = v.pairings.includes(d.id);
                return (
                  <button key={d.id} type="button" aria-pressed={on} onClick={() => setV({ ...v, pairings: on ? v.pairings.filter((x) => x !== d.id) : [...v.pairings, d.id] })} className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "border-cave/50 bg-cave/20 text-foreground" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground")}>
                    {d.name}
                  </button>
                );
              })}
            </div>
          </div>
        </fieldset>

        {wine && (
          <div className="space-y-3 rounded-xl border border-glass-border bg-glass p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="w-mq" className="mr-1">Mouvement</Label>
              <Input id="w-mq" inputMode="numeric" className="w-20 text-right tabular" value={moveQty} onChange={(e) => setMoveQty(e.target.value)} />
              <span className="text-sm text-muted-foreground">bouteille(s)</span>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => move("achat")}><PackagePlus /> Entrée</Button>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => move("vente_bouteille")}><Check /> Vente</Button>
              <Button size="sm" variant="outline" disabled={pending} className="text-alert" onClick={() => move("casse")}><Trash2 /> Casse</Button>
            </div>
            {history.length > 0 && (
              <ul className="space-y-1 text-xs text-muted-foreground">
                {history.map((m) => (
                  <li key={m.id} className="flex justify-between gap-2">
                    <span>{formatDate(m.createdAt)} · {MOVEMENT_LABELS[m.type]}{m.type === "ouverture_verre" && m.glassesSold != null ? ` (${m.glassesSold} verres)` : ""}{m.note ? ` · ${m.note}` : ""}</span>
                    <span className={cn("tabular", m.quantity > 0 ? "text-ok" : "")}>{m.quantity > 0 ? "+" : ""}{m.quantity}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Fermer</Button>
          {canEdit && <Button onClick={save} disabled={pending || !v.name.trim()}><Check /> Enregistrer</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
