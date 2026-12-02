import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import { demoDb, type DemoSalle } from "./demo-store";
import { getCarte, getPublicCarte } from "./carte";
import { getServiceCalendar } from "./calendar";
import {
  buildCatalogue, computeTotals, coursesOf, resolveRequest, tableStateFor, ticketsForItem, withCourseStatus,
  type LineRequest, type Mode, type PadCatalogue,
} from "@/lib/salle/engine";
import { holidayOn, parisParts, serviceAt } from "@/lib/menu/service";
import { deriveTakeawayStatus, serviceForPickup } from "@/lib/emporter/engine";
import type { CarteData, Course, Service } from "@/lib/carte/types";
import type { AllergenCode } from "@/lib/constants/allergens";
import type { DiningTable, FloorData, KitchenTicket, Order, OrderItem, Room, TableState } from "@/lib/salle/types";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const ACTIVE: Order["status"][] = ["ouverte", "en_cours", "addition"];

const publicScope = new AsyncLocalStorage<boolean>();

/**
 * Exécute `fn` avec le client service role (pages publiques : click & collect).
 * Les contrôles métier restent appliqués ; seules les règles RLS « équipe » sont contournées.
 */
export function runAsPublic<T>(fn: () => Promise<T>): Promise<T> {
  return publicScope.run(true, fn);
}

/** Carte : client de l'équipe, ou service role (lecture nettoyée) sur les pages publiques. */
function loadCarte() {
  return publicScope.getStore() ? getPublicCarte() : getCarte();
}

async function sb() {
  const { createAdminClient, createClient } = await import("@/lib/supabase/server");
  return publicScope.getStore() ? createAdminClient() : createClient();
}

/** Service et date de travail : service en cours, sinon midi avant 16 h, soir après. */
export async function workingSlot(at = new Date()): Promise<{ service: Service; date: string; holiday: boolean }> {
  const cal = await getServiceCalendar();
  const { date, time } = parisParts(at);
  return { service: serviceAt(cal, at) ?? (time < "16:00" ? "midi" : "soir"), date, holiday: !!holidayOn(cal, date) };
}

export async function getPadCatalogue(mode: Mode = "sur_place"): Promise<PadCatalogue> {
  const [carte, slot] = await Promise.all([loadCarte(), workingSlot()]);
  return buildCatalogue(carte, { ...slot, mode });
}

/** Catalogue applicable à une commande : sur place = service en cours ; emporter = service du créneau de retrait. */
export async function catalogueForOrder(order: Pick<Order, "mode" | "pickupAt">): Promise<PadCatalogue> {
  if (order.mode === "emporter" && order.pickupAt) {
    const [carte, cal] = await Promise.all([loadCarte(), getServiceCalendar()]);
    return buildCatalogue(carte, { ...serviceForPickup(cal, new Date(order.pickupAt)), mode: "emporter" });
  }
  return getPadCatalogue(order.mode);
}

// ================================================================== Lecture
export async function getFloor(): Promise<FloorData> {
  if (!isSupabaseConfigured()) {
    const s = await demo();
    return structuredClone({ rooms: s.rooms, tables: s.tables, orders: s.orders.filter((o) => o.mode === "sur_place" && ACTIVE.includes(o.status)).map((o) => withCourseStatus(o, s.tickets)) });
  }
  const db = await sb();
  const [rooms, tables, orders] = await Promise.all([
    db.from("rooms").select("*").eq("active", true).order("position"),
    db.from("tables").select("*").eq("active", true).order("label"),
    db.from("orders").select(ORDER_SELECT).in("status", ACTIVE).eq("mode", "sur_place"),
  ]);
  for (const r of [rooms, tables, orders]) if (r.error) throw new Error(r.error.message);
  const ids = (orders.data as any[]).map((o) => o.id);
  const tk = ids.length ? await db.from("kitchen_tickets").select("order_item_id, course, status").in("order_id", ids) : { data: [] };
  const ticketRefs = ((tk.data ?? []) as any[]).map((k) => ({ orderItemId: k.order_item_id, course: k.course, status: k.status }));
  return {
    rooms: (rooms.data as any[]).map(mapRoom),
    tables: (tables.data as any[]).map(mapTable),
    orders: (orders.data as any[]).map((o) => withCourseStatus(mapOrder(o), ticketRefs)),
  };
}

export async function getOrder(id: string): Promise<{ order: Order; table: DiningTable | null } | null> {
  if (!isSupabaseConfigured()) {
    const s = await demo();
    const order = s.orders.find((o) => o.id === id);
    if (!order) return null;
    return structuredClone({ order: withCourseStatus(order, s.tickets), table: s.tables.find((t) => t.id === order.tableId) ?? null });
  }
  const db = await sb();
  const { data, error } = await db.from("orders").select(ORDER_SELECT).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const tk = await db.from("kitchen_tickets").select("order_item_id, course, status").eq("order_id", id);
  const order = withCourseStatus(mapOrder(data), ((tk.data ?? []) as any[]).map((k) => ({ orderItemId: k.order_item_id, course: k.course, status: k.status })));
  let table: DiningTable | null = null;
  if (order.tableId) {
    const t = await db.from("tables").select("*").eq("id", order.tableId).maybeSingle();
    table = t.data ? mapTable(t.data) : null;
  }
  return { order, table };
}

