import "server-only";
import { fireAutomation } from "@/lib/automations/run";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import { demoDb } from "./demo-store";
import { getCarte } from "./carte";
import { getServiceCalendar } from "./calendar";
import {
  addLines, cancelOrder, catalogueForOrder, closeOrder, fireCourse, getOrder, runAsPublic, salleInternals, setTicketsStatus,
} from "./salle";
import {
  DEFAULT_PREORDER_SETTINGS, depositFor, kiloItems, kiloPrice, pickupSlots, preorderTotal, serviceForPickup, validatePreorder,
  type Preorder, type PreorderSettings, type PreorderStatus,
} from "@/lib/emporter/engine";
import { addDaysIso, parisParts } from "@/lib/menu/service";
import type { AllergenCode } from "@/lib/constants/allergens";
import type { LineRequest } from "@/lib/salle/engine";
import type { Order, OrderChannel } from "@/lib/salle/types";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

const { demo, sb, loadCarte, mapOrder, ORDER_SELECT, syncTable, fail } = salleInternals;
const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

// ================================================================== Réglages
export async function getPreorderSettings(): Promise<PreorderSettings> {
  if (!isSupabaseConfigured()) return (demoDb() as { preorderSettings?: PreorderSettings }).preorderSettings ?? DEFAULT_PREORDER_SETTINGS;
  const db = await sb();
  const { data } = await db.from("restaurants").select("settings").limit(1).maybeSingle();
  const s = (data?.settings ?? {}) as any;
  const dep = s.preorder_deposit ?? {};
  return {
    minLeadDays: Number(s.preorder_min_lead_days ?? 7),
    deposit:
      dep.type === "fixed_cents" ? { type: "fixed_cents", value: Number(dep.value ?? 0) }
      : dep.type === "none" ? { type: "none", value: 0 }
      : { type: "percent", value: Number(dep.value ?? 0.3) },
  };
}

async function restaurantId(user: SessionUser | null): Promise<string> {
  if (user) return user.restaurantId;
  const db = await sb();
  const { data, error } = await db.from("restaurants").select("id").limit(1).single();
  if (error || !data) throw new Error("Établissement introuvable.");
  return data.id;
}

