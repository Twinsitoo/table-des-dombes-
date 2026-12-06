import "server-only";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import { demoDb } from "./demo-store";
import { getCarte } from "./carte";
import { getPreorders } from "./emporter";
import { parisParts } from "@/lib/menu/service";
import type { CarteData, Supplier, Unit } from "@/lib/carte/types";
import {
  poTotal, stockItems, type GoodsReceipt, type Inventory, type InventoryLine, type PricePoint, type PurchaseOrder,
  type PurchaseOrderLine, type PurchaseOrderStatus, type ReceiptLine, type StockKind, type WasteLog, type WasteReason,
} from "@/lib/stocks/engine";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const today = () => parisParts(new Date()).date;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function sb() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

export interface DemoStocks {
  seeded: boolean;
  orders: PurchaseOrder[];
  receipts: GoodsReceipt[];
  waste: WasteLog[];
  inventories: Inventory[];
  prices: PricePoint[];
}

export interface StocksData {
  carte: Pick<CarteData, "ingredients" | "retailProducts" | "suppliers">;
  orders: PurchaseOrder[];
  receipts: GoodsReceipt[];
  waste: WasteLog[];
  inventories: Inventory[];
  prices: PricePoint[];
}

// ================================================================== Lecture
export async function getStocks(): Promise<StocksData> {
  const carte = await getCarte();
  if (!isSupabaseConfigured()) {
    const s = demoStocks(carte);
    return structuredClone({ carte: { ingredients: carte.ingredients, retailProducts: carte.retailProducts, suppliers: carte.suppliers }, ...pick(s) });
  }
  const db = await sb();
  const since = addDays(today(), -120);
  const [po, lines, gr, wl, inv, invl, sp] = await Promise.all([
    db.from("purchase_orders").select("*").gte("created_at", since).order("created_at", { ascending: false }),
    db.from("purchase_order_lines").select("*"),
    db.from("goods_receipts").select("*").gte("received_at", since).order("received_at", { ascending: false }),
    db.from("waste_logs").select("*").gte("logged_at", since).order("logged_at", { ascending: false }),
    db.from("inventories").select("*").order("started_at", { ascending: false }).limit(12),
    db.from("inventory_lines").select("*"),
    db.from("supplier_prices").select("*").gte("valid_from", addDays(today(), -365)).order("valid_from"),
  ]);
  for (const r of [po, lines, gr, wl, inv, invl, sp]) if (r.error) throw new Error(r.error.message);
  const label = labeler(carte);
  const linesBy = group(lines.data as any[], "purchase_order_id");
  const invLinesBy = group(invl.data as any[], "inventory_id");
  return {
    carte: { ingredients: carte.ingredients, retailProducts: carte.retailProducts, suppliers: carte.suppliers },
    orders: (po.data as any[]).map((p) => ({
      id: p.id, reference: p.reference ?? p.id.slice(0, 8).toUpperCase(), supplierId: p.supplier_id, status: p.status, origin: p.origin,
      expectedOn: p.expected_on, sentAt: p.sent_at, sentToEmail: p.sent_to_email, notes: p.notes ?? undefined, totalCents: p.total_cents,
      createdAt: p.created_at, createdBy: p.created_by,
      lines: (linesBy.get(p.id) ?? []).map((l: any): PurchaseOrderLine => {
        const kind: StockKind = l.ingredient_id ? "ingredient" : "retail";
        const itemId = l.ingredient_id ?? l.retail_product_id;
        return { id: l.id, itemId, kind, label: label(kind, itemId), quantity: Number(l.quantity), unit: l.unit, unitPriceCents: Number(l.unit_price_cents ?? 0), receivedQty: l.received_qty == null ? null : Number(l.received_qty) };
      }),
    })),
    receipts: (gr.data as any[]).map((r) => ({
      id: r.id, supplierId: r.supplier_id, purchaseOrderId: r.purchase_order_id, receivedAt: r.received_at, receivedBy: r.received_by,
      temperatureC: r.temperature_c == null ? null : Number(r.temperature_c), temperatureOk: r.temperature_ok, packagingOk: r.packaging_ok,
      conforming: r.conforming, hasPhoto: !!r.delivery_note_photo_path, notes: r.notes ?? undefined,
      lines: (r.lines ?? []).map((l: any): ReceiptLine => {
        const kind: StockKind = l.ingredient_id ? "ingredient" : "retail";
        const itemId = l.ingredient_id ?? l.retail_product_id;
        return { itemId, kind, label: label(kind, itemId), unit: l.unit, orderedQty: l.ordered_qty ?? null, qty: Number(l.qty), unitPriceCents: Number(l.unit_price_cents ?? 0), expectedPriceCents: l.expected_price_cents ?? null, lot: l.lot ?? undefined, dlc: l.dlc ?? undefined, ok: l.ok !== false };
      }),
    })),
    waste: (wl.data as any[]).map((w) => {
      const kind: StockKind = w.retail_product_id ? "retail" : "ingredient";
      const itemId = w.ingredient_id ?? w.retail_product_id ?? w.menu_item_id;
      return { id: w.id, itemId, kind, label: label(kind, itemId), quantity: Number(w.quantity), unit: w.unit, reason: w.reason, costCents: w.cost_cents, note: w.note ?? undefined, loggedAt: w.logged_at, loggedBy: w.logged_by };
    }),
    inventories: (inv.data as any[]).map((i) => ({
      id: i.id, zone: i.zone, status: i.status, startedAt: i.started_at, validatedAt: i.validated_at, validatedBy: i.validated_by, varianceCents: i.variance_value_cents,
      lines: (invLinesBy.get(i.id) ?? []).map((l: any): InventoryLine => {
        const kind: StockKind = l.ingredient_id ? "ingredient" : "retail";
        const itemId = l.ingredient_id ?? l.retail_product_id;
        const it = stockItems(carte).find((x) => x.id === itemId);
        return { itemId, kind, label: label(kind, itemId), unit: it?.unit ?? "piece", theoretical: Number(l.theoretical_qty), counted: l.counted_qty == null ? null : Number(l.counted_qty), unitCostCents: Number(l.unit_cost_cents ?? 0) };
      }),
    })),
    prices: (sp.data as any[]).map((p) => ({ ingredientId: p.ingredient_id, supplierId: p.supplier_id, priceCents: Number(p.price_cents_per_unit), date: p.valid_from, source: p.source })),
  };
}

