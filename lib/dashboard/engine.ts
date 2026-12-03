import type { Service } from "@/lib/carte/types";

/**
 * Moteur pur du tableau de bord : agrège les clôtures journalières (Z de caisse importés
 * via le PosProvider) et les ventes par article. Aucune donnée n'est encaissée par l'app.
 */

export type Channel = "sur_place" | "emporter" | "kilo" | "epicerie";
export type PaymentMethod = "cb" | "especes" | "ticket_restaurant" | "cheque" | "cheque_vacances" | "carte_cadeau" | "virement" | "stripe" | "autre";

export const CHANNELS: { key: Channel; label: string; color: string }[] = [
  { key: "sur_place", label: "Sur place", color: "var(--series-1)" },
  { key: "emporter", label: "À emporter", color: "var(--series-2)" },
  { key: "kilo", label: "Au kilo", color: "var(--series-3)" },
  { key: "epicerie", label: "Épicerie", color: "var(--series-4)" },
];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cb: "Carte bancaire", especes: "Espèces", ticket_restaurant: "Titres-restaurant", cheque: "Chèque", cheque_vacances: "Chèques-vacances",
  carte_cadeau: "Carte cadeau", virement: "Virement", stripe: "Paiement en ligne", autre: "Autre",
};

export interface DailySales {
  date: string; // AAAA-MM-JJ
  surPlaceCents: number;
  emporterCents: number;
  kiloCents: number;
  epicerieCents: number;
  /** Ventilation nourriture / boissons du sur place (TTC). */
  foodCents: number;
  drinksCents: number;
  /** HT total (somme des bases TVA du Z). */
  revenueHtCents: number;
  coversMidi: number;
  coversSoir: number;
  tickets: number;
  offeredCents: number;
  payments: Partial<Record<PaymentMethod, number>>;
  /** Coût matière théorique (ventes × fiches techniques). */
  foodCostCents: number | null;
  /** Masse salariale chargée du jour (planning / pointage). */
  laborCents: number | null;
  /** Journée partielle (service en cours). */
  partial?: boolean;
}

export interface ItemSale {
  date: string;
  service: Service | null;
  mode: "sur_place" | "emporter" | "au_kilo";
  menuItemId: string | null;
  setMenuId: string | null;
  label: string;
  quantity: number;
  revenueCents: number;
}

export const totalOf = (d: DailySales) => d.surPlaceCents + d.emporterCents + d.kiloCents + d.epicerieCents;
export const coversOf = (d: DailySales) => d.coversMidi + d.coversSoir;

export interface PeriodSummary {
  days: number;
  openDays: number;
  totalCents: number;
  byChannel: Record<Channel, number>;
  revenueHtCents: number;
  coversMidi: number;
  coversSoir: number;
  covers: number;
  tickets: number;
  avgFoodCents: number | null;
  avgDrinksCents: number | null;
  avgTicketCents: number | null;
  foodCostPct: number | null;
  laborPct: number | null;
  grossMarginCents: number | null;
  offeredCents: number;
  payments: Partial<Record<PaymentMethod, number>>;
}

export function summarize(days: DailySales[]): PeriodSummary {
  const sum = (f: (d: DailySales) => number) => days.reduce((s, d) => s + f(d), 0);
  const covers = sum(coversOf);
  const ht = sum((d) => d.revenueHtCents);
  const withCost = days.filter((d) => d.foodCostCents != null);
  const withLabor = days.filter((d) => d.laborCents != null);
  const fc = withCost.reduce((s, d) => s + (d.foodCostCents ?? 0), 0);
  const htCost = withCost.reduce((s, d) => s + d.revenueHtCents, 0);
  const lab = withLabor.reduce((s, d) => s + (d.laborCents ?? 0), 0);
  const htLab = withLabor.reduce((s, d) => s + d.revenueHtCents, 0);
  const payments: Partial<Record<PaymentMethod, number>> = {};
  for (const d of days) for (const [k, v] of Object.entries(d.payments)) payments[k as PaymentMethod] = (payments[k as PaymentMethod] ?? 0) + (v ?? 0);
  return {
    days: days.length,
    openDays: days.filter((d) => totalOf(d) > 0).length,
    totalCents: sum(totalOf),
    byChannel: { sur_place: sum((d) => d.surPlaceCents), emporter: sum((d) => d.emporterCents), kilo: sum((d) => d.kiloCents), epicerie: sum((d) => d.epicerieCents) },
    revenueHtCents: ht,
    coversMidi: sum((d) => d.coversMidi),
    coversSoir: sum((d) => d.coversSoir),
    covers,
    tickets: sum((d) => d.tickets),
    avgFoodCents: covers ? sum((d) => d.foodCents) / covers : null,
    avgDrinksCents: covers ? sum((d) => d.drinksCents) / covers : null,
    avgTicketCents: covers ? sum((d) => d.surPlaceCents) / covers : null,
    foodCostPct: htCost ? fc / htCost : null,
    laborPct: htLab ? lab / htLab : null,
    grossMarginCents: withCost.length ? ht - fc : null,
    offeredCents: sum((d) => d.offeredCents),
    payments,
  };
}

