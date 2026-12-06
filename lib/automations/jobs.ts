import "server-only";
import { isSupabaseConfigured } from "@/lib/auth/session";
import { parisParts } from "@/lib/menu/service";
import { addDays } from "@/lib/hygiene/engine";
import { invoiceState, invoiceTotals } from "@/lib/billing/engine";
import { stockItems } from "@/lib/stocks/engine";
import { AUTOMATION_BY_KEY, type AutomationKey } from "./catalog";
import { triggerAutomation, type TriggerResult } from "./run";

const parisDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
const parisTime = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/**
 * Charge utile des tâches planifiées. Calculée ici quand les données sont lisibles
 * (démo, ou exécution manuelle par le gérant) ; sinon n8n reçoit la date et lit
 * lui-même Supabase avec sa clé de service.
 */
export async function scheduledPayload(key: AutomationKey, withData: boolean): Promise<Record<string, unknown> | null> {
  const today = parisParts(new Date()).date;
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);
  const base = { date: today, timezone: "Europe/Paris" };
  if (!withData && isSupabaseConfigured()) return base;

  switch (key) {
    case "reservation.last_call":
      return null; // envoi géré par runScheduled (sendLastCalls)
    case "reservation.reminder": {
      const { listReservations } = await import("@/lib/data/reservations");
      const list = (await listReservations(tomorrow, tomorrow)).filter((r) => ["en_attente", "confirmee"].includes(r.status) && r.guestPhone && !r.guestConfirmedAt);
      if (!list.length) return null;
      const app = process.env.NEXT_PUBLIC_APP_URL ?? "";
      return { ...base, for: tomorrow, reservations: list.map((r) => ({ reservationId: r.id, guestName: r.guestName, phone: r.guestPhone, time: parisTime(r.startsAt), partySize: r.partySize, confirmUrl: `${app}/r/${r.confirmToken}?action=confirmer`, cancelUrl: `${app}/r/${r.confirmToken}?action=annuler` })) };
    }
    case "visit.thanks": {
      const { listReservations } = await import("@/lib/data/reservations");
      const list = (await listReservations(yesterday, yesterday)).filter((r) => r.status === "terminee" && r.guestEmail);
      if (!list.length) return null;
      return { ...base, visitDate: yesterday, guests: list.map((r) => ({ name: r.guestName, email: r.guestEmail })) };
    }
    case "preorder.reminder": {
      const { getPreorders } = await import("@/lib/data/emporter");
      const list = (await getPreorders()).filter((p) => p.pickupDate === tomorrow && !["annulee", "recuperee"].includes(p.status));
      if (!list.length) return null;
      return { ...base, for: tomorrow, preorders: list.map((p) => ({ preorderId: p.id, customer: p.guestName, phone: p.guestPhone ?? null, item: p.itemName, quantityG: p.quantityG, slot: p.pickupSlot ?? null, remainingCents: p.totalCents - (p.depositPaidAt ? p.depositCents : 0) })) };
    }
    case "stock.low": {
      const { getStocks } = await import("@/lib/data/stocks");
      const s = await getStocks();
      const names = new Map(s.carte.suppliers.map((x) => [x.id, x.name]));
      const low = stockItems(s.carte).filter((i) => i.min > 0 && i.stock < i.min);
      if (!low.length) return null;
      return { ...base, items: low.map((i) => ({ name: i.name, stock: i.stock, min: i.min, unit: i.unit, supplier: (i.supplierId && names.get(i.supplierId)) || null, suggestedQty: Math.ceil((i.min * 2 - i.stock) * 10) / 10 })) };
    }
    case "invoice.overdue": {
      const { getBilling } = await import("@/lib/data/billing");
      const due = (await getBilling()).invoices
        .filter((i) => invoiceState(i, today) === "en_retard" && i.dueDate)
        .map((i) => ({ i, late: daysBetween(i.dueDate!, today) }))
        .filter(({ late }) => [7, 15, 30].includes(late) || withData);
      if (!due.length) return null;
      return { ...base, invoices: due.map(({ i, late }) => ({ invoiceId: i.id, number: i.number, customer: i.billTo.company ?? i.billTo.name, amountCents: invoiceTotals(i.lines).ttcCents, daysLate: late, step: late >= 30 ? "J+30" : late >= 15 ? "J+15" : "J+7" })) };
    }
    case "customer.birthday": {
      const { getClients } = await import("@/lib/data/clients");
      const target = addDays(today, 7).slice(5);
      const list = (await getClients()).customers.filter((c) => c.birthday?.slice(5) === target && c.marketingOptIn && c.email);
      if (!list.length) return null;
      return { ...base, customers: list.map((c) => ({ name: `${c.firstName} ${c.lastName}`.trim(), email: c.email, birthday: target.split("-").reverse().join("/"), offer: "Coupe de crémant offerte" })) };
    }
    case "customer.reactivation": {
      const { getClients } = await import("@/lib/data/clients");
      const limit = addDays(today, -90);
      const list = (await getClients()).customers.filter((c) => c.marketingOptIn && c.email && c.lastVisitAt && parisDate(c.lastVisitAt) < limit);
      return { ...base, segment: "inactifs_90j", audienceSize: list.length };
    }
    case "report.service":
    case "report.weekly": {
      const { getBilling } = await import("@/lib/data/billing");
      const closings = (await getBilling()).closings;
      const days = key === "report.service" ? 1 : 7;
      const from = addDays(today, key === "report.service" ? 0 : -7);
      let sel = closings.filter((c) => c.date >= from && c.date <= today);
      if (!sel.length && key === "report.service") sel = closings.slice(0, 1);
      const ttc = sel.reduce((s, c) => s + c.ttcCents, 0);
      const covers = sel.reduce((s, c) => s + c.coversMidi + c.coversSoir, 0);
      return { ...base, period: { days, from: sel.at(-1)?.date ?? from, to: sel[0]?.date ?? today }, caTtcCents: ttc, covers, avgTicketCents: covers ? Math.round(ttc / covers) : 0, offertsCents: sel.reduce((s, c) => s + (c.offeredCents ?? 0), 0), cashGaps: sel.filter((c) => c.diffCents !== 0).length };
    }
    default:
      return { ...base, ...AUTOMATION_BY_KEY[key].sample };
  }
}

/** Exécute une tâche planifiée : calcule la charge utile puis déclenche l'automatisation. */
export async function runScheduled(key: AutomationKey, opts: { withData: boolean; force?: boolean }): Promise<TriggerResult | { status: "nothing" }> {
  if (key === "reservation.last_call") {
    const { sendLastCalls } = await import("@/lib/data/reservations");
    const sent = await sendLastCalls();
    return sent ? { status: "success" } : { status: "nothing" };
  }
  const payload = await scheduledPayload(key, opts.withData);
  if (!payload) return { status: "nothing" };
  return triggerAutomation(key, payload, { force: opts.force });
}
