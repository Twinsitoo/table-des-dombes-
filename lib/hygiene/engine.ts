/**
 * Hygiène et HACCP : règles métier pures (sans accès aux données).
 * Les seuils suivent les usages de la restauration traditionnelle (arrêté du 21 décembre 2009, GBPH restaurateur).
 */
import type { Tone } from "@/lib/constants/statuses";
import type { AllergenCode } from "@/lib/constants/allergens";

export type EquipmentKind =
  | "chambre_froide_positive" | "chambre_froide_negative" | "frigo" | "congelateur" | "vitrine" | "cellule_refroidissement" | "friteuse" | "autre";
export type Moment = "matin" | "soir" | "ponctuel";
export type Frequency = "apres_service" | "quotidien" | "hebdomadaire" | "mensuel";
export type NcCategory = "temperature" | "reception" | "nettoyage" | "dlc" | "nuisibles" | "production" | "allergene" | "autre";
export type NcSeverity = "mineure" | "majeure" | "critique";
export type NcStatus = "ouverte" | "en_cours" | "cloturee";
export type BatchKind = "fumage_saumon" | "foie_gras" | "terrine" | "conserve" | "preparation_base" | "autre";
export type BatchStatus = "planifie" | "en_cours" | "termine" | "jete";

export interface Equipment {
  id: string;
  name: string;
  kind: EquipmentKind;
  minC: number | null;
  maxC: number | null;
  checksPerDay: number;
  location?: string;
  active: boolean;
}

export interface TempLog {
  id: string;
  equipmentId: string;
  moment: Moment;
  temperatureC: number;
  compliant: boolean;
  correctiveAction?: string;
  recordedBy: string;
  recordedAt: string;
}

export interface CleaningTask {
  id: string;
  name: string;
  area: string;
  frequency: Frequency;
  assignedPosition?: string;
  product?: string;
  method?: string;
  weekday?: number | null; // 1 = lundi … 7 = dimanche (hebdomadaire)
  active: boolean;
}

export interface CleaningLog {
  id: string;
  taskId: string;
  doneAt: string;
  doneBy: string;
  note?: string;
}

export interface OilLog {
  id: string;
  equipmentId: string | null;
  polarPct: number | null;
  action: "controle" | "filtrage" | "changement";
  recordedBy: string;
  recordedAt: string;
}

export interface BatchCheck {
  step: string;
  at: string;
  tempC: number | null;
  ok: boolean;
  by: string;
  note?: string;
}

export interface ProductionBatch {
  id: string;
  kind: BatchKind;
  name: string;
  lotNumber: string;
  plannedFor: string | null;
  forPickupDate: string | null;
  producedAt: string | null;
  quantity: number;
  unit: "kg" | "g" | "l" | "piece" | "portion";
  dlc: string | null;
  status: BatchStatus;
  checks: BatchCheck[];
  coolingStartC: number | null;
  coolingEndC: number | null;
  coolingMinutes: number | null;
  labelPrintedAt: string | null;
  notes?: string;
}

export interface ProductionLabel {
  id: string;
  batchId: string | null;
  productName: string;
  lotNumber: string;
  producedAt: string;
  dlc: string;
  openedAt: string | null;
  storage: string;
  allergens: AllergenCode[];
  printedBy: string;
  printedAt: string;
}

export interface NonConformity {
  id: string;
  occurredAt: string;
  category: NcCategory;
  description: string;
  severity: NcSeverity;
  correctiveAction?: string;
  preventiveAction?: string;
  status: NcStatus;
  reportedBy: string;
  closedAt: string | null;
  closedBy?: string;
}

