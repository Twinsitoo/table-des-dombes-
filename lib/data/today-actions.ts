import "server-only";
import { getStocks } from "./stocks";
import { getPreorders } from "./emporter";
import { getCarte } from "./carte";
import { getClients } from "./clients";
import { getBilling, invoiceTotals } from "./billing";
import { getEstablishment } from "./establishment";
import { listReservations } from "./reservations";
import { addDaysIso, parisParts } from "@/lib/menu/service";
import { fmtQty, preorderNeeds, stockItems, suggestOrders } from "@/lib/stocks/engine";
import { invoiceState } from "@/lib/billing/engine";
import { suggestReply, PLATFORM_META } from "@/lib/clients/engine";
import { formatCents, formatDate } from "@/lib/format";
import { aiEnabled } from "@/lib/ai/draft";
import type { Unit } from "@/lib/carte/types";

/**
 * « À faire aujourd'hui » : tout ce que le gérant peut régler en un clic depuis l'accueil.
 * Chaque liste est calculée à partir des modules existants (stocks, réservations, facturation, avis, clôtures).
 */

export interface SupplierOrderTodo {
  supplierId: string;
  supplierName: string;
  contactName: string | null;
  email: string | null;
  expectedOn: string | null;
  totalCents: number;
  belowMinimum: boolean;
  lines: { itemId: string; kind: "ingredient" | "retail"; label: string; quantity: number; unit: Unit; qtyLabel: string; unitPriceCents: number; why: string }[];
  /** Email prêt à l'envoi (modèle) ; la version IA est demandée à l'ouverture de l'aperçu. */
  draft: { subject: string; body: string };
}

export interface TodayActions {
  orders: SupplierOrderTodo[];
  reservations: { id: string; guestName: string; startsAt: string; partySize: number }[];
  invoices: { id: string; number: string; customer: string; dueDate: string | null; amountCents: number; reminders: number }[];
  reviews: { id: string; author: string; platform: string; rating: number; content: string; reply: string }[];
  closings: { date: string; zNumber: string; ttcCents: number }[];
  ai: boolean;
}

const weekday = (iso: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

export function supplierTemplate(o: Omit<SupplierOrderTodo, "draft">, restaurant: string, signer: string) {
  const when = o.expectedOn ? `${weekday(o.expectedOn)} ${formatDate(o.expectedOn)}` : "votre prochaine tournée";
  const hello = o.contactName ? `Bonjour ${o.contactName.split(/\s+/)[0]},` : "Bonjour,";
  const lines = o.lines.map((l) => `- ${l.label} : ${l.qtyLabel}`).join("\n");
  return {
    subject: `Commande ${restaurant} — livraison ${o.expectedOn ? weekday(o.expectedOn) + " " + formatDate(o.expectedOn) : "prochaine tournée"}`,
    body: `${hello}

Pourriez-vous nous livrer pour ${when} :

${lines}

Montant estimé : ${formatCents(o.totalCents)} HT, aux tarifs habituels.
Merci de nous prévenir si un article n'est pas disponible ou si un prix a changé.

Bonne journée,
${signer} — ${restaurant}`,
  };
}

const today = () => parisParts(new Date()).date;

/** Commandes fournisseurs proposées (seuils + précommandes au kilo), avec l’email prêt à l’envoi. */
export async function getOrderTodos(): Promise<SupplierOrderTodo[]> {
  const t = today();
  const [stocks, preorders, carte, est] = await Promise.all([getStocks(), getPreorders(), getCarte(), getEstablishment()]);
  const suggestions = suggestOrders(stockItems(stocks.carte), stocks.carte.suppliers, preorderNeeds(carte, preorders, t), stocks.orders, t);
  const restaurant = est.name || "La Table des Dombes";
  return suggestions.map((s) => {
    const sup = stocks.carte.suppliers.find((x) => x.id === s.supplierId);
    const base = {
      supplierId: s.supplierId,
      supplierName: sup?.name ?? "Fournisseur",
      contactName: sup?.contactName ?? null,
      email: sup?.email ?? null,
      expectedOn: s.expectedOn,
      totalCents: s.totalCents,
      belowMinimum: s.belowMinimum,
      lines: s.lines.map((l) => ({ itemId: l.itemId, kind: l.kind, label: l.label, quantity: l.quantity, unit: l.unit, qtyLabel: fmtQty(l.quantity, l.unit), unitPriceCents: l.unitPriceCents, why: l.why })),
    };
    return { ...base, draft: supplierTemplate(base, restaurant, "Laurent Mercier") };
  });
}

export async function getPendingReservations(): Promise<TodayActions["reservations"]> {
  const t = today();
  return (await listReservations(t, addDaysIso(t, 7)))
    .filter((r) => r.status === "en_attente")
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((r) => ({ id: r.id, guestName: r.guestName, startsAt: r.startsAt, partySize: r.partySize }));
}

export async function getUnansweredReviews(): Promise<TodayActions["reviews"]> {
  return (await getClients()).reviews
    .filter((r) => !r.reply)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, 8)
    .map((r) => ({ id: r.id, author: r.authorName, platform: PLATFORM_META[r.platform].label, rating: r.rating, content: r.content, reply: r.suggestedReply || suggestReply(r) }));
}

export async function getBillingTodos(): Promise<Pick<TodayActions, "invoices" | "closings">> {
  const t = today();
  const billing = await getBilling();
  return {
    invoices: billing.invoices
      .filter((i) => invoiceState(i, t) === "en_retard" && !i.reminders.some((r) => r.startsWith(t)))
      .map((i) => ({ id: i.id, number: i.number ?? "", customer: i.billTo.company || i.billTo.name, dueDate: i.dueDate, amountCents: invoiceTotals(i.lines).ttcCents, reminders: i.reminders.length })),
    closings: billing.closings
      .filter((c) => !c.reconciled && c.diffCents === 0 && c.date < t && c.date >= addDaysIso(t, -14))
      .map((c) => ({ date: c.date, zNumber: c.zNumber, ttcCents: c.ttcCents })),
  };
}

export async function getTodayActions(): Promise<TodayActions> {
  const [orders, reservations, reviews, billing] = await Promise.all([getOrderTodos(), getPendingReservations(), getUnansweredReviews(), getBillingTodos()]);
  return { orders, reservations, reviews, ...billing, ai: aiEnabled() };
}
