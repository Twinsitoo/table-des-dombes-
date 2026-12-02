import type { Course, ItemKind, Service, SizeCode, Station, Unit } from "./types";

export const COURSE_LABELS: Record<Course, string> = {
  aperitif: "Apéritif", entree: "Entrée", plat: "Plat", fromage: "Fromage", dessert: "Dessert", boisson: "Boisson",
};
export const SERVICE_LABELS: Record<Service, string> = { midi: "Midi", soir: "Soir" };
export const SIZE_LABELS: Record<SizeCode, string> = { unique: "Portion", petite: "Petite", grande: "Grande", enfant: "Enfant" };
export const KIND_LABELS: Record<ItemKind, string> = {
  plat: "Plat", epicerie: "Épicerie", vente_poids: "Au kilo", boisson: "Boisson", gourmand: "Gourmand", suggestion: "Suggestion",
};
export const STATION_LABELS: Record<Station, string> = { chaud: "Chaud", froid: "Froid", patisserie: "Pâtisserie", bar: "Bar" };
export const UNIT_LABELS: Record<Unit, string> = { g: "g", kg: "kg", ml: "ml", cl: "cl", l: "l", piece: "pièce", portion: "portion" };

/** "19,50" / "19.5" / "19" → 1950 ; vide → null ; invalide → NaN. */
export function parseEuros(input: string): number | null {
  const s = input.trim().replace(/\s|€/g, "").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return "";
  return (cents / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");
}
