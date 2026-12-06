import type { Tone } from "@/lib/constants/statuses";

/**
 * Moteur pur du personnel : planning, heures prévues / réelles, heures supplémentaires
 * (convention HCR), repos, coût prévisionnel, pourboires et variables de paie.
 * Les règles HCR sont simplifiées et doivent être validées par le cabinet de paie.
 */

export type Position =
  | "gerant" | "chef" | "second" | "cuisinier" | "patissier" | "commis" | "plongeur" | "maitre_hotel" | "serveur" | "barman" | "apprenti" | "extra";
export type Department = "salle" | "cuisine" | "direction";
export type ContractType = "cdi" | "cdd" | "extra" | "apprentissage" | "stage" | "saisonnier";
export type AbsenceType = "conges_payes" | "repos" | "maladie" | "accident_travail" | "formation" | "sans_solde" | "autre";

export const POSITION_LABELS: Record<Position, string> = {
  gerant: "Gérant", chef: "Chef de cuisine", second: "Second de cuisine", cuisinier: "Cuisinier", patissier: "Pâtissier", commis: "Commis",
  plongeur: "Plongeur", maitre_hotel: "Maître d’hôtel", serveur: "Serveur", barman: "Barman", apprenti: "Apprenti", extra: "Extra",
};
export const CONTRACT_LABELS: Record<ContractType, string> = { cdi: "CDI", cdd: "CDD", extra: "Extra", apprentissage: "Apprentissage", stage: "Stage", saisonnier: "Saisonnier" };
export const ABSENCE_META: Record<AbsenceType, { label: string; tone: Tone }> = {
  conges_payes: { label: "Congés payés", tone: "salle" },
  repos: { label: "Repos", tone: "neutral" },
  maladie: { label: "Maladie", tone: "alert" },
  accident_travail: { label: "Accident du travail", tone: "alert" },
  formation: { label: "Formation", tone: "brand" },
  sans_solde: { label: "Sans solde", tone: "neutral" },
  autre: { label: "Autre", tone: "neutral" },
};
export const DEPARTMENT_LABELS: Record<Department, string> = { salle: "Salle", cuisine: "Cuisine", direction: "Direction" };

export interface EmployeeDocument {
  kind: "contrat" | "hygiene" | "titre_sejour" | "piece_identite" | "visite_medicale" | "autre";
  label: string;
  expiresOn: string | null;
  uploaded: boolean;
}

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  position: Position;
  department: Department;
  email?: string;
  phone?: string;
  color: string;
  weeklyHours: number;
  hiredOn: string | null;
  active: boolean;
  contract: { type: ContractType; hourlyRateCents: number; chargesRate: number; startsOn: string; endsOn: string | null; level?: string };
  documents: EmployeeDocument[];
  /** Compte de connexion lié (badgeuse par code PIN). */
  hasPin: boolean;
}

export interface Shift {
  id: string;
  employeeId: string;
  day: string; // AAAA-MM-JJ
  service: "midi" | "soir" | null;
  start: string; // HH:MM
  end: string; // HH:MM (peut passer minuit : 23:30 → 00:30)
  breakMinutes: number;
  roleLabel?: string;
  status: "brouillon" | "publie";
  swapRequestedBy?: string | null;
  notes?: string;
}

export interface TimeEntry {
  id: string;
  employeeId: string;
  shiftId: string | null;
  clockIn: string; // ISO
  clockOut: string | null;
  breakMinutes: number;
  source: "tablette" | "manuel" | "correction";
  note?: string;
}

export interface Absence {
  id: string;
  employeeId: string;
  type: AbsenceType;
  startsOn: string;
  endsOn: string;
  halfDay: boolean;
  status: "demandee" | "validee" | "refusee";
  note?: string;
}

export const fullName = (e: Pick<Employee, "firstName" | "lastName">) => `${e.firstName} ${e.lastName}`;
export const initials = (e: Pick<Employee, "firstName" | "lastName">) => `${e.firstName[0] ?? ""}${e.lastName[0] ?? ""}`.toUpperCase();

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
export const fromMin = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Durée travaillée d'un shift (pause déduite), en heures. */
export function shiftHours(s: Pick<Shift, "start" | "end" | "breakMinutes">) {
  let d = toMin(s.end) - toMin(s.start);
  if (d <= 0) d += 1440;
  return Math.max(0, d - s.breakMinutes) / 60;
}

export function entryHours(e: Pick<TimeEntry, "clockIn" | "clockOut" | "breakMinutes">, now = Date.now()) {
  const end = e.clockOut ? new Date(e.clockOut).getTime() : now;
  return Math.max(0, (end - new Date(e.clockIn).getTime()) / 60_000 - e.breakMinutes) / 60;
}

