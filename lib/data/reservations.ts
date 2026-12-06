import "server-only";
import { fireAutomation } from "@/lib/automations/run";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import { demoDb } from "./demo-store";
import { getServiceCalendar } from "./calendar";
import { getFloor, openTable, runAsPublic, salleInternals, setTableState, updateOrder } from "./salle";
import {
  DEFAULT_RESERVATION_SETTINGS, availableSlots, cardHoldRequired, freeTables, isActive, suggestTables,
  type CardHoldStatus, type Reservation, type ReservationSettings, type ReservationSource, type ReservationStatus, type WaitlistEntry,
} from "@/lib/reservations/engine";
import { addDaysIso, parisParts } from "@/lib/menu/service";
import { parisToIso } from "@/lib/emporter/engine";
import type { AllergenCode } from "@/lib/constants/allergens";
import type { Service } from "@/lib/carte/types";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

const { sb, fail } = salleInternals;
const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

// ================================================================== Réglages
export async function getReservationSettings(): Promise<ReservationSettings> {
  if (!isSupabaseConfigured()) return (demoDb() as { reservationSettings?: ReservationSettings }).reservationSettings ?? DEFAULT_RESERVATION_SETTINGS;
  const db = await sb();
  const { data } = await db.from("restaurants").select("settings").limit(1).maybeSingle();
  const s = (data?.settings ?? {}) as any;
  const ns = s.no_show_policy ?? {};
  return {
    ...DEFAULT_RESERVATION_SETTINGS,
    durationMinutes: Number(s.default_table_duration_minutes ?? 105),
    onlineLeadMinutes: Number(s.online_lead_minutes ?? DEFAULT_RESERVATION_SETTINGS.onlineLeadMinutes),
    onlineHorizonDays: Number(s.online_horizon_days ?? DEFAULT_RESERVATION_SETTINGS.onlineHorizonDays),
    onlineMaxParty: Number(s.online_max_party ?? DEFAULT_RESERVATION_SETTINGS.onlineMaxParty),
    noShow: {
      enabled: Boolean(ns.enabled ?? false),
      minPartySize: Number(ns.min_party_size ?? 8),
      feePerPersonCents: Number(ns.fee_per_person_cents ?? 2000),
      cancelHours: Number(ns.cancel_hours ?? 24),
    },
  };
}

