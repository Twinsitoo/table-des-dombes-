import { addDaysIso, isClosed, parisParts, periodFor, type ServiceCalendar } from "@/lib/menu/service";
import { parisToIso } from "@/lib/emporter/engine";
import type { Service } from "@/lib/carte/types";
import type { AllergenCode } from "@/lib/constants/allergens";
import type { DiningTable } from "@/lib/salle/types";

/**
 * Moteur pur des réservations : créneaux disponibles (identique à la fonction SQL
 * `available_slots`), statuts, empreinte bancaire, charge du service, tables suggérées.
 */

export type ReservationStatus = "en_attente" | "confirmee" | "arrivee" | "installee" | "terminee" | "no_show" | "annulee";
export type ReservationSource = "en_ligne" | "telephone" | "sans_rdv" | "widget" | "thefork" | "autre";
export type CardHoldStatus = "aucune" | "demandee" | "enregistree" | "debitee" | "liberee";

export interface Reservation {
  id: string;
  startsAt: string; // ISO
  durationMinutes: number;
  service: Service;
  adults: number;
  children: number;
  partySize: number;
  status: ReservationStatus;
  source: ReservationSource;
  guestName: string;
  guestPhone?: string;
  guestEmail?: string;
  allergies: AllergenCode[];
  allergyNotes?: string;
  occasion?: string;
  notes?: string;
  internalNotes?: string;
  tableIds: string[];
  cardHoldStatus: CardHoldStatus | null;
  paymentLink?: string;
  confirmToken: string;
  confirmedAt: string | null;
  arrivedAt: string | null;
  seatedAt: string | null;
  finishedAt: string | null;
  cancelledAt: string | null;
  cancelReason?: string;
  reminderSentAt: string | null;
  /** SMS « vous venez toujours ? » envoyé automatiquement ~2 h avant l'arrivée. */
  lastCallAt?: string | null;
  /** Le client a confirmé sa venue (lien reçu par SMS). */
  guestConfirmedAt?: string | null;
  /** Commande ouverte en salle à l'installation. */
  orderId?: string | null;
  createdAt: string;
}

export interface WaitlistEntry {
  id: string;
  guestName: string;
  guestPhone?: string;
  partySize: number;
  desiredDate: string;
  service: Service;
  desiredTime?: string; // HH:MM
  flexibleMinutes: number;
  status: "en_attente" | "prevenu" | "converti" | "expire" | "annule";
  notifiedAt: string | null;
  reservationId: string | null;
  notes?: string;
  createdAt: string;
}

export interface NoShowPolicy {
  enabled: boolean;
  minPartySize: number;
  feePerPersonCents: number;
  cancelHours: number;
}

export interface ReservationSettings {
  durationMinutes: number;
  noShow: NoShowPolicy;
  /** Réservation en ligne : délai minimum avant le créneau, et horizon. */
  onlineLeadMinutes: number;
  onlineHorizonDays: number;
  onlineMaxParty: number;
}

export const DEFAULT_RESERVATION_SETTINGS: ReservationSettings = {
  durationMinutes: 105,
  noShow: { enabled: false, minPartySize: 8, feePerPersonCents: 2000, cancelHours: 24 },
  onlineLeadMinutes: 30,
  onlineHorizonDays: 60,
  onlineMaxParty: 12,
};

export const ACTIVE_STATUSES: ReservationStatus[] = ["en_attente", "confirmee", "arrivee", "installee"];

type Tone = "neutral" | "brand" | "salle" | "cuisine" | "emporter" | "ok" | "warn" | "alert" | "cave";
export const RESERVATION_STATUS_META: Record<ReservationStatus, { label: string; tone: Tone }> = {
  en_attente: { label: "En attente", tone: "warn" },
  confirmee: { label: "Confirmée", tone: "brand" },
  arrivee: { label: "Arrivée", tone: "emporter" },
  installee: { label: "Installée", tone: "salle" },
  terminee: { label: "Terminée", tone: "neutral" },
  no_show: { label: "No-show", tone: "alert" },
  annulee: { label: "Annulée", tone: "neutral" },
};

export const SOURCE_LABELS: Record<ReservationSource, string> = {
  en_ligne: "En ligne",
  telephone: "Téléphone",
  sans_rdv: "Sans rendez-vous",
  widget: "Site web",
  thefork: "TheFork",
  autre: "Autre",
};

export const OCCASIONS = ["Anniversaire", "Repas d'affaires", "Anniversaire de mariage", "Fête de famille", "Demande en mariage", "Première visite"];

/** Transitions proposées depuis chaque statut. */
export const NEXT_STATUSES: Record<ReservationStatus, ReservationStatus[]> = {
  en_attente: ["confirmee", "annulee"],
  confirmee: ["arrivee", "installee", "no_show", "annulee"],
  arrivee: ["installee", "annulee"],
  installee: ["terminee"],
  terminee: [],
  no_show: ["confirmee"],
  annulee: ["confirmee"],
};

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const endOf = (r: Pick<Reservation, "startsAt" | "durationMinutes">) => new Date(r.startsAt).getTime() + r.durationMinutes * 60_000;

export const isActive = (r: Pick<Reservation, "status">) => ACTIVE_STATUSES.includes(r.status);

export interface AvailabilitySlot {
  service: Service;
  time: string; // HH:MM
  startsAt: string; // ISO
  remaining: number;
  available: boolean;
}