const pick = (s: DemoStocks) => ({ orders: s.orders, receipts: s.receipts, waste: s.waste, inventories: s.inventories, prices: s.prices });

function group(rows: any[], key: string) {
  const m = new Map<string, any[]>();
  for (const r of rows) m.set(r[key], [...(m.get(r[key]) ?? []), r]);
  return m;
}

function labeler(carte: Pick<CarteData, "ingredients" | "retailProducts">) {
  return (kind: StockKind, id: string) => {
    if (kind === "ingredient") return carte.ingredients.find((i) => i.id === id)?.name ?? "Article supprimé";
    const p = carte.retailProducts.find((r) => r.id === id);
    return p ? (p.variant ? `${p.name} · ${p.variant}` : p.name) : "Article supprimé";
  };
}

/** Prochaine précommande au kilo pour les besoins matière (vue commandes). */
export async function getPreorderList() {
  return getPreorders();
}

// ================================================================== Écritures
async function restaurantId(user: SessionUser) {
  return user.restaurantId;
}

/** Applique un mouvement de stock (démo : direct ; Supabase : journal + trigger). */
async function move(kind: StockKind, itemId: string, qty: number, type: string, user: SessionUser, extra: { unitCostCents?: number; lot?: string; dlc?: string; ref?: [string, string]; note?: string } = {}) {
  if (!isSupabaseConfigured()) {
    const carte = demoDb().carte;
    if (kind === "ingredient") {
      const i = carte.ingredients.find((x) => x.id === itemId);
      if (i) i.currentStock = Math.round((i.currentStock + qty) * 1000) / 1000;
    } else {
      const p = carte.retailProducts.find((x) => x.id === itemId);
      if (p) p.currentStock = Math.round(p.currentStock + qty);
    }
    return;
  }
  const db = await sb();
  const { error } = await db.from("stock_movements").insert({
    restaurant_id: await restaurantId(user), [kind === "ingredient" ? "ingredient_id" : "retail_product_id"]: itemId, type, quantity: qty,
    unit_cost_cents: extra.unitCostCents ?? null, lot_number: extra.lot ?? null, dlc: extra.dlc ?? null,
    reference_table: extra.ref?.[0] ?? null, reference_id: extra.ref?.[1] ?? null, note: extra.note ?? null, created_by: user.id,
  });
  if (error) throw new Error(error.message);
}