// ------------------------------------------------------------------ Libellés
export const EQUIPMENT_KINDS: Record<EquipmentKind, { label: string; min: number | null; max: number | null }> = {
  chambre_froide_positive: { label: "Chambre froide positive", min: 0, max: 4 },
  chambre_froide_negative: { label: "Chambre froide négative", min: null, max: -18 },
  frigo: { label: "Réfrigérateur", min: 0, max: 4 },
  congelateur: { label: "Congélateur", min: null, max: -18 },
  vitrine: { label: "Vitrine réfrigérée", min: 0, max: 4 },
  cellule_refroidissement: { label: "Cellule de refroidissement", min: null, max: 3 },
  friteuse: { label: "Friteuse", min: null, max: 180 },
  autre: { label: "Autre", min: null, max: null },
};

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  apres_service: "Après chaque service", quotidien: "Quotidien", hebdomadaire: "Hebdomadaire", mensuel: "Mensuel",
};

export const NC_CATEGORIES: Record<NcCategory, string> = {
  temperature: "Température", reception: "Réception", nettoyage: "Nettoyage", dlc: "DLC", nuisibles: "Nuisibles",
  production: "Production", allergene: "Allergènes", autre: "Autre",
};
export const NC_SEVERITY: Record<NcSeverity, { label: string; tone: Tone }> = {
  mineure: { label: "Mineure", tone: "neutral" }, majeure: { label: "Majeure", tone: "warn" }, critique: { label: "Critique", tone: "alert" },
};
export const NC_STATUS: Record<NcStatus, { label: string; tone: Tone }> = {
  ouverte: { label: "Ouverte", tone: "alert" }, en_cours: { label: "En cours", tone: "warn" }, cloturee: { label: "Clôturée", tone: "ok" },
};
export const BATCH_STATUS: Record<BatchStatus, { label: string; tone: Tone }> = {
  planifie: { label: "Planifiée", tone: "neutral" }, en_cours: { label: "En cours", tone: "warn" }, termine: { label: "Terminée", tone: "ok" }, jete: { label: "Jetée", tone: "alert" },
};

/** Productions maison : étapes de maîtrise, durée de vie et code du lot. */
export const BATCH_KINDS: Record<BatchKind, { label: string; prefix: string; shelfDays: number; storage: string; steps: { step: string; target: string; maxC?: number; minC?: number }[] }> = {
  fumage_saumon: {
    label: "Saumon fumé maison", prefix: "SAU", shelfDays: 10, storage: "Sous vide, 0 à 4 °C",
    steps: [
      { step: "Réception du poisson", target: "≤ 2 °C à cœur", maxC: 2 },
      { step: "Salage au sel sec", target: "12 h en chambre froide, ≤ 4 °C", maxC: 4 },
      { step: "Rinçage et séchage", target: "Ressuage 12 h, ≤ 4 °C", maxC: 4 },
      { step: "Fumage à froid", target: "Fumoir ≤ 28 °C", maxC: 28 },
      { step: "Tranchage et mise sous vide", target: "≤ 4 °C", maxC: 4 },
    ],
  },
  foie_gras: {
    label: "Foie gras mi-cuit", prefix: "FG", shelfDays: 12, storage: "Terrine filmée ou sous vide, 0 à 4 °C",
    steps: [
      { step: "Déveinage et assaisonnement", target: "Foie ≤ 4 °C", maxC: 4 },
      { step: "Cuisson au bain-marie", target: "58 à 62 °C à cœur", minC: 58 },
      { step: "Refroidissement rapide", target: "< 10 °C en moins de 2 h", maxC: 10 },
      { step: "Pressage et maturation", target: "48 h à 0-4 °C", maxC: 4 },
    ],
  },
  terrine: {
    label: "Terrine / pâté en croûte", prefix: "TER", shelfDays: 6, storage: "0 à 4 °C, filmée",
    steps: [
      { step: "Préparation de la farce", target: "≤ 4 °C", maxC: 4 },
      { step: "Cuisson", target: "≥ 70 °C à cœur", minC: 70 },
      { step: "Refroidissement rapide", target: "< 10 °C en moins de 2 h", maxC: 10 },
    ],
  },
  conserve: {
    label: "Conserve / bocal stérilisé", prefix: "CON", shelfDays: 365, storage: "Température ambiante, à l’abri de la lumière",
    steps: [
      { step: "Remplissage des bocaux", target: "Bocaux et joints neufs, ébouillantés" },
      { step: "Stérilisation", target: "≥ 116 °C pendant le temps validé", minC: 116 },
      { step: "Contrôle du vide", target: "Couvercle concave, aucun bombage" },
    ],
  },
  preparation_base: {
    label: "Préparation de base", prefix: "PRE", shelfDays: 3, storage: "0 à 4 °C",
    steps: [
      { step: "Cuisson", target: "≥ 63 °C à cœur", minC: 63 },
      { step: "Refroidissement rapide", target: "< 10 °C en moins de 2 h", maxC: 10 },
    ],
  },
  autre: { label: "Autre production", prefix: "PRD", shelfDays: 3, storage: "0 à 4 °C", steps: [] },
};

