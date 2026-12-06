import "server-only";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import { demoDb } from "./demo-store";
import { getCarte } from "./carte";
import { sid } from "@/lib/seed/ids";
import { CAVE_SUPPLIERS, WINE_DEFS } from "@/lib/seed/cave-data";
import type { CarteData } from "@/lib/carte/types";
import type { Wine, WineMovement, WineMovementType } from "@/lib/cave/engine";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

async function sb() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

export interface CaveData {
  wines: Wine[];
  movements: WineMovement[];
}

interface DemoCave extends CaveData {
  seeded: boolean;
}

// ================================================================== Lecture
export async function getCave(): Promise<CaveData> {
  if (!isSupabaseConfigured()) {
    const c = demoCave(await getCarte());
    return structuredClone({ wines: c.wines, movements: c.movements });
  }
  const db = await sb();
  const since = new Date(Date.now() - 120 * 86_400_000).toISOString();
  const [w, m, p] = await Promise.all([
    db.from("wines").select("*").eq("active", true).order("region").order("name"),
    db.from("wine_stock_movements").select("*").gte("created_at", since).order("created_at", { ascending: false }),
    db.from("wine_pairings").select("wine_id, menu_item_id, set_menu_id"),
  ]);
  for (const r of [w, m, p]) if (r.error) throw new Error(r.error.message);
  const pairBy = new Map<string, string[]>();
  for (const x of p.data as any[]) pairBy.set(x.wine_id, [...(pairBy.get(x.wine_id) ?? []), x.menu_item_id ?? x.set_menu_id]);
  return {
    wines: (w.data as any[]).map((r): Wine => ({
      id: r.id, kind: r.kind, name: r.name, domain: r.domain ?? undefined, appellation: r.appellation ?? undefined, region: r.region ?? undefined,
      vintage: r.vintage, color: r.color, grapes: r.grape_varieties ?? [], bottleCl: r.bottle_volume_cl, glassCl: r.glass_volume_cl,
      purchasePriceCents: r.purchase_price_cents, bottlePriceCents: r.bottle_price_cents, glassPriceCents: r.glass_price_cents, takeawayPriceCents: r.takeaway_price_cents,
      supplierId: r.supplier_id, stock: r.stock_bottles, minStock: r.min_stock_bottles, location: r.location ?? undefined, description: r.ai_description ?? undefined,
      tastingNotes: r.tasting_notes ?? undefined, onList: r.on_list, soldByGlass: r.sold_by_glass, usedInMenuItemId: r.used_in_menu_item_id,
      pairings: pairBy.get(r.id) ?? [], active: r.active,
    })),
    movements: (m.data as any[]).map((r): WineMovement => ({
      id: r.id, wineId: r.wine_id, type: r.type, quantity: r.quantity_bottles, openedAt: r.opened_at, glassesSold: r.glasses_sold, glassesLost: r.glasses_lost,
      closedAt: r.note?.startsWith("[terminée]") ? r.created_at : null, unitCostCents: r.unit_cost_cents, note: r.note ?? undefined, createdAt: r.created_at, createdBy: r.created_by,
    })),
  };
}

/** Valeur de la cave au prix d'achat HT (tableau de bord). */
export async function getCaveValue() {
  const { wines } = await getCave();
  return wines.reduce((s, w) => s + Math.max(0, w.stock) * w.purchasePriceCents, 0);
}

// ================================================================== Écritures
export type WineInput = Omit<Wine, "id" | "stock" | "active"> & { id?: string; stock?: number };

export async function saveWine(input: WineInput, user: SessionUser): Promise<string> {
  if (!isSupabaseConfigured()) {
    const c = demoCave(await getCarte());
    if (input.id) {
      const w = c.wines.find((x) => x.id === input.id);
      if (!w) throw new Error("Référence introuvable.");
      const { stock: _s, ...rest } = input;
      void _s;
      Object.assign(w, rest);
      return w.id;
    }
    const id = uid();
    c.wines.push({ ...input, id, stock: 0, active: true });
    if (input.stock) await moveWine(id, "achat", input.stock, user, { unitCostCents: input.purchasePriceCents, note: "Stock initial" });
    return id;
  }
  const db = await sb();
  const row = {
    kind: input.kind, name: input.name, domain: input.domain ?? null, appellation: input.appellation ?? null, region: input.region ?? null, vintage: input.vintage ?? null,
    color: input.color ?? null, grape_varieties: input.grapes, bottle_volume_cl: input.bottleCl, glass_volume_cl: input.glassCl, purchase_price_cents: input.purchasePriceCents,
    bottle_price_cents: input.bottlePriceCents, glass_price_cents: input.glassPriceCents, takeaway_price_cents: input.takeawayPriceCents, supplier_id: input.supplierId,
    min_stock_bottles: input.minStock, location: input.location ?? null, ai_description: input.description ?? null, tasting_notes: input.tastingNotes ?? null,
    on_list: input.onList, sold_by_glass: input.soldByGlass, used_in_menu_item_id: input.usedInMenuItemId,
  };
  let id = input.id;
  if (id) {
    const { error } = await db.from("wines").update(row).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { data, error } = await db.from("wines").insert({ ...row, restaurant_id: user.restaurantId }).select("id").single();
    if (error) throw new Error(error.message);
    id = data.id as string;
    if (input.stock) await moveWine(id, "achat", input.stock, user, { unitCostCents: input.purchasePriceCents, note: "Stock initial" });
  }
  await db.from("wine_pairings").delete().eq("wine_id", id);
  if (input.pairings.length) {
    const { error } = await db.from("wine_pairings").insert(input.pairings.map((m) => ({ restaurant_id: user.restaurantId, wine_id: id, menu_item_id: m })));
    if (error) throw new Error(error.message);
  }
  return id;
}