export interface PoInput {
  supplierId: string;
  origin: PurchaseOrder["origin"];
  expectedOn: string | null;
  notes?: string;
  lines: { itemId: string; kind: StockKind; quantity: number; unit: Unit; unitPriceCents: number }[];
}

export async function createPurchaseOrder(input: PoInput, user: SessionUser): Promise<string> {
  if (!input.lines.length) throw new Error("Le bon de commande est vide.");
  const carte = await getCarte();
  if (!carte.suppliers.some((s) => s.id === input.supplierId)) throw new Error("Fournisseur inconnu.");
  const label = labeler(carte);
  const totalCents = poTotal(input.lines);
  if (!isSupabaseConfigured()) {
    const s = demoStocks(carte);
    const id = uid();
    s.orders.unshift({
      id, reference: nextRef(s.orders), supplierId: input.supplierId, status: "a_valider", origin: input.origin, expectedOn: input.expectedOn,
      sentAt: null, sentToEmail: null, notes: input.notes, totalCents, createdAt: nowIso(), createdBy: user.fullName,
      lines: input.lines.map((l) => ({ id: uid(), ...l, label: label(l.kind, l.itemId), receivedQty: null })),
    });
    return id;
  }
  const db = await sb();
  const { data, error } = await db.from("purchase_orders").insert({
    restaurant_id: user.restaurantId, supplier_id: input.supplierId, status: "a_valider", origin: input.origin, expected_on: input.expectedOn,
    notes: input.notes ?? null, total_cents: totalCents, created_by: user.id, reference: `BC-${Date.now().toString(36).toUpperCase()}`,
  }).select("id").single();
  if (error) throw new Error(error.message);
  const ins = await db.from("purchase_order_lines").insert(input.lines.map((l) => ({
    restaurant_id: user.restaurantId, purchase_order_id: data.id, [l.kind === "ingredient" ? "ingredient_id" : "retail_product_id"]: l.itemId,
    quantity: l.quantity, unit: l.unit, unit_price_cents: l.unitPriceCents,
  })));
  if (ins.error) throw new Error(ins.error.message);
  return data.id;
}

function nextRef(orders: PurchaseOrder[]) {
  const n = orders.reduce((m, o) => Math.max(m, Number(o.reference.replace(/\D/g, "").slice(-4)) || 0), 0) + 1;
  return `BC-${new Date().getFullYear()}-${String(n).padStart(4, "0")}`;
}

export async function setPurchaseOrderStatus(id: string, status: PurchaseOrderStatus, user: SessionUser, email?: string | null) {
  const patch = status === "envoye" ? { sentAt: nowIso(), sentToEmail: email ?? null } : {};
  if (!isSupabaseConfigured()) {
    const po = demoStocks(await getCarte()).orders.find((o) => o.id === id);
    if (!po) throw new Error("Bon de commande introuvable.");
    if (po.status === "recu" || po.status === "annule") throw new Error("Ce bon de commande est clôturé.");
    Object.assign(po, { status, ...patch });
    return;
  }
  const db = await sb();
  const { error } = await db.from("purchase_orders").update({ status, ...(status === "envoye" ? { sent_at: patch.sentAt, sent_to_email: patch.sentToEmail } : {}) }).eq("id", id);
  if (error) throw new Error(error.message);
  void user;
}

export interface ReceiptInput {
  supplierId: string;
  purchaseOrderId: string | null;
  temperatureC: number | null;
  temperatureOk: boolean | null;
  packagingOk: boolean;
  hasPhoto: boolean;
  notes?: string;
  lines: Omit<ReceiptLine, "label">[];
}