export const LABEL_STORAGE = ["0 à 4 °C", "Sous vide, 0 à 4 °C", "Congelé, −18 °C", "Température ambiante"] as const;
/** Durée de vie après ouverture (jours) affichée sur l’étiquette secondaire. */
export const OPENED_SHELF_DAYS = 3;

// ------------------------------------------------------------------ Helpers dates
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (d: string) => ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
const parisDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));

export function formatC(v: number | null | undefined) {
  if (v == null) return "—";
  return `${v.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} °C`;
}

export function rangeLabel(e: Pick<Equipment, "minC" | "maxC">) {
  if (e.minC != null && e.maxC != null) return `${formatC(e.minC)} à ${formatC(e.maxC)}`;
  if (e.maxC != null) return `≤ ${formatC(e.maxC)}`;
  if (e.minC != null) return `≥ ${formatC(e.minC)}`;
  return "sans seuil";
}

export function isCompliant(e: Pick<Equipment, "minC" | "maxC">, t: number) {
  return (e.minC == null || t >= e.minC) && (e.maxC == null || t <= e.maxC);
}

/** Appareils soumis aux relevés quotidiens (froid). */
export const monitored = (eq: Equipment[]) => eq.filter((e) => e.active && e.kind !== "friteuse" && e.kind !== "cellule_refroidissement" && e.checksPerDay > 0);

/** Relevé du matin attendu avant 10 h, du soir avant 19 h (heure de Paris). */
export function missingChecks(eq: Equipment[], logs: TempLog[], today: string, time: string) {
  const out: { equipment: Equipment; moment: "matin" | "soir" }[] = [];
  for (const e of monitored(eq)) {
    const todays = logs.filter((l) => l.equipmentId === e.id && parisDate(l.recordedAt) === today);
    if (time >= "10:00" && !todays.some((l) => l.moment === "matin")) out.push({ equipment: e, moment: "matin" });
    if (e.checksPerDay > 1 && time >= "19:00" && !todays.some((l) => l.moment === "soir")) out.push({ equipment: e, moment: "soir" });
  }
  return out;
}

/** Taux de relevés réalisés et conformes sur une période. */
export function tempStats(eq: Equipment[], logs: TempLog[], from: string, to: string) {
  const mon = monitored(eq);
  const inRange = logs.filter((l) => {
    const d = parisDate(l.recordedAt);
    return d >= from && d <= to && l.moment !== "ponctuel" && mon.some((e) => e.id === l.equipmentId);
  });
  // Jours d’ouverture = jours ayant au moins un relevé (les jours de fermeture ne comptent pas)
  const days = new Set(inRange.map((l) => parisDate(l.recordedAt))).size;
  const expected = mon.reduce((s, e) => s + e.checksPerDay, 0) * days;
  const done = Math.min(expected, inRange.length);
  const nonCompliant = inRange.filter((l) => !l.compliant).length;
  return { expected, done, nonCompliant, rate: expected ? done / expected : 1 };
}

