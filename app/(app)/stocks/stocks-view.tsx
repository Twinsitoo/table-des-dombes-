"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, ChevronDown, ClipboardCheck, ClipboardList, Euro, PackageCheck, PackageMinus, Save, Trash2, TrendingDown, TrendingUp, Truck, Users, Warehouse,
} from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { DataTable, type Column } from "@/components/data/data-table";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Role } from "@/lib/auth/roles";
import type { Supplier } from "@/lib/carte/types";
import { formatCents, formatDate, formatDateTime } from "@/lib/format";
import {
  STOCK_STATUS, WASTE_REASONS, fmtQty, inventoryVariance, priceTrend, wasteSummary,
  type GoodsReceipt, type Inventory, type LotDlc, type Need, type OrderSuggestion, type PricePoint, type PurchaseOrder, type StockItem, type WasteLog, type WasteReason,
} from "@/lib/stocks/engine";
import { cn } from "@/lib/utils";
import { countInventoryAction, startInventoryAction, stockSettingsAction, validateInventoryAction, wasteAction } from "./actions";
import { OrdersTab, ReceiptsTab, SuppliersTab } from "./achats-tabs";

export type StocksTab = "stock" | "commandes" | "receptions" | "pertes" | "inventaire" | "fournisseurs";

export interface StocksViewProps {
  initialTab: StocksTab;
  role: Role;
  showCosts: boolean;
  today: string;
  items: StockItem[];
  suppliers: Supplier[];
  orders: PurchaseOrder[];
  receipts: GoodsReceipt[];
  waste: WasteLog[];
  inventories: Inventory[];
  prices: PricePoint[];
  suggestions: OrderSuggestion[];
  needs: (Need & { label: string })[];
  dlc: LotDlc[];
}

const TABS: { key: StocksTab; label: string; icon: React.ComponentType<{ className?: string }>; roles?: Role[] }[] = [
  { key: "stock", label: "Stock", icon: Warehouse },
  { key: "commandes", label: "Commandes", icon: ClipboardList, roles: ["gerant", "chef"] },
  { key: "receptions", label: "Réceptions", icon: Truck },
  { key: "pertes", label: "Pertes", icon: PackageMinus },
  { key: "inventaire", label: "Inventaire", icon: ClipboardCheck },
  { key: "fournisseurs", label: "Fournisseurs", icon: Users, roles: ["gerant", "chef"] },
];