/** Réception : entrées en stock (lignes acceptées), mise à jour des prix d'achat et du bon de commande. */
export async function receiveGoods(input: ReceiptInput, user: SessionUser): Promise<string> {
  const carte = await getCarte();
  const label = labeler(carte);
  const lines: ReceiptLine[] = input.lines.map((l) => ({ ...l, label: label(l.kind, l.itemId) }));
  const conforming = input.temperatureOk !== false && input.packagingOk && lines.every((l) => l.ok);
  const id = uid();
  const receivedAt = nowIso();

  if (!isSupabaseConfigured()) {
    const s = demoStocks(carte);
    s.receipts.unshift({ id, supplierId: input.supplierId, purchaseOrderId: input.purchaseOrderId, receivedAt, receivedBy: user.fullName, temperatureC: input.temperatureC, temperatureOk: input.temperatureOk, packagingOk: input.packagingOk, conforming, hasPhoto: input.hasPhoto, notes: input.notes, lines });
    for (const l of lines.filter((x) => x.ok && x.qty > 0)) {
      await move(l.kind, l.itemId, l.qty, "reception", user);
      if (l.kind === "ingredient") {
        const ing = carte.ingredients.find((x) => x.id === l.itemId);
        if (ing && l.unitPriceCents > 0 && l.unitPriceCents !== ing.priceCentsPerUnit) {
          ing.priceCentsPerUnit = l.unitPriceCents;
          s.prices.push({ ingredientId: ing.id, supplierId: input.supplierId, priceCents: l.unitPriceCents, date: today(), source: "reception" });
        }
      }
    }
    const po = s.orders.find((o) => o.id === input.purchaseOrderId);
    if (po) {
      for (const pl of po.lines) {
        const got = lines.find((l) => l.itemId === pl.itemId && l.ok);
        if (got) pl.receivedQty = (pl.receivedQty ?? 0) + got.qty;
      }
      po.status = po.lines.every((pl) => (pl.receivedQty ?? 0) >= pl.quantity - 1e-6) ? "recu" : "partiel";
    }
    return id;
  }

  const db = await sb();
  const { error } = await db.from("goods_receipts").insert({
    id, restaurant_id: user.restaurantId, purchase_order_id: input.purchaseOrderId, supplier_id: input.supplierId, received_by: user.id,
    temperature_c: input.temperatureC, temperature_ok: input.temperatureOk, packaging_ok: input.packagingOk, conforming, notes: input.notes ?? null,
    lines: lines.map((l) => ({
      [l.kind === "ingredient" ? "ingredient_id" : "retail_product_id"]: l.itemId, qty: l.qty, unit: l.unit, ordered_qty: l.orderedQty,
      unit_price_cents: l.unitPriceCents, expected_price_cents: l.expectedPriceCents, lot: l.lot ?? null, dlc: l.dlc ?? null, ok: l.ok,
    })),
  });
  if (error) throw new Error(error.message);
  for (const l of lines.filter((x) => x.ok && x.qty > 0)) {
    await move(l.kind, l.itemId, l.qty, "reception", user, { unitCostCents: l.unitPriceCents, lot: l.lot, dlc: l.dlc, ref: ["goods_receipts", id] });
    if (l.kind === "ingredient" && l.unitPriceCents > 0 && l.expectedPriceCents !== l.unitPriceCents) {
      await db.from("supplier_prices").insert({ restaurant_id: user.restaurantId, supplier_id: input.supplierId, ingredient_id: l.itemId, price_cents_per_unit: l.unitPriceCents, source: "reception" });
      await db.from("ingredients").update({ price_cents_per_unit: l.unitPriceCents }).eq("id", l.itemId);
    }
  }
  if (input.purchaseOrderId) {
    const { data: pls } = await db.from("purchase_order_lines").select("*").eq("purchase_order_id", input.purchaseOrderId);
    let complete = true;
    for (const pl of (pls ?? []) as any[]) {
      const itemId = pl.ingredient_id ?? pl.retail_product_id;
      const got = lines.find((l) => l.itemId === itemId && l.ok);
      const received = Number(pl.received_qty ?? 0) + (got?.qty ?? 0);
      if (got) await db.from("purchase_order_lines").update({ received_qty: received }).eq("id", pl.id);
      if (received < Number(pl.quantity) - 1e-6) complete = false;
    }
    await db.from("purchase_orders").update({ status: complete ? "recu" : "partiel" }).eq("id", input.purchaseOrderId);
  }
  return id;
}

