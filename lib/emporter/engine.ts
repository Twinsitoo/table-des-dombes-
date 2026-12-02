import { addDaysIso, holidayOn, isClosed, parisParts, periodFor, type ServiceCalendar } from "@/lib/menu/service";
import type { CarteData, MenuItem, Service } from "@/lib/carte/types";
import type { KitchenTicket, Order, TakeawayStatus } from "@/lib/salle/types";

/**
 * Moteur pur de la vente à emporter et des précommandes au kilo :
 * créneaux de retrait, statuts, acompte, plan de production.
 */

export type PreorderStatus = "recue" | "confirmee" | "en_production" | "prete" | "recuperee" | "annulee";

export interface Preorder {
  id: string;
  guestName: string;
  guestPhone?: string;
  guestEmail?: string;
  menuItemId: string;
  itemName: string;
  quantityG: number;
  pricePerKgCents: number;
  totalCents: number;
  pickupDate: string; // AAAA-MM-JJ
  pickupSlot?: string; // « 12:00–14:30 »
  depositCents: number;
  depositPaidAt: string | null;
  status: PreorderStatus;
  channel: "telephone" | "en_ligne" | "salle" | "autre";
  reminderSentAt: string | null;
  pickedUpAt: string | null;
  notes?: string;
  createdAt: string;
}

export interface PreorderSettings {
  minLeadDays: number;
  deposit: { type: "percent"; value: number } | { type: "fixed_cents"; value: number } | { type: "none"; value: 0 };
}

export const DEFAULT_PREORDER_SETTINGS: PreorderSettings = { minLeadDays: 7, deposit: { type: "percent", value: 0.3 } };

/** Minutes de préparation avant le retrait : moment où l'équipe doit lancer la commande en cuisine. */
export const TAKEAWAY_PREP_MINUTES = 20;
/** Délai minimum entre la commande en ligne et le premier créneau proposé. */
export const ONLINE_LEAD_MINUTES = 30;
export const SLOT_STEP_MINUTES = 15;

export const TAKEAWAY_STATUS_META: Record<TakeawayStatus, { label: string; tone: "neutral" | "brand" | "cuisine" | "emporter" | "ok" | "alert" }> = {
  recue: { label: "Reçue", tone: "brand" },
  acceptee: { label: "Acceptée", tone: "emporter" },
  en_preparation: { label: "En préparation", tone: "cuisine" },
  prete: { label: "Prête", tone: "ok" },
  recuperee: { label: "Récupérée", tone: "neutral" },
  annulee: { label: "Annulée", tone: "alert" },
};

export const PREORDER_STATUS_META: Record<PreorderStatus, { label: string; tone: "neutral" | "brand" | "cuisine" | "emporter" | "ok" | "alert" }> = {
  recue: { label: "Reçue", tone: "brand" },
  confirmee: { label: "Confirmée", tone: "emporter" },
  en_production: { label: "En production", tone: "cuisine" },
  prete: { label: "Prête", tone: "ok" },
  recuperee: { label: "Récupérée", tone: "neutral" },
  annulee: { label: "Annulée", tone: "alert" },
};

export const CHANNEL_LABELS: Record<string, string> = {
  salle: "Comptoir",
  telephone: "Téléphone",
  en_ligne: "En ligne",
  uber_eats: "Uber Eats",
  deliveroo: "Deliveroo",
  autre: "Autre",
};