/** Variation relative (null si la base est nulle). */
export const delta = (current: number | null, previous: number | null) =>
  current == null || previous == null || previous === 0 ? null : (current - previous) / previous;

/** CA mensuel sur 12 mois glissants, empilé par canal. */
export function monthlySeries(days: DailySales[], lastMonth: string, months = 12) {
  const [y, m] = lastMonth.split("-").map(Number);
  const keys = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
  return keys.map((k) => {
    const s = summarize(days.filter((d) => d.date.startsWith(k)));
    return { key: k, ...s.byChannel, total: s.totalCents, covers: s.covers };
  });
}

/** Une ligne par jour (fermés inclus, à 0), empilée par canal. */
export function dailySeries(days: DailySales[]) {
  return days.map((d) => ({
    key: d.date, sur_place: d.surPlaceCents, emporter: d.emporterCents, kilo: d.kiloCents, epicerie: d.epicerieCents,
    total: totalOf(d), midi: d.coversMidi, soir: d.coversSoir, partial: !!d.partial,
  }));
}

/** Taux d'occupation : couverts / (capacité × services ouverts). */
export function occupancy(covers: number, seatsOffered: number) {
  return seatsOffered > 0 ? covers / seatsOffered : null;
}

// ------------------------------------------------------------------ Top ventes, menus, suggestions
export function topItems(sales: ItemSale[], n = 10) {
  const m = new Map<string, { label: string; quantity: number; revenueCents: number }>();
  for (const s of sales) {
    if (!s.menuItemId || s.setMenuId) continue;
    const r = m.get(s.menuItemId) ?? { label: s.label, quantity: 0, revenueCents: 0 };
    r.quantity += s.quantity;
    r.revenueCents += s.revenueCents;
    m.set(s.menuItemId, r);
  }
  return [...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.quantity - a.quantity).slice(0, n);
}

/** Ventes regroupées par libellé (menus, suppléments). */
export function salesByLabel(sales: ItemSale[], filter: (s: ItemSale) => boolean) {
  const m = new Map<string, { quantity: number; revenueCents: number }>();
  for (const s of sales.filter(filter)) {
    const r = m.get(s.label) ?? { quantity: 0, revenueCents: 0 };
    r.quantity += s.quantity;
    r.revenueCents += s.revenueCents;
    m.set(s.label, r);
  }
  return [...m.entries()].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.quantity - a.quantity);
}

/** Lundi (AAAA-MM-JJ) de la semaine d'une date. */
export function mondayOf(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - wd * 86_400_000).toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ Menu engineering
export type EngineeringClass = "star" | "vache" | "enigme" | "poids_mort";

export const ENGINEERING_META: Record<EngineeringClass, { label: string; advice: string; color: string }> = {
  star: { label: "Stars", advice: "Populaires et rentables : à mettre en avant, ne pas toucher au prix.", color: "var(--series-1)" },
  vache: { label: "Vaches à lait", advice: "Populaires mais peu rentables : revoir la fiche technique ou le prix.", color: "var(--series-3)" },
  enigme: { label: "Énigmes", advice: "Rentables mais peu vendus : mieux placer sur la carte, faire recommander par la salle.", color: "var(--series-2)" },
  poids_mort: { label: "Poids morts", advice: "Peu vendus et peu rentables : à remplacer à la prochaine carte.", color: "var(--series-4)" },
};

/**
 * Matrice de Kasavana & Smith : popularité vs 70 % de la part moyenne,
 * marge unitaire HT vs marge moyenne pondérée par les ventes.
 */
export function menuEngineering(rows: { id: string; label: string; quantity: number; unitMarginCents: number; course: string }[]) {
  const total = rows.reduce((s, r) => s + r.quantity, 0);
  if (!rows.length || !total) return { rows: [], popularityThreshold: 0, marginThreshold: 0 };
  const popularityThreshold = (1 / rows.length) * 0.7;
  const marginThreshold = rows.reduce((s, r) => s + r.unitMarginCents * r.quantity, 0) / total;
  return {
    popularityThreshold,
    marginThreshold,
    rows: rows.map((r) => {
      const share = r.quantity / total;
      const popular = share >= popularityThreshold;
      const profitable = r.unitMarginCents >= marginThreshold;
      const cls: EngineeringClass = popular ? (profitable ? "star" : "vache") : profitable ? "enigme" : "poids_mort";
      return { ...r, share, cls };
    }),
  };
}

// ------------------------------------------------------------------ Fréquentation jour × heure
export const HEATMAP_HOURS = [12, 13, 14, 19, 20, 21];
export const WEEKDAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

/** Grille 7 × heures (couverts moyens par jour ouvré de ce jour de semaine). */
export function heatmap(points: { weekday: number; hour: number; covers: number }[], weeks: number) {
  const grid = WEEKDAYS.map((_, i) => HEATMAP_HOURS.map((h) => {
    const c = points.filter((p) => p.weekday === i + 1 && p.hour === h).reduce((s, p) => s + p.covers, 0);
    return Math.round((c / Math.max(1, weeks)) * 10) / 10;
  }));
  return { grid, max: Math.max(1, ...grid.flat()) };
}