export interface WasteInput {
  itemId: string;
  kind: StockKind;
  quantity: number;
  reason: WasteReason;
  note?: string;
}

export async function logWaste(input: WasteInput, user: SessionUser) {
  const carte = await getCarte();
  const it = stockItems(carte).find((x) => x.id === input.itemId && x.kind === input.kind);
  if (!it) throw new Error("Article introuvable.");
  const costCents = Math.round(input.quantity * it.unitCostCents);
  if (!isSupabaseConfigured()) {
    demoStocks(carte).waste.unshift({ id: uid(), itemId: it.id, kind: it.kind, label: it.name, quantity: input.quantity, unit: it.unit, reason: input.reason, costCents, note: input.note, loggedAt: nowIso(), loggedBy: user.fullName });
    await move(it.kind, it.id, -input.quantity, "perte", user);
    return;
  }
  const db = await sb();
  const { data, error } = await db.from("waste_logs").insert({
    restaurant_id: user.restaurantId, [it.kind === "ingredient" ? "ingredient_id" : "retail_product_id"]: it.id, quantity: input.quantity, unit: it.unit,
    reason: input.reason, cost_cents: costCents, note: input.note ?? null, logged_by: user.id,
  }).select("id").single();
  if (error) throw new Error(error.message);
  await move(it.kind, it.id, -input.quantity, "perte", user, { unitCostCents: it.unitCostCents, ref: ["waste_logs", data.id] });
}

/** Seuil minimum, zone de rangement et fournisseur d'un article. */
export async function updateStockSettings(kind: StockKind, id: string, patch: { min?: number; zone?: string; supplierId?: string | null }) {
  if (!isSupabaseConfigured()) {
    const carte = demoDb().carte;
    if (kind === "ingredient") {
      const i = carte.ingredients.find((x) => x.id === id);
      if (!i) throw new Error("Ingrédient introuvable.");
      if (patch.min != null) i.minStock = patch.min;
      if (patch.zone != null) i.storageZone = patch.zone;
      if (patch.supplierId !== undefined) i.supplierId = patch.supplierId;
    } else {
      const p = carte.retailProducts.find((x) => x.id === id);
      if (!p) throw new Error("Produit introuvable.");
      if (patch.min != null) p.minStock = Math.round(patch.min);
      if (patch.supplierId !== undefined) p.supplierId = patch.supplierId;
    }
    return;
  }
  const db = await sb();
  const table = kind === "ingredient" ? "ingredients" : "retail_products";
  const row: Record<string, unknown> = {};
  if (patch.min != null) row.min_stock = patch.min;
  if (patch.zone != null && kind === "ingredient") row.storage_zone = patch.zone;
  if (patch.supplierId !== undefined) row.supplier_id = patch.supplierId;
  const { error } = await db.from(table).update(row).eq("id", id);
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------------ Inventaires
export async function startInventory(zone: string | null, user: SessionUser): Promise<string> {
  const carte = await getCarte();
  const items = stockItems(carte).filter((i) => !zone || i.zone === zone);
  if (!items.length) throw new Error("Aucun article dans cette zone.");
  const lines: InventoryLine[] = items.map((i) => ({ itemId: i.id, kind: i.kind, label: i.name, unit: i.unit, theoretical: i.stock, counted: null, unitCostCents: i.unitCostCents }));
  if (!isSupabaseConfigured()) {
    const s = demoStocks(carte);
    if (s.inventories.some((x) => x.status === "en_cours" && x.zone === zone)) throw new Error("Un inventaire est déjà en cours pour cette zone.");
    const id = uid();
    s.inventories.unshift({ id, zone, status: "en_cours", startedAt: nowIso(), validatedAt: null, validatedBy: null, lines, varianceCents: null });
    return id;
  }
  const db = await sb();
  const { data, error } = await db.from("inventories").insert({ restaurant_id: user.restaurantId, zone }).select("id").single();
  if (error) throw new Error(error.message);
  const ins = await db.from("inventory_lines").insert(lines.map((l) => ({
    restaurant_id: user.restaurantId, inventory_id: data.id, [l.kind === "ingredient" ? "ingredient_id" : "retail_product_id"]: l.itemId,
    theoretical_qty: l.theoretical, unit_cost_cents: l.unitCostCents,
  })));
  if (ins.error) throw new Error(ins.error.message);
  return data.id;
}

export async function countInventory(inventoryId: string, counts: { itemId: string; counted: number | null }[], user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const inv = demoStocks(await getCarte()).inventories.find((x) => x.id === inventoryId);
    if (!inv || inv.status !== "en_cours") throw new Error("Inventaire introuvable ou déjà validé.");
    for (const c of counts) {
      const l = inv.lines.find((x) => x.itemId === c.itemId);
      if (l) l.counted = c.counted;
    }
    return;
  }
  const db = await sb();
  for (const c of counts) {
    const { error } = await db.from("inventory_lines").update({ counted_qty: c.counted, counted_by: user.id, counted_at: nowIso() })
      .eq("inventory_id", inventoryId).or(`ingredient_id.eq.${c.itemId},retail_product_id.eq.${c.itemId}`);
    if (error) throw new Error(error.message);
  }
}