export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export function mondayOf(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return addDays(date, -((d.getUTCDay() + 6) % 7));
}
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** Heures supplémentaires HCR sur une semaine : 36e-39e à +10 %, 40e-43e à +20 %, au-delà +50 %. */
export function overtimeHcr(hours: number) {
  const h10 = Math.max(0, Math.min(hours, 39) - 35);
  const h20 = Math.max(0, Math.min(hours, 43) - 39);
  const h50 = Math.max(0, hours - 43);
  return { h10, h20, h50, base: Math.min(hours, 35) };
}

/** Coût chargé d'un volume d'heures pour un salarié (majorations HCR incluses). */
export function laborCostCents(e: Employee, hours: number) {
  const o = overtimeHcr(hours);
  const gross = e.contract.hourlyRateCents * (o.base + o.h10 * 1.1 + o.h20 * 1.2 + o.h50 * 1.5);
  return Math.round(gross * (1 + e.contract.chargesRate));
}

export interface WeekLine {
  employee: Employee;
  planned: number;
  worked: number;
  days: number;
  overtime: ReturnType<typeof overtimeHcr>;
  costCents: number;
  issues: string[];
}

/**
 * Synthèse hebdomadaire par salarié + contrôles HCR simplifiés :
 * 2 jours de repos par semaine, 11 h de repos entre deux journées, 11 h 30 de travail par jour au maximum, 48 h par semaine.
 */
export function weekSummary(employees: Employee[], shifts: Shift[], entries: TimeEntry[], monday: string, now = Date.now()): WeekLine[] {
  const days = weekDays(monday);
  return employees.filter((e) => e.active).map((e) => {
    const own = shifts.filter((s) => s.employeeId === e.id && days.includes(s.day));
    const planned = own.reduce((t, s) => t + shiftHours(s), 0);
    const worked = entries.filter((x) => x.employeeId === e.id && days.includes(x.clockIn.slice(0, 10))).reduce((t, x) => t + entryHours(x, now), 0);
    const workedDays = new Set(own.map((s) => s.day));
    const issues: string[] = [];
    if (workedDays.size > 5) issues.push(`${workedDays.size} jours travaillés (2 jours de repos requis)`);
    if (planned > 48) issues.push(`${planned.toFixed(1).replace(".", ",")} h prévues (maximum 48 h)`);
    for (const d of days) {
      const dayShifts = own.filter((s) => s.day === d);
      const h = dayShifts.reduce((t, s) => t + shiftHours(s), 0);
      if (h > 11.5) issues.push(`${h.toFixed(1).replace(".", ",")} h le ${d.slice(8)}/${d.slice(5, 7)} (maximum 11 h 30)`);
      const next = own.filter((s) => s.day === addDays(d, 1));
      if (dayShifts.length && next.length) {
        const endToday = Math.max(...dayShifts.map((s) => (toMin(s.end) <= toMin(s.start) ? toMin(s.end) + 1440 : toMin(s.end))));
        const startNext = Math.min(...next.map((s) => toMin(s.start))) + 1440;
        if (startNext - endToday < 11 * 60) issues.push(`Repos de ${Math.floor((startNext - endToday) / 60)} h entre le ${d.slice(8)} et le lendemain (11 h minimum)`);
      }
    }
    const basis = Math.max(planned, worked);
    return { employee: e, planned, worked, days: workedDays.size, overtime: overtimeHcr(basis), costCents: laborCostCents(e, planned), issues };
  });
}

/** Besoin minimal par service et par poste (sous-effectif signalé au tableau de bord). */
export const MIN_STAFF: Record<"midi" | "soir", Partial<Record<Department, number>>> = {
  midi: { salle: 2, cuisine: 2 },
  soir: { salle: 4, cuisine: 3 },
};

export function understaffed(employees: Employee[], shifts: Shift[], day: string) {
  const out: { service: "midi" | "soir"; department: Department; have: number; need: number }[] = [];
  for (const service of ["midi", "soir"] as const) {
    for (const [dep, need] of Object.entries(MIN_STAFF[service]) as [Department, number][]) {
      const svc = shifts.filter((s) => s.day === day && s.service === service);
      if (!svc.length) continue; // service fermé
      // Le gérant (direction) compte en salle.
      const have = svc.filter((s) => {
        const d = employees.find((e) => e.id === s.employeeId)?.department;
        return d === dep || (dep === "salle" && d === "direction");
      }).length;
      if (have < need) out.push({ service, department: dep, have, need });
    }
  }
  return out;
}