export function StocksView(props: StocksViewProps) {
  const [tab, setTab] = React.useState<StocksTab>(props.initialTab);
  const { items, orders, waste, showCosts } = props;
  const value = items.reduce((s, i) => s + i.valueCents, 0);
  const low = items.filter((i) => i.status !== "ok");
  const openPo = orders.filter((o) => ["a_valider", "envoye", "partiel"].includes(o.status));
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const waste30 = waste.filter((w) => w.loggedAt >= since30).reduce((s, w) => s + w.costCents, 0);

  function go(t: StocksTab) {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("onglet", t);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {showCosts ? (
          <KpiCard label="Valeur du stock" value={value / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Euro} accent="cuisine" hint={`${items.length} articles, prix d’achat HT`} />
        ) : (
          <KpiCard label="Articles suivis" value={items.length} format={(v) => String(Math.round(v))} icon={Warehouse} accent="cuisine" />
        )}
        <KpiCard label="Sous le seuil" value={low.length} format={(v) => String(Math.round(v))} icon={AlertTriangle} accent={low.length ? "alert" : "ok"} hint={`${low.filter((i) => i.status === "rupture").length} en rupture`} onClick={() => go("stock")} />
        <KpiCard label="Commandes en cours" value={openPo.length} format={(v) => String(Math.round(v))} icon={ClipboardList} accent="salle" hint={`${orders.filter((o) => o.status === "a_valider").length} à valider`} onClick={() => go(props.role === "commis" ? "receptions" : "commandes")} />
        {showCosts ? (
          <KpiCard label="Pertes sur 30 jours" value={waste30 / 100} format={(v) => formatCents(Math.round(v * 100))} icon={PackageMinus} accent="emporter" hint="coût matière jeté" onClick={() => go("pertes")} />
        ) : (
          <KpiCard label="DLC proches" value={props.dlc.length} format={(v) => String(Math.round(v))} icon={AlertTriangle} accent={props.dlc.length ? "alert" : "ok"} hint="dans les 3 jours" />
        )}
      </div>

      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Sections des stocks">
        {TABS.filter((t) => !t.roles || t.roles.includes(props.role)).map((t) => (
          <button
            key={t.key}
            onClick={() => go(t.key)}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn("relative inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {tab === t.key && <motion.span layoutId="stocks-tab" className="glass absolute inset-0 rounded-xl" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
            <t.icon className={cn("relative size-4", tab === t.key && "text-cuisine")} />
            <span className="relative">{t.label}</span>
            {t.key === "commandes" && props.suggestions.length > 0 && <span className="relative rounded-full bg-warn px-1.5 text-[11px] font-bold text-black tabular">{props.suggestions.length}</span>}
          </button>
        ))}
      </nav>

      {tab === "stock" && <StockTab {...props} />}
      {tab === "commandes" && <OrdersTab {...props} />}
      {tab === "receptions" && <ReceiptsTab {...props} />}
      {tab === "pertes" && <WasteTab {...props} />}
      {tab === "inventaire" && <InventoryTab {...props} />}
      {tab === "fournisseurs" && <SuppliersTab {...props} />}
    </div>
  );
}

// ================================================================== Stock
function StockTab({ items, suppliers, prices, showCosts, dlc, role }: StocksViewProps) {
  const [zone, setZone] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [editing, setEditing] = React.useState<StockItem | null>(null);
  const zones = [...new Set(items.map((i) => i.zone))].sort((a, b) => a.localeCompare(b, "fr"));
  const supplierName = (id: string | null) => suppliers.find((s) => s.id === id)?.name ?? "—";
  const trend = (id: string) => priceTrend(prices.filter((p) => p.ingredientId === id));
  const rows = items.filter((i) => (!zone || i.zone === zone) && (!status || i.status === status));

  const columns: Column<StockItem>[] = [
    {
      key: "name", header: "Article", sortable: true, value: (r) => r.name,
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{r.name}</p>
          <p className="truncate text-xs text-muted-foreground">{r.category} · {r.zone}</p>
        </div>
      ),
    },
    {
      key: "stock", header: "Stock", sortable: true, align: "right", value: (r) => r.stock,
      cell: (r) => (
        <div className="text-right">
          <p className={cn("font-medium tabular", r.status === "rupture" && "text-alert", r.status === "bas" && "text-warn")}>{fmtQty(r.stock, r.unit)}</p>
          <div className="ml-auto mt-1 h-1 w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className={cn("h-full rounded-full", r.status === "ok" ? "bg-ok" : r.status === "bas" ? "bg-warn" : "bg-alert")} style={{ width: `${Math.min(100, r.min ? (r.stock / (r.min * 2)) * 100 : 100)}%` }} />
          </div>
        </div>
      ),
    },
    { key: "min", header: "Seuil", align: "right", hideBelow: "sm", value: (r) => r.min, cell: (r) => <span className="text-muted-foreground tabular">{fmtQty(r.min, r.unit)}</span> },
    { key: "status", header: "État", value: (r) => r.status, cell: (r) => <StatusBadge label={STOCK_STATUS[r.status].label} tone={STOCK_STATUS[r.status].tone} /> },
    ...(showCosts
      ? ([
          {
            key: "price", header: "Prix d’achat", align: "right", hideBelow: "md", sortable: true, value: (r) => r.unitCostCents,
            cell: (r) => {
              const t = r.kind === "ingredient" ? trend(r.id) : null;
              return (
                <div className="text-right tabular">
                  <p>{formatCents(r.unitCostCents)}<span className="text-xs text-muted-foreground"> / {r.unit === "piece" ? "pce" : r.unit}</span></p>
                  {t != null && Math.abs(t) >= 0.02 && (
                    <p className={cn("text-xs", t > 0 ? "text-alert" : "text-ok")}>
                      {t > 0 ? <TrendingUp className="mr-0.5 inline size-3" /> : <TrendingDown className="mr-0.5 inline size-3" />}
                      {t > 0 ? "+" : ""}{Math.round(t * 100)} % / 5 mois
                    </p>
                  )}
                </div>
              );
            },
          },
          { key: "value", header: "Valeur", align: "right", hideBelow: "lg", sortable: true, value: (r) => r.valueCents, cell: (r) => <span className="tabular">{formatCents(r.valueCents)}</span> },
        ] as Column<StockItem>[])
      : []),
    { key: "supplier", header: "Fournisseur", hideBelow: "lg", value: (r) => supplierName(r.supplierId), cell: (r) => <span className="text-xs text-muted-foreground">{supplierName(r.supplierId)}</span> },
  ];

  return (
    <div className="space-y-5">
      {dlc.length > 0 && <DlcStrip dlc={dlc} />}
      <GlassCard padding="none" className="overflow-hidden">
        <DataTable
          data={rows}
          columns={columns}
          rowKey={(r) => `${r.kind}:${r.id}`}
          searchPlaceholder="Rechercher un article…"
          pageSize={25}
          initialSort={{ key: "stock", dir: "asc" }}
          onRowClick={role === "commis" ? undefined : setEditing}
          toolbar={
            <div className="flex flex-wrap gap-2">
              <NativeSelect className="w-auto" value={zone} onChange={(e) => setZone(e.target.value)} aria-label="Zone de stockage">
                <option value="">Toutes les zones</option>
                {zones.map((z) => <option key={z}>{z}</option>)}
              </NativeSelect>
              <NativeSelect className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="État du stock">
                <option value="">Tous les états</option>
                <option value="rupture">Rupture</option>
                <option value="bas">Sous le seuil</option>
                <option value="ok">OK</option>
              </NativeSelect>
            </div>
          }
        />
      </GlassCard>
      {editing && <StockItemDialog item={editing} suppliers={suppliers} zones={zones} prices={prices} showCosts={showCosts} onClose={() => setEditing(null)} />}
    </div>
  );
}