// ================================================================== Lecture
/** Réservations dont le début tombe entre deux dates (incluses, AAAA-MM-JJ, heure de Paris). */
export async function listReservations(from: string, to: string): Promise<Reservation[]> {
  const start = parisToIso(from, "00:00");
  const end = parisToIso(addDaysIso(to, 1), "00:00");
  if (!isSupabaseConfigured()) {
    const s = await demo();
    return structuredClone(s.list.filter((r) => r.startsAt >= start && r.startsAt < end).sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
  }
  const db = await sb();
  const { data, error } = await db.from("reservations").select("*").gte("starts_at", start).lt("starts_at", end).order("starts_at");
  if (error) throw new Error(error.message);
  return (data as any[]).map(mapReservation);
}

export async function getWaitlist(from: string): Promise<WaitlistEntry[]> {
  if (!isSupabaseConfigured()) {
    const s = await demo();
    return structuredClone(s.waitlist.filter((w) => w.desiredDate >= from).sort((a, b) => a.desiredDate.localeCompare(b.desiredDate) || a.createdAt.localeCompare(b.createdAt)));
  }
  const db = await sb();
  const { data, error } = await db.from("waitlist").select("*").gte("desired_date", from).order("desired_date").order("created_at");
  if (error) throw new Error(error.message);
  return (data as any[]).map(mapWaitlist);
}

/** Créneaux d'une date. Public : délai minimum avant le service ; équipe : tous les créneaux à venir de la journée. */
export async function getAvailability(date: string, partySize: number, opts: { publicView: boolean; excludeId?: string }) {
  const [cal, settings, list] = await Promise.all([getServiceCalendar(), getReservationSettings(), listReservations(date, date)]);
  return availableSlots(cal, date, partySize, list, {
    now: new Date(),
    leadMinutes: opts.publicView ? settings.onlineLeadMinutes : -240,
    durationMinutes: settings.durationMinutes,
    excludeId: opts.excludeId,
  });
}

export function getPublicAvailability(date: string, partySize: number) {
  return runAsPublic(() => getAvailability(date, partySize, { publicView: true }));
}

// ================================================================== Écriture
export interface ReservationInput {
  startsAt: string; // ISO
  adults: number;
  children: number;
  guestName: string;
  guestPhone?: string;
  guestEmail?: string;
  allergies: AllergenCode[];
  allergyNotes?: string;
  occasion?: string;
  notes?: string;
  internalNotes?: string;
  tableIds: string[];
  source: ReservationSource;
}

/**
 * Crée une réservation. Le créneau doit être disponible (même calcul que la fonction SQL),
 * sauf si l'équipe force (surbooking assumé). En ligne : en attente pour les groupes
 * soumis à l'empreinte bancaire, confirmée sinon. Sans rendez-vous : installée d'emblée.
 */
async function createReservationImpl(input: ReservationInput, user: SessionUser | null, opts: { force?: boolean } = {}): Promise<Reservation> {
  const [cal, settings] = await Promise.all([getServiceCalendar(), getReservationSettings()]);
  const partySize = input.adults + input.children;
  if (partySize < 1) fail("Indiquez le nombre de personnes.");
  const { date, time } = parisParts(new Date(input.startsAt));
  if (!user && partySize > settings.onlineMaxParty) fail(`Au-delà de ${settings.onlineMaxParty} personnes, merci de nous appeler.`);
  const slots = availableSlots(cal, date, partySize, await listReservations(date, date), {
    now: new Date(),
    leadMinutes: user ? -240 : settings.onlineLeadMinutes,
    durationMinutes: settings.durationMinutes,
  });
  const slot = slots.find((s) => s.time === time);
  if (!slot && input.source !== "sans_rdv") fail("Ce créneau n'existe pas (service fermé ou horaire hors service).");
  if (slot && !slot.available && !(user && opts.force)) {
    fail(user ? `Complet sur ce créneau (${slot.remaining} place${slot.remaining > 1 ? "s" : ""} restante${slot.remaining > 1 ? "s" : ""}). Forcez pour surbooker.` : "Ce créneau vient d'être réservé, merci d'en choisir un autre.");
  }
  const hold = cardHoldRequired(partySize, settings.noShow);
  const status: ReservationStatus = input.source === "sans_rdv" ? "arrivee" : !user && hold ? "en_attente" : "confirmee";
  const service: Service = slot?.service ?? (time < "16:00" ? "midi" : "soir");

  if (!isSupabaseConfigured()) {
    const s = await demo();
    const r: Reservation = {
      id: uid(), startsAt: new Date(input.startsAt).toISOString(), durationMinutes: settings.durationMinutes, service, adults: input.adults, children: input.children,
      partySize, status, source: input.source, guestName: input.guestName, guestPhone: input.guestPhone, guestEmail: input.guestEmail,
      allergies: input.allergies, allergyNotes: input.allergyNotes, occasion: input.occasion, notes: input.notes, internalNotes: input.internalNotes,
      tableIds: input.tableIds, cardHoldStatus: hold ? "demandee" : null, confirmToken: uid(),
      confirmedAt: status === "confirmee" ? nowIso() : null, arrivedAt: status === "arrivee" ? nowIso() : null, seatedAt: null,
      finishedAt: null, cancelledAt: null, reminderSentAt: null, createdAt: nowIso(),
    };
    s.list.push(r);
    return structuredClone(r);
  }
  const db = await sb();
  const restaurantId = user?.restaurantId ?? (await db.from("restaurants").select("id").limit(1).single()).data?.id;
  const { data, error } = await db
    .from("reservations")
    .insert({
      restaurant_id: restaurantId, starts_at: input.startsAt, duration_minutes: settings.durationMinutes, service, adults: input.adults,
      children: input.children, status, source: input.source, guest_name: input.guestName, guest_phone: input.guestPhone ?? null,
      guest_email: input.guestEmail ?? null, allergies: input.allergies, allergy_notes: input.allergyNotes ?? null, occasion: input.occasion ?? null,
      notes: input.notes ?? null, internal_notes: input.internalNotes ?? null, table_ids: input.tableIds, deposit_required: hold,
      card_hold_status: hold ? "demandee" : null, created_by: user?.id ?? null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return mapReservation(data);
}

export function createOnlineReservation(input: Omit<ReservationInput, "tableIds" | "internalNotes" | "source">, source: "en_ligne" | "widget") {
  return runAsPublic(() => createReservation({ ...input, tableIds: [], source }, null));
}

export type ReservationPatch = Partial<Omit<ReservationInput, "source">>;

export async function updateReservation(id: string, patch: ReservationPatch, opts: { force?: boolean } = {}) {
  const current = (await getReservation(id)) ?? fail("Réservation introuvable.");
  const adults = patch.adults ?? current.adults;
  const children = patch.children ?? current.children;
  const startsAt = patch.startsAt ? new Date(patch.startsAt).toISOString() : current.startsAt;
  if ((startsAt !== current.startsAt || adults + children > current.partySize) && isActive(current)) {
    const { date, time } = parisParts(new Date(startsAt));
    const [cal, settings] = await Promise.all([getServiceCalendar(), getReservationSettings()]);
    const slot = availableSlots(cal, date, adults + children, await listReservations(date, date), {
      now: new Date(), leadMinutes: -240, durationMinutes: settings.durationMinutes, excludeId: id,
    }).find((s) => s.time === time);
    if (!slot) throw new Error("Ce créneau n'existe pas (service fermé ou horaire hors service).");
    if (!slot.available && !opts.force) fail(`Complet sur ce créneau (${slot.remaining} places restantes). Forcez pour surbooker.`);
  }
  const service: Service = parisParts(new Date(startsAt)).time < "16:00" ? "midi" : "soir";

  if (!isSupabaseConfigured()) {
    const r = (await demo()).list.find((x) => x.id === id)!;
    Object.assign(r, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)), { startsAt, adults, children, partySize: adults + children, service });
    return;
  }
  const db = await sb();
  const row: Record<string, unknown> = { starts_at: startsAt, adults, children, service };
  const map: Record<string, string> = {
    guestName: "guest_name", guestPhone: "guest_phone", guestEmail: "guest_email", allergies: "allergies", allergyNotes: "allergy_notes",
    occasion: "occasion", notes: "notes", internalNotes: "internal_notes", tableIds: "table_ids",
  };
  for (const [k, col] of Object.entries(map)) {
    const v = (patch as Record<string, unknown>)[k];
    if (v !== undefined) row[col] = v === "" ? null : v;
  }
  const { error } = await db.from("reservations").update(row).eq("id", id);
  if (error) throw new Error(error.message);
}

/**
 * Change le statut. « Installée » ouvre la commande de la première table (plan de salle)
 * avec les couverts et allergies de la réservation, et renvoie son id.
 */
async function setReservationStatusImpl(id: string, status: ReservationStatus, user: SessionUser | null, reason?: string): Promise<string | null> {
  const r = (await getReservation(id)) ?? fail("Réservation introuvable.");
  let orderId: string | null = null;
  if (status === "installee" && user) {
    if (!r.tableIds.length) fail("Attribuez une table avant d'installer la réservation.");
    orderId = await openTable(r.tableIds[0], r.partySize, user, r.allergies);
    await updateOrder(orderId, { guestName: r.guestName, notes: [r.occasion, r.notes].filter(Boolean).join(" · ") || undefined });
  }
  const now = nowIso();
  const stamps: Partial<Reservation> = {
    ...(status === "confirmee" ? { confirmedAt: r.confirmedAt ?? now, cancelledAt: null } : {}),
    ...(status === "arrivee" ? { arrivedAt: r.arrivedAt ?? now } : {}),
    ...(status === "installee" ? { seatedAt: r.seatedAt ?? now, arrivedAt: r.arrivedAt ?? now } : {}),
    ...(status === "terminee" ? { finishedAt: now } : {}),
    ...(status === "annulee" ? { cancelledAt: now, cancelReason: reason } : {}),
  };
  if (!isSupabaseConfigured()) {
    const d = (await demo()).list.find((x) => x.id === id)!;
    Object.assign(d, { status, ...stamps }, orderId ? { orderId } : {});
    return orderId;
  }
  const db = await sb();
  const { error } = await db
    .from("reservations")
    .update({ status, ...(status === "annulee" ? { cancel_reason: reason ?? null } : {}) })
    .eq("id", id);
  if (error) throw new Error(error.message);
  if (orderId) await db.from("orders").update({ reservation_id: id }).eq("id", orderId);
  if (status === "no_show" && r.guestPhone) {
    // Marque le client (fiches clients) : incrément du compteur de no-shows
    const c = await db.from("customers").select("id, no_show_count").eq("phone", r.guestPhone).limit(1).maybeSingle();
    if (c.data) await db.from("customers").update({ no_show_count: (c.data.no_show_count ?? 0) + 1 }).eq("id", c.data.id);
  }
  return orderId;
}

/**
 * Accueil : installe un groupe arrivé sur une ou plusieurs tables (rapprochées).
 * La commande s'ouvre sur la première table ; les suivantes sont marquées occupées.
 */
export async function seatReservation(id: string, tableIds: string[], user: SessionUser): Promise<string> {
  if (!tableIds.length) fail("Choisissez une table.");
  const r = (await getReservation(id)) ?? fail("Réservation introuvable.");
  if (r.status === "installee") fail(`${r.guestName} est déjà installé.`);
  const { orders } = await getFloor();
  const busy = tableIds.filter((t) => orders.some((o) => o.tableId === t));
  if (busy.length) fail("Cette table est déjà occupée : choisissez-en une autre.");
  if (!isSupabaseConfigured()) {
    const d = (await demo()).list.find((x) => x.id === id)!;
    d.tableIds = tableIds;
  } else {
    const db = await sb();
    const { error } = await db.from("reservations").update({ table_ids: tableIds }).eq("id", id);
    if (error) throw new Error(error.message);
  }
  const orderId = (await setReservationStatus(id, "installee", user))!;
  for (const t of tableIds.slice(1)) await setTableState(t, "installee");
  return orderId;
}

/** Départ des clients : commande clôturée → réservation terminée, tables jointes à débarrasser. */
export async function finishReservationForOrder(orderId: string) {
  let r: Reservation | undefined;
  if (!isSupabaseConfigured()) {
    r = (await demo()).list.find((x) => x.orderId === orderId && x.status === "installee");
  } else {
    const db = await sb();
    const { data } = await db.from("orders").select("reservation_id").eq("id", orderId).maybeSingle();
    if (data?.reservation_id) r = (await getReservation(data.reservation_id)) ?? undefined;
  }
  if (!r || r.status !== "installee") return;
  await setReservationStatus(r.id, "terminee", null);
  for (const t of r.tableIds.slice(1)) await setTableState(t, "a_debarrasser").catch(() => {});
}

export async function getReservation(id: string): Promise<Reservation | null> {
  if (!isSupabaseConfigured()) {
    const r = (await demo()).list.find((x) => x.id === id);
    return r ? structuredClone(r) : null;
  }
  const db = await sb();
  const { data } = await db.from("reservations").select("*").eq("id", id).maybeSingle();
  return data ? mapReservation(data) : null;
}

// ------------------------------------------------------------------ Lien « confirmer / annuler » du client
export function getReservationByToken(token: string): Promise<Reservation | null> {
  return runAsPublic(async () => {
    if (!isSupabaseConfigured()) {
      const r = (await demo()).list.find((x) => x.confirmToken === token);
      return r ? structuredClone(r) : null;
    }
    const db = await sb();
    const { data } = await db.from("reservations").select("*").eq("confirm_token", token).maybeSingle();
    return data ? mapReservation(data) : null;
  });
}

export async function respondByToken(token: string, action: "confirmer" | "annuler") {
  const r = (await getReservationByToken(token)) ?? fail("Lien invalide ou expiré.");
  if (!isActive(r) || r.status === "installee" || r.status === "arrivee") fail("Cette réservation ne peut plus être modifiée en ligne.");
  if (new Date(r.startsAt).getTime() < Date.now()) fail("La date de la réservation est passée.");
  if (action === "confirmer" && r.status === "en_attente" && r.cardHoldStatus === "demandee") {
    fail("Votre réservation sera confirmée dès l'enregistrement de l'empreinte bancaire.");
  }
  await runAsPublic(() => setReservationStatus(r.id, action === "confirmer" ? "confirmee" : "annulee", null, action === "annuler" ? "Annulée par le client" : undefined));
  if (action === "confirmer") await runAsPublic(() => stampReservation(r.id, { guestConfirmedAt: nowIso() }));
}

async function stampReservation(id: string, stamp: { lastCallAt?: string; guestConfirmedAt?: string }) {
  if (!isSupabaseConfigured()) {
    const d = (await demo()).list.find((x) => x.id === id);
    if (d) Object.assign(d, stamp);
    return;
  }
  const db = await sb();
  const row: Record<string, string> = {};
  if (stamp.lastCallAt) row.last_call_at = stamp.lastCallAt;
  if (stamp.guestConfirmedAt) row.guest_confirmed_at = stamp.guestConfirmedAt;
  const { error } = await db.from("reservations").update(row).eq("id", id);
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------------ SMS automatique avant l'arrivée
/** Délai avant l'arrivée à partir duquel le SMS « vous venez toujours ? » part. */
export const LAST_CALL_MINUTES = 120;
let lastCallRun = 0;

/**
 * Envoie, ~2 h avant l'heure prévue, un SMS « vous venez toujours ? » (liens confirmer / annuler)
 * aux clients qui n'ont pas encore confirmé. Personne n'a à confirmer à la main : une réservation
 * prise par téléphone est confirmée d'office ; une annulation par SMS libère la table toute seule.
 * Appelée par la tâche planifiée (n8n / cron, toutes les 15 min) et à l'ouverture de l'application.
 */
export async function sendLastCalls(opts: { throttle?: boolean } = {}): Promise<number> {
  if (opts.throttle) {
    if (Date.now() - lastCallRun < 5 * 60_000) return 0;
    lastCallRun = Date.now();
  }
  const { triggerAutomation } = await import("@/lib/automations/run");
  const today = parisParts(new Date()).date;
  const now = Date.now();
  const list = (await runAsPublic(() => listReservations(today, today))).filter((r) => {
    const start = Date.parse(r.startsAt);
    return ["confirmee", "en_attente"].includes(r.status) && r.guestPhone && !r.guestConfirmedAt && !r.lastCallAt
      && start > now && start - now <= LAST_CALL_MINUTES * 60_000
      // Réservé il y a moins de 3 h avant l'arrivée : le client vient d'appeler, inutile de le relancer
      && start - Date.parse(r.createdAt) > 3 * 3_600_000;
  });
  const app = process.env.NEXT_PUBLIC_APP_URL ?? "";
  let sent = 0;
  for (const r of list) {
    const time = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(new Date(r.startsAt)).replace(":", "h");
    const first = r.guestName.split(" ")[0];
    const res = await triggerAutomation("reservation.last_call", {
      reservationId: r.id, guestName: r.guestName, phone: r.guestPhone, time, partySize: r.partySize,
      sms: `Bonjour ${first}, nous vous attendons ${r.service === "midi" ? "ce midi" : "ce soir"} à ${time} pour ${r.partySize} pers. à La Table des Dombes. Confirmez : ${app}/r/${r.confirmToken}?action=confirmer — Empêchement ? ${app}/r/${r.confirmToken}?action=annuler`,
      confirmUrl: `${app}/r/${r.confirmToken}?action=confirmer`, cancelUrl: `${app}/r/${r.confirmToken}?action=annuler`,
    });
    if (res.status !== "success") break; // désactivée, ou webhook n8n non renseigné : on réessaiera au prochain passage
    await runAsPublic(() => stampReservation(r.id, { lastCallAt: nowIso() }));
    sent++;
  }
  return sent;
}

export async function setCardHold(id: string, status: CardHoldStatus, extra: { setupIntentId?: string; paymentLink?: string } = {}) {
  if (!isSupabaseConfigured()) {
    const r = (await demo()).list.find((x) => x.id === id);
    if (r) {
      r.cardHoldStatus = status;
      if (extra.paymentLink) r.paymentLink = extra.paymentLink;
      if (status === "enregistree" && r.status === "en_attente") Object.assign(r, { status: "confirmee", confirmedAt: nowIso() });
    }
    return;
  }
  await runAsPublic(async () => {
    const db = await sb();
    const row: Record<string, unknown> = { card_hold_status: status };
    if (extra.setupIntentId) row.stripe_setup_intent_id = extra.setupIntentId;
    if (extra.paymentLink) row.stripe_payment_link = extra.paymentLink;
    await db.from("reservations").update(row).eq("id", id);
    if (status === "enregistree") await db.from("reservations").update({ status: "confirmee" }).eq("id", id).eq("status", "en_attente");
  });
}

// ------------------------------------------------------------------ Liste d'attente
export interface WaitlistInput {
  guestName: string;
  guestPhone?: string;
  partySize: number;
  desiredDate: string;
  service: Service;
  desiredTime?: string;
  notes?: string;
}

export async function addToWaitlist(input: WaitlistInput, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    (await demo()).waitlist.push({
      id: uid(), ...input, flexibleMinutes: 30, status: "en_attente", notifiedAt: null, reservationId: null, createdAt: nowIso(),
    });
    return;
  }
  const db = await sb();
  const { error } = await db.from("waitlist").insert({
    restaurant_id: user.restaurantId, guest_name: input.guestName, guest_phone: input.guestPhone ?? null, party_size: input.partySize,
    desired_date: input.desiredDate, service: input.service, desired_time: input.desiredTime ?? null, notes: input.notes ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function updateWaitlist(id: string, status: WaitlistEntry["status"], reservationId?: string) {
  if (!isSupabaseConfigured()) {
    const w = (await demo()).waitlist.find((x) => x.id === id) ?? fail("Entrée introuvable.");
    Object.assign(w, { status, notifiedAt: status === "prevenu" ? nowIso() : w.notifiedAt, reservationId: reservationId ?? w.reservationId });
    return;
  }
  const db = await sb();
  const row: Record<string, unknown> = { status };
  if (status === "prevenu") row.notified_at = nowIso();
  if (reservationId) row.reservation_id = reservationId;
  const { error } = await db.from("waitlist").update(row).eq("id", id);
  if (error) throw new Error(error.message);
}

// ================================================================== Mapping
function mapReservation(r: any): Reservation {
  return {
    id: r.id, startsAt: r.starts_at, durationMinutes: r.duration_minutes, service: r.service, adults: r.adults, children: r.children,
    partySize: r.party_size ?? r.adults + r.children, status: r.status, source: r.source, guestName: r.guest_name,
    guestPhone: r.guest_phone ?? undefined, guestEmail: r.guest_email ?? undefined, allergies: r.allergies ?? [], allergyNotes: r.allergy_notes ?? undefined,
    occasion: r.occasion ?? undefined, notes: r.notes ?? undefined, internalNotes: r.internal_notes ?? undefined, tableIds: r.table_ids ?? [],
    cardHoldStatus: r.card_hold_status ?? null, paymentLink: r.stripe_payment_link ?? undefined, confirmToken: r.confirm_token,
    confirmedAt: r.confirmed_at, arrivedAt: r.arrived_at, seatedAt: r.seated_at, finishedAt: r.finished_at, cancelledAt: r.cancelled_at,
    cancelReason: r.cancel_reason ?? undefined, reminderSentAt: r.reminder_sent_at, lastCallAt: r.last_call_at ?? null, guestConfirmedAt: r.guest_confirmed_at ?? null, createdAt: r.created_at,
  };
}

function mapWaitlist(w: any): WaitlistEntry {
  return {
    id: w.id, guestName: w.guest_name, guestPhone: w.guest_phone ?? undefined, partySize: w.party_size, desiredDate: w.desired_date,
    service: w.service, desiredTime: w.desired_time ? String(w.desired_time).slice(0, 5) : undefined, flexibleMinutes: w.flexible_minutes ?? 30,
    status: w.status, notifiedAt: w.notified_at, reservationId: w.reservation_id, notes: w.notes ?? undefined, createdAt: w.created_at,
  };
}

// ================================================================== Mode démo
const seed = globalThis as unknown as { __ltdResaSeed?: Promise<void> };

async function demo() {
  const db = demoDb();
  if (!db.reservations.seeded) {
    db.reservations.seeded = true;
    seed.__ltdResaSeed = seedReservations();
  }
  await seed.__ltdResaSeed;
  return db.reservations;
}

const FIRST = ["Claire", "Julien", "Sophie", "Marc", "Isabelle", "Thomas", "Nathalie", "Pierre", "Céline", "Laurent", "Émilie", "Nicolas", "Sandrine", "Olivier", "Valérie", "Philippe", "Aurélie", "Christophe", "Hélène", "Bernard", "Camille", "Antoine", "Manon", "Hugo"];
const LAST = ["Martin", "Bernard", "Dubois", "Moreau", "Laurent", "Girard", "Roux", "Fournier", "Morel", "Mercier", "Blanc", "Guérin", "Chevalier", "Perrin", "Robin", "Masson", "Gauthier", "Lambert", "Bonnet", "Faure", "Rousseau", "Vincent", "Muller", "Lefèvre"];

function rng(seedValue: number) {
  let x = seedValue;
  return () => ((x = (x * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
}

/** 150 réservations cohérentes avec les horaires : 30 jours passés, le jour même et 3 semaines à venir. */
async function seedReservations() {
  const db = demoDb();
  const list = db.reservations.list;
  const cal = await getServiceCalendar();
  const settings = DEFAULT_RESERVATION_SETTINGS;
  const { tables: all, rooms } = await getFloor();
  const outdoor = new Set(rooms.filter((x) => x.isOutdoor).map((x) => x.id));
  const tables = all.filter((t) => !outdoor.has(t.roomId));
  const r = rng(7731);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const now = new Date();
  const today = parisParts(now).date;
  const phone = () => `06 ${[0, 0, 0, 0].map(() => String(10 + Math.floor(r() * 89))).join(" ")}`;
  const party = () => {
    const x = r();
    return x < 0.42 ? 2 : x < 0.55 ? 3 : x < 0.8 ? 4 : x < 0.9 ? 5 + Math.floor(r() * 2) : x < 0.97 ? 7 + Math.floor(r() * 2) : 10 + Math.floor(r() * 3);
  };

  let guard = 0;
  while (list.length < 150 && guard++ < 2000) {
    // ~10 % aujourd’hui, ~45 % sur les 3 semaines à venir, le reste sur les 30 derniers jours
    const w = r();
    const offset = w < 0.1 ? 0 : w < 0.55 ? 1 + Math.floor(r() * 21) : -1 - Math.floor(r() * 30);
    const date = addDaysIso(today, offset);
    const size = party();
    const slots = availableSlots(cal, date, size, list, { now: new Date(0), leadMinutes: 0, durationMinutes: settings.durationMinutes })
      .filter((s) => s.available);
    if (!slots.length) continue;
    // Les arrivées se concentrent sur 12:15–13:00 et 19:30–20:30
    const peak = slots.filter((s) => (s.time >= "12:15" && s.time <= "13:00") || (s.time >= "19:30" && s.time <= "20:30"));
    const slot = r() < 0.75 && peak.length ? pick(peak) : pick(slots);
    const children = size >= 4 && r() < 0.3 ? 1 + Math.floor(r() * 2) : 0;
    const past = offset < 0 || (offset === 0 && new Date(slot.startsAt).getTime() + settings.durationMinutes * 60_000 < now.getTime());
    const x = r();
    const status: ReservationStatus = past
      ? x < 0.88 ? "terminee" : x < 0.93 ? "no_show" : "annulee"
      : x < 0.95 ? (cardHoldRequired(size, { ...settings.noShow, enabled: true }) && x > 0.8 ? "en_attente" : "confirmee") : "annulee";
    const source: ReservationSource = pick(["telephone", "telephone", "en_ligne", "en_ligne", "widget", "sans_rdv"] as ReservationSource[]);
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const startsAt = slot.startsAt;
    const createdAt = new Date(new Date(startsAt).getTime() - (1 + Math.floor(r() * 14)) * 86_400_000).toISOString();
    const ends = (h: number) => new Date(new Date(startsAt).getTime() + h * 60_000).toISOString();
    const free = freeTables(tables, list, startsAt, settings.durationMinutes);
    list.push({
      id: uid(), startsAt, durationMinutes: settings.durationMinutes, service: slot.service, adults: size - children, children, partySize: size,
      status, source: past && source === "sans_rdv" ? "sans_rdv" : source === "sans_rdv" ? "telephone" : source, guestName: name,
      guestPhone: phone(), guestEmail: r() < 0.6 ? "client@exemple.fr" : undefined,
      allergies: r() < 0.12 ? [pick(["gluten", "lait", "fruits_a_coque", "crustaces", "oeufs"] as AllergenCode[])] : [],
      occasion: r() < 0.15 ? pick(["Anniversaire", "Repas d'affaires", "Anniversaire de mariage", "Fête de famille"]) : undefined,
      notes: r() < 0.1 ? pick(["Table au calme si possible", "Chaise haute", "En terrasse si beau temps", "Fauteuil roulant"]) : undefined,
      internalNotes: r() < 0.08 ? pick(["Habitué — aime le Bugey", "Client fidèle, offrir l'apéritif", "Était en retard la dernière fois"]) : undefined,
      tableIds: status === "annulee" ? [] : suggestTables(free, size),
      cardHoldStatus: cardHoldRequired(size, { ...settings.noShow, enabled: true }) ? (status === "en_attente" ? "demandee" : "enregistree") : null,
      confirmToken: uid(), confirmedAt: status === "en_attente" ? null : createdAt, arrivedAt: status === "terminee" ? startsAt : null,
      seatedAt: status === "terminee" ? ends(5) : null, finishedAt: status === "terminee" ? ends(settings.durationMinutes - 10) : null,
      cancelledAt: status === "annulee" ? ends(-600) : null, cancelReason: status === "annulee" ? pick(["Empêchement", "Malade", "Changement de programme"]) : undefined,
      reminderSentAt: past ? ends(-1440) : null, createdAt,
      ...(() => {
        // Démo : la veille et le jour même, une partie des clients a déjà confirmé par SMS ; aux autres, le SMS de H-2 est parti
        if (!["confirmee", "terminee", "no_show"].includes(status) || offset < -1 || offset > 1) return {};
        const served = new Date(startsAt).getTime() - 2 * 3_600_000 < now.getTime();
        return r() < 0.5 && status !== "no_show" ? { guestConfirmedAt: ends(-1200) } : served ? { lastCallAt: ends(-120) } : {};
      })(),
    });
  }

  // Liste d'attente : samedi soir prochain complet
  let sat = today;
  for (let i = 0; i < 7; i++) if (new Date(`${addDaysIso(today, i)}T12:00:00Z`).getUTCDay() === 6) sat = addDaysIso(today, i);
  for (const [name, size, time] of [["Famille Perrin", 6, "20:00"], ["M. Lambert", 2, "19:45"], ["Mme Chevalier", 4, "20:30"]] as const) {
    db.reservations.waitlist.push({
      id: uid(), guestName: name, guestPhone: phone(), partySize: size, desiredDate: sat, service: "soir", desiredTime: time, flexibleMinutes: 30,
      status: "en_attente", notifiedAt: null, reservationId: null, createdAt: nowIso(),
    });
  }
}

/** createReservation + déclenchement de l'automatisation n8n correspondante. */
export async function createReservation(input: ReservationInput, user: SessionUser | null, opts: { force?: boolean } = {}): Promise<Reservation> {
  const r = await createReservationImpl(input, user, opts);
  if (r.source !== "sans_rdv") {
    fireAutomation("reservation.created", {
      reservationId: r.id, guestName: r.guestName, phone: r.guestPhone ?? null, email: r.guestEmail ?? null, startsAt: r.startsAt, partySize: r.partySize,
      status: r.status, occasion: r.occasion ?? null, allergies: r.allergies, cardHoldRequired: r.cardHoldStatus === "demandee", manageUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/r/${r.confirmToken}`,
    });
  }
  return r;
}

/** setReservationStatus + déclenchement de l'automatisation n8n correspondante. */
export async function setReservationStatus(id: string, status: ReservationStatus, user: SessionUser | null, reason?: string): Promise<string | null> {
  const out = await setReservationStatusImpl(id, status, user, reason);
  if (status === "no_show") {
    const r = await getReservation(id);
    if (r) fireAutomation("reservation.no_show", { reservationId: r.id, guestName: r.guestName, phone: r.guestPhone ?? null, startsAt: r.startsAt, partySize: r.partySize, cardHold: r.cardHoldStatus === "enregistree" });
  }
  return out;
}