export async function moveWine(wineId: string, type: WineMovementType, quantity: number, user: SessionUser, extra: { unitCostCents?: number; note?: string } = {}): Promise<string> {
  const opened = type === "ouverture_verre" ? nowIso() : null;
  if (!isSupabaseConfigured()) {
    const c = demoCave(await getCarte());
    const w = c.wines.find((x) => x.id === wineId);
    if (!w) throw new Error("Référence introuvable.");
    if (quantity < 0 && w.stock + quantity < 0) throw new Error(`Plus que ${w.stock} bouteille${w.stock > 1 ? "s" : ""} en stock.`);
    w.stock += quantity;
    const id = uid();
    c.movements.unshift({ id, wineId, type, quantity, openedAt: opened, glassesSold: type === "ouverture_verre" ? 0 : null, glassesLost: null, closedAt: null, unitCostCents: extra.unitCostCents ?? w.purchasePriceCents, note: extra.note, createdAt: nowIso(), createdBy: user.fullName });
    return id;
  }
  const db = await sb();
  const { data, error } = await db.from("wine_stock_movements").insert({
    restaurant_id: user.restaurantId, wine_id: wineId, type, quantity_bottles: quantity, opened_at: opened, glasses_sold: type === "ouverture_verre" ? 0 : null,
    unit_cost_cents: extra.unitCostCents ?? null, note: extra.note ?? null, created_by: user.id,
  }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** Verres servis ou perdus sur une bouteille ouverte ; `close` la termine. */
export async function updateOpenBottle(movementId: string, patch: { served?: number; lost?: number; close?: boolean }) {
  if (!isSupabaseConfigured()) {
    const m = demoCave(await getCarte()).movements.find((x) => x.id === movementId);
    if (!m || m.type !== "ouverture_verre" || m.closedAt) throw new Error("Bouteille introuvable ou déjà terminée.");
    m.glassesSold = (m.glassesSold ?? 0) + (patch.served ?? 0);
    m.glassesLost = (m.glassesLost ?? 0) + (patch.lost ?? 0);
    if (patch.close) m.closedAt = nowIso();
    return;
  }
  const db = await sb();
  const { data: m, error } = await db.from("wine_stock_movements").select("glasses_sold, glasses_lost, note").eq("id", movementId).single();
  if (error || !m) throw new Error("Bouteille introuvable.");
  const { error: e2 } = await db.from("wine_stock_movements").update({
    glasses_sold: (m.glasses_sold ?? 0) + (patch.served ?? 0), glasses_lost: (m.glasses_lost ?? 0) + (patch.lost ?? 0),
    ...(patch.close ? { note: `[terminée] ${m.note ?? ""}`.trim() } : {}),
  }).eq("id", movementId);
  if (e2) throw new Error(e2.message);
}

// ================================================================== Démo
function demoCave(carte: CarteData): DemoCave {
  const db = demoDb() as ReturnType<typeof demoDb> & { cave?: DemoCave };
  if (!db.cave?.seeded) db.cave = seedCave(carte);
  return db.cave;
}

function seedCave(carte: CarteData): DemoCave {
  // Fournisseurs vignerons ajoutés à la liste des fournisseurs
  for (const s of CAVE_SUPPLIERS) {
    const id = sid(`sup:${s.key}`);
    if (!carte.suppliers.some((x) => x.id === id)) carte.suppliers.push({ id, ...s, deliveryDays: [...s.deliveryDays], labels: [...s.labels] });
  }
  carte.suppliers.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const grossiste = carte.suppliers.find((s) => s.name.startsWith("Épicerie & crèmerie"))?.id ?? null;
  const gourmand = carte.items.find((i) => /champagne gourmand/i.test(i.name))?.id ?? null;
  const findItems = (keys: string[]) =>
    [...new Set(keys.flatMap((k) => carte.items.filter((i) => i.name.toLowerCase().includes(k.toLowerCase())).map((i) => i.id)))].slice(0, 4);

  const wines: Wine[] = WINE_DEFS.map((d) => ({
    id: sid(`wine:${d.key}`), kind: d.kind, name: d.name, domain: d.domain, appellation: d.appellation || undefined, region: d.region, vintage: d.vintage, color: d.color,
    grapes: d.grapes, bottleCl: d.bottleCl ?? 75, glassCl: d.glass ? d.glassCl ?? 12 : null, purchasePriceCents: Math.round(d.purchase * 100),
    bottlePriceCents: d.bottle ? Math.round(d.bottle * 100) : null, glassPriceCents: d.glass ? Math.round(d.glass * 100) : null,
    takeawayPriceCents: d.takeaway ? Math.round(d.takeaway * 100) : null,
    supplierId: d.supplier === "grossiste" ? grossiste : sid(`sup:${d.supplier}`), stock: d.stock, minStock: d.min, location: d.location,
    tastingNotes: d.notes, onList: true, soldByGlass: !!d.glass, usedInMenuItemId: d.gourmand ? gourmand : null, pairings: findItems(d.pairs), active: true,
  }));

  // 90 jours de mouvements : ventes à la bouteille, ouvertures au verre, achats, quelques casses
  let x = 4242;
  const r = () => ((x = (x * 1664525 + 1013904223) >>> 0), x / 4294967296);
  const movements: WineMovement[] = [];
  const now = Date.now();
  for (const w of wines) {
    const pace = w.kind === "biere" ? 0.9 : w.kind === "spiritueux" ? 0.05 : w.bottlePriceCents && w.bottlePriceCents > 6000 ? 0.06 : 0.22;
    let restock = 0;
    for (let d = 90; d >= 1; d--) {
      const at = (h: number) => new Date(now - d * 86_400_000 + h * 3_600_000 - (now % 86_400_000)).toISOString();
      if (r() < pace) {
        const q = 1 + (r() < 0.2 ? 1 : 0);
        movements.push({ id: uid(), wineId: w.id, type: "vente_bouteille", quantity: -q, openedAt: null, glassesSold: null, glassesLost: null, closedAt: null, unitCostCents: w.purchasePriceCents, createdAt: at(21), createdBy: "Salle" });
        restock += q;
      }
      if (w.soldByGlass && r() < pace * 1.4) {
        const n = Math.floor((w.bottleCl / (w.glassCl ?? 12)));
        const lost = r() < 0.15 ? 1 + Math.floor(r() * 2) : 0;
        movements.push({ id: uid(), wineId: w.id, type: "ouverture_verre", quantity: -1, openedAt: at(12), glassesSold: n - lost, glassesLost: lost, closedAt: at(22), unitCostCents: w.purchasePriceCents, createdAt: at(12), createdBy: "Bar" });
        restock += 1;
      }
      if (restock >= 6 && r() < 0.3) {
        const q = Math.ceil(restock / 6) * 6;
        movements.push({ id: uid(), wineId: w.id, type: "achat", quantity: q, openedAt: null, glassesSold: null, glassesLost: null, closedAt: null, unitCostCents: w.purchasePriceCents, createdAt: at(10), createdBy: "Gérant" });
        restock = 0;
      }
      if (r() < 0.004) movements.push({ id: uid(), wineId: w.id, type: "casse", quantity: -1, openedAt: null, glassesSold: null, glassesLost: null, closedAt: null, unitCostCents: w.purchasePriceCents, note: "Bouteille cassée au service", createdAt: at(20), createdBy: "Salle" });
    }
  }
  // Bouteilles ouvertes en ce moment au verre
  for (const [key, ago, sold, lost] of [["mondeuse_bugey", 1, 3, 0], ["saint_veran", 0, 2, 0], ["cerdon", 2, 4, 1], ["savagnin", 4, 2, 0], ["champagne_brut", 0, 3, 0]] as const) {
    const w = wines.find((v) => v.id === sid(`wine:${key}`));
    if (!w) continue;
    const opened = new Date(now - ago * 86_400_000 - 3 * 3_600_000).toISOString();
    movements.push({ id: uid(), wineId: w.id, type: "ouverture_verre", quantity: -1, openedAt: opened, glassesSold: sold, glassesLost: lost, closedAt: null, unitCostCents: w.purchasePriceCents, createdAt: opened, createdBy: "Bar" });
  }
  movements.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { seeded: true, wines, movements };
}