export async function getKitchenTickets(): Promise<KitchenTicket[]> {
  if (!isSupabaseConfigured()) return structuredClone((await demo()).tickets);
  const db = await sb();
  const since = new Date(Date.now() - 12 * 3600_000).toISOString();
  const { data, error } = await db
    .from("kitchen_tickets")
    .select("*, orders(number, table_id)")
    .gte("fired_at", since)
    .order("fired_at");
  if (error) throw new Error(error.message);
  return (data as any[]).map(mapTicket);
}

// ================================================================== Écriture
/** Ouvre une commande sur une table (ou renvoie celle déjà ouverte). */
export async function openTable(tableId: string, covers: number, user: SessionUser, allergies: AllergenCode[] = []): Promise<string> {
  const slot = await workingSlot();
  if (!isSupabaseConfigured()) {
    const s = await demo();
    return demoOpen(s, tableId, covers, user, allergies, slot);
  }
  const db = await sb();
  const existing = await db.from("orders").select("id").eq("table_id", tableId).in("status", ACTIVE).maybeSingle();
  if (existing.data) return existing.data.id;
  const { data, error } = await db
    .from("orders")
    .insert({
      restaurant_id: user.restaurantId, mode: "sur_place", channel: "salle", status: "ouverte", service: slot.service,
      business_date: slot.date, table_id: tableId, covers, server_id: user.id, allergies,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await setTableStateDb(db, tableId, "installee");
  return data.id;
}

export async function addLines(orderId: string, requests: LineRequest[], user: SessionUser | null) {
  const { order } = (await getOrder(orderId)) ?? fail("Commande introuvable.");
  const [carte, cat] = await Promise.all([loadCarte(), catalogueForOrder(order)]);
  if (!isSupabaseConfigured()) {
    const s = await demo();
    demoAdd(s, carte, cat, orderId, requests, user);
    return;
  }
  const db = await sb();
  assertEditable(order);
  const drafts = requests.map((r) => resolveRequest(carte, cat, r, order.mode, order.allergies));
  for (const d of drafts) {
    const { choices, vatLines, allergensFlagged, ...rest } = d;
    const { data, error } = await db
      .from("order_items")
      .insert({
        restaurant_id: user?.restaurantId ?? order.restaurantId, order_id: orderId, menu_item_id: rest.menuItemId, set_menu_id: rest.setMenuId,
        set_menu_variant_id: rest.setMenuVariantId, size_code: rest.sizeCode, option_id: rest.optionId, label: rest.label,
        quantity: rest.quantity, unit_price_cents: rest.unitPriceCents, extras_cents: rest.extrasCents, total_cents: rest.totalCents,
        course: rest.course, seat_number: rest.seatNumber, comment: rest.comment ?? null, cooking: rest.cooking ?? null,
        allergens_flagged: allergensFlagged, vat_lines: vatLines.map(toVatRow), created_by: user?.id ?? null,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    if (choices.length) {
      const res = await db.from("order_item_choices").insert(choices.map((c) => ({
        restaurant_id: user?.restaurantId ?? order.restaurantId, order_item_id: data.id, step_id: c.stepId, supplement_id: c.supplementId,
        menu_item_id: c.menuItemId, label: c.label, size_code: c.sizeCode, option_id: c.optionId, course: c.course,
        surcharge_cents: c.surchargeCents, comment: c.comment ?? null, cooking: c.cooking ?? null, position: c.position,
      })));
      if (res.error) throw new Error(res.error.message);
    }
  }
  await refreshOrderDb(db, orderId);
}

/** Envoie en cuisine les lignes en attente (toutes, ou un seul service : entrées, plats…). */
export async function fireCourse(orderId: string, course: Course | "all", user: SessionUser): Promise<number> {
  const carte = await loadCarte();
  if (!isSupabaseConfigured()) return demoFire(await demo(), carte, orderId, course);
  const db = await sb();
  const { order, table } = (await getOrder(orderId)) ?? fail("Commande introuvable.");
  assertEditable(order);
  const now = nowIso();
  const lines = order.items.filter((i) => !i.voidedAt && i.fireStatus === "en_attente" && (course === "all" || coursesOf(i).includes(course)));
  const prev = await db.from("kitchen_tickets").select("order_item_id, course").eq("order_id", orderId);
  const sentKeys = new Set(((prev.data ?? []) as any[]).map((k) => `${k.order_item_id}:${k.course}`));
  const tickets = lines
    .flatMap((i) => ticketsForItem(carte, order, i, table?.label ?? null, now, () => uid(), course === "all" ? undefined : course))
    .filter((k) => !sentKeys.has(`${k.orderItemId}:${k.course}`));
  if (!tickets.length) return 0;
  const ins = await db.from("kitchen_tickets").insert(tickets.map((t) => ({
    id: t.id, restaurant_id: user.restaurantId, order_id: t.orderId, order_item_id: t.orderItemId, order_item_choice_id: t.orderItemChoiceId,
    menu_item_id: t.menuItemId, label: t.label, size_code: t.sizeCode, quantity: t.quantity, station: t.station, course: t.course,
    status: "recu", is_takeaway: t.isTakeaway, table_label: t.tableLabel, comment: t.comment ?? null, cooking: t.cooking ?? null,
    allergens: t.allergens, fired_at: now, target_minutes: t.targetMinutes,
  })));
  if (ins.error) throw new Error(ins.error.message);
  // Une ligne de menu est « envoyée » quand tous ses plats l'ont été
  for (const t of tickets) sentKeys.add(`${t.orderItemId}:${t.course}`);
  const fullySent = lines.filter((i) => coursesOf(i).every((c) => sentKeys.has(`${i.id}:${c}`)));
  if (fullySent.length) await db.from("order_items").update({ fire_status: "envoye", sent_at: now }).in("id", fullySent.map((i) => i.id));
  await db.from("orders").update({ status: "en_cours" }).eq("id", orderId).eq("status", "ouverte");
  await refreshOrderDb(db, orderId);
  return tickets.length;
}

export async function markServed(orderId: string, course: Course | "all") {
  if (!isSupabaseConfigured()) return demoServed(await demo(), orderId, course);
  const db = await sb();
  const { order } = (await getOrder(orderId)) ?? fail("Commande introuvable.");
  const now = nowIso();
  const items = order.items.filter((i) => !i.voidedAt && i.fireStatus === "envoye" && (course === "all" || coursesOf(i).includes(course)));
  let q = db.from("kitchen_tickets").update({ status: "servi", served_at: now }).eq("order_id", orderId).in("status", ["recu", "en_preparation", "pret"]);
  if (course !== "all") q = q.eq("course", course);
  await q;
  const done = items.filter((i) => course === "all" || coursesOf(i).every((c) => c === course));
  if (done.length) await db.from("order_items").update({ fire_status: "servi" }).in("id", done.map((i) => i.id));
  await refreshOrderDb(db, orderId);
}

export async function voidItem(orderId: string, itemId: string, reason: string, user: SessionUser) {
  if (!isSupabaseConfigured()) return demoVoid(await demo(), orderId, itemId, reason, user);
  const db = await sb();
  const { order } = (await getOrder(orderId)) ?? fail("Commande introuvable.");
  assertEditable(order);
  const it = order.items.find((i) => i.id === itemId) ?? fail("Ligne introuvable.");
  if (it.fireStatus === "en_attente") {
    await db.from("order_items").delete().eq("id", itemId);
  } else {
    if (user.role === "serveur") fail("Un plat déjà envoyé ne peut être annulé que par un manager.");
    await db.from("order_items").update({ voided_at: nowIso(), void_reason: reason, voided_by: user.id }).eq("id", itemId);
    await db.from("kitchen_tickets").update({ status: "annule" }).eq("order_item_id", itemId).in("status", ["recu", "en_preparation", "pret"]);
  }
  await refreshOrderDb(db, orderId);
}

export async function offerItem(orderId: string, itemId: string, reason: string | null, user: SessionUser) {
  if (user.role === "serveur") fail("Seul un manager peut offrir un article.");
  if (!isSupabaseConfigured()) return demoOffer(await demo(), orderId, itemId, reason);
  const db = await sb();
  await db.from("order_items").update({ offered: !!reason, offered_reason: reason, offered_by: reason ? user.id : null }).eq("id", itemId).eq("order_id", orderId);
  await refreshOrderDb(db, orderId);
}

export interface OrderPatch {
  covers?: number;
  notes?: string;
  guestName?: string;
  allergies?: AllergenCode[];
}

export async function updateOrder(orderId: string, patch: OrderPatch) {
  if (!isSupabaseConfigured()) {
    const s = await demo();
    const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
    Object.assign(o, clean(patch));
    return;
  }
  const db = await sb();
  const row: Record<string, unknown> = {};
  if (patch.covers !== undefined) row.covers = patch.covers;
  if (patch.notes !== undefined) row.notes = patch.notes || null;
  if (patch.guestName !== undefined) row.guest_name = patch.guestName || null;
  if (patch.allergies !== undefined) row.allergies = patch.allergies;
  const { error } = await db.from("orders").update(row).eq("id", orderId);
  if (error) throw new Error(error.message);
}

/** Addition demandée (note provisoire, non valable comme ticket de caisse) ou retour en service. */
export async function setBillRequested(orderId: string, requested: boolean) {
  if (!isSupabaseConfigured()) {
    const s = await demo();
    const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
    if (requested && !o.items.some((i) => !i.voidedAt)) fail("La commande est vide.");
    o.status = requested ? "addition" : o.items.some((i) => i.fireStatus !== "en_attente") ? "en_cours" : "ouverte";
    syncTable(s, o);
    return;
  }
  const db = await sb();
  const { order } = (await getOrder(orderId)) ?? fail("Commande introuvable.");
  const status = requested ? "addition" : order.items.some((i) => i.fireStatus !== "en_attente") ? "en_cours" : "ouverte";
  await db.from("orders").update({ status }).eq("id", orderId);
  if (order.tableId) await setTableStateDb(db, order.tableId, requested ? "addition" : tableStateFor({ ...order, status }));
}

/**
 * Clôture après encaissement SUR LA CAISSE (l'app n'encaisse pas).
 * La référence du ticket de caisse permet le rapprochement avec l'import Z.
 */
export async function closeOrder(orderId: string, posTicketRef: string | null) {
  if (!isSupabaseConfigured()) {
    const s = await demo();
    const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
    o.status = "cloturee";
    o.closedAt = nowIso();
    o.posTicketRef = posTicketRef ?? undefined;
    if (o.mode === "emporter") o.takeawayStatus = "recuperee";
    const t = s.tables.find((x) => x.id === o.tableId);
    if (t) setDemoTableState(t, "a_debarrasser");
    for (const k of s.tickets) {
      if (k.orderId === o.id && ["recu", "en_preparation", "pret"].includes(k.status)) Object.assign(k, { status: o.mode === "emporter" ? "remis" : "servi", servedAt: nowIso() });
    }
    return;
  }
  const db = await sb();
  const { order } = (await getOrder(orderId)) ?? fail("Commande introuvable.");
  const { error } = await db
    .from("orders")
    .update({ status: "cloturee", closed_at: nowIso(), pos_ticket_ref: posTicketRef, ...(order.mode === "emporter" ? { takeaway_status: "recuperee" } : {}) })
    .eq("id", orderId);
  if (error) throw new Error(error.message);
  await db.from("kitchen_tickets").update({ status: order.mode === "emporter" ? "remis" : "servi", served_at: nowIso() }).eq("order_id", orderId).in("status", ["recu", "en_preparation", "pret"]);
  if (order.tableId) await setTableStateDb(db, order.tableId, "a_debarrasser");
}

export async function cancelOrder(orderId: string) {
  if (!isSupabaseConfigured()) {
    const s = await demo();
    const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
    if (o.items.some((i) => !i.voidedAt && i.fireStatus !== "en_attente")) fail("Des plats ont déjà été envoyés : annulez-les d'abord.");
    o.status = "annulee";
    o.closedAt = nowIso();
    if (o.mode === "emporter") o.takeawayStatus = "annulee";
    const t = s.tables.find((x) => x.id === o.tableId);
    if (t) setDemoTableState(t, "libre");
    return;
  }
  const db = await sb();
  const { order } = (await getOrder(orderId)) ?? fail("Commande introuvable.");
  if (order.items.some((i) => !i.voidedAt && i.fireStatus !== "en_attente")) fail("Des plats ont déjà été envoyés : annulez-les d'abord.");
  await db.from("orders").update({ status: "annulee", closed_at: nowIso(), ...(order.mode === "emporter" ? { takeaway_status: "annulee" } : {}) }).eq("id", orderId);
  if (order.tableId) await setTableStateDb(db, order.tableId, "libre");
}

export async function setTableState(tableId: string, state: TableState) {
  if (!isSupabaseConfigured()) {
    const s = await demo();
    const t = s.tables.find((x) => x.id === tableId) ?? fail("Table introuvable.");
    if (state === "libre" && s.orders.some((o) => o.tableId === tableId && ACTIVE.includes(o.status))) fail("Une commande est encore ouverte sur cette table.");
    setDemoTableState(t, state);
    return;
  }
  const db = await sb();
  if (state === "libre") {
    const open = await db.from("orders").select("id").eq("table_id", tableId).in("status", ACTIVE).limit(1);
    if (open.data?.length) fail("Une commande est encore ouverte sur cette table.");
  }
  await setTableStateDb(db, tableId, state);
}

export async function transferOrder(orderId: string, toTableId: string) {
  if (!isSupabaseConfigured()) {
    const s = await demo();
    const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
    if (s.orders.some((x) => x.tableId === toTableId && ACTIVE.includes(x.status))) fail("La table de destination est occupée.");
    const from = s.tables.find((t) => t.id === o.tableId);
    const to = s.tables.find((t) => t.id === toTableId) ?? fail("Table introuvable.");
    o.tableId = to.id;
    if (from) setDemoTableState(from, "a_debarrasser");
    syncTable(s, o);
    for (const k of s.tickets) if (k.orderId === o.id) k.tableLabel = to.label;
    return;
  }
  const db = await sb();
  const busy = await db.from("orders").select("id").eq("table_id", toTableId).in("status", ACTIVE).limit(1);
  if (busy.data?.length) fail("La table de destination est occupée.");
  const { order } = (await getOrder(orderId)) ?? fail("Commande introuvable.");
  const to = await db.from("tables").select("label").eq("id", toTableId).single();
  await db.from("orders").update({ table_id: toTableId }).eq("id", orderId);
  await db.from("kitchen_tickets").update({ table_label: to.data?.label ?? null }).eq("order_id", orderId);
  if (order.tableId) await setTableStateDb(db, order.tableId, "a_debarrasser");
  await setTableStateDb(db, toTableId, tableStateFor(order));
}

export interface LayoutTable {
  id: string | null; // null = nouvelle table
  roomId: string;
  label: string;
  shape: DiningTable["shape"];
  seats: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

/** Enregistre le plan d'une salle (positions, tailles, ajouts, suppressions). */
export async function saveLayout(roomId: string, tables: LayoutTable[], restaurantId: string) {
  const labels = tables.map((t) => t.label.trim().toLowerCase());
  if (labels.some((l) => !l)) fail("Chaque table doit avoir un numéro.");
  if (!isSupabaseConfigured()) {
    const s = await demo();
    const others = s.tables.filter((t) => t.roomId !== roomId && t.active).map((t) => t.label.toLowerCase());
    const dup = labels.find((l, i) => labels.indexOf(l) !== i || others.includes(l));
    if (dup) fail(`Le numéro de table « ${dup} » est déjà utilisé.`);
    const keep = new Set(tables.map((t) => t.id).filter(Boolean));
    const removed = s.tables.filter((t) => t.roomId === roomId && !keep.has(t.id));
    if (removed.some((t) => s.orders.some((o) => o.tableId === t.id && ACTIVE.includes(o.status)))) fail("Impossible de supprimer une table occupée.");
    s.tables = s.tables.filter((t) => t.roomId !== roomId || keep.has(t.id));
    for (const t of tables) {
      const cur = t.id ? s.tables.find((x) => x.id === t.id) : undefined;
      const values = { label: t.label.trim(), shape: t.shape, seats: t.seats, x: t.x, y: t.y, width: t.width, height: t.height, rotation: t.rotation };
      if (cur) Object.assign(cur, values);
      else s.tables.push({ id: uid(), roomId, minSeats: 1, state: "libre", stateSince: nowIso(), bookableOnline: true, active: true, ...values });
    }
    return;
  }
  const db = await sb();
  const { data: existing } = await db.from("tables").select("id, label, room_id").eq("active", true);
  const others = (existing ?? []).filter((t: any) => t.room_id !== roomId).map((t: any) => t.label.toLowerCase());
  const dup = labels.find((l, i) => labels.indexOf(l) !== i || others.includes(l));
  if (dup) fail(`Le numéro de table « ${dup} » est déjà utilisé.`);
  const keep = new Set(tables.map((t) => t.id).filter(Boolean));
  const removed = (existing ?? []).filter((t: any) => t.room_id === roomId && !keep.has(t.id)).map((t: any) => t.id);
  if (removed.length) {
    const busy = await db.from("orders").select("id").in("table_id", removed).in("status", ACTIVE).limit(1);
    if (busy.data?.length) fail("Impossible de supprimer une table occupée.");
    // Désactivation (l'historique des commandes garde la référence)
    await db.from("tables").update({ active: false, label: `archivée-${Date.now()}` }).in("id", removed);
  }
  for (const t of tables) {
    const row = { restaurant_id: restaurantId, room_id: roomId, label: t.label.trim(), shape: t.shape, seats: t.seats, x: t.x, y: t.y, width: t.width, height: t.height, rotation: t.rotation };
    const res = t.id ? await db.from("tables").update(row).eq("id", t.id) : await db.from("tables").insert(row);
    if (res.error) throw new Error(res.error.message);
  }
}

// ================================================================== Cuisine (KDS)
export interface UpcomingDish {
  orderId: string;
  orderNumber: number;
  tableLabel: string | null;
  covers: number | null;
  course: Course;
  label: string;
  quantity: number;
  cooking?: string;
  allergens: AllergenCode[];
}

export interface KitchenBoard {
  /** Bons du jour : en cours (reçu, en préparation, prêt) et servis depuis moins de 30 min (rappel). */
  tickets: KitchenTicket[];
  /** Plats saisis mais pas encore envoyés : la cuisine anticipe (« à suivre »). */
  upcoming: UpcomingDish[];
}

export async function getKitchenBoard(): Promise<KitchenBoard> {
  const [tickets, floor, carte] = await Promise.all([getKitchenTickets(), getFloor(), loadCarte()]);
  const since = Date.now() - 12 * 3600_000;
  const recent = Date.now() - 30 * 60_000;
  const live = tickets.filter((k) => {
    const fired = new Date(k.firedAt).getTime();
    if (fired < since || k.status === "annule") return false;
    if (k.status === "servi" || k.status === "remis") return new Date(k.servedAt ?? k.firedAt).getTime() > recent;
    return true;
  });
  const label = (id: string | null) => floor.tables.find((t) => t.id === id)?.label ?? null;
  const allergensOf = (id: string) => carte.items.find((i) => i.id === id)?.allergens ?? [];
  const upcoming: UpcomingDish[] = [];
  for (const o of floor.orders) {
    for (const i of o.items) {
      if (i.voidedAt) continue;
      const base = { orderId: o.id, orderNumber: o.number, tableLabel: label(o.tableId), covers: o.covers, quantity: i.quantity };
      if (i.menuItemId) {
        if ((i.courseStatus?.[i.course] ?? i.fireStatus) === "en_attente") {
          upcoming.push({ ...base, course: i.course, label: i.label, cooking: i.cooking, allergens: i.allergensFlagged });
        }
      } else {
        for (const c of i.choices) {
          if ((i.courseStatus?.[c.course] ?? i.fireStatus) !== "en_attente") continue;
          upcoming.push({ ...base, course: c.course, label: c.label, cooking: c.cooking, allergens: i.allergensFlagged.filter((a) => allergensOf(c.menuItemId).includes(a)) });
        }
      }
    }
  }
  return { tickets: live, upcoming };
}

export type TicketStep = "recu" | "en_preparation" | "pret" | "servi";

/** Change l'état de bons cuisine (lancer, prêt, envoyé, rappel). « servi » met à jour la commande. */
export async function setTicketsStatus(ids: string[], status: TicketStep) {
  if (!ids.length) return;
  const now = nowIso();
  if (!isSupabaseConfigured()) {
    const s = await demo();
    const touched = new Set<string>();
    for (const k of s.tickets) {
      if (!ids.includes(k.id) || k.status === "annule") continue;
      k.status = status;
      if (status === "recu") Object.assign(k, { startedAt: null, readyAt: null, servedAt: null });
      if (status === "en_preparation") Object.assign(k, { startedAt: k.startedAt ?? now, readyAt: null, servedAt: null });
      if (status === "pret") Object.assign(k, { startedAt: k.startedAt ?? now, readyAt: now, servedAt: null });
      if (status === "servi") Object.assign(k, { servedAt: now });
      touched.add(k.orderId);
    }
    for (const id of touched) {
      const o = s.orders.find((x) => x.id === id);
      if (!o) continue;
      for (const i of o.items) {
        const ks = s.tickets.filter((k) => k.orderItemId === i.id && k.status !== "annule");
        const allServed = ks.length > 0 && coursesOf(i).every((c) => ks.some((k) => k.course === c)) && ks.every((k) => k.status === "servi" || k.status === "remis");
        if (allServed && i.fireStatus === "envoye") i.fireStatus = "servi";
        if (!allServed && i.fireStatus === "servi") i.fireStatus = "envoye"; // rappel d'un bon servi
      }
      if (o.status !== "addition" && o.status !== "cloturee") syncTable(s, o);
    }
    return;
  }
  const db = await sb();
  const patch: Record<string, unknown> = { status };
  if (status === "recu") Object.assign(patch, { started_at: null, ready_at: null, served_at: null });
  if (status === "en_preparation") Object.assign(patch, { ready_at: null, served_at: null });
  if (status === "pret") patch.served_at = null;
  const { data, error } = await db.from("kitchen_tickets").update(patch).in("id", ids).neq("status", "annule").select("order_id, order_item_id");
  if (error) throw new Error(error.message);
  const items = [...new Set(((data ?? []) as any[]).map((r) => r.order_item_id))];
  const orders = [...new Set(((data ?? []) as any[]).map((r) => r.order_id))];
  for (const itemId of items) {
    const ks = await db.from("kitchen_tickets").select("status").eq("order_item_id", itemId).neq("status", "annule");
    const allServed = ((ks.data ?? []) as any[]).every((k) => k.status === "servi" || k.status === "remis");
    await db.from("order_items").update({ fire_status: allServed ? "servi" : "envoye" }).eq("id", itemId).neq("fire_status", "en_attente");
  }
  for (const id of orders) await refreshOrderDb(db, id);
}

// ================================================================== Mode démo
const salleSeed = globalThis as unknown as { __ltdSalleSeed?: Promise<void> };

async function demo(): Promise<DemoSalle> {
  const db = demoDb();
  if (!db.salle.seeded) {
    db.salle.seeded = true;
    salleSeed.__ltdSalleSeed = seedLiveService(db.salle);
  }
  await salleSeed.__ltdSalleSeed;
  return db.salle;
}

function setDemoTableState(t: DiningTable, state: TableState) {
  if (t.state !== state) {
    t.state = state;
    t.stateSince = nowIso();
  }
}

function syncTable(s: DemoSalle, o: Order) {
  Object.assign(o, computeTotals(o));
  if (o.mode === "emporter") o.takeawayStatus = deriveTakeawayStatus(o, s.tickets);
  const t = s.tables.find((x) => x.id === o.tableId);
  if (t) setDemoTableState(t, tableStateFor(o));
}

function demoOpen(s: DemoSalle, tableId: string, covers: number, user: SessionUser, allergies: AllergenCode[], slot: { service: Service; date: string }, at = nowIso()) {
  const t = s.tables.find((x) => x.id === tableId) ?? fail("Table introuvable.");
  const open = s.orders.find((o) => o.tableId === tableId && ACTIVE.includes(o.status));
  if (open) return open.id;
  const number = Math.max(0, ...s.orders.filter((o) => o.businessDate === slot.date).map((o) => o.number)) + 1;
  const order: Order = {
    id: uid(), number, businessDate: slot.date, mode: "sur_place", status: "ouverte", service: slot.service, tableId: t.id,
    covers, serverId: user.id, serverName: user.fullName, allergies, subtotalCents: 0, offeredCents: 0, totalCents: 0,
    vatBreakdown: {}, openedAt: at, closedAt: null, items: [],
  };
  s.orders.push(order);
  setDemoTableState(t, "installee");
  t.stateSince = at;
  return order.id;
}

function demoAdd(s: DemoSalle, carte: CarteData, cat: PadCatalogue, orderId: string, requests: LineRequest[], user: SessionUser | null, at = nowIso()) {
  const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
  assertEditable(o);
  const drafts = requests.map((r) => resolveRequest(carte, cat, r, o.mode, o.allergies));
  for (const d of drafts) {
    o.items.push({
      ...d, id: uid(), fireStatus: "en_attente", sentAt: null, offered: false, voidedAt: null, createdBy: user?.id ?? null, createdAt: at,
      choices: d.choices.map((c) => ({ ...c, id: uid() })),
    });
  }
  syncTable(s, o);
}

function demoFire(s: DemoSalle, carte: CarteData, orderId: string, course: Course | "all", at = nowIso()) {
  const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
  assertEditable(o);
  const table = s.tables.find((t) => t.id === o.tableId);
  const lines = o.items.filter((i) => !i.voidedAt && i.fireStatus === "en_attente" && (course === "all" || coursesOf(i).includes(course)));
  const sentKeys = new Set(s.tickets.map((k) => `${k.orderItemId}:${k.course}`));
  const tickets = lines
    .flatMap((i) => ticketsForItem(carte, o, i, table?.label ?? null, at, () => uid(), course === "all" ? undefined : course))
    .filter((k) => !sentKeys.has(`${k.orderItemId}:${k.course}`));
  s.tickets.push(...tickets);
  const after = new Set(s.tickets.map((k) => `${k.orderItemId}:${k.course}`));
  for (const i of lines) {
    if (coursesOf(i).every((c) => after.has(`${i.id}:${c}`))) {
      i.fireStatus = "envoye";
      i.sentAt = at;
    }
  }
  if (o.status === "ouverte" && tickets.length) o.status = "en_cours";
  syncTable(s, o);
  return tickets.length;
}

function demoServed(s: DemoSalle, orderId: string, course: Course | "all", at = nowIso()) {
  const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
  for (const k of s.tickets) {
    if (k.orderId === o.id && (course === "all" || k.course === course) && ["recu", "en_preparation", "pret"].includes(k.status)) {
      k.status = "servi";
      k.servedAt = at;
    }
  }
  const served = new Set(s.tickets.filter((k) => k.orderId === o.id && k.status === "servi").map((k) => `${k.orderItemId}:${k.course}`));
  for (const i of o.items) if (i.fireStatus === "envoye" && coursesOf(i).every((c) => served.has(`${i.id}:${c}`))) i.fireStatus = "servi";
  syncTable(s, o);
}

function demoVoid(s: DemoSalle, orderId: string, itemId: string, reason: string, user: SessionUser) {
  const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
  assertEditable(o);
  const it = o.items.find((i) => i.id === itemId) ?? fail("Ligne introuvable.");
  if (it.fireStatus === "en_attente" && !s.tickets.some((k) => k.orderItemId === it.id)) {
    o.items = o.items.filter((i) => i.id !== itemId);
  } else {
    if (user.role === "serveur") fail("Un plat déjà envoyé ne peut être annulé que par un manager.");
    it.voidedAt = nowIso();
    it.voidReason = reason;
    for (const k of s.tickets) if (k.orderItemId === it.id && ["recu", "en_preparation", "pret"].includes(k.status)) k.status = "annule";
  }
  syncTable(s, o);
}

function demoOffer(s: DemoSalle, orderId: string, itemId: string, reason: string | null) {
  const o = s.orders.find((x) => x.id === orderId) ?? fail("Commande introuvable.");
  const it = o.items.find((i) => i.id === itemId) ?? fail("Ligne introuvable.");
  it.offered = !!reason;
  it.offeredReason = reason ?? undefined;
  syncTable(s, o);
}

/** Service en cours simulé : quelques tables occupées à différents stades. */
async function seedLiveService(s: DemoSalle) {
  const [carte, slot] = await Promise.all([loadCarte(), workingSlot()]);
  const cat = buildCatalogue(carte, { ...slot, mode: "sur_place" });
  const server: SessionUser = { id: "demo-camille", fullName: "Camille (démo)", email: null, role: "serveur", restaurantId: "demo", restaurantName: "La Table des Dombes", demo: true };
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const tableId = (label: string) => s.tables.find((t) => t.label === label)!.id;
  const item = (name: RegExp, sizeCode: OrderItem["sizeCode"] = "unique", extra: Partial<LineRequest> = {}): LineRequest | null => {
    const it = cat.items.find((i) => name.test(i.name) && !i.is86);
    if (!it) return null;
    return { kind: "item", menuItemId: it.id, sizeCode: it.sizes.find((x) => x.code === sizeCode)?.code ?? it.sizes[0].code, optionId: null, quantity: 1, ...extra } as LineRequest;
  };
  const menu = (name: RegExp, pick: (st: PadCatalogue["setMenus"][number]["steps"][number]) => string | undefined): LineRequest | null => {
    const m = cat.setMenus.find((x) => name.test(x.name));
    if (!m) return null;
    const v = m.variants[0];
    const steps = m.steps.filter((st) => !v.stepIds || v.stepIds.includes(st.id));
    const choices = steps.map((st) => ({ stepId: st.id, supplementId: null, menuItemId: pick(st) ?? st.choices.find((c) => !c.is86)?.itemId ?? "" }));
    return { kind: "menu", setMenuId: m.id, variantId: v.id, quantity: 1, choices };
  };
  const scenario = (label: string, covers: number, openedMin: number, reqs: (LineRequest | null)[], fire: (Course | "all")[], served: (Course | "all")[] = [], bill = false) => {
    try {
      const id = demoOpen(s, tableId(label), covers, server, [], slot, ago(openedMin));
      demoAdd(s, carte, cat, id, reqs.filter(Boolean) as LineRequest[], server, ago(openedMin - 3));
      fire.forEach((c, i) => demoFire(s, carte, id, c, ago(openedMin - 6 - i * 18)));
      served.forEach((c) => demoServed(s, id, c, ago(Math.max(1, openedMin - 30))));
      if (bill) {
        const o = s.orders.find((x) => x.id === id)!;
        o.status = "addition";
        syncTable(s, o);
      }
    } catch {
      // La carte de démo a pu changer (rupture…) : le scénario est simplement ignoré.
    }
  };
  scenario("3", 2, 48, [item(/Terrine/), item(/Œuf mollet/, "petite"), item(/Onglet/, "unique", { cooking: "Saignant" } as Partial<LineRequest>), item(/truite/i)], ["entree", "plat"], ["entree"]);
  scenario("7", 4, 22, [menu(/Incontournable/, () => undefined), menu(/Incontournable/, () => undefined), item(/Salade d'Automne/, "grande"), item(/Burger/), item(/Volaille/)], ["entree"]);
  scenario("9", 3, 6, [], []);
  scenario("12", 4, 75, [menu(/Dombiste/, () => undefined), menu(/Dombiste/, () => undefined), item(/Grenouilles/), item(/Tatin/), item(/Café gourmand/)], ["all"], ["all"], true);
  scenario("T5", 2, 35, [item(/Planche campagnarde/), item(/Accras/)], ["all"], ["all"]);
  const t1 = s.tables.find((t) => t.label === "1");
  if (t1) setDemoTableState(t1, "a_debarrasser");
}

// ================================================================== Supabase : mapping & helpers
const ORDER_SELECT = "*, order_items(*, order_item_choices(*))";

function mapRoom(r: any): Room {
  return { id: r.id, name: r.name, isOutdoor: r.is_outdoor, width: r.width, height: r.height, seasonal: r.seasonal, active: r.active, position: r.position };
}

function mapTable(t: any): DiningTable {
  return {
    id: t.id, roomId: t.room_id, label: t.label, shape: t.shape, seats: t.seats, minSeats: t.min_seats, x: t.x, y: t.y,
    width: t.width, height: t.height, rotation: t.rotation, state: t.state, stateSince: t.state_since, bookableOnline: t.bookable_online, active: t.active,
  };
}

function mapOrder(o: any): Order {
  const vat: Order["vatBreakdown"] = {};
  for (const [k, v] of Object.entries((o.vat_breakdown ?? {}) as Record<string, any>)) vat[k] = { htCents: v.ht_cents ?? v.htCents ?? 0, tvaCents: v.tva_cents ?? v.tvaCents ?? 0 };
  return {
    id: o.id, restaurantId: o.restaurant_id, number: o.number, businessDate: o.business_date, mode: o.mode, status: o.status,
    channel: o.channel ?? undefined, takeawayStatus: o.takeaway_status ?? undefined, pickupAt: o.pickup_at ?? undefined,
    guestPhone: o.guest_phone ?? undefined, guestEmail: o.guest_email ?? undefined, paidOnline: !!o.paid_online, service: o.service, tableId: o.table_id,
    covers: o.covers, serverId: o.server_id, serverName: null, guestName: o.guest_name ?? undefined, notes: o.notes ?? undefined,
    allergies: o.allergies ?? [], subtotalCents: o.subtotal_cents, offeredCents: o.offered_cents, totalCents: o.total_cents, vatBreakdown: vat,
    posTicketRef: o.pos_ticket_ref ?? undefined, openedAt: o.opened_at, closedAt: o.closed_at,
    items: ((o.order_items ?? []) as any[])
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((i) => ({
        id: i.id, menuItemId: i.menu_item_id, setMenuId: i.set_menu_id, setMenuVariantId: i.set_menu_variant_id, sizeCode: i.size_code,
        optionId: i.option_id, label: i.label, quantity: Number(i.quantity), unitPriceCents: i.unit_price_cents, extrasCents: i.extras_cents,
        totalCents: i.total_cents, course: i.course, seatNumber: i.seat_number, comment: i.comment ?? undefined, cooking: i.cooking ?? undefined,
        allergensFlagged: i.allergens_flagged ?? [], fireStatus: i.fire_status, sentAt: i.sent_at, offered: i.offered,
        offeredReason: i.offered_reason ?? undefined, voidedAt: i.voided_at, voidReason: i.void_reason ?? undefined,
        createdBy: i.created_by, createdAt: i.created_at,
        vatLines: ((i.vat_lines ?? []) as any[]).map((l) => ({ rate: Number(l.rate), share: Number(l.share), htCents: l.ht_cents, tvaCents: l.tva_cents })),
        choices: ((i.order_item_choices ?? []) as any[]).sort((a, b) => a.position - b.position).map((c) => ({
          id: c.id, stepId: c.step_id, supplementId: c.supplement_id, menuItemId: c.menu_item_id, label: c.label, sizeCode: c.size_code,
          optionId: c.option_id, course: c.course, surchargeCents: c.surcharge_cents, comment: c.comment ?? undefined, cooking: c.cooking ?? undefined, position: c.position,
        })),
      })),
  };
}

function mapTicket(k: any): KitchenTicket {
  return {
    id: k.id, orderId: k.order_id, orderItemId: k.order_item_id, orderItemChoiceId: k.order_item_choice_id, menuItemId: k.menu_item_id,
    label: k.label, sizeCode: k.size_code, quantity: Number(k.quantity), station: k.station, course: k.course, status: k.status,
    isTakeaway: k.is_takeaway, tableLabel: k.table_label, orderNumber: k.orders?.number ?? 0, comment: k.comment ?? undefined,
    cooking: k.cooking ?? undefined, allergens: k.allergens ?? [], firedAt: k.fired_at, startedAt: k.started_at, readyAt: k.ready_at,
    servedAt: k.served_at, targetMinutes: k.target_minutes,
  };
}

const toVatRow = (l: { rate: number; share: number; htCents: number; tvaCents: number }) => ({ rate: l.rate, share: l.share, ht_cents: l.htCents, tva_cents: l.tvaCents });

async function refreshOrderDb(db: any, orderId: string) {
  const res = await getOrder(orderId);
  if (!res) return;
  const t = computeTotals(res.order);
  const vat = Object.fromEntries(Object.entries(t.vatBreakdown).map(([k, v]) => [k, { ht_cents: v.htCents, tva_cents: v.tvaCents }]));
  const row: Record<string, unknown> = { subtotal_cents: t.subtotalCents, offered_cents: t.offeredCents, total_cents: t.totalCents, vat_breakdown: vat };
  if (res.order.mode === "emporter") {
    const tk = await db.from("kitchen_tickets").select("order_id, status").eq("order_id", orderId);
    const next = deriveTakeawayStatus(res.order, ((tk.data ?? []) as any[]).map((k) => ({ orderId: k.order_id, status: k.status })));
    if (next !== res.order.takeawayStatus) row.takeaway_status = next;
  }
  await db.from("orders").update(row).eq("id", orderId);
  if (res.order.tableId && res.order.status !== "addition") await setTableStateDb(db, res.order.tableId, tableStateFor(res.order));
}

async function setTableStateDb(db: any, tableId: string, state: TableState) {
  const { error } = await db.from("tables").update({ state }).eq("id", tableId);
  if (error) throw new Error(error.message);
}

function assertEditable(o: Order) {
  if (o.status === "cloturee" || o.status === "annulee") fail("Cette commande est clôturée.");
}

function clean<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function fail(msg: string): never {
  throw new Error(msg);
}

/** Accès internes partagés avec le module emporter (même magasin démo, mêmes mappings). */
export const salleInternals = { demo, sb, loadCarte, mapOrder, ORDER_SELECT, refreshOrderDb, syncTable, fail };
