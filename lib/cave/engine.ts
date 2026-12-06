import type { Tone } from "@/lib/constants/statuses";

/**
 * Moteur pur de la cave : coefficients, marges, valeur, rotation, réassort,
 * rentabilité au verre et proposition de description pour la carte.
 */

export type WineKind = "vin" | "champagne" | "biere" | "cidre" | "spiritueux" | "soft" | "cafe_the";
export type WineColor = "rouge" | "blanc" | "rose" | "effervescent" | "liquoreux" | "orange";

export const KIND_LABELS: Record<WineKind, string> = {
  vin: "Vin", champagne: "Champagne", biere: "Bière", cidre: "Cidre", spiritueux: "Spiritueux", soft: "Sans alcool", cafe_the: "Café / thé",
};
export const COLOR_META: Record<WineColor, { label: string; tone: Tone; swatch: string }> = {
  rouge: { label: "Rouge", tone: "cave", swatch: "#9f1239" },
  blanc: { label: "Blanc", tone: "warn", swatch: "#e9d58b" },
  rose: { label: "Rosé", tone: "emporter", swatch: "#f9a8b4" },
  effervescent: { label: "Effervescent", tone: "brand", swatch: "#f2e6b6" },
  liquoreux: { label: "Liquoreux", tone: "cuisine", swatch: "#d99a2b" },
  orange: { label: "Orange", tone: "cuisine", swatch: "#e08a3c" },
};
export const REGIONS = ["Bugey", "Beaujolais", "Bourgogne", "Jura", "Savoie", "Vallée du Rhône", "Loire", "Champagne", "Alsace", "Autre"];

export interface Wine {
  id: string;
  kind: WineKind;
  name: string;
  domain?: string;
  appellation?: string;
  region?: string;
  vintage?: number | null;
  color?: WineColor | null;
  grapes: string[];
  bottleCl: number;
  glassCl: number | null;
  /** Prix d'achat HT par bouteille. */
  purchasePriceCents: number;
  /** Prix de vente TTC sur place. */
  bottlePriceCents: number | null;
  glassPriceCents: number | null;
  takeawayPriceCents: number | null;
  supplierId: string | null;
  stock: number;
  minStock: number;
  location?: string;
  description?: string;
  tastingNotes?: string;
  onList: boolean;
  soldByGlass: boolean;
  /** Ex. le champagne du « Champagne gourmand ». */
  usedInMenuItemId: string | null;
  pairings: string[];
  active: boolean;
}

export type WineMovementType = "achat" | "vente_bouteille" | "ouverture_verre" | "perte" | "inventaire" | "ajustement" | "casse";

export const MOVEMENT_LABELS: Record<WineMovementType, string> = {
  achat: "Achat", vente_bouteille: "Vente bouteille", ouverture_verre: "Ouverture au verre", perte: "Perte", inventaire: "Inventaire", ajustement: "Ajustement", casse: "Casse",
};

export interface WineMovement {
  id: string;
  wineId: string;
  type: WineMovementType;
  quantity: number;
  openedAt: string | null;
  glassesSold: number | null;
  glassesLost: number | null;
  /** Bouteille ouverte terminée (vide ou jetée). */
  closedAt: string | null;
  unitCostCents: number | null;
  note?: string;
  createdAt: string;
  createdBy: string | null;
}

const VAT_ALCOHOL = 0.2;
export const ht = (ttcCents: number) => ttcCents / (1 + VAT_ALCOHOL);

/** Coefficient multiplicateur sur le prix d'achat HT (vente HT / achat HT). */
export const coefficient = (w: Pick<Wine, "bottlePriceCents" | "purchasePriceCents">) =>
  w.bottlePriceCents && w.purchasePriceCents ? ht(w.bottlePriceCents) / w.purchasePriceCents : null;

export const marginCents = (w: Pick<Wine, "bottlePriceCents" | "purchasePriceCents">) =>
  w.bottlePriceCents ? Math.round(ht(w.bottlePriceCents) - w.purchasePriceCents) : null;

export const glassesPerBottle = (w: Pick<Wine, "bottleCl" | "glassCl">) => (w.glassCl ? Math.floor(w.bottleCl / w.glassCl) : 0);

/** Recette HT d'une bouteille vendue entièrement au verre, et coefficient correspondant. */
export function glassEconomics(w: Wine) {
  const n = glassesPerBottle(w);
  if (!n || !w.glassPriceCents) return null;
  const revenue = ht(w.glassPriceCents) * n;
  return { glasses: n, revenueHtCents: Math.round(revenue), coefficient: w.purchasePriceCents ? revenue / w.purchasePriceCents : null };
}

