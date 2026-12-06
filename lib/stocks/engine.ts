import type { CarteData, Ingredient, RetailProduct, Supplier, Unit } from "@/lib/carte/types";
import { unitFactor } from "@/lib/carte/costing";
import type { Preorder } from "@/lib/emporter/engine";
import type { Tone } from "@/lib/constants/statuses";

/**
 * Moteur pur des stocks : niveaux, suggestions de commande (seuils + précommandes au kilo),
 * réceptions, pertes et inventaires. Les quantités sont dans l'unité de stock de l'article.
 */

export type StockKind = "ingredient" | "retail";

export interface StockItem {
  id: string;
  kind: StockKind;
  name: string;
  category: string;
  unit: Unit;
  zone: string;
  stock: number;
  min: number;
  unitCostCents: number;
  supplierId: string | null;
  valueCents: number;
  status: "rupture" | "bas" | "ok";
  allergens: string[];
}

export const STOCK_STATUS: Record<StockItem["status"], { label: string; tone: Tone }> = {
  rupture: { label: "Rupture", tone: "alert" },
  bas: { label: "Sous le seuil", tone: "warn" },
  ok: { label: "OK", tone: "ok" },
};

const statusOf = (stock: number, min: number): StockItem["status"] => (stock <= 0 ? "rupture" : stock < min ? "bas" : "ok");

export function stockItems(carte: Pick<CarteData, "ingredients" | "retailProducts">): StockItem[] {
  const ing = carte.ingredients.map((i: Ingredient): StockItem => ({
    id: i.id, kind: "ingredient", name: i.name, category: i.category || "Divers", unit: i.unit, zone: i.storageZone || "Non rangé",
    stock: i.currentStock, min: i.minStock, unitCostCents: i.priceCentsPerUnit, supplierId: i.supplierId,
    valueCents: Math.round(Math.max(0, i.currentStock) * i.priceCentsPerUnit), status: statusOf(i.currentStock, i.minStock), allergens: i.allergens,
  }));
  const ret = carte.retailProducts.map((p: RetailProduct): StockItem => ({
    id: p.id, kind: "retail", name: p.variant ? `${p.name} · ${p.variant}` : p.name, category: "Épicerie revendue", unit: "piece",
    zone: "Épicerie / bar", stock: p.currentStock, min: p.minStock, unitCostCents: p.purchasePriceCents, supplierId: p.supplierId,
    valueCents: Math.max(0, p.currentStock) * p.purchasePriceCents, status: statusOf(p.currentStock, p.minStock), allergens: [],
  }));
  return [...ing, ...ret];
}

export const UNIT_LABELS: Record<Unit, string> = { g: "g", kg: "kg", ml: "ml", cl: "cl", l: "L", piece: "pièce", portion: "portion" };

export function fmtQty(q: number, unit: Unit) {
  const n = unit === "piece" || unit === "portion" ? Math.round(q) : Math.round(q * 100) / 100;
  return `${n.toLocaleString("fr-FR")} ${UNIT_LABELS[unit]}${(unit === "piece" || unit === "portion") && Math.abs(n) > 1 ? "s" : ""}`;
}

// ------------------------------------------------------------------ Précommandes au kilo → besoins matière
export interface Need {
  ingredientId: string;
  quantity: number;
  reason: string;
}

/** Matière à acheter pour les précommandes au kilo à venir (via la fiche technique de l'article). */
export function preorderNeeds(carte: CarteData, preorders: Preorder[], today: string, horizonDays = 10): Need[] {
  const limit = new Date(Date.parse(`${today}T12:00:00Z`) + horizonDays * 86_400_000).toISOString().slice(0, 10);
  const out = new Map<string, Need>();
  for (const p of preorders) {
    if (p.status === "annulee" || p.status === "recuperee" || p.pickupDate < today || p.pickupDate > limit) continue;
    const item = carte.items.find((i) => i.id === p.menuItemId);
    const recipe = carte.recipes.find((r) => r.id === item?.recipeId);
    if (!recipe) continue;
    const recipeKg = recipe.yieldQty * (unitFactor(recipe.yieldUnit, "kg") ?? 1);
    const scale = p.quantityG / 1000 / (recipeKg || 1);
    for (const l of recipe.lines) {
      const ing = carte.ingredients.find((i) => i.id === l.ingredientId);
      if (!ing) continue;
      const qty = l.quantity * (unitFactor(l.unit, ing.unit) ?? 1) * scale;
      const n = out.get(ing.id) ?? { ingredientId: ing.id, quantity: 0, reason: "" };
      n.quantity += qty;
      n.reason = `Précommandes ${item?.name ?? ""}`.trim();
      out.set(ing.id, n);
    }
  }
  return [...out.values()];
}