/** Valide l'inventaire : le stock réel remplace le théorique (mouvements « inventaire »). */
export async function validateInventory(inventoryId: string, user: SessionUser) {
  const data = await getStocks();
  const inv = data.inventories.find((x) => x.id === inventoryId);
  if (!inv || inv.status !== "en_cours") throw new Error("Inventaire introuvable ou déjà validé.");
  const carte = await getCarte();
  const current = stockItems(carte);
  let variance = 0;
  for (const l of inv.lines.filter((x) => x.counted != null)) {
    // Écart calculé contre le stock courant (des ventes ont pu avoir lieu pendant le comptage)
    const now = current.find((c) => c.id === l.itemId)?.stock ?? l.theoretical;
    const delta = (l.counted ?? 0) - now;
    variance += Math.round(((l.counted ?? 0) - l.theoretical) * l.unitCostCents);
    if (Math.abs(delta) > 1e-6) await move(l.kind, l.itemId, delta, "inventaire", user, { unitCostCents: l.unitCostCents, ref: ["inventories", inventoryId] });
  }
  if (!isSupabaseConfigured()) {
    const d = demoStocks(carte).inventories.find((x) => x.id === inventoryId)!;
    Object.assign(d, { status: "valide", validatedAt: nowIso(), validatedBy: user.fullName, varianceCents: variance });
    return;
  }
  const db = await sb();
  const { error } = await db.from("inventories").update({ status: "valide", validated_at: nowIso(), validated_by: user.id, variance_value_cents: variance }).eq("id", inventoryId);
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------------ Fournisseurs
export interface SupplierInput extends Omit<Supplier, "id"> {
  id?: string;
}

export async function saveSupplier(input: SupplierInput, user: SessionUser): Promise<string> {
  if (!isSupabaseConfigured()) {
    const carte = demoDb().carte;
    if (input.id) {
      const s = carte.suppliers.find((x) => x.id === input.id);
      if (!s) throw new Error("Fournisseur introuvable.");
      Object.assign(s, input);
      return s.id;
    }
    const id = uid();
    carte.suppliers.push({ ...input, id });
    carte.suppliers.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    return id;
  }
  const db = await sb();
  const row = {
    name: input.name, type: input.type, is_local_producer: input.isLocalProducer, contact_name: input.contactName ?? null, phone: input.phone ?? null,
    email: input.email ?? null, city: input.city ?? null, delivery_days: input.deliveryDays, market_days: input.marketDays ?? null,
    min_order_cents: input.minOrderCents ?? null, labels: input.labels, notes: input.notes ?? null,
  };
  if (input.id) {
    const { error } = await db.from("suppliers").update(row).eq("id", input.id);
    if (error) throw new Error(error.message);
    return input.id;
  }
  const { data, error } = await db.from("suppliers").insert({ ...row, restaurant_id: user.restaurantId }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

// ================================================================== Démo
function demoStocks(carte: CarteData): DemoStocks {
  const db = demoDb() as ReturnType<typeof demoDb> & { stocks?: DemoStocks };
  if (!db.stocks?.seeded) db.stocks = seedStocks(carte);
  return db.stocks;
}

function rng(seed: number) {
  let x = seed || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0), x / 4294967296);
}

function seedStocks(carte: CarteData): DemoStocks {
  const r = rng(20261206);
  const t = today();
  const at = (daysAgo: number, h = 9) => new Date(Date.parse(`${addDays(t, -daysAgo)}T${String(h).padStart(2, "0")}:15:00+01:00`)).toISOString();
  const items = stockItems(carte);
  const bySup = (sid: string) => items.filter((i) => i.supplierId === sid);

  // Historique des prix : 6 relevés sur 5 mois, hausses marquées sur grenouilles, morilles et foie gras
  const hot: Record<string, number> = { "Cuisses de grenouilles": 0.09, "Morilles séchées": 0.14, "Foie gras de canard cru extra": 0.07, "Beurre doux AOP": 0.05 };
  const prices: PricePoint[] = [];
  for (const ing of carte.ingredients) {
    const rise = hot[ing.name] ?? (r() - 0.45) * 0.06;
    for (let k = 5; k >= 0; k--) {
      const f = 1 - rise * (k / 5) + (k ? (r() - 0.5) * 0.015 : 0);
      prices.push({ ingredientId: ing.id, supplierId: ing.supplierId, priceCents: Math.round(ing.priceCentsPerUnit * f), date: addDays(t, -k * 28), source: k % 2 ? "reception" : "manuel" });
    }
  }

  // Bons de commande et réceptions des 6 dernières semaines
  const orders: PurchaseOrder[] = [];
  const receipts: GoodsReceipt[] = [];
  let n = 0;
  for (const s of carte.suppliers) {
    const list = bySup(s.id);
    if (!list.length) continue;
    const rounds = s.deliveryDays.length >= 3 ? 6 : 4;
    for (let k = rounds; k >= 0; k--) {
      const daysAgo = k * 7 + Math.floor(r() * 3);
      const lines = list.filter(() => r() < 0.55).slice(0, 6).map((it): PurchaseOrderLine => {
        const q = it.unit === "piece" ? Math.max(6, Math.round(it.min * (1 + r()))) : Math.max(0.5, Math.round(it.min * (1 + r()) * 2) / 2);
        return { id: uid(), itemId: it.id, kind: it.kind, label: it.name, quantity: q, unit: it.unit, unitPriceCents: it.unitCostCents, receivedQty: null };
      });
      if (!lines.length) continue;
      n++;
      const id = uid();
      const status: PurchaseOrderStatus = k === 0 ? (n % 2 ? "envoye" : "a_valider") : "recu";
      const created = at(daysAgo + 1, 15);
      const po: PurchaseOrder = {
        id, reference: `BC-${new Date().getFullYear()}-${String(n).padStart(4, "0")}`, supplierId: s.id, status, origin: r() < 0.6 ? "seuil_minimum" : "manuel",
        expectedOn: addDays(t, -daysAgo + (k === 0 ? 2 : 0)), sentAt: status === "a_valider" ? null : created, sentToEmail: status === "a_valider" ? null : s.email ?? null,
        lines, totalCents: poTotal(lines), createdAt: created, createdBy: "Chef Antoine",
      };
      if (k > 0) {
        const short = r() < 0.2 ? Math.floor(r() * lines.length) : -1;
        const temp = /froid|poisson/i.test(list[0].zone) ? Math.round((1.5 + r() * 3.2) * 10) / 10 : null;
        const tempOk = temp == null ? null : temp <= (/poisson/i.test(list[0].zone) ? 2 : 4);
        const rl: ReceiptLine[] = lines.map((l, i) => {
          const it = items.find((x) => x.id === l.itemId)!;
          const qty = i === short ? Math.round(l.quantity * 0.7 * 10) / 10 : l.quantity;
          l.receivedQty = qty;
          const perishable = /froid|poisson/i.test(it.zone);
          const dlcIn = perishable ? 3 + Math.floor(r() * 8) : 60 + Math.floor(r() * 200);
          return { itemId: l.itemId, kind: l.kind, label: l.label, unit: l.unit, orderedQty: l.quantity, qty, unitPriceCents: l.unitPriceCents, expectedPriceCents: l.unitPriceCents, lot: `L${(daysAgo * 37 + i * 11).toString(36).toUpperCase()}${n}`, dlc: addDays(t, -daysAgo + dlcIn), ok: true };
        });
        if (short >= 0) po.status = "partiel";
        receipts.push({ id: uid(), supplierId: s.id, purchaseOrderId: id, receivedAt: at(daysAgo, 8 + Math.floor(r() * 3)), receivedBy: r() < 0.5 ? "Kevin (commis)" : "Chef Antoine", temperatureC: temp, temperatureOk: tempOk, packagingOk: r() > 0.05, conforming: tempOk !== false, hasPhoto: r() < 0.8, lines: rl });
        if (po.status === "partiel" && k > 1) po.status = "recu";
      }
      orders.push(po);
    }
  }
  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  receipts.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  // Pertes des 45 derniers jours
  const reasons: WasteReason[] = ["dlc_depassee", "dlc_depassee", "surproduction", "surproduction", "erreur_preparation", "casse", "qualite", "retour_client"];
  const perishables = items.filter((i) => i.kind === "ingredient" && /froid|poisson/i.test(i.zone));
  const waste: WasteLog[] = Array.from({ length: 34 }, () => {
    const it = perishables[Math.floor(r() * perishables.length)];
    const q = it.unit === "piece" ? 1 + Math.floor(r() * 4) : Math.round((0.1 + r() * 0.9) * 10) / 10;
    const reason = reasons[Math.floor(r() * reasons.length)];
    return { id: uid(), itemId: it.id, kind: it.kind, label: it.name, quantity: q, unit: it.unit, reason, costCents: Math.round(q * it.unitCostCents), loggedAt: at(Math.floor(r() * 45), 15 + Math.floor(r() * 7)), loggedBy: r() < 0.5 ? "Chef Antoine" : "Kevin (commis)", note: reason === "retour_client" ? "Cuisson trop poussée" : undefined };
  }).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));

  // Inventaires mensuels validés
  const inventories: Inventory[] = [28, 56].map((daysAgo) => {
    const lines = items.map((i): InventoryLine => {
      const drift = i.unit === "piece" ? Math.round((r() - 0.6) * 3) : Math.round((r() - 0.62) * i.min * 0.25 * 100) / 100;
      return { itemId: i.id, kind: i.kind, label: i.name, unit: i.unit, theoretical: i.stock, counted: Math.max(0, i.stock + drift), unitCostCents: i.unitCostCents };
    });
    const varianceCents = lines.reduce((s, l) => s + Math.round(((l.counted ?? 0) - l.theoretical) * l.unitCostCents), 0);
    return { id: uid(), zone: null, status: "valide", startedAt: at(daysAgo, 7), validatedAt: at(daysAgo, 10), validatedBy: "Chef Antoine", lines, varianceCents };
  });

  // Quelques articles sous le seuil pour la démo
  for (const name of ["Morilles séchées", "Crème fraîche liquide 35 %", "Persil plat", "Pavés de truite de mer"]) {
    const i = carte.ingredients.find((x) => x.name === name);
    if (i) i.currentStock = Math.round(i.minStock * 0.55 * 100) / 100;
  }
  const rp = carte.retailProducts.find((p) => p.variant === "Grenouille en persillade");
  if (rp) rp.currentStock = 3;

  return { seeded: true, orders, receipts, waste, inventories, prices };
}