/** Prix de vente TTC conseillé pour atteindre un coefficient cible. */
export const advisedPrice = (purchaseCents: number, coef: number) => Math.round((purchaseCents * coef * (1 + VAT_ALCOHOL)) / 50) * 50;

export interface WineStats {
  sold: number;
  glassesSold: number;
  lostGlasses: number;
  /** Rotation annualisée : bouteilles écoulées / stock moyen. */
  rotation: number | null;
  /** Jours de stock restants au rythme des 90 derniers jours. */
  coverDays: number | null;
}

export function wineStats(w: Wine, moves: WineMovement[], now: number, days = 90): WineStats {
  const since = new Date(now - days * 86_400_000).toISOString();
  const recent = moves.filter((m) => m.wineId === w.id && m.createdAt >= since);
  const sold = -recent.filter((m) => m.type === "vente_bouteille" || m.type === "ouverture_verre").reduce((s, m) => s + m.quantity, 0);
  const glassesSold = recent.reduce((s, m) => s + (m.glassesSold ?? 0), 0);
  const lostGlasses = recent.reduce((s, m) => s + (m.glassesLost ?? 0), 0);
  const perDay = sold / days;
  return {
    sold, glassesSold, lostGlasses,
    rotation: w.stock + sold / 2 > 0 ? (sold * (365 / days)) / Math.max(1, w.stock + sold / 2) : null,
    coverDays: perDay > 0 ? Math.round(w.stock / perDay) : null,
  };
}

export type ReorderLevel = "rupture" | "bas" | "ok";
export const reorderLevel = (w: Pick<Wine, "stock" | "minStock">): ReorderLevel => (w.stock <= 0 ? "rupture" : w.stock <= w.minStock ? "bas" : "ok");

/** Quantité de réassort proposée : couvrir 6 semaines de ventes, au carton de 6. */
export function reorderQty(w: Wine, s: WineStats) {
  const target = Math.max(w.minStock * 2, Math.ceil((s.sold / 90) * 42));
  const missing = target - w.stock;
  return missing > 0 ? Math.ceil(missing / 6) * 6 : 0;
}

export interface OpenBottle {
  movementId: string;
  wineId: string;
  openedAt: string;
  glassesSold: number;
  glassesLost: number;
  glasses: number;
  /** Jours depuis l'ouverture ; au-delà de 3 (blanc/rosé) ou 4 (rouge), la qualité baisse. */
  ageDays: number;
  stale: boolean;
}

export function openBottles(wines: Wine[], moves: WineMovement[], now: number): OpenBottle[] {
  return moves
    .filter((m) => m.type === "ouverture_verre" && m.openedAt && !m.closedAt)
    .map((m) => {
      const w = wines.find((x) => x.id === m.wineId);
      const ageDays = Math.floor((now - new Date(m.openedAt!).getTime()) / 86_400_000);
      const limit = w?.color === "rouge" ? 4 : w?.color === "effervescent" ? 1 : 3;
      return { movementId: m.id, wineId: m.wineId, openedAt: m.openedAt!, glassesSold: m.glassesSold ?? 0, glassesLost: m.glassesLost ?? 0, glasses: w ? glassesPerBottle(w) : 6, ageDays, stale: ageDays >= limit };
    })
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt));
}

/** Proposition de description courte pour la carte, à relire et ajuster avant publication. */
export function draftDescription(w: Wine, pairingNames: string[]) {
  const color = w.color ? COLOR_META[w.color].label.toLowerCase() : "";
  const origin = [w.appellation, w.region && w.appellation?.includes(w.region) ? null : w.region].filter(Boolean).join(", ");
  const grapes = w.grapes.length ? ` ${w.grapes.length > 1 ? "Assemblage de" : "Pur"} ${w.grapes.join(", ").toLowerCase()}.` : "";
  const notes = w.tastingNotes ? ` ${w.tastingNotes.charAt(0).toUpperCase()}${w.tastingNotes.slice(1)}${w.tastingNotes.endsWith(".") ? "" : "."}` : "";
  const pair = pairingNames.length ? ` Superbe avec ${pairingNames.slice(0, 2).map((p) => p.charAt(0).toLowerCase() + p.slice(1)).join(" ou ")}.` : "";
  const local = w.region === "Bugey" || w.region === "Jura" || w.region === "Beaujolais" ? " Un vin de nos voisins, choisi pour accompagner la cuisine de la Dombes." : "";
  return `${w.kind === "champagne" ? "Champagne" : `Vin ${color}`}${origin ? ` — ${origin}` : ""}${w.vintage ? ` ${w.vintage}` : ""}.${grapes}${notes}${pair}${local}`.replace(/\s+/g, " ").trim();
}