/**
 * Créneaux d'une date pour un groupe : la capacité simultanée du service (couverts présents
 * sur toute la durée de table) et le plafond d'arrivées par créneau doivent suffire.
 */
export function availableSlots(
  cal: ServiceCalendar,
  date: string,
  partySize: number,
  reservations: Pick<Reservation, "id" | "startsAt" | "durationMinutes" | "partySize" | "status">[],
  opts: { now: Date; leadMinutes: number; durationMinutes: number; excludeId?: string },
): AvailabilitySlot[] {
  const out: AvailabilitySlot[] = [];
  const earliest = opts.now.getTime() + opts.leadMinutes * 60_000;
  const live = reservations.filter((r) => isActive(r) && r.id !== opts.excludeId);
  for (const service of ["midi", "soir"] as const) {
    const p = periodFor(cal, date, service);
    if (!p || isClosed(cal, date, service)) continue;
    const step = p.slotIntervalMinutes ?? 15;
    const capacity = p.capacityCovers ?? 45;
    const perSlot = p.maxCoversPerSlot ?? 20;
    for (let m = toMin(p.opensAt); m <= toMin(p.lastSeatingAt); m += step) {
      const time = toHHMM(m);
      const startsAt = parisToIso(date, time);
      const start = new Date(startsAt).getTime();
      if (start < earliest) continue;
      const end = start + opts.durationMinutes * 60_000;
      let overlap = 0;
      let same = 0;
      for (const r of live) {
        const rs = new Date(r.startsAt).getTime();
        if (rs < end && endOf(r) > start) overlap += r.partySize;
        if (rs === start) same += r.partySize;
      }
      const remaining = Math.max(0, Math.min(capacity - overlap, perSlot - same));
      out.push({ service, time, startsAt, remaining, available: remaining >= partySize });
    }
  }
  return out;
}

/** Jours ouverts (au moins un service) sur l'horizon de réservation en ligne. */
export function openDays(cal: ServiceCalendar, now: Date, days: number) {
  const today = parisParts(now).date;
  const out: { date: string; services: Service[] }[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDaysIso(today, i);
    const services = (["midi", "soir"] as const).filter((s) => periodFor(cal, date, s) && !isClosed(cal, date, s));
    out.push({ date, services });
  }
  return out;
}

/** Empreinte bancaire demandée pour les groupes si la politique no-show est active. */
export function cardHoldRequired(partySize: number, policy: NoShowPolicy) {
  return policy.enabled && partySize >= policy.minPartySize;
}

export function noShowFee(partySize: number, policy: NoShowPolicy) {
  return policy.feePerPersonCents * partySize;
}

/** Couverts présents par tranche de 15 min sur un service (graphique de charge). */
export function serviceLoad(cal: ServiceCalendar, date: string, service: Service, reservations: Reservation[]) {
  const p = periodFor(cal, date, service);
  if (!p) return [];
  const rows: { time: string; covers: number; arrivals: number }[] = [];
  const live = reservations.filter((r) => r.service === service && (isActive(r) || r.status === "terminee"));
  for (let m = toMin(p.opensAt); m < toMin(p.closesAt); m += 15) {
    const time = toHHMM(m);
    const t = new Date(parisToIso(date, time)).getTime();
    rows.push({
      time,
      covers: live.filter((r) => new Date(r.startsAt).getTime() <= t && endOf(r) > t).reduce((s, r) => s + r.partySize, 0),
      arrivals: live.filter((r) => Math.abs(new Date(r.startsAt).getTime() - t) < 7.5 * 60_000).reduce((s, r) => s + r.partySize, 0),
    });
  }
  return rows;
}

/**
 * Tables libres pour un créneau (aucune réservation active qui chevauche), et suggestion :
 * la plus petite table qui suffit, sinon la plus petite paire de tables d'une même salle.
 */
export function freeTables(tables: DiningTable[], reservations: Reservation[], startsAt: string, durationMinutes: number, excludeId?: string) {
  const start = new Date(startsAt).getTime();
  const end = start + durationMinutes * 60_000;
  const busy = new Set(
    reservations
      .filter((r) => isActive(r) && r.id !== excludeId && new Date(r.startsAt).getTime() < end && endOf(r) > start)
      .flatMap((r) => r.tableIds),
  );
  return tables.filter((t) => t.active && !busy.has(t.id));
}

export function suggestTables(free: DiningTable[], partySize: number): string[] {
  const single = free.filter((t) => t.seats >= partySize && t.minSeats <= partySize).sort((a, b) => a.seats - b.seats)[0];
  if (single) return [single.id];
  let best: [DiningTable, DiningTable] | null = null;
  for (const a of free) {
    for (const b of free) {
      if (a.id >= b.id || a.roomId !== b.roomId || a.seats + b.seats < partySize) continue;
      if (!best || a.seats + b.seats < best[0].seats + best[1].seats) best = [a, b];
    }
  }
  return best ? best.map((t) => t.id) : [];
}

/** Statistiques d'une liste de réservations (couverts attendus, en attente, no-shows). */
export function reservationStats(list: Reservation[]) {
  const live = list.filter((r) => r.status !== "annulee");
  return {
    count: live.length,
    covers: live.filter((r) => r.status !== "no_show").reduce((s, r) => s + r.partySize, 0),
    pending: list.filter((r) => r.status === "en_attente").length,
    noShows: list.filter((r) => r.status === "no_show").length,
    children: live.reduce((s, r) => s + r.children, 0),
    allergies: live.filter((r) => r.allergies.length > 0).length,
  };
}