// ------------------------------------------------------------------ Bons de commande
export type PurchaseOrderStatus = "brouillon" | "a_valider" | "envoye" | "partiel" | "recu" | "annule";

export const PO_STATUS: Record<PurchaseOrderStatus, { label: string; tone: Tone }> = {
  brouillon: { label: "Brouillon", tone: "neutral" },
  a_valider: { label: "À valider", tone: "warn" },
  envoye: { label: "Envoyé", tone: "salle" },
  partiel: { label: "Reçu en partie", tone: "cuisine" },
  recu: { label: "Reçu", tone: "ok" },
  annule: { label: "Annulé", tone: "neutral" },
};

export interface PurchaseOrderLine {
  id: string;
  itemId: string;
  kind: StockKind;
  label: string;
  quantity: number;
  unit: Unit;
  unitPriceCents: number;
  receivedQty: number | null;
}

export interface PurchaseOrder {
  id: string;
  reference: string;
  supplierId: string;
  status: PurchaseOrderStatus;
  origin: "manuel" | "seuil_minimum" | "precommandes" | "automatisation";
  expectedOn: string | null;
  sentAt: string | null;
  sentToEmail: string | null;
  notes?: string;
  lines: PurchaseOrderLine[];
  totalCents: number;
  createdAt: string;
  createdBy: string | null;
}

export const poTotal = (lines: Pick<PurchaseOrderLine, "quantity" | "unitPriceCents">[]) =>
  Math.round(lines.reduce((s, l) => s + l.quantity * l.unitPriceCents, 0));

/** Arrondi d'achat lisible : pièces entières, 0,5 kg / L au-dessus de 2, sinon 0,1. */
export function roundBuy(q: number, unit: Unit) {
  if (unit === "piece" || unit === "portion") return Math.max(1, Math.ceil(q));
  const step = q >= 2 ? 0.5 : 0.1;
  return Math.max(step, Math.ceil(q / step) * step);
}

/** Prochain jour de livraison du fournisseur (1 = lundi) à partir de demain. */
export function nextDelivery(supplier: Pick<Supplier, "deliveryDays">, from: string) {
  const d0 = new Date(`${from}T12:00:00Z`);
  for (let i = 1; i <= 14; i++) {
    const d = new Date(d0.getTime() + i * 86_400_000);
    const wd = ((d.getUTCDay() + 6) % 7) + 1;
    if (!supplier.deliveryDays.length || supplier.deliveryDays.includes(wd)) return d.toISOString().slice(0, 10);
  }
  return null;
}

export interface OrderSuggestion {
  supplierId: string;
  lines: (Omit<PurchaseOrderLine, "id" | "receivedQty"> & { why: string })[];
  totalCents: number;
  belowMinimum: boolean;
  expectedOn: string | null;
}

/**
 * Bons de commande proposés : articles sous le seuil (remonter à 2 × le seuil) et besoins des
 * précommandes au kilo, regroupés par fournisseur, hors quantités déjà commandées en cours.
 */