// ------------------------------------------------------------------ Pourboires
export function splitTips(totalCents: number, rows: { employeeId: string; hours: number; points?: number }[], method: "heures" | "egal" | "points") {
  const weight = (r: (typeof rows)[number]) => (method === "egal" ? 1 : method === "points" ? r.points ?? 1 : r.hours);
  const active = rows.filter((r) => weight(r) > 0);
  const sum = active.reduce((s, r) => s + weight(r), 0);
  if (!sum) return [];
  const raw = active.map((r) => ({ ...r, amountCents: Math.floor((totalCents * weight(r)) / sum) }));
  let rest = totalCents - raw.reduce((s, r) => s + r.amountCents, 0);
  for (const r of [...raw].sort((a, b) => weight(b) - weight(a))) {
    if (rest <= 0) break;
    r.amountCents += 1;
    rest -= 1;
  }
  return raw;
}

// ------------------------------------------------------------------ Paie
export function payrollRows(employees: Employee[], shifts: Shift[], entries: TimeEntry[], absences: Absence[], from: string, to: string, now = Date.now()) {
  const inRange = (d: string) => d >= from && d <= to;
  return employees.filter((e) => e.active).map((e) => {
    const worked = entries.filter((x) => x.employeeId === e.id && inRange(x.clockIn.slice(0, 10))).reduce((t, x) => t + entryHours(x, now), 0);
    const planned = shifts.filter((s) => s.employeeId === e.id && inRange(s.day)).reduce((t, s) => t + shiftHours(s), 0);
    // Heures sup calculées semaine par semaine
    let h10 = 0, h20 = 0, h50 = 0;
    for (let m = mondayOf(from); m <= to; m = addDays(m, 7)) {
      const days = weekDays(m).filter(inRange);
      const w = entries.filter((x) => x.employeeId === e.id && days.includes(x.clockIn.slice(0, 10))).reduce((t, x) => t + entryHours(x, now), 0);
      const o = overtimeHcr(w);
      h10 += o.h10; h20 += o.h20; h50 += o.h50;
    }
    const abs = absences.filter((a) => a.employeeId === e.id && a.status === "validee" && a.endsOn >= from && a.startsOn <= to);
    const absDays = (t: AbsenceType) => abs.filter((a) => a.type === t).reduce((s, a) => {
      const start = a.startsOn < from ? from : a.startsOn;
      const end = a.endsOn > to ? to : a.endsOn;
      return s + (a.halfDay ? 0.5 : Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1);
    }, 0);
    return {
      employee: e, planned, worked, h10, h20, h50,
      cp: absDays("conges_payes"), maladie: absDays("maladie") + absDays("accident_travail"), autres: absDays("formation") + absDays("sans_solde") + absDays("autre"),
    };
  });
}

export function payrollCsv(rows: ReturnType<typeof payrollRows>, from: string, to: string) {
  const n = (v: number) => v.toFixed(2).replace(".", ",");
  const head = ["Matricule", "Nom", "Prénom", "Poste", "Contrat", "Taux horaire brut", "Heures contrat / sem.", "Heures prévues", "Heures pointées", "HS 10 %", "HS 20 %", "HS 50 %", "Jours CP", "Jours maladie / AT", "Autres absences", "Période"];
  const lines = rows.map((r) => [
    r.employee.id.slice(0, 8).toUpperCase(), r.employee.lastName, r.employee.firstName, POSITION_LABELS[r.employee.position], CONTRACT_LABELS[r.employee.contract.type],
    n(r.employee.contract.hourlyRateCents / 100), n(r.employee.weeklyHours), n(r.planned), n(r.worked), n(r.h10), n(r.h20), n(r.h50), n(r.cp), n(r.maladie), n(r.autres), `${from} → ${to}`,
  ]);
  return [head, ...lines].map((l) => l.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(";")).join("\r\n");
}

/** Documents expirés ou expirant sous 30 jours. */
export function expiringDocs(employees: Employee[], today: string) {
  const limit = addDays(today, 30);
  return employees.flatMap((e) => e.documents.filter((d) => d.expiresOn && d.expiresOn <= limit).map((d) => ({ employee: e, doc: d, expired: d.expiresOn! < today })));
}

export const SHIFT_PRESETS = [
  { label: "Midi", service: "midi" as const, start: "10:00", end: "15:00", breakMinutes: 30 },
  { label: "Soir", service: "soir" as const, start: "18:00", end: "23:00", breakMinutes: 0 },
  { label: "Midi court", service: "midi" as const, start: "11:30", end: "14:30", breakMinutes: 0 },
  { label: "Soir long", service: "soir" as const, start: "17:30", end: "23:30", breakMinutes: 30 },
];