function StockItemDialog({ item, suppliers, zones, prices, showCosts, onClose }: { item: StockItem; suppliers: Supplier[]; zones: string[]; prices: PricePoint[]; showCosts: boolean; onClose: () => void }) {
  const router = useRouter();
  const [min, setMin] = React.useState(String(item.min));
  const [zone, setZone] = React.useState(item.zone);
  const [supplierId, setSupplierId] = React.useState(item.supplierId ?? "");
  const [pending, start] = React.useTransition();
  const history = prices.filter((p) => p.ingredientId === item.id).sort((a, b) => a.date.localeCompare(b.date));
  const max = Math.max(1, ...history.map((h) => h.priceCents));

  function save() {
    start(async () => {
      const res = await stockSettingsAction(item.kind, item.id, { min: Number(min.replace(",", ".")) || 0, zone: item.kind === "ingredient" ? zone : undefined, supplierId: supplierId || null });
      if (!res.ok) return void toast.error(res.error);
      toast.success("Article mis à jour");
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{item.name}</DialogTitle>
          <DialogDescription>Stock actuel : {fmtQty(item.stock, item.unit)}{showCosts && ` · ${formatCents(item.valueCents)}`}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="si-min">Seuil minimum ({item.unit === "piece" ? "pièces" : item.unit})</Label>
              <Input id="si-min" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} />
            </div>
            {item.kind === "ingredient" && (
              <div className="space-y-1">
                <Label htmlFor="si-zone">Zone</Label>
                <Input id="si-zone" list="si-zones" value={zone} onChange={(e) => setZone(e.target.value)} />
                <datalist id="si-zones">{zones.map((z) => <option key={z} value={z} />)}</datalist>
              </div>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="si-sup">Fournisseur habituel</Label>
            <NativeSelect id="si-sup" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">—</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </NativeSelect>
          </div>
          {showCosts && history.length > 1 && (
            <div>
              <Label className="mb-2 block">Historique du prix d’achat</Label>
              <div className="flex h-24 items-end gap-1.5" role="img" aria-label={`Prix de ${formatCents(history[0].priceCents)} à ${formatCents(history[history.length - 1].priceCents)}`}>
                {history.map((h, i) => (
                  <div key={i} className="group relative flex flex-1 flex-col items-center justify-end gap-1">
                    <span className="text-[10px] text-muted-foreground tabular opacity-0 transition-opacity group-hover:opacity-100">{formatCents(h.priceCents)}</span>
                    <div className="w-full rounded-t bg-[var(--series-1)]" style={{ height: `${(h.priceCents / max) * 64}px` }} />
                    <span className="text-[10px] text-muted-foreground">{formatDate(h.date).slice(0, 5)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={save} disabled={pending}><Save /> Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Pertes
function WasteTab({ items, waste, showCosts }: StocksViewProps) {
  const router = useRouter();
  const [itemKey, setItemKey] = React.useState("");
  const [quantity, setQuantity] = React.useState("");
  const [reason, setReason] = React.useState<WasteReason>("dlc_depassee");
  const [note, setNote] = React.useState("");
  const [pending, start] = React.useTransition();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const recent = waste.filter((w) => w.loggedAt >= since);
  const sum = wasteSummary(recent);
  const item = items.find((i) => `${i.kind}:${i.id}` === itemKey);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return void toast.error("Choisissez un article.");
    start(async () => {
      const res = await wasteAction({ itemId: item.id, kind: item.kind, quantity: Number(quantity.replace(",", ".")), reason, note: note || undefined });
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Perte enregistrée : ${item.name}`);
      setQuantity("");
      setNote("");
      router.refresh();
    });
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="space-y-5">
        <GlassCard>
          <GlassCardHeader title="Déclarer une perte" description="Le stock est décrémenté, le coût est tracé" icon={Trash2} accent="alert" />
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="w-item">Article</Label>
              <NativeSelect id="w-item" value={itemKey} onChange={(e) => setItemKey(e.target.value)}>
                <option value="">Choisir…</option>
                {[...items].sort((a, b) => a.name.localeCompare(b.name, "fr")).map((i) => <option key={`${i.kind}:${i.id}`} value={`${i.kind}:${i.id}`}>{i.name}</option>)}
              </NativeSelect>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="w-qty">Quantité {item ? `(${item.unit === "piece" ? "pièces" : item.unit})` : ""}</Label>
                <Input id="w-qty" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="0,5" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="w-reason">Motif</Label>
                <NativeSelect id="w-reason" value={reason} onChange={(e) => setReason(e.target.value as WasteReason)}>
                  {Object.entries(WASTE_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </NativeSelect>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="w-note">Commentaire</Label>
              <Textarea id="w-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Facultatif" />
            </div>
            {item && showCosts && Number(quantity.replace(",", ".")) > 0 && (
              <p className="text-sm text-muted-foreground">Coût estimé : <strong className="text-foreground">{formatCents(Math.round(Number(quantity.replace(",", ".")) * item.unitCostCents))}</strong></p>
            )}
            <Button type="submit" className="w-full" disabled={pending}><PackageMinus /> Enregistrer la perte</Button>
          </form>
        </GlassCard>
        {showCosts && (
          <GlassCard>
            <GlassCardHeader title="30 derniers jours" description={`${formatCents(sum.totalCents)} de matière perdue`} icon={PackageMinus} accent="emporter" />
            <ul className="space-y-2">
              {sum.byReason.map((r) => (
                <li key={r.reason} className="text-sm">
                  <div className="flex justify-between"><span>{r.label}</span><span className="tabular">{formatCents(r.costCents)}</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[var(--series-2)]" style={{ width: `${(r.costCents / Math.max(1, sum.totalCents)) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
            {sum.topItems.length > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">Le plus jeté : {sum.topItems.slice(0, 3).map((t) => `${t.label} (${formatCents(t.costCents)})`).join(", ")}</p>
            )}
          </GlassCard>
        )}
      </div>
      <GlassCard padding="none" className="overflow-hidden">
        <DataTable
          data={waste}
          rowKey={(r) => r.id}
          searchPlaceholder="Rechercher une perte…"
          initialSort={{ key: "date", dir: "desc" }}
          columns={[
            { key: "date", header: "Date", sortable: true, value: (r) => r.loggedAt, cell: (r) => <span className="text-xs text-muted-foreground tabular">{formatDateTime(r.loggedAt)}</span> },
            { key: "label", header: "Article", value: (r) => r.label, cell: (r) => <div><p className="font-medium">{r.label}</p>{r.note && <p className="text-xs text-muted-foreground">{r.note}</p>}</div> },
            { key: "qty", header: "Quantité", align: "right", value: (r) => r.quantity, cell: (r) => <span className="tabular">{fmtQty(r.quantity, r.unit)}</span> },
            { key: "reason", header: "Motif", hideBelow: "sm", value: (r) => WASTE_REASONS[r.reason], cell: (r) => <StatusBadge label={WASTE_REASONS[r.reason]} tone={r.reason === "dlc_depassee" ? "warn" : r.reason === "retour_client" ? "alert" : "neutral"} dot={false} /> },
            ...(showCosts ? [{ key: "cost", header: "Coût", align: "right" as const, sortable: true, value: (r: WasteLog) => r.costCents, cell: (r: WasteLog) => <span className="tabular">{formatCents(r.costCents)}</span> }] : []),
            { key: "by", header: "Par", hideBelow: "lg", value: (r) => r.loggedBy ?? "", cell: (r) => <span className="text-xs text-muted-foreground">{r.loggedBy}</span> },
          ]}
        />
      </GlassCard>
    </div>
  );
}

// ================================================================== Inventaire
function InventoryTab({ items, inventories, showCosts, role }: StocksViewProps) {
  const router = useRouter();
  const [zone, setZone] = React.useState("");
  const [pending, start] = React.useTransition();
  const zones = [...new Set(items.map((i) => i.zone))].sort((a, b) => a.localeCompare(b, "fr"));
  const current = inventories.find((i) => i.status === "en_cours");
  const done = inventories.filter((i) => i.status === "valide");

  return (
    <div className="space-y-5">
      {current ? (
        <CountSheet key={current.id} inventory={current} showCosts={showCosts} canValidate={role !== "commis"} />
      ) : (
        <GlassCard>
          <GlassCardHeader title="Nouvel inventaire" description="Comptez sur tablette ou smartphone, zone par zone ; les écarts sont valorisés à la validation" icon={ClipboardCheck} accent="cuisine" />
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1 space-y-1">
              <Label htmlFor="inv-zone">Zone</Label>
              <NativeSelect id="inv-zone" value={zone} onChange={(e) => setZone(e.target.value)}>
                <option value="">Inventaire complet ({items.length} articles)</option>
                {zones.map((z) => <option key={z} value={z}>{z} ({items.filter((i) => i.zone === z).length})</option>)}
              </NativeSelect>
            </div>
            <Button
              disabled={pending}
              onClick={() => start(async () => {
                const res = await startInventoryAction(zone || null);
                if (!res.ok) return void toast.error(res.error);
                toast.success("Inventaire ouvert");
                router.refresh();
              })}
            >
              <ClipboardCheck /> Commencer le comptage
            </Button>
          </div>
        </GlassCard>
      )}

      <GlassCard>
        <GlassCardHeader title="Inventaires validés" description="Écart entre le stock théorique (ventes × fiches techniques) et le stock compté" icon={ClipboardList} accent="salle" />
        {done.length ? (
          <ul className="divide-y divide-glass-border">
            {done.map((inv) => {
              const v = inventoryVariance(inv.lines);
              return (
                <li key={inv.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{inv.zone ?? "Inventaire complet"} · {formatDate(inv.validatedAt ?? inv.startedAt)}</p>
                    <p className="text-xs text-muted-foreground">{v.counted} articles comptés · validé par {inv.validatedBy ?? "—"}</p>
                    {showCosts && v.worst.length > 0 && <p className="mt-1 truncate text-xs text-muted-foreground">Plus gros écarts : {v.worst.slice(0, 3).map((w) => `${w.label} ${w.delta > 0 ? "+" : ""}${fmtQty(w.delta, w.unit)}`).join(" · ")}</p>}
                  </div>
                  {showCosts && (
                    <div className="text-right">
                      <p className={cn("font-serif text-xl font-semibold tabular", (inv.varianceCents ?? 0) < 0 ? "text-alert" : "text-ok")}>{(inv.varianceCents ?? 0) > 0 ? "+" : ""}{formatCents(inv.varianceCents ?? 0)}</p>
                      <p className="text-xs text-muted-foreground">{v.theoreticalCents ? `${(((inv.varianceCents ?? 0) / v.theoreticalCents) * 100).toFixed(1).replace(".", ",")} % du stock` : ""}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Aucun inventaire validé.</p>
        )}
      </GlassCard>
    </div>
  );
}

function CountSheet({ inventory, showCosts, canValidate }: { inventory: Inventory; showCosts: boolean; canValidate: boolean }) {
  const router = useRouter();
  const [counts, setCounts] = React.useState<Record<string, string>>(() => Object.fromEntries(inventory.lines.map((l) => [l.itemId, l.counted == null ? "" : String(l.counted).replace(".", ",")])));
  const [dirty, setDirty] = React.useState(false);
  const [pending, start] = React.useTransition();
  const lines = inventory.lines.map((l) => {
    const raw = counts[l.itemId];
    const counted = raw === "" || raw == null ? null : Number(raw.replace(",", "."));
    return { ...l, counted: counted != null && Number.isFinite(counted) ? counted : null };
  });
  const v = inventoryVariance(lines);

  function save(then?: () => Promise<void>) {
    start(async () => {
      const res = await countInventoryAction(inventory.id, lines.map((l) => ({ itemId: l.itemId, counted: l.counted })));
      if (!res.ok) return void toast.error(res.error);
      setDirty(false);
      if (then) await then();
      else toast.success("Comptage enregistré");
      router.refresh();
    });
  }

  return (
    <GlassCard>
      <GlassCardHeader
        title={`Inventaire en cours · ${inventory.zone ?? "complet"}`}
        description={`Ouvert le ${formatDateTime(inventory.startedAt)} · ${v.counted} / ${v.total} articles comptés`}
        icon={ClipboardCheck}
        accent="cuisine"
        action={showCosts ? <span className={cn("text-sm font-semibold tabular", v.varianceCents < 0 ? "text-alert" : "text-ok")}>Écart {v.varianceCents > 0 ? "+" : ""}{formatCents(v.varianceCents)}</span> : undefined}
      />
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-cuisine transition-all" style={{ width: `${(v.counted / Math.max(1, v.total)) * 100}%` }} /></div>
      <ul className="grid gap-2 md:grid-cols-2">
        {lines.map((l) => {
          const delta = l.counted == null ? null : l.counted - l.theoretical;
          return (
            <li key={l.itemId} className="flex items-center gap-3 rounded-xl border border-glass-border bg-glass px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{l.label}</p>
                <p className="text-xs text-muted-foreground">Théorique {fmtQty(l.theoretical, l.unit)}{delta != null && Math.abs(delta) > 1e-6 && <span className={delta < 0 ? "text-alert" : "text-ok"}> · {delta > 0 ? "+" : ""}{fmtQty(delta, l.unit)}</span>}</p>
              </div>
              <Input
                aria-label={`Quantité comptée : ${l.label}`}
                inputMode="decimal"
                className="h-10 w-24 text-right tabular"
                placeholder={l.unit === "piece" ? "pces" : l.unit}
                value={counts[l.itemId] ?? ""}
                onChange={(e) => {
                  setCounts((c) => ({ ...c, [l.itemId]: e.target.value }));
                  setDirty(true);
                }}
              />
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={pending || !dirty} onClick={() => save()}><Save /> Enregistrer le comptage</Button>
        {canValidate && (
          <Button
            disabled={pending || v.counted === 0}
            onClick={() => save(async () => {
              const res = await validateInventoryAction(inventory.id);
              if (!res.ok) return void toast.error(res.error);
              toast.success("Inventaire validé : le stock est mis à jour");
            })}
          >
            <PackageCheck /> Valider l’inventaire
          </Button>
        )}
      </div>
    </GlassCard>
  );
}

/** Lots à DLC proche : une ligne discrète, dépliable. */
function DlcStrip({ dlc }: { dlc: StocksViewProps["dlc"] }) {
  const [open, setOpen] = React.useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const past = dlc.filter((l) => l.dlc < today).length;
  return (
    <div className="glass overflow-hidden rounded-2xl">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm">
        <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-warn opacity-60" /><span className="relative inline-flex size-2.5 rounded-full bg-warn" /></span>
        <span className="flex-1"><span className="font-medium">{dlc.length} lot{dlc.length > 1 ? "s" : ""} à utiliser en priorité</span>{past > 0 && <span className="text-alert"> · {past} DLC dépassée{past > 1 ? "s" : ""}</span>}</span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="grid gap-2 overflow-hidden px-4 sm:grid-cols-2">
            {dlc.slice(0, 10).map((l, i) => (
              <li key={`${l.itemId}-${i}`} className={cn("flex items-center justify-between gap-2 rounded-xl bg-background/30 px-3 py-2 text-sm", i >= dlc.slice(0, 10).length - 2 && "mb-3")}>
                <span className="min-w-0 truncate">{l.label}</span>
                <span className={cn("shrink-0 text-xs font-medium", l.dlc < today ? "text-alert" : "text-warn")}>{formatDate(l.dlc)}</span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