export function suggestOrders(items: StockItem[], suppliers: Supplier[], needs: Need[], open: PurchaseOrder[], today: string): OrderSuggestion[] {
  const onOrder = new Map<string, number>();
  for (const po of open.filter((p) => ["brouillon", "a_valider", "envoye", "partiel"].includes(p.status))) {
    for (const l of po.lines) onOrder.set(l.itemId, (onOrder.get(l.itemId) ?? 0) + l.quantity - (l.receivedQty ?? 0));
  }
  const bySupplier = new Map<string, OrderSuggestion["lines"]>();
  for (const it of items) {
    if (!it.supplierId) continue;
    const need = needs.find((n) => n.ingredientId === it.id && it.kind === "ingredient");
    const required = (need?.quantity ?? 0) + it.min * 2;
    const projected = it.stock + (onOrder.get(it.id) ?? 0);
    if (it.min <= 0 && !need) continue;
    if (projected >= it.min && projected >= required - it.min) continue;
    const qty = roundBuy(required - projected, it.unit);
    if (qty <= 0) continue;
    const why = need && projected < required - it.min ? `${need.reason} : ${fmtQty(need.quantity, it.unit)}` : it.stock <= 0 ? "Rupture" : `Stock ${fmtQty(it.stock, it.unit)} < seuil ${fmtQty(it.min, it.unit)}`;
    const list = bySupplier.get(it.supplierId) ?? [];
    list.push({ itemId: it.id, kind: it.kind, label: it.name, quantity: qty, unit: it.unit, unitPriceCents: it.unitCostCents, why });
    bySupplier.set(it.supplierId, list);
  }
  return [...bySupplier.entries()].map(([supplierId, lines]) => {
    const s = suppliers.find((x) => x.id === supplierId);
    const totalCents = poTotal(lines);
    return { supplierId, lines, totalCents, belowMinimum: !!s?.minOrderCents && totalCents < s.minOrderCents, expectedOn: s ? nextDelivery(s, today) : null };
  }).sort((a, b) => b.totalCents - a.totalCents);
}

// ------------------------------------------------------------------ Réceptions
export interface ReceiptLine {
  itemId: string;
  kind: StockKind;
  label: string;
  unit: Unit;
  orderedQty: number | null;
  qty: number;
  unitPriceCents: number;
  expectedPriceCents: number | null;
  lot?: string;
  dlc?: string;
  ok: boolean;
}

export interface GoodsReceipt {
  id: string;
  supplierId: string;
  purchaseOrderId: string | null;
  receivedAt: string;
  receivedBy: string | null;
  temperatureC: number | null;
  temperatureOk: boolean | null;
  packagingOk: boolean;
  conforming: boolean;
  hasPhoto: boolean;
  notes?: string;
  lines: ReceiptLine[];
}

/** Écarts d'une réception : quantités manquantes, prix différents du prix connu. */
export function receiptIssues(r: Pick<GoodsReceipt, "lines" | "temperatureOk" | "packagingOk">) {
  const out: string[] = [];
  for (const l of r.lines) {
    if (l.orderedQty != null && l.qty < l.orderedQty - 1e-6) out.push(`${l.label} : ${fmtQty(l.qty, l.unit)} reçus sur ${fmtQty(l.orderedQty, l.unit)}`);
    if (l.expectedPriceCents && Math.abs(l.unitPriceCents - l.expectedPriceCents) / l.expectedPriceCents > 0.02) {
      const pct = Math.round(((l.unitPriceCents - l.expectedPriceCents) / l.expectedPriceCents) * 100);
      out.push(`${l.label} : prix ${pct > 0 ? "+" : ""}${pct} %`);
    }
    if (!l.ok) out.push(`${l.label} : refusé / non conforme`);
  }
  if (r.temperatureOk === false) out.push("Température à réception hors norme");
  if (!r.packagingOk) out.push("Emballage abîmé");
  return out;
}

/** Température maximale admise à réception selon la zone de stockage. */
export function maxTempFor(zones: string[]) {
  if (zones.some((z) => /cong[eé]l/i.test(z))) return -15;
  if (zones.some((z) => /poisson/i.test(z))) return 2;
  if (zones.some((z) => /froid|frigo/i.test(z))) return 4;
  return null;
}

// ------------------------------------------------------------------ Pertes
export type WasteReason = "dlc_depassee" | "casse" | "erreur_preparation" | "retour_client" | "surproduction" | "qualite" | "autre";

export const WASTE_REASONS: Record<WasteReason, string> = {
  dlc_depassee: "DLC dépassée",
  casse: "Casse",
  erreur_preparation: "Erreur de préparation",
  retour_client: "Retour client",
  surproduction: "Surproduction",
  qualite: "Qualité insuffisante",
  autre: "Autre",
};

export interface WasteLog {
  id: string;
  itemId: string;
  kind: StockKind;
  label: string;
  quantity: number;
  unit: Unit;
  reason: WasteReason;
  costCents: number;
  note?: string;
  loggedAt: string;
  loggedBy: string | null;
}