// ------------------------------------------------------------------ Créneaux
export interface PickupSlot {
  /** ISO de l'instant de retrait. */
  at: string;
  date: string;
  time: string; // HH:MM
  service: Service;
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Instant UTC correspondant à une date + heure murale à Paris (gère l'heure d'été). */
export function parisToIso(date: string, time: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  for (const offset of [1, 2]) {
    const cand = new Date(guess.getTime() - offset * 3600_000);
    const p = parisParts(cand);
    if (p.date === date && p.time === time) return cand.toISOString();
  }
  return new Date(guess.getTime() - 3600_000).toISOString();
}

/**
 * Créneaux de retrait d'une journée : toutes les 15 min pendant les services ouverts,
 * jusqu'à la fermeture de la cuisine, et au plus tôt `leadMinutes` après `now`.
 */
export function pickupSlots(cal: ServiceCalendar, date: string, now: Date, leadMinutes = ONLINE_LEAD_MINUTES): PickupSlot[] {
  const earliest = now.getTime() + leadMinutes * 60_000;
  const out: PickupSlot[] = [];
  for (const service of ["midi", "soir"] as const) {
    const p = periodFor(cal, date, service);
    if (!p || isClosed(cal, date, service)) continue;
    for (let m = toMin(p.opensAt); m <= toMin(p.closesAt) - SLOT_STEP_MINUTES; m += SLOT_STEP_MINUTES) {
      const time = toHHMM(m);
      const at = parisToIso(date, time);
      if (new Date(at).getTime() >= earliest) out.push({ at, date, time, service });
    }
  }
  return out;
}

/** Jours de retrait proposés en ligne (avec au moins un créneau), sur `days` jours. */
export function pickupDays(cal: ServiceCalendar, now: Date, days = 7, leadMinutes = ONLINE_LEAD_MINUTES) {
  const today = parisParts(now).date;
  const out: { date: string; slots: PickupSlot[]; holiday: boolean }[] = [];
  for (let i = 0; i < days + 14 && out.length < days; i++) {
    const date = addDaysIso(today, i);
    const slots = pickupSlots(cal, date, now, leadMinutes);
    if (slots.length) out.push({ date, slots, holiday: !!holidayOn(cal, date) });
  }
  return out;
}

/** Service correspondant à une heure de retrait (le plus proche si hors service). */
export function serviceForPickup(cal: ServiceCalendar, at: Date): { date: string; service: Service; holiday: boolean } {
  const { date, time } = parisParts(at);
  const p = cal.periods.find((x) => x.weekday === parisParts(at).weekday && time >= x.opensAt && time <= x.closesAt);
  return { date, service: p?.service ?? (time < "16:00" ? "midi" : "soir"), holiday: !!holidayOn(cal, date) };
}

// ------------------------------------------------------------------ Précommandes au kilo
/** Dates de retrait possibles : à partir de J + délai, jours avec au moins un service ouvert. */
export function preorderDates(cal: ServiceCalendar, now: Date, leadDays: number, horizon = 60) {
  const today = parisParts(now).date;
  const out: { date: string; slots: string[] }[] = [];
  for (let i = leadDays; i < leadDays + horizon; i++) {
    const date = addDaysIso(today, i);
    const slots = (["midi", "soir"] as const)
      .map((s) => (isClosed(cal, date, s) ? null : periodFor(cal, date, s)))
      .filter((p): p is NonNullable<typeof p> => !!p)
      .map((p) => `${p.opensAt}–${p.closesAt}`);
    if (slots.length) out.push({ date, slots });
  }
  return out;
}

export function earliestPreorderDate(now: Date, leadDays: number) {
  return addDaysIso(parisParts(now).date, leadDays);
}

export function preorderTotal(quantityG: number, pricePerKgCents: number) {
  return Math.round((quantityG * pricePerKgCents) / 1000);
}

export function depositFor(totalCents: number, s: PreorderSettings) {
  // Pourcentage arrondi à l'euro supérieur (acompte « rond »), plafonné au total
  if (s.deposit.type === "percent") return Math.min(totalCents, Math.ceil((totalCents * s.deposit.value) / 100) * 100);
  if (s.deposit.type === "fixed_cents") return Math.min(totalCents, s.deposit.value);
  return 0;
}

export function kiloPrice(item: MenuItem) {
  return item.prices.find((p) => p.mode === "au_kilo")?.priceCents ?? null;
}

export function kiloItems(carte: CarteData) {
  return carte.items.filter((i) => i.active && i.kind === "vente_poids" && kiloPrice(i) != null);
}

/** Contrôles identiques au trigger SQL `preorders_validate`. Renvoie un message d'erreur ou null. */
export function validatePreorder(item: MenuItem | undefined, quantityG: number, pickupDate: string, now: Date, s: PreorderSettings): string | null {
  if (!item || item.kind !== "vente_poids") return "Cet article n'est pas vendu au poids.";
  if (item.is86) return `« ${item.name} » n'est plus disponible à la commande.`;
  const step = item.qtyStepG ?? 100;
  if (quantityG % step !== 0) return `La quantité doit être un multiple de ${step} g.`;
  if (item.minQtyG && quantityG < item.minQtyG) return `Quantité minimum : ${item.minQtyG} g.`;
  if (quantityG > 20_000) return "Pour plus de 20 kg, contactez-nous directement.";
  const lead = Math.max(s.minLeadDays, item.minLeadDays ?? 0);
  const min = earliestPreorderDate(now, lead);
  if (pickupDate < min) {
    const [y, m, d] = min.split("-");
    return `Retrait possible au plus tôt le ${d}/${m}/${y} (délai de ${lead} jours).`;
  }
  return null;
}

export interface ProductionDay {
  date: string;
  items: { menuItemId: string; name: string; totalG: number; count: number }[];
  count: number;
  totalCents: number;
}

/** Quantités à produire par date de retrait (vue « production » de la cuisine). */
export function productionPlan(preorders: Preorder[]): ProductionDay[] {
  const byDate = new Map<string, ProductionDay>();
  for (const p of preorders) {
    if (p.status === "annulee" || p.status === "recuperee") continue;
    const d = byDate.get(p.pickupDate) ?? { date: p.pickupDate, items: [], count: 0, totalCents: 0 };
    let it = d.items.find((x) => x.menuItemId === p.menuItemId);
    if (!it) d.items.push((it = { menuItemId: p.menuItemId, name: p.itemName, totalG: 0, count: 0 }));
    it.totalG += p.quantityG;
    it.count += 1;
    d.count += 1;
    d.totalCents += p.totalCents;
    byDate.set(p.pickupDate, d);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ ...d, items: d.items.sort((a, b) => a.name.localeCompare(b.name, "fr")) }));
}

// ------------------------------------------------------------------ Statut des commandes à emporter
/**
 * Statut déduit des bons cuisine : une fois quelque chose envoyé, la commande est
 * « en préparation », puis « prête » quand tous les bons sont prêts (ou remis).
 * Les états manuels (reçue, acceptée, récupérée, annulée) sont conservés.
 */
export function deriveTakeawayStatus(order: Order, tickets: Pick<KitchenTicket, "orderId" | "status">[]): TakeawayStatus {
  const cur = order.takeawayStatus ?? "recue";
  if (cur === "recuperee" || cur === "annulee") return cur;
  const ks = tickets.filter((k) => k.orderId === order.id && k.status !== "annule");
  if (!ks.length) return cur === "en_preparation" || cur === "prete" ? "acceptee" : cur;
  const waiting = order.items.some((i) => !i.voidedAt && i.fireStatus === "en_attente");
  const allReady = ks.every((k) => k.status === "pret" || k.status === "servi" || k.status === "remis");
  return allReady && !waiting ? "prete" : "en_preparation";
}

/** Heure à laquelle lancer la commande en cuisine. */
export function fireAt(pickupAt: string) {
  return new Date(new Date(pickupAt).getTime() - TAKEAWAY_PREP_MINUTES * 60_000).toISOString();
}