// ================================================================== Commandes à emporter
/** Commandes à emporter du jour et à venir (les récupérées / annulées du jour comprises). */
export async function getTakeawayOrders(): Promise<Order[]> {
  const today = parisParts(new Date()).date;
  if (!isSupabaseConfigured()) {
    const s = await emporterDemo();
    return structuredClone(
      s.salle.orders.filter((o) => o.mode === "emporter" && o.businessDate >= today).sort((a, b) => (a.pickupAt ?? "").localeCompare(b.pickupAt ?? "")),
    );
  }
  const db = await sb();
  const { data, error } = await db
    .from("orders")
    .select(ORDER_SELECT)
    .eq("mode", "emporter")
    .gte("business_date", today)
    .order("pickup_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data as any[]).map(mapOrder);
}

export interface TakeawayInput {
  guestName: string;
  guestPhone?: string;
  guestEmail?: string;
  pickupAt: string; // ISO
  notes?: string;
  allergies: AllergenCode[];
  channel: OrderChannel;
}

/**
 * Crée une commande à emporter. Prise par l'équipe (téléphone, comptoir) : acceptée d'emblée.
 * En ligne (`user` null) : le créneau doit faire partie des créneaux proposés, statut « reçue ».
 */
async function createTakeawayOrderImpl(input: TakeawayInput, lines: LineRequest[], user: SessionUser | null): Promise<string> {
  const cal = await getServiceCalendar();
  const at = new Date(input.pickupAt);
  if (Number.isNaN(at.getTime())) fail("Heure de retrait invalide.");
  if (!user) {
    if (!lines.length) fail("Votre panier est vide.");
    const ok = pickupSlots(cal, parisParts(at).date, new Date()).some((s) => s.at === at.toISOString());
    if (!ok) fail("Ce créneau de retrait n'est plus disponible, merci d'en choisir un autre.");
  } else if (at.getTime() < Date.now() - 10 * 60_000) {
    fail("L'heure de retrait est déjà passée.");
  }
  const slot = serviceForPickup(cal, at);
  const status = user ? "acceptee" : "recue";

  if (!isSupabaseConfigured()) {
    const s = await emporterDemo();
    const number = Math.max(0, ...s.salle.orders.filter((o) => o.businessDate === slot.date).map((o) => o.number)) + 1;
    const order: Order = {
      id: uid(), number, businessDate: slot.date, mode: "emporter", channel: input.channel, takeawayStatus: status, pickupAt: at.toISOString(),
      status: "ouverte", service: slot.service, tableId: null, covers: null, serverId: user?.id ?? null, serverName: user?.fullName ?? null,
      guestName: input.guestName, guestPhone: input.guestPhone, guestEmail: input.guestEmail, notes: input.notes, allergies: input.allergies,
      paidOnline: false, subtotalCents: 0, offeredCents: 0, totalCents: 0, vatBreakdown: {}, openedAt: nowIso(), closedAt: null, items: [],
    };
    s.salle.orders.push(order);
    try {
      if (lines.length) await addLines(order.id, lines, user);
    } catch (e) {
      s.salle.orders = s.salle.orders.filter((o) => o.id !== order.id);
      throw e;
    }
    return order.id;
  }

  const db = await sb();
  const { data, error } = await db
    .from("orders")
    .insert({
      restaurant_id: await restaurantId(user), mode: "emporter", channel: input.channel, status: "ouverte", takeaway_status: status,
      service: slot.service, business_date: slot.date, pickup_at: at.toISOString(), server_id: user?.id ?? null,
      guest_name: input.guestName, guest_phone: input.guestPhone ?? null, guest_email: input.guestEmail ?? null,
      notes: input.notes ?? null, allergies: input.allergies,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  try {
    if (lines.length) await addLines(data.id, lines, user);
  } catch (e) {
    await db.from("orders").delete().eq("id", data.id);
    throw e;
  }
  return data.id;
}

/** Commande en ligne (click & collect) : client service role, contrôles identiques. */
export function createOnlineTakeawayOrder(input: Omit<TakeawayInput, "channel">, lines: LineRequest[]) {
  return runAsPublic(() => createTakeawayOrder({ ...input, channel: "en_ligne" }, lines, null));
}

export function getPublicOrder(id: string) {
  return runAsPublic(() => getOrder(id));
}

export async function markOrderPaidOnline(orderId: string, sessionId: string, paymentIntent: string | null) {
  if (!isSupabaseConfigured()) {
    const o = (await emporterDemo()).salle.orders.find((x) => x.id === orderId);
    if (o) o.paidOnline = true;
    return;
  }
  return runAsPublic(async () => {
    const db = await sb();
    const { data: o } = await db.from("orders").select("restaurant_id, total_cents, paid_online").eq("id", orderId).single();
    if (!o || o.paid_online) return;
    await db.from("orders").update({ paid_online: true, stripe_checkout_session_id: sessionId, stripe_payment_intent_id: paymentIntent }).eq("id", orderId);
    await db.from("payments").insert({
      restaurant_id: o.restaurant_id, order_id: orderId, method: "stripe", amount_cents: o.total_cents, source: "stripe", external_ref: paymentIntent ?? sessionId,
    });
  });
}

export type TakeawayAction = "accepter" | "lancer" | "prete" | "annuler";

async function takeawayStepImpl(orderId: string, action: TakeawayAction, user: SessionUser): Promise<void> {
  const res = (await getOrder(orderId)) ?? fail("Commande introuvable.");
  const o = res.order;
  if (o.mode !== "emporter") fail("Ce n'est pas une commande à emporter.");
  if (o.status === "cloturee" || o.status === "annulee") fail("Cette commande est terminée.");

  if (action === "lancer") {
    if (!o.items.some((i) => !i.voidedAt)) fail("La commande est vide.");
    await fireCourse(orderId, "all", user);
    return setStoredStatus(orderId, null);
  }
  if (action === "accepter") return setStoredStatus(orderId, "acceptee");
  if (action === "prete") {
    if (o.items.some((i) => !i.voidedAt && i.fireStatus === "en_attente")) await fireCourse(orderId, "all", user);
    const ids = await openTicketIds(orderId);
    if (ids.length) await setTicketsStatus(ids, "pret");
    return setStoredStatus(orderId, "prete");
  }
  // annuler : bons cuisine annulés, commande annulée (rien n'est encaissé par l'app)
  if (!isSupabaseConfigured()) {
    const s = await emporterDemo();
    const d = s.salle.orders.find((x) => x.id === orderId)!;
    for (const k of s.salle.tickets) if (k.orderId === orderId && k.status !== "remis" && k.status !== "servi") k.status = "annule";
    Object.assign(d, { status: "annulee", takeawayStatus: "annulee", closedAt: nowIso() });
    return;
  }
  if (o.items.every((i) => i.voidedAt || i.fireStatus === "en_attente")) return cancelOrder(orderId);
  const db = await sb();
  await db.from("kitchen_tickets").update({ status: "annule" }).eq("order_id", orderId).in("status", ["en_attente", "recu", "en_preparation", "pret"]);
  await db.from("orders").update({ status: "annulee", takeaway_status: "annulee", closed_at: nowIso() }).eq("id", orderId);
}

/** Remise au client : clôture (encaissement sur la caisse, référence du ticket facultative). */
export function handOver(orderId: string, posTicketRef: string | null) {
  return closeOrder(orderId, posTicketRef);
}

async function openTicketIds(orderId: string): Promise<string[]> {
  if (!isSupabaseConfigured()) {
    return (await emporterDemo()).salle.tickets.filter((k) => k.orderId === orderId && ["recu", "en_preparation"].includes(k.status)).map((k) => k.id);
  }
  const db = await sb();
  const { data } = await db.from("kitchen_tickets").select("id").eq("order_id", orderId).in("status", ["recu", "en_preparation"]);
  return ((data ?? []) as any[]).map((k) => k.id);
}

/** Statut forcé (accepter, prête) ou recalculé depuis les bons (null). */
async function setStoredStatus(orderId: string, status: Order["takeawayStatus"] | null) {
  if (!isSupabaseConfigured()) {
    const s = await emporterDemo();
    const o = s.salle.orders.find((x) => x.id === orderId)!;
    if (status) o.takeawayStatus = status;
    syncTable(s.salle, o);
    return;
  }
  if (!status) return; // refreshOrderDb (appelé par fireCourse) a déjà recalculé le statut
  const db = await sb();
  const { error } = await db.from("orders").update({ takeaway_status: status }).eq("id", orderId);
  if (error) throw new Error(error.message);
}

export { catalogueForOrder };

// ================================================================== Précommandes au kilo
export async function getPreorders(): Promise<Preorder[]> {
  if (!isSupabaseConfigured()) {
    const s = await emporterDemo();
    return structuredClone(s.emporter.preorders).sort((a, b) => a.pickupDate.localeCompare(b.pickupDate) || a.guestName.localeCompare(b.guestName, "fr"));
  }
  const db = await sb();
  const since = addDaysIso(parisParts(new Date()).date, -14);
  const { data, error } = await db
    .from("preorders")
    .select("*, menu_items(name)")
    .gte("pickup_date", since)
    .order("pickup_date")
    .order("guest_name");
  if (error) throw new Error(error.message);
  return (data as any[]).map(mapPreorder);
}

export interface PreorderInput {
  guestName: string;
  guestPhone?: string;
  guestEmail?: string;
  menuItemId: string;
  quantityG: number;
  pickupDate: string;
  pickupSlot?: string;
  notes?: string;
  channel: Preorder["channel"];
  depositPaid?: boolean;
}

async function createPreorderImpl(input: PreorderInput, user: SessionUser | null): Promise<Preorder> {
  const [carte, settings] = await Promise.all([loadCarte(), getPreorderSettings()]);
  const item = kiloItems(carte).find((i) => i.id === input.menuItemId);
  const err = validatePreorder(item, input.quantityG, input.pickupDate, new Date(), settings);
  if (err) fail(err);
  const pricePerKgCents = kiloPrice(item!)!;
  const totalCents = preorderTotal(input.quantityG, pricePerKgCents);
  const depositCents = depositFor(totalCents, settings);
  const status: PreorderStatus = user ? "confirmee" : "recue";

  if (!isSupabaseConfigured()) {
    const s = await emporterDemo();
    const p: Preorder = {
      id: uid(), guestName: input.guestName, guestPhone: input.guestPhone, guestEmail: input.guestEmail, menuItemId: item!.id, itemName: item!.name,
      quantityG: input.quantityG, pricePerKgCents, totalCents, pickupDate: input.pickupDate, pickupSlot: input.pickupSlot, depositCents,
      depositPaidAt: input.depositPaid ? nowIso() : null, status, channel: input.channel, reminderSentAt: null, pickedUpAt: null,
      notes: input.notes, createdAt: nowIso(),
    };
    s.emporter.preorders.push(p);
    return structuredClone(p);
  }
  const db = await sb();
  const { data, error } = await db
    .from("preorders")
    .insert({
      restaurant_id: await restaurantId(user), guest_name: input.guestName, guest_phone: input.guestPhone ?? null, guest_email: input.guestEmail ?? null,
      menu_item_id: item!.id, quantity_g: input.quantityG, price_per_kg_cents: pricePerKgCents, total_cents: totalCents,
      pickup_date: input.pickupDate, pickup_slot: input.pickupSlot ?? null, deposit_cents: depositCents,
      deposit_paid_at: input.depositPaid ? nowIso() : null, status, channel: input.channel, notes: input.notes ?? null, created_by: user?.id ?? null,
    })
    .select("*, menu_items(name)")
    .single();
  if (error) throw new Error(error.message);
  return mapPreorder(data);
}

export function createOnlinePreorder(input: Omit<PreorderInput, "channel" | "depositPaid">) {
  return runAsPublic(() => createPreorder({ ...input, channel: "en_ligne" }, null));
}

export interface PreorderPatch {
  status?: PreorderStatus;
  depositPaid?: boolean;
  notes?: string;
}

export async function updatePreorder(id: string, patch: PreorderPatch) {
  if (!isSupabaseConfigured()) {
    const p = (await emporterDemo()).emporter.preorders.find((x) => x.id === id) ?? fail("Précommande introuvable.");
    if (patch.status) {
      p.status = patch.status;
      p.pickedUpAt = patch.status === "recuperee" ? nowIso() : null;
    }
    if (patch.depositPaid !== undefined) p.depositPaidAt = patch.depositPaid ? (p.depositPaidAt ?? nowIso()) : null;
    if (patch.notes !== undefined) p.notes = patch.notes || undefined;
    return;
  }
  const db = await sb();
  const row: Record<string, unknown> = {};
  if (patch.status) Object.assign(row, { status: patch.status, picked_up_at: patch.status === "recuperee" ? nowIso() : null });
  if (patch.depositPaid !== undefined) row.deposit_paid_at = patch.depositPaid ? nowIso() : null;
  if (patch.notes !== undefined) row.notes = patch.notes || null;
  const { error } = await db.from("preorders").update(row).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function markPreorderDepositPaid(id: string, sessionId: string, paymentIntent: string | null) {
  if (!isSupabaseConfigured()) return updatePreorder(id, { depositPaid: true });
  return runAsPublic(async () => {
    const db = await sb();
    const { data: p } = await db.from("preorders").select("restaurant_id, deposit_cents, deposit_paid_at, status").eq("id", id).single();
    if (!p || p.deposit_paid_at) return;
    await db.from("preorders").update({ deposit_paid_at: nowIso(), stripe_checkout_session_id: sessionId, status: p.status === "recue" ? "confirmee" : p.status }).eq("id", id);
    await db.from("payments").insert({
      restaurant_id: p.restaurant_id, preorder_id: id, method: "stripe", amount_cents: p.deposit_cents, source: "stripe", external_ref: paymentIntent ?? sessionId,
    });
  });
}

function mapPreorder(p: any): Preorder {
  return {
    id: p.id, guestName: p.guest_name, guestPhone: p.guest_phone ?? undefined, guestEmail: p.guest_email ?? undefined, menuItemId: p.menu_item_id,
    itemName: p.menu_items?.name ?? "Article", quantityG: p.quantity_g, pricePerKgCents: p.price_per_kg_cents, totalCents: p.total_cents,
    pickupDate: p.pickup_date, pickupSlot: p.pickup_slot ?? undefined, depositCents: p.deposit_cents, depositPaidAt: p.deposit_paid_at,
    status: p.status, channel: p.channel, reminderSentAt: p.reminder_sent_at, pickedUpAt: p.picked_up_at, notes: p.notes ?? undefined, createdAt: p.created_at,
  };
}

// ================================================================== Mode démo
const seeding = globalThis as unknown as { __ltdEmporterSeed?: Promise<void> };

async function emporterDemo() {
  const db = demoDb();
  const salle = await demo();
  if (!db.emporter.seeded) {
    db.emporter.seeded = true;
    seeding.__ltdEmporterSeed = seedEmporter();
  }
  // Appels parallèles (Promise.all) : tous attendent la fin du même amorçage
  await seeding.__ltdEmporterSeed;
  return { salle, emporter: db.emporter };
}

const FIRST = ["Claire", "Julien", "Sophie", "Marc", "Isabelle", "Thomas", "Nathalie", "Pierre", "Céline", "Laurent", "Émilie", "Nicolas", "Sandrine", "Olivier", "Valérie", "Philippe", "Aurélie", "Christophe", "Hélène", "Bernard"];
const LAST = ["Martin", "Bernard", "Dubois", "Moreau", "Laurent", "Girard", "Roux", "Fournier", "Morel", "Mercier", "Blanc", "Guerin", "Chevalier", "Perrin", "Robin", "Masson", "Gauthier", "Lambert", "Bonnet", "Faure"];

/** Petit générateur pseudo-aléatoire déterministe (données de démo stables). */
function rng(seed: number) {
  let x = seed;
  return () => ((x = (x * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
}

async function seedEmporter() {
  const db = demoDb();
  const carte = await getCarte();
  const cal = await getServiceCalendar();
  const settings = DEFAULT_PREORDER_SETTINGS;
  const r = rng(2412);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const now = new Date();
  const today = parisParts(now).date;
  const phone = () => `06 ${[0, 0, 0, 0].map(() => String(10 + Math.floor(r() * 89))).join(" ")}`;

  // -------- 30 précommandes au kilo, surtout pour les fêtes
  const kilos = kiloItems(carte);
  const year = today > `${today.slice(0, 4)}-12-17` ? Number(today.slice(0, 4)) + 1 : Number(today.slice(0, 4));
  const festive = [20, 22, 23, 23, 24, 24, 24, 24, 30, 31, 31].map((d) => `${year}-12-${String(d).padStart(2, "0")}`);
  const soon = [8, 9, 11, 12].map((n) => addDaysIso(today, n));
  for (let i = 0; i < 30; i++) {
    const item = i % 3 === 2 ? kilos[1] ?? kilos[0] : kilos[0];
    if (!item) break;
    const pickupDate = i < 4 ? soon[i] : pick(festive);
    const quantityG = (item.minQtyG ?? 200) + Math.floor(r() * 13) * (item.qtyStepG ?? 100);
    const price = kiloPrice(item)!;
    const total = preorderTotal(quantityG, price);
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const created = new Date(now.getTime() - Math.floor(r() * 20) * 86_400_000 - Math.floor(r() * 36_000_000)).toISOString();
    const status: PreorderStatus = i < 2 ? "en_production" : r() < 0.15 ? "recue" : "confirmee";
    db.emporter.preorders.push({
      id: uid(), guestName: name, guestPhone: phone(), guestEmail: r() < 0.6 ? `${name.split(" ")[0].toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "")}@exemple.fr` : undefined,
      menuItemId: item.id, itemName: item.name, quantityG, pricePerKgCents: price, totalCents: total, pickupDate,
      pickupSlot: pick(["10:00–12:00", "12:00–14:30", "16:00–19:00"]), depositCents: depositFor(total, settings),
      depositPaidAt: status !== "recue" && r() < 0.8 ? created : null, status, channel: r() < 0.55 ? "telephone" : "en_ligne",
      reminderSentAt: null, pickedUpAt: null, notes: r() < 0.15 ? pick(["Tranché fin", "Emballage cadeau", "Deux paquets séparés", "Client fidèle — prévoir carte de vœux"]) : undefined,
      createdAt: created,
    });
  }

  // -------- Commandes à emporter du jour, à différents stades
  const at = (min: number) => {
    const t = new Date(Math.round((now.getTime() + min * 60_000) / 300_000) * 300_000);
    return t.toISOString();
  };
  const service = serviceForPickup(cal, now);
  const catalogue = await catalogueForOrder({ mode: "emporter", pickupAt: now.toISOString() });
  const simple = catalogue.items.filter((i) => !i.is86 && i.options.length === 0 && !i.weekly);
  if (!simple.length) return;
  const line = (qty = 1): LineRequest => {
    const it = pick(simple);
    return { kind: "item", menuItemId: it.id, sizeCode: it.sizes[0].code, optionId: null, quantity: qty, cooking: it.cookings ? "À point" : undefined };
  };
  const user: SessionUser = { id: "demo-gerant", email: null, fullName: "Équipe (démo)", role: "gerant", restaurantId: "demo", restaurantName: "La Table des Dombes", demo: true };
  const scenarios: { min: number; channel: OrderChannel; step: "recuperee" | "prete" | "lancer" | "acceptee" | "recue"; lines: number; paid?: boolean }[] = [
    { min: -50, channel: "telephone", step: "recuperee", lines: 3 },
    { min: -5, channel: "en_ligne", step: "prete", lines: 2, paid: true },
    { min: 15, channel: "telephone", step: "lancer", lines: 4 },
    { min: 40, channel: "salle", step: "acceptee", lines: 2 },
    { min: 70, channel: "en_ligne", step: "recue", lines: 3, paid: true },
  ];
  const s = await demo();
  for (const sc of scenarios) {
    const pickupAt = at(sc.min);
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const number = Math.max(0, ...s.orders.filter((o) => o.businessDate === today).map((o) => o.number)) + 1;
    const order: Order = {
      id: uid(), number, businessDate: today, mode: "emporter", channel: sc.channel, takeawayStatus: sc.step === "recue" ? "recue" : "acceptee",
      pickupAt, status: "ouverte", service: service.service, tableId: null, covers: null, serverId: null, serverName: null,
      guestName: name, guestPhone: phone(), guestEmail: sc.channel === "en_ligne" ? "client@exemple.fr" : undefined, allergies: [],
      paidOnline: !!sc.paid, subtotalCents: 0, offeredCents: 0, totalCents: 0, vatBreakdown: {},
      openedAt: new Date(new Date(pickupAt).getTime() - 75 * 60_000).toISOString(), closedAt: null, items: [],
    };
    s.orders.push(order);
    await addLines(order.id, Array.from({ length: sc.lines }, () => line(r() < 0.3 ? 2 : 1)), user);
    if (sc.step === "lancer" || sc.step === "prete" || sc.step === "recuperee") await fireCourse(order.id, "all", user);
    if (sc.step === "prete" || sc.step === "recuperee") {
      await setTicketsStatus(s.tickets.filter((k) => k.orderId === order.id).map((k) => k.id), "pret");
    }
    if (sc.step === "recuperee") await closeOrder(order.id, `01${30 + number}`);
  }
}

/** Démo : garantit que les commandes à emporter du jour existent (écran cuisine, salle). */
export async function ensureDemoSeeded() {
  if (!isSupabaseConfigured()) await emporterDemo();
}

export async function getPublicPreorder(id: string): Promise<Preorder | null> {
  if (!isSupabaseConfigured()) {
    const p = (await emporterDemo()).emporter.preorders.find((x) => x.id === id);
    return p ? structuredClone(p) : null;
  }
  return runAsPublic(async () => {
    const db = await sb();
    const { data } = await db.from("preorders").select("*, menu_items(name)").eq("id", id).maybeSingle();
    return data ? mapPreorder(data) : null;
  });
}

/** createTakeawayOrder + déclenchement de l'automatisation n8n correspondante. */
export async function createTakeawayOrder(input: TakeawayInput, lines: LineRequest[], user: SessionUser | null): Promise<string> {
  const id = await createTakeawayOrderImpl(input, lines, user);
  fireAutomation("takeaway.created", { orderId: id, customer: input.guestName, phone: input.guestPhone ?? null, email: input.guestEmail ?? null, pickupAt: input.pickupAt, channel: input.channel, lines: lines.length });
  return id;
}

/** takeawayStep + déclenchement de l'automatisation n8n correspondante. */
export async function takeawayStep(orderId: string, action: TakeawayAction, user: SessionUser): Promise<void> {
  await takeawayStepImpl(orderId, action, user);
  if (action === "prete") {
    const o = (await getOrder(orderId))?.order;
    if (o) fireAutomation("takeaway.ready", { orderId, number: o.number, customer: o.guestName ?? null, phone: o.guestPhone ?? null });
  }
}

/** createPreorder + déclenchement de l'automatisation n8n correspondante. */
export async function createPreorder(input: PreorderInput, user: SessionUser | null): Promise<Preorder> {
  const p = await createPreorderImpl(input, user);
  fireAutomation("preorder.created", { preorderId: p.id, customer: p.guestName, phone: p.guestPhone ?? null, email: p.guestEmail ?? null, item: p.itemName, quantityG: p.quantityG, totalCents: p.totalCents, pickupDate: p.pickupDate, pickupSlot: p.pickupSlot ?? null, depositCents: p.depositCents });
  return p;
}