export function wasteSummary(logs: WasteLog[]) {
  const byReason = new Map<WasteReason, number>();
  const byItem = new Map<string, { label: string; costCents: number }>();
  for (const l of logs) {
    byReason.set(l.reason, (byReason.get(l.reason) ?? 0) + l.costCents);
    const r = byItem.get(l.itemId) ?? { label: l.label, costCents: 0 };
    r.costCents += l.costCents;
    byItem.set(l.itemId, r);
  }
  return {
    totalCents: logs.reduce((s, l) => s + l.costCents, 0),
    byReason: [...byReason.entries()].map(([reason, costCents]) => ({ reason, label: WASTE_REASONS[reason], costCents })).sort((a, b) => b.costCents - a.costCents),
    topItems: [...byItem.values()].sort((a, b) => b.costCents - a.costCents).slice(0, 5),
  };
}

// ------------------------------------------------------------------ Inventaires
export interface InventoryLine {
  itemId: string;
  kind: StockKind;
  label: string;
  unit: Unit;
  theoretical: number;
  counted: number | null;
  unitCostCents: number;
}

export interface Inventory {
  id: string;
  zone: string | null;
  status: "en_cours" | "valide";
  startedAt: string;
  validatedAt: string | null;
  validatedBy: string | null;
  lines: InventoryLine[];
  varianceCents: number | null;
}

export function inventoryVariance(lines: InventoryLine[]) {
  const counted = lines.filter((l) => l.counted != null);
  const rows = counted.map((l) => ({ ...l, delta: (l.counted ?? 0) - l.theoretical, deltaCents: Math.round(((l.counted ?? 0) - l.theoretical) * l.unitCostCents) }));
  return {
    counted: counted.length,
    total: lines.length,
    varianceCents: rows.reduce((s, r) => s + r.deltaCents, 0),
    theoreticalCents: Math.round(lines.reduce((s, l) => s + Math.max(0, l.theoretical) * l.unitCostCents, 0)),
    worst: rows.filter((r) => Math.abs(r.deltaCents) > 0).sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents)).slice(0, 8),
  };
}

// ------------------------------------------------------------------ Historique des prix
export interface PricePoint {
  ingredientId: string;
  supplierId: string | null;
  priceCents: number;
  date: string;
  source: "manuel" | "reception" | "facture_ia";
}

/** Variation sur la période (dernier prix vs premier prix connu). */
export function priceTrend(points: PricePoint[]) {
  if (points.length < 2) return null;
  const s = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return (s[s.length - 1].priceCents - s[0].priceCents) / s[0].priceCents;
}

// ------------------------------------------------------------------ DLC
export interface LotDlc {
  itemId: string;
  label: string;
  lot?: string;
  dlc: string;
  qty: number;
  unit: Unit;
  receivedAt: string;
}

/** Lots reçus récemment dont la DLC tombe dans les `days` jours (ou est dépassée). */
export function dlcSoon(receipts: GoodsReceipt[], today: string, days = 3): LotDlc[] {
  const limit = new Date(Date.parse(`${today}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 10 * 86_400_000).toISOString();
  const floor = new Date(Date.parse(`${today}T12:00:00Z`) - 2 * 86_400_000).toISOString().slice(0, 10);
  return receipts
    .filter((r) => r.receivedAt >= since)
    .flatMap((r) => r.lines.filter((l) => l.dlc && l.ok && l.dlc <= limit && l.dlc >= floor).map((l) => ({ itemId: l.itemId, label: l.label, lot: l.lot, dlc: l.dlc!, qty: l.qty, unit: l.unit, receivedAt: r.receivedAt })))
    .sort((a, b) => a.dlc.localeCompare(b.dlc));
}

export const SUPPLIER_TYPES: Record<string, string> = {
  pisciculteur: "Pisciculteur", eleveur: "Éleveur", volailler: "Volailler", maraicher: "Maraîcher", fromager: "Fromager", vigneron: "Vigneron",
  epicerie_fine: "Épicerie fine", grossiste: "Grossiste", boucher: "Boucher", boulanger: "Boulanger", autre: "Autre",
};

export const WEEKDAY_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