/** État d’une tâche du plan de nettoyage pour la journée. */
export function cleaningStatus(task: CleaningTask, logs: CleaningLog[], today: string) {
  const own = logs.filter((l) => l.taskId === task.id).sort((a, b) => b.doneAt.localeCompare(a.doneAt));
  const last = own[0] ?? null;
  const lastDate = last ? parisDate(last.doneAt) : null;
  let due = false;
  let done = false;
  let doneCount = 0;
  let expectedCount = 1;
  switch (task.frequency) {
    case "apres_service":
      expectedCount = 2;
      doneCount = own.filter((l) => parisDate(l.doneAt) === today).length;
      due = true;
      done = doneCount >= 1;
      break;
    case "quotidien":
      due = true;
      done = lastDate === today;
      doneCount = done ? 1 : 0;
      break;
    case "hebdomadaire": {
      const monday = addDays(today, -(weekdayOf(today) - 1));
      done = !!lastDate && lastDate >= monday;
      due = (task.weekday ?? 1) <= weekdayOf(today);
      doneCount = done ? 1 : 0;
      break;
    }
    case "mensuel":
      done = !!lastDate && lastDate.slice(0, 7) === today.slice(0, 7);
      due = Number(today.slice(8)) >= 20; // à faire avant la fin du mois
      doneCount = done ? 1 : 0;
      break;
  }
  return { task, last, done, due, late: due && !done, doneCount, expectedCount };
}

/** Taux de réalisation du plan de nettoyage sur N jours (tâches quotidiennes et après service). */
export function cleaningRate(tasks: CleaningTask[], logs: CleaningLog[], today: string, days = 30) {
  const daily = tasks.filter((t) => t.active && (t.frequency === "quotidien" || t.frequency === "apres_service"));
  let expected = 0, done = 0;
  for (let i = 1; i <= days; i++) {
    const d = addDays(today, -i);
    if (!logs.some((l) => parisDate(l.doneAt) === d)) continue; // jour de fermeture
    for (const t of daily) {
      expected++;
      if (logs.some((l) => l.taskId === t.id && parisDate(l.doneAt) === d)) done++;
    }
  }
  return expected ? done / expected : 1;
}

/** Refroidissement rapide : de +63 °C à moins de +10 °C en 2 h maximum. */
export function coolingOk(startC: number | null, endC: number | null, minutes: number | null) {
  if (startC == null || endC == null || minutes == null) return null;
  return endC < 10 && minutes <= 120;
}

/** Huile de friture : composés polaires (seuil réglementaire 25 %). */
export function oilStatus(pct: number | null): { label: string; tone: Tone } {
  if (pct == null) return { label: "—", tone: "neutral" };
  if (pct >= 25) return { label: "À changer", tone: "alert" };
  if (pct >= 20) return { label: "Bientôt", tone: "warn" };
  return { label: "Conforme", tone: "ok" };
}

export function lotNumber(kind: BatchKind, date: string, seq: number) {
  return `${BATCH_KINDS[kind].prefix}-${date.slice(2).replace(/-/g, "")}-${seq}`;
}

export function dlcState(dlc: string, today: string): { label: string; tone: Tone } {
  if (dlc < today) return { label: "DLC dépassée", tone: "alert" };
  if (dlc === today) return { label: "DLC aujourd’hui", tone: "alert" };
  if (dlc <= addDays(today, 2)) return { label: "DLC proche", tone: "warn" };
  return { label: "En cours", tone: "ok" };
}

/** Une étape est conforme si elle respecte la cible numérique de la production. */
export function stepCompliant(kind: BatchKind, step: string, tempC: number | null) {
  const s = BATCH_KINDS[kind].steps.find((x) => x.step === step);
  if (!s || tempC == null) return true;
  return (s.minC == null || tempC >= s.minC) && (s.maxC == null || tempC <= s.maxC);
}

/** Note de maîtrise globale (0-100) affichée en tête du module. */
export function hygieneScore(input: { tempRate: number; tempNonCompliant: number; cleaningRate: number; openNc: number; criticalNc: number }) {
  let s = 100;
  s -= (1 - input.tempRate) * 40;
  s -= (1 - input.cleaningRate) * 30;
  s -= Math.min(10, input.tempNonCompliant * 2);
  s -= Math.min(15, input.openNc * 3 + input.criticalNc * 7);
  return Math.max(0, Math.round(s));
}
