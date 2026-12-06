"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle, Camera, Check, ClipboardList, Leaf, Mail, MapPin, Pencil, Phone, Plus, Send, Sparkles, Thermometer, Trash2, Truck, X,
} from "lucide-react";
import { GlassCard, GlassCardHeader } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { EmptyState } from "@/components/data/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Supplier } from "@/lib/carte/types";
import { formatCents, formatDate, formatDateTime } from "@/lib/format";
import {
  PO_STATUS, SUPPLIER_TYPES, WEEKDAY_SHORT, fmtQty, maxTempFor, poTotal, priceTrend, receiptIssues,
  type GoodsReceipt, type OrderSuggestion, type PurchaseOrder, type ReceiptLine, type StockItem,
} from "@/lib/stocks/engine";
import { cn } from "@/lib/utils";
import { createPoAction, poStatusAction, receiveAction, saveSupplierAction } from "./actions";
import type { StocksViewProps } from "./stocks-view";

const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const parseEuros = (v: string) => Math.round(Number(v.replace(",", ".").replace(/[^\d.]/g, "")) * 100) || 0;
const parseQty = (v: string) => Number(v.replace(",", ".")) || 0;

// ================================================================== Commandes
export function OrdersTab({ suggestions, suppliers, orders, items, needs, today }: StocksViewProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [draft, setDraft] = React.useState<{ supplierId: string; lines: PoLineDraft[]; origin: PurchaseOrder["origin"]; expectedOn: string | null } | null>(null);
  const [receiving, setReceiving] = React.useState<PurchaseOrder | null>(null);
  const sup = (id: string) => suppliers.find((s) => s.id === id);
  const open = orders.filter((o) => ["a_valider", "envoye", "partiel"].includes(o.status));
  const closed = orders.filter((o) => !["a_valider", "envoye", "partiel"].includes(o.status)).slice(0, 15);

  function fromSuggestion(s: OrderSuggestion) {
    setDraft({
      supplierId: s.supplierId, expectedOn: s.expectedOn, origin: s.lines.some((l) => l.why.startsWith("Précommandes")) ? "precommandes" : "seuil_minimum",
      lines: s.lines.map((l) => ({ key: l.itemId, itemId: l.itemId, kind: l.kind, label: l.label, unit: l.unit, quantity: String(l.quantity).replace(".", ","), price: euros(l.unitPriceCents) })),
    });
  }

  function send(po: PurchaseOrder) {
    const s = sup(po.supplierId);
    start(async () => {
      const res = await poStatusAction(po.id, "envoye", s?.email ?? null);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Bon ${po.reference} envoyé`, { description: s?.email ? `Par email à ${s.email} (automatisation n8n)` : "Aucun email fournisseur : à transmettre par téléphone." });
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <GlassCard>
        <GlassCardHeader
          title="Bons de commande proposés"
          description="Calculés depuis les seuils minimums et les précommandes au kilo des 10 prochains jours, hors quantités déjà commandées"
          icon={Sparkles}
          accent="cuisine"
          action={<Button size="sm" variant="outline" onClick={() => setDraft({ supplierId: suppliers[0]?.id ?? "", lines: [], origin: "manuel", expectedOn: null })}><Plus /> Bon manuel</Button>}
        />
        {needs.length > 0 && (
          <p className="mb-3 rounded-xl border border-emporter/30 bg-emporter/10 px-3 py-2 text-sm">
            Précommandes au kilo à produire : {needs.map((n) => `${n.label} ${fmtQty(n.quantity, items.find((i) => i.id === n.ingredientId)?.unit ?? "kg")}`).join(" · ")}
          </p>
        )}
        {suggestions.length ? (
          <div className="grid gap-3 lg:grid-cols-2">
            {suggestions.map((s) => {
              const supplier = sup(s.supplierId);
              return (
                <div key={s.supplierId} className="rounded-xl border border-glass-border bg-glass p-3">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{supplier?.name}</p>
                      <p className="text-xs text-muted-foreground">Livraison possible {s.expectedOn ? formatDate(s.expectedOn) : "—"}{supplier?.minOrderCents ? ` · minimum ${formatCents(supplier.minOrderCents)}` : ""}</p>
                    </div>
                    <p className="shrink-0 font-serif text-lg font-semibold tabular">{formatCents(s.totalCents)}</p>
                  </div>
                  <ul className="mb-3 space-y-1 text-sm">
                    {s.lines.slice(0, 6).map((l) => (
                      <li key={l.itemId} className="flex justify-between gap-2">
                        <span className="min-w-0 truncate">{l.label} <span className="text-xs text-muted-foreground">· {l.why}</span></span>
                        <span className="shrink-0 tabular">{fmtQty(l.quantity, l.unit)}</span>
                      </li>
                    ))}
                    {s.lines.length > 6 && <li className="text-xs text-muted-foreground">+ {s.lines.length - 6} autres lignes</li>}
                  </ul>
                  {s.belowMinimum && <p className="mb-2 text-xs text-warn"><AlertTriangle className="mr-1 inline size-3" />Sous le minimum de commande : compléter ou regrouper</p>}
                  <Button size="sm" className="w-full" onClick={() => fromSuggestion(s)}><ClipboardList /> Préparer le bon</Button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Tout est au-dessus des seuils et les commandes en cours couvrent les précommandes.</p>
        )}
      </GlassCard>

      <GlassCard>
        <GlassCardHeader title="Commandes en cours" description="À valider par le chef, envoyées, ou reçues en partie" icon={Truck} accent="salle" />
        {open.length ? (
          <ul className="divide-y divide-glass-border">
            {open.map((po) => (
              <li key={po.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{sup(po.supplierId)?.name} <span className="text-xs text-muted-foreground">· {po.reference}</span></p>
                  <p className="truncate text-xs text-muted-foreground">
                    {po.lines.length} ligne{po.lines.length > 1 ? "s" : ""} · {po.lines.slice(0, 3).map((l) => l.label).join(", ")}{po.lines.length > 3 ? "…" : ""}
                    {po.expectedOn && ` · attendu le ${formatDate(po.expectedOn)}`}
                  </p>
                </div>
                <StatusBadge label={PO_STATUS[po.status].label} tone={PO_STATUS[po.status].tone} />
                <span className="w-24 text-right font-medium tabular">{formatCents(po.totalCents)}</span>
                <div className="flex gap-1.5">
                  {po.status === "a_valider" && <Button size="sm" disabled={pending} onClick={() => send(po)}><Send /> Valider et envoyer</Button>}
                  {(po.status === "envoye" || po.status === "partiel") && <Button size="sm" variant="outline" onClick={() => setReceiving(po)}><Truck /> Réceptionner</Button>}
                  {po.status !== "partiel" && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Annuler le bon"
                      disabled={pending}
                      onClick={() => start(async () => {
                        const res = await poStatusAction(po.id, "annule");
                        if (!res.ok) return void toast.error(res.error);
                        toast.success(`Bon ${po.reference} annulé`);
                        router.refresh();
                      })}
                    >
                      <X />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Aucune commande en cours.</p>
        )}
      </GlassCard>

      <GlassCard>
        <GlassCardHeader title="Historique" icon={ClipboardList} accent="brand" />
        <ul className="divide-y divide-glass-border text-sm">
          {closed.map((po) => (
            <li key={po.id} className="flex items-center gap-3 py-2">
              <span className="w-20 text-xs text-muted-foreground tabular">{formatDate(po.createdAt)}</span>
              <span className="min-w-0 flex-1 truncate">{sup(po.supplierId)?.name} <span className="text-xs text-muted-foreground">· {po.reference}</span></span>
              <StatusBadge label={PO_STATUS[po.status].label} tone={PO_STATUS[po.status].tone} dot={false} />
              <span className="w-20 text-right tabular">{formatCents(po.totalCents)}</span>
            </li>
          ))}
        </ul>
      </GlassCard>

      {draft && <PoDialog draft={draft} suppliers={suppliers} items={items} today={today} onClose={() => setDraft(null)} />}
      {receiving && <ReceiptDialog po={receiving} suppliers={suppliers} items={items} onClose={() => setReceiving(null)} />}
    </div>
  );
}

interface PoLineDraft {
  key: string;
  itemId: string;
  kind: StockItem["kind"];
  label: string;
  unit: StockItem["unit"];
  quantity: string;
  price: string;
}

function PoDialog({ draft, suppliers, items, today, onClose }: { draft: { supplierId: string; lines: PoLineDraft[]; origin: PurchaseOrder["origin"]; expectedOn: string | null }; suppliers: Supplier[]; items: StockItem[]; today: string; onClose: () => void }) {
  const router = useRouter();
  const [supplierId, setSupplierId] = React.useState(draft.supplierId);
  const [lines, setLines] = React.useState<PoLineDraft[]>(draft.lines);
  const [expectedOn, setExpectedOn] = React.useState(draft.expectedOn ?? "");
  const [notes, setNotes] = React.useState("");
  const [adding, setAdding] = React.useState("");
  const [pending, start] = React.useTransition();
  const supplier = suppliers.find((s) => s.id === supplierId);
  const catalog = items.filter((i) => i.supplierId === supplierId && !lines.some((l) => l.itemId === i.id));
  const total = poTotal(lines.map((l) => ({ quantity: parseQty(l.quantity), unitPriceCents: parseEuros(l.price) })));

  function submit() {
    start(async () => {
      const res = await createPoAction({
        supplierId, origin: draft.origin, expectedOn: expectedOn || null, notes: notes || undefined,
        lines: lines.filter((l) => parseQty(l.quantity) > 0).map((l) => ({ itemId: l.itemId, kind: l.kind, quantity: parseQty(l.quantity), unit: l.unit, unitPriceCents: parseEuros(l.price) })),
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success("Bon de commande créé : à valider avant envoi");
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Bon de commande</DialogTitle>
          <DialogDescription>Le bon passe « à valider » ; l’envoi par email au fournisseur se fait à la validation.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="po-sup">Fournisseur</Label>
              <NativeSelect id="po-sup" value={supplierId} disabled={draft.lines.length > 0} onChange={(e) => { setSupplierId(e.target.value); setLines([]); }}>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="po-date">Livraison souhaitée</Label>
              <Input id="po-date" type="date" min={today} value={expectedOn} onChange={(e) => setExpectedOn(e.target.value)} />
            </div>
          </div>
          {supplier && <p className="text-xs text-muted-foreground">Livre le {supplier.deliveryDays.map((d) => WEEKDAY_SHORT[d - 1]).join(", ") || "sur demande"}{supplier.minOrderCents ? ` · minimum ${formatCents(supplier.minOrderCents)}` : ""}</p>}
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={l.key} className="grid grid-cols-[minmax(0,1fr)_6rem_6rem_auto] items-center gap-2">
                <span className="truncate text-sm">{l.label}</span>
                <Input aria-label={`Quantité ${l.label}`} inputMode="decimal" className="text-right tabular" value={l.quantity} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                <Input aria-label={`Prix unitaire ${l.label}`} inputMode="decimal" className="text-right tabular" value={l.price} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
                <Button size="icon-sm" variant="ghost" aria-label={`Retirer ${l.label}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
            ))}
            {lines.length > 0 && <p className="text-right text-xs text-muted-foreground">quantité ({lines[0] ? "unité de stock" : ""}) · prix HT €/unité</p>}
            <div className="flex gap-2">
              <NativeSelect value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Ajouter un article">
                <option value="">Ajouter un article de ce fournisseur…</option>
                {catalog.map((i) => <option key={i.id} value={i.id}>{i.name} ({fmtQty(i.stock, i.unit)} en stock)</option>)}
              </NativeSelect>
              <Button
                variant="outline"
                disabled={!adding}
                onClick={() => {
                  const it = items.find((x) => x.id === adding);
                  if (!it) return;
                  setLines((ls) => [...ls, { key: it.id, itemId: it.id, kind: it.kind, label: it.name, unit: it.unit, quantity: String(Math.max(1, it.min)).replace(".", ","), price: euros(it.unitCostCents) }]);
                  setAdding("");
                }}
              >
                <Plus /> Ajouter
              </Button>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="po-notes">Message au fournisseur</Label>
            <Textarea id="po-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex. livraison avant 9 h, merci" />
          </div>
        </div>
        <DialogFooter className="items-center">
          <span className={cn("mr-auto font-serif text-xl font-semibold tabular", supplier?.minOrderCents && total < supplier.minOrderCents && "text-warn")}>{formatCents(total)} HT</span>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={submit} disabled={pending || !lines.length}><Check /> Créer le bon</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Réceptions
export function ReceiptsTab({ receipts, suppliers, orders, items, showCosts }: StocksViewProps) {
  const [receiving, setReceiving] = React.useState<PurchaseOrder | "libre" | null>(null);
  const sup = (id: string) => suppliers.find((s) => s.id === id);
  const expected = orders.filter((o) => o.status === "envoye" || o.status === "partiel");

  return (
    <div className="space-y-5">
      <GlassCard>
        <GlassCardHeader
          title="Livraisons attendues"
          description="Contrôlez quantités, prix, température, lot et DLC à l’arrivée"
          icon={Truck}
          accent="salle"
          action={<Button size="sm" variant="outline" onClick={() => setReceiving("libre")}><Plus /> Réception sans bon</Button>}
        />
        {expected.length ? (
          <ul className="grid gap-2 md:grid-cols-2">
            {expected.map((po) => (
              <li key={po.id}>
                <button onClick={() => setReceiving(po)} className="flex w-full items-center gap-3 rounded-xl border border-glass-border bg-glass px-3 py-3 text-left transition-colors hover:border-salle/50">
                  <Truck className="size-5 shrink-0 text-salle" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{sup(po.supplierId)?.name}</span>
                    <span className="block text-xs text-muted-foreground">{po.reference} · {po.lines.length} lignes{po.expectedOn ? ` · ${formatDate(po.expectedOn)}` : ""}</span>
                  </span>
                  <StatusBadge label={PO_STATUS[po.status].label} tone={PO_STATUS[po.status].tone} dot={false} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Aucune livraison attendue.</p>
        )}
      </GlassCard>

      <GlassCard>
        <GlassCardHeader title="Réceptions" description="Registre des livraisons (traçabilité HACCP)" icon={Check} accent="ok" />
        {receipts.length ? (
          <ul className="divide-y divide-glass-border">
            {receipts.slice(0, 30).map((r) => {
              const issues = receiptIssues(r);
              return (
                <li key={r.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-28 text-xs text-muted-foreground tabular">{formatDateTime(r.receivedAt)}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{sup(r.supplierId)?.name}</span>
                    {r.temperatureC != null && <span className={cn("inline-flex items-center gap-1 text-xs tabular", r.temperatureOk === false ? "text-alert" : "text-muted-foreground")}><Thermometer className="size-3" />{String(r.temperatureC).replace(".", ",")} °C</span>}
                    {r.hasPhoto && <Camera className="size-3.5 text-muted-foreground" aria-label="Bon de livraison photographié" />}
                    <StatusBadge label={issues.length ? `${issues.length} écart${issues.length > 1 ? "s" : ""}` : "Conforme"} tone={issues.length ? "warn" : "ok"} dot={false} />
                    {showCosts && <span className="w-20 text-right text-sm tabular">{formatCents(r.lines.filter((l) => l.ok).reduce((s, l) => s + Math.round(l.qty * l.unitPriceCents), 0))}</span>}
                  </div>
                  <p className="mt-1 truncate pl-0 text-xs text-muted-foreground sm:pl-28">
                    {r.lines.map((l) => `${l.label} ${fmtQty(l.qty, l.unit)}${l.lot ? ` (lot ${l.lot}${l.dlc ? `, DLC ${formatDate(l.dlc)}` : ""})` : ""}`).join(" · ")}
                  </p>
                  {issues.length > 0 && <p className="mt-0.5 text-xs text-warn sm:pl-28">{issues.join(" · ")}</p>}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={Truck} title="Aucune réception" />
        )}
      </GlassCard>
      {receiving && <ReceiptDialog po={receiving === "libre" ? null : receiving} suppliers={suppliers} items={items} onClose={() => setReceiving(null)} />}
    </div>
  );
}

interface RLine {
  key: string;
  itemId: string;
  kind: StockItem["kind"];
  label: string;
  unit: StockItem["unit"];
  orderedQty: number | null;
  qty: string;
  price: string;
  expectedPriceCents: number | null;
  lot: string;
  dlc: string;
  ok: boolean;
}

function ReceiptDialog({ po, suppliers, items, onClose }: { po: PurchaseOrder | null; suppliers: Supplier[]; items: StockItem[]; onClose: () => void }) {
  const router = useRouter();
  const [supplierId, setSupplierId] = React.useState(po?.supplierId ?? suppliers[0]?.id ?? "");
  const [lines, setLines] = React.useState<RLine[]>(() =>
    (po?.lines ?? []).map((l) => {
      const remaining = Math.max(0, l.quantity - (l.receivedQty ?? 0));
      return { key: l.id, itemId: l.itemId, kind: l.kind, label: l.label, unit: l.unit, orderedQty: remaining, qty: String(remaining).replace(".", ","), price: euros(l.unitPriceCents), expectedPriceCents: l.unitPriceCents, lot: "", dlc: "", ok: true };
    }),
  );
  const [temp, setTemp] = React.useState("");
  const [packagingOk, setPackagingOk] = React.useState(true);
  const [photo, setPhoto] = React.useState<File | null>(null);
  const [notes, setNotes] = React.useState("");
  const [adding, setAdding] = React.useState("");
  const [pending, start] = React.useTransition();
  const zones = lines.map((l) => items.find((i) => i.id === l.itemId)?.zone ?? "");
  const maxT = maxTempFor(zones);
  const tempC = temp.trim() === "" ? null : Number(temp.replace(",", "."));
  const tempOk = tempC == null || maxT == null ? null : tempC <= maxT;
  const preview: Pick<GoodsReceipt, "lines" | "temperatureOk" | "packagingOk"> = {
    temperatureOk: tempOk, packagingOk,
    lines: lines.map((l): ReceiptLine => ({ itemId: l.itemId, kind: l.kind, label: l.label, unit: l.unit, orderedQty: l.orderedQty, qty: parseQty(l.qty), unitPriceCents: parseEuros(l.price), expectedPriceCents: l.expectedPriceCents, ok: l.ok })),
  };
  const issues = receiptIssues(preview);
  const set = (i: number, patch: Partial<RLine>) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  function submit() {
    start(async () => {
      const res = await receiveAction({
        supplierId, purchaseOrderId: po?.id ?? null, temperatureC: tempC != null && Number.isFinite(tempC) ? tempC : null, temperatureOk: tempOk, packagingOk,
        hasPhoto: !!photo, notes: notes || undefined,
        lines: lines.map((l) => ({ itemId: l.itemId, kind: l.kind, unit: l.unit, orderedQty: l.orderedQty, qty: parseQty(l.qty), unitPriceCents: parseEuros(l.price), expectedPriceCents: l.expectedPriceCents, lot: l.lot || undefined, dlc: l.dlc || undefined, ok: l.ok })),
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success("Réception enregistrée : stock et prix mis à jour");
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Réception {po ? `· ${po.reference}` : "sans bon de commande"}</DialogTitle>
          <DialogDescription>Décochez une ligne refusée. Un prix différent met à jour le prix d’achat et les fiches techniques.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {!po && (
            <div className="space-y-1">
              <Label htmlFor="r-sup">Fournisseur</Label>
              <NativeSelect id="r-sup" value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setLines([]); }}>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </NativeSelect>
            </div>
          )}
          <div className="space-y-2">
            <div className="hidden grid-cols-[1.5rem_minmax(0,1fr)_5rem_5.5rem_6rem_8.5rem] gap-2 px-1 text-xs text-muted-foreground md:grid">
              <span /> <span>Article</span> <span className="text-right">Reçu</span> <span className="text-right">Prix HT</span> <span>Lot</span> <span>DLC</span>
            </div>
            {lines.map((l, i) => (
              <div key={l.key} className={cn("grid grid-cols-[1.5rem_minmax(0,1fr)_5rem] items-center gap-2 rounded-xl border border-glass-border p-2 md:grid-cols-[1.5rem_minmax(0,1fr)_5rem_5.5rem_6rem_8.5rem] md:border-0 md:p-0", !l.ok && "opacity-50")}>
                <input type="checkbox" checked={l.ok} onChange={(e) => set(i, { ok: e.target.checked })} aria-label={`Accepter ${l.label}`} className="size-4 accent-[var(--ok)]" />
                <span className="min-w-0 text-sm">
                  <span className="block truncate">{l.label}</span>
                  {l.orderedQty != null && <span className="text-xs text-muted-foreground">commandé {fmtQty(l.orderedQty, l.unit)}</span>}
                </span>
                <Input aria-label={`Quantité reçue ${l.label}`} inputMode="decimal" className="text-right tabular" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} />
                <Input aria-label={`Prix ${l.label}`} inputMode="decimal" className="col-start-2 text-right tabular md:col-start-auto" value={l.price} onChange={(e) => set(i, { price: e.target.value })} />
                <Input aria-label={`Lot ${l.label}`} placeholder="Lot" value={l.lot} onChange={(e) => set(i, { lot: e.target.value })} />
                <Input aria-label={`DLC ${l.label}`} type="date" className="col-start-2 md:col-start-auto" value={l.dlc} onChange={(e) => set(i, { dlc: e.target.value })} />
              </div>
            ))}
            <div className="flex gap-2">
              <NativeSelect value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Ajouter un article reçu">
                <option value="">Ajouter un article reçu…</option>
                {items.filter((i) => i.supplierId === supplierId && !lines.some((l) => l.itemId === i.id)).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </NativeSelect>
              <Button
                variant="outline"
                disabled={!adding}
                onClick={() => {
                  const it = items.find((x) => x.id === adding);
                  if (!it) return;
                  setLines((ls) => [...ls, { key: it.id, itemId: it.id, kind: it.kind, label: it.name, unit: it.unit, orderedQty: null, qty: "", price: euros(it.unitCostCents), expectedPriceCents: it.unitCostCents, lot: "", dlc: "", ok: true }]);
                  setAdding("");
                }}
              >
                <Plus /> Ajouter
              </Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="r-temp">Température à cœur (°C)</Label>
              <Input id="r-temp" inputMode="decimal" value={temp} onChange={(e) => setTemp(e.target.value)} placeholder={maxT != null ? `≤ ${maxT} °C` : "produits secs"} className={cn(tempOk === false && "border-alert text-alert")} />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <Switch checked={packagingOk} onCheckedChange={setPackagingOk} /> Emballages intacts
            </label>
            <div className="space-y-1">
              <Label htmlFor="r-photo">Bon de livraison</Label>
              <label htmlFor="r-photo" className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-glass-border px-3 text-sm text-muted-foreground hover:text-foreground">
                <Camera className="size-4" /> <span className="truncate">{photo ? photo.name : "Prendre une photo"}</span>
              </label>
              <input id="r-photo" type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-notes">Remarques</Label>
            <Textarea id="r-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {issues.length > 0 && (
            <div className="rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
              <p className="font-medium text-warn"><AlertTriangle className="mr-1 inline size-4" />Écarts à signaler au fournisseur</p>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">{issues.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={submit} disabled={pending || !lines.length}><Check /> Valider la réception</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Fournisseurs
export function SuppliersTab({ suppliers, items, prices, orders }: StocksViewProps) {
  const [editing, setEditing] = React.useState<Supplier | "new" | null>(null);
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{suppliers.length} fournisseurs dont {suppliers.filter((s) => s.isLocalProducer).length} producteurs locaux</p>
        <Button size="sm" onClick={() => setEditing("new")}><Plus /> Nouveau fournisseur</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {suppliers.map((s) => {
          const own = items.filter((i) => i.supplierId === s.id);
          const spent = orders.filter((o) => o.supplierId === s.id && o.createdAt >= since && o.status !== "annule").reduce((t, o) => t + o.totalCents, 0);
          const rises = own
            .map((i) => ({ i, t: priceTrend(prices.filter((p) => p.ingredientId === i.id)) }))
            .filter((x) => x.t != null && x.t >= 0.04)
            .sort((a, b) => (b.t ?? 0) - (a.t ?? 0));
          return (
            <GlassCard key={s.id} className="flex flex-col">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-serif text-lg font-semibold">{s.name}</p>
                  <p className="text-xs text-muted-foreground">{SUPPLIER_TYPES[s.type] ?? s.type}{s.city ? ` · ${s.city}` : ""}</p>
                </div>
                <Button size="icon-sm" variant="ghost" aria-label={`Modifier ${s.name}`} onClick={() => setEditing(s)}><Pencil /></Button>
              </div>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {s.isLocalProducer && <StatusBadge label={<><Leaf className="mr-1 inline size-3" />Producteur local</>} tone="ok" dot={false} />}
                {s.labels.map((l) => <StatusBadge key={l} label={l} tone="cave" dot={false} />)}
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Livraisons</dt>
                <dd>{s.deliveryDays.map((d) => WEEKDAY_SHORT[d - 1]).join(", ") || "—"}</dd>
                {s.minOrderCents ? (<><dt className="text-muted-foreground">Minimum</dt><dd className="tabular">{formatCents(s.minOrderCents)}</dd></>) : null}
                <dt className="text-muted-foreground">Achats 90 j</dt>
                <dd className="tabular">{formatCents(spent)}</dd>
                <dt className="text-muted-foreground">Articles</dt>
                <dd>{own.length}</dd>
              </dl>
              {s.marketDays && <p className="mt-2 text-xs text-muted-foreground"><MapPin className="mr-1 inline size-3" />{s.marketDays}</p>}
              {rises.length > 0 && <p className="mt-2 text-xs text-alert">Hausses : {rises.slice(0, 3).map((x) => `${x.i.name} +${Math.round((x.t ?? 0) * 100)} %`).join(", ")}</p>}
              {s.notes && <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{s.notes}</p>}
              <div className="mt-auto flex flex-wrap gap-2 pt-3">
                {s.phone && <Button size="sm" variant="outline" render={<a href={`tel:${s.phone.replace(/\s/g, "")}`} />}><Phone /> Appeler</Button>}
                {s.email && <Button size="sm" variant="outline" render={<a href={`mailto:${s.email}`} />}><Mail /> Email</Button>}
              </div>
            </GlassCard>
          );
        })}
      </div>
      {editing && <SupplierDialog supplier={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SupplierDialog({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const router = useRouter();
  const [v, setV] = React.useState({
    name: supplier?.name ?? "", type: supplier?.type ?? "grossiste", isLocalProducer: supplier?.isLocalProducer ?? false, contactName: supplier?.contactName ?? "",
    phone: supplier?.phone ?? "", email: supplier?.email ?? "", city: supplier?.city ?? "", deliveryDays: supplier?.deliveryDays ?? [], marketDays: supplier?.marketDays ?? "",
    minOrder: supplier?.minOrderCents ? euros(supplier.minOrderCents) : "", labels: (supplier?.labels ?? []).join(", "), notes: supplier?.notes ?? "",
  });
  const [pending, start] = React.useTransition();

  function submit() {
    start(async () => {
      const res = await saveSupplierAction({
        id: supplier?.id, name: v.name, type: v.type as never, isLocalProducer: v.isLocalProducer, contactName: v.contactName || undefined, phone: v.phone || undefined,
        email: v.email, city: v.city || undefined, deliveryDays: v.deliveryDays, marketDays: v.marketDays || undefined,
        minOrderCents: v.minOrder ? parseEuros(v.minOrder) : undefined, labels: v.labels.split(",").map((x) => x.trim()).filter(Boolean), notes: v.notes || undefined,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(supplier ? "Fournisseur mis à jour" : "Fournisseur ajouté");
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{supplier ? supplier.name : "Nouveau fournisseur"}</DialogTitle>
          <DialogDescription>Coordonnées, jours de livraison ou de marché, minimum de commande et labels.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="s-name">Nom</Label>
            <Input id="s-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="s-type">Type</Label>
            <NativeSelect id="s-type" value={v.type} onChange={(e) => setV({ ...v, type: e.target.value })}>
              {Object.entries(SUPPLIER_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </NativeSelect>
          </div>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><Switch checked={v.isLocalProducer} onCheckedChange={(c) => setV({ ...v, isLocalProducer: c })} /> Producteur local</label>
          <div className="space-y-1"><Label htmlFor="s-contact">Contact</Label><Input id="s-contact" value={v.contactName} onChange={(e) => setV({ ...v, contactName: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="s-city">Ville</Label><Input id="s-city" value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="s-phone">Téléphone</Label><Input id="s-phone" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="s-email">Email (bons de commande)</Label><Input id="s-email" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2">
            <Label>Jours de livraison</Label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_SHORT.map((d, i) => {
                const on = v.deliveryDays.includes(i + 1);
                return (
                  <button key={d} type="button" aria-pressed={on} onClick={() => setV({ ...v, deliveryDays: on ? v.deliveryDays.filter((x) => x !== i + 1) : [...v.deliveryDays, i + 1].sort() })} className={cn("rounded-lg border px-3 py-1.5 text-sm", on ? "border-salle/50 bg-salle/15" : "border-glass-border bg-glass text-muted-foreground")}>
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-1"><Label htmlFor="s-market">Marché</Label><Input id="s-market" value={v.marketDays} onChange={(e) => setV({ ...v, marketDays: e.target.value })} placeholder="Ex. samedi matin à Villars" /></div>
          <div className="space-y-1"><Label htmlFor="s-min">Minimum de commande (€ HT)</Label><Input id="s-min" inputMode="decimal" value={v.minOrder} onChange={(e) => setV({ ...v, minOrder: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="s-labels">Labels (séparés par des virgules)</Label><Input id="s-labels" value={v.labels} onChange={(e) => setV({ ...v, labels: e.target.value })} placeholder="Label Rouge, AOP…" /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="s-notes">Notes</Label><Textarea id="s-notes" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={submit} disabled={pending}><Check /> Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
