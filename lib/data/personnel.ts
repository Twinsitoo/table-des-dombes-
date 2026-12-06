import "server-only";
import { fireAutomation } from "@/lib/automations/run";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import { demoDb } from "./demo-store";
import { parisParts } from "@/lib/menu/service";
import { sid } from "@/lib/seed/ids";
import {
  addDays, mondayOf, splitTips, type Absence, type AbsenceType, type Employee, type Shift, type TimeEntry,
} from "@/lib/personnel/engine";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const today = () => parisParts(new Date()).date;

async function sb() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

export interface TipDistribution {
  id: string;
  periodStart: string;
  periodEnd: string;
  totalCents: number;
  method: "heures" | "egal" | "points";
  allocations: { employeeId: string; hours: number; amountCents: number }[];
  validatedAt: string | null;
}

export interface PersonnelData {
  employees: Employee[];
  shifts: Shift[];
  entries: TimeEntry[];
  absences: Absence[];
  tips: TipDistribution[];
}

interface DemoPersonnel extends PersonnelData {
  seeded: boolean;
  pins: Record<string, string>;
}

// ================================================================== Lecture
/** Fenêtre : 5 semaines avant et 3 semaines après la semaine en cours. */
export async function getPersonnel(): Promise<PersonnelData> {
  const from = addDays(mondayOf(today()), -35);
  const to = addDays(mondayOf(today()), 27);
  if (!isSupabaseConfigured()) {
    const p = demoPersonnel();
    return structuredClone({
      employees: p.employees, shifts: p.shifts.filter((s) => s.day >= from && s.day <= to),
      entries: p.entries.filter((e) => e.clockIn.slice(0, 10) >= from), absences: p.absences, tips: p.tips,
    });
  }
  const db = await sb();
  const [emp, con, sh, te, ab, tp, prof] = await Promise.all([
    db.from("employees").select("*").order("last_name"),
    db.from("employee_contracts").select("*").order("starts_on", { ascending: false }),
    db.from("shifts").select("*").gte("day", from).lte("day", to),
    db.from("time_entries").select("*").gte("clock_in", `${from}T00:00:00Z`).order("clock_in", { ascending: false }),
    db.from("absences").select("*").gte("ends_on", addDays(from, -60)).order("starts_on"),
    db.from("tip_distributions").select("*").order("period_start", { ascending: false }).limit(12),
    db.from("profiles").select("employee_id, pin_hash").not("employee_id", "is", null),
  ]);
  for (const r of [emp, con, sh, te, ab, tp]) if (r.error) throw new Error(r.error.message);
  const withPin = new Set(((prof.data ?? []) as any[]).filter((p) => p.pin_hash).map((p) => p.employee_id));
  const t = (iso: string) => parisParts(new Date(iso)).time;
  return {
    employees: (emp.data as any[]).map((e): Employee => {
      const c = (con.data as any[]).find((x) => x.employee_id === e.id);
      return {
        id: e.id, firstName: e.first_name, lastName: e.last_name, position: e.position, department: e.department, email: e.email ?? undefined, phone: e.phone ?? undefined,
        color: e.color ?? "#5eead4", weeklyHours: Number(e.weekly_hours), hiredOn: e.hired_on, active: e.active,
        contract: c
          ? { type: c.contract, hourlyRateCents: c.hourly_rate_cents, chargesRate: Number(c.employer_charges_rate), startsOn: c.starts_on, endsOn: c.ends_on, level: c.level ?? undefined }
          : { type: "cdi", hourlyRateCents: 1250, chargesRate: 0.42, startsOn: e.hired_on ?? today(), endsOn: null },
        documents: (c?.documents ?? []).map((d: any) => ({ kind: d.kind, label: d.label ?? d.kind, expiresOn: d.expires_on ?? null, uploaded: !!d.path })),
        hasPin: withPin.has(e.id),
      };
    }),
    shifts: (sh.data as any[]).map((s): Shift => ({
      id: s.id, employeeId: s.employee_id, day: s.day, service: s.service, start: t(s.starts_at), end: t(s.ends_at), breakMinutes: s.break_minutes,
      roleLabel: s.role_label ?? undefined, status: s.status, swapRequestedBy: s.swap_requested_by, notes: s.notes ?? undefined,
    })),
    entries: (te.data as any[]).map((x): TimeEntry => ({ id: x.id, employeeId: x.employee_id, shiftId: x.shift_id, clockIn: x.clock_in, clockOut: x.clock_out, breakMinutes: x.break_minutes, source: x.source, note: x.note ?? undefined })),
    absences: (ab.data as any[]).map((a): Absence => ({ id: a.id, employeeId: a.employee_id, type: a.type, startsOn: a.starts_on, endsOn: a.ends_on, halfDay: a.half_day, status: a.status, note: a.note ?? undefined })),
    tips: (tp.data as any[]).map((d): TipDistribution => ({
      id: d.id, periodStart: d.period_start, periodEnd: d.period_end, totalCents: d.total_cents, method: d.method, validatedAt: d.validated_at,
      allocations: (d.allocations ?? []).map((a: any) => ({ employeeId: a.employee_id, hours: Number(a.hours ?? 0), amountCents: a.amount_cents })),
    })),
  };
}

// ================================================================== Planning
/** ISO d'une heure de Paris (gère l'heure d'été). */
function parisIso(day: string, hhmm: string, plusDay = false) {
  const d = plusDay ? addDays(day, 1) : day;
  const utcGuess = Date.parse(`${d}T${hhmm}:00Z`);
  const p = parisParts(new Date(utcGuess));
  const offset = Date.parse(`${p.date}T${p.time}:00Z`) - utcGuess;
  return new Date(utcGuess - offset).toISOString();
}

export interface ShiftInput {
  id?: string;
  employeeId: string;
  day: string;
  service: "midi" | "soir" | null;
  start: string;
  end: string;
  breakMinutes: number;
  roleLabel?: string;
  notes?: string;
}

export async function saveShift(input: ShiftInput, user: SessionUser): Promise<string> {
  if (!isSupabaseConfigured()) {
    const p = demoPersonnel();
    if (!p.employees.some((e) => e.id === input.employeeId)) throw new Error("Salarié introuvable.");
    if (input.id) {
      const s = p.shifts.find((x) => x.id === input.id);
      if (!s) throw new Error("Créneau introuvable.");
      Object.assign(s, input, { status: "brouillon" });
      return s.id;
    }
    const id = uid();
    p.shifts.push({ ...input, id, status: "brouillon" });
    return id;
  }
  const db = await sb();
  const row = {
    employee_id: input.employeeId, day: input.day, service: input.service, starts_at: parisIso(input.day, input.start),
    ends_at: parisIso(input.day, input.end, input.end <= input.start), break_minutes: input.breakMinutes, role_label: input.roleLabel ?? null,
    notes: input.notes ?? null, status: "brouillon",
  };
  if (input.id) {
    const { error } = await db.from("shifts").update(row).eq("id", input.id);
    if (error) throw new Error(error.message);
    return input.id;
  }
  const { data, error } = await db.from("shifts").insert({ ...row, restaurant_id: user.restaurantId }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function deleteShift(id: string) {
  if (!isSupabaseConfigured()) {
    const p = demoPersonnel();
    p.shifts = p.shifts.filter((s) => s.id !== id);
    return;
  }
  const db = await sb();
  const { error } = await db.from("shifts").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Copie la semaine précédente (créneaux en brouillon) sur la semaine donnée. */
export async function copyPreviousWeek(monday: string, user: SessionUser) {
  const data = await getPersonnel();
  const prev = data.shifts.filter((s) => s.day >= addDays(monday, -7) && s.day < monday);
  if (!prev.length) throw new Error("La semaine précédente est vide.");
  const existing = new Set(data.shifts.filter((s) => s.day >= monday && s.day < addDays(monday, 7)).map((s) => `${s.employeeId}|${s.day}|${s.service}`));
  let n = 0;
  for (const s of prev) {
    const day = addDays(s.day, 7);
    if (existing.has(`${s.employeeId}|${day}|${s.service}`)) continue;
    await saveShift({ employeeId: s.employeeId, day, service: s.service, start: s.start, end: s.end, breakMinutes: s.breakMinutes, roleLabel: s.roleLabel }, user);
    n++;
  }
  return n;
}

/** Publie la semaine : les créneaux passent « publiés » (automatisation : envoi du planning à chacun). */
async function publishWeekImpl(monday: string) {
  const end = addDays(monday, 6);
  if (!isSupabaseConfigured()) {
    let n = 0;
    for (const s of demoPersonnel().shifts) if (s.day >= monday && s.day <= end && s.status !== "publie") { s.status = "publie"; n++; }
    return n;
  }
  const db = await sb();
  const { data, error } = await db.from("shifts").update({ status: "publie", published_at: nowIso() }).gte("day", monday).lte("day", end).neq("status", "publie").select("id");
  if (error) throw new Error(error.message);
  return data?.length ?? 0;
}

// ================================================================== Badgeuse
export async function clockWithPin(pin: string, user: SessionUser): Promise<{ employee: string; action: "in" | "out"; at: string }> {
  const at = nowIso();
  if (!isSupabaseConfigured()) {
    const p = demoPersonnel();
    const empId = Object.entries(p.pins).find(([, v]) => v === pin)?.[0];
    const e = p.employees.find((x) => x.id === empId && x.active);
    if (!e) throw new Error("Code PIN inconnu.");
    const open = p.entries.find((x) => x.employeeId === e.id && !x.clockOut);
    if (open) {
      open.clockOut = at;
      return { employee: e.firstName, action: "out", at };
    }
    const shift = p.shifts.find((s) => s.employeeId === e.id && s.day === today());
    p.entries.unshift({ id: uid(), employeeId: e.id, shiftId: shift?.id ?? null, clockIn: at, clockOut: null, breakMinutes: 0, source: "tablette" });
    return { employee: e.firstName, action: "in", at };
  }
  const { createAdminClient } = await import("@/lib/supabase/server");
  const admin = createAdminClient();
  const { data: profiles } = await admin.from("profiles").select("id, employee_id, full_name").eq("restaurant_id", user.restaurantId).eq("active", true).not("pin_hash", "is", null).not("employee_id", "is", null);
  let match: any = null;
  for (const pr of (profiles ?? []) as any[]) {
    const { data: ok } = await admin.rpc("verify_pin", { p_profile: pr.id, p_pin: pin });
    if (ok) { match = pr; break; }
  }
  if (!match) throw new Error("Code PIN inconnu.");
  const { data: open } = await admin.from("time_entries").select("id").eq("employee_id", match.employee_id).is("clock_out", null).maybeSingle();
  if (open) {
    await admin.from("time_entries").update({ clock_out: at }).eq("id", open.id);
    return { employee: match.full_name.split(" ")[0], action: "out", at };
  }
  const { error } = await admin.from("time_entries").insert({ restaurant_id: user.restaurantId, employee_id: match.employee_id, clock_in: at, source: "tablette" });
  if (error) throw new Error(error.message);
  return { employee: match.full_name.split(" ")[0], action: "in", at };
}

export async function correctEntry(input: { id?: string; employeeId: string; clockIn: string; clockOut: string | null; breakMinutes: number; note?: string }, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const p = demoPersonnel();
    if (input.id) {
      const e = p.entries.find((x) => x.id === input.id);
      if (!e) throw new Error("Pointage introuvable.");
      Object.assign(e, { clockIn: input.clockIn, clockOut: input.clockOut, breakMinutes: input.breakMinutes, note: input.note, source: "correction" });
    } else {
      p.entries.unshift({ id: uid(), employeeId: input.employeeId, shiftId: null, clockIn: input.clockIn, clockOut: input.clockOut, breakMinutes: input.breakMinutes, source: "manuel", note: input.note });
    }
    return;
  }
  const db = await sb();
  const row = { clock_in: input.clockIn, clock_out: input.clockOut, break_minutes: input.breakMinutes, note: input.note ?? null, corrected_by: user.id };
  const { error } = input.id
    ? await db.from("time_entries").update({ ...row, source: "correction" }).eq("id", input.id)
    : await db.from("time_entries").insert({ ...row, restaurant_id: user.restaurantId, employee_id: input.employeeId, source: "manuel" });
  if (error) throw new Error(error.message);
}

// ================================================================== Absences
export async function requestAbsence(input: { employeeId: string; type: AbsenceType; startsOn: string; endsOn: string; halfDay: boolean; note?: string }, user: SessionUser) {
  if (input.endsOn < input.startsOn) throw new Error("La fin est avant le début.");
  if (!isSupabaseConfigured()) {
    demoPersonnel().absences.push({ id: uid(), ...input, status: "demandee" });
    return;
  }
  const db = await sb();
  const { error } = await db.from("absences").insert({ restaurant_id: user.restaurantId, employee_id: input.employeeId, type: input.type, starts_on: input.startsOn, ends_on: input.endsOn, half_day: input.halfDay, note: input.note ?? null });
  if (error) throw new Error(error.message);
}

export async function setAbsenceStatus(id: string, status: "validee" | "refusee", user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const a = demoPersonnel().absences.find((x) => x.id === id);
    if (!a) throw new Error("Demande introuvable.");
    a.status = status;
    return;
  }
  const db = await sb();
  const { error } = await db.from("absences").update({ status, validated_by: user.id }).eq("id", id);
  if (error) throw new Error(error.message);
}

// ================================================================== Salariés
export type EmployeeInput = Omit<Employee, "id" | "hasPin" | "documents" | "active"> & { id?: string; active?: boolean; pin?: string };

export async function saveEmployee(input: EmployeeInput, user: SessionUser): Promise<string> {
  if (!isSupabaseConfigured()) {
    const p = demoPersonnel();
    const { pin, ...rest } = input;
    let id = input.id;
    if (id) {
      const e = p.employees.find((x) => x.id === id);
      if (!e) throw new Error("Salarié introuvable.");
      Object.assign(e, rest);
    } else {
      id = uid();
      p.employees.push({ ...rest, id, active: true, documents: [], hasPin: false });
    }
    if (pin) {
      if (Object.entries(p.pins).some(([k, v]) => v === pin && k !== id)) throw new Error("Ce code PIN est déjà utilisé.");
      p.pins[id] = pin;
      p.employees.find((x) => x.id === id)!.hasPin = true;
    }
    return id;
  }
  const db = await sb();
  const row = {
    first_name: input.firstName, last_name: input.lastName, position: input.position, department: input.department, email: input.email ?? null, phone: input.phone ?? null,
    color: input.color, weekly_hours: input.weeklyHours, hired_on: input.hiredOn, active: input.active ?? true,
  };
  let id = input.id;
  if (id) {
    const { error } = await db.from("employees").update(row).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { data, error } = await db.from("employees").insert({ ...row, restaurant_id: user.restaurantId }).select("id").single();
    if (error) throw new Error(error.message);
    id = data.id as string;
  }
  const { error: ce } = await db.from("employee_contracts").insert({
    restaurant_id: user.restaurantId, employee_id: id, contract: input.contract.type, hourly_rate_cents: input.contract.hourlyRateCents,
    employer_charges_rate: input.contract.chargesRate, starts_on: input.contract.startsOn, ends_on: input.contract.endsOn, level: input.contract.level ?? null,
  });
  if (ce) throw new Error(ce.message);
  if (input.pin) {
    const { data: prof } = await db.from("profiles").select("id").eq("employee_id", id).maybeSingle();
    if (!prof) throw new Error("Code PIN : créez d'abord un compte utilisateur lié à ce salarié (Paramètres).");
    const { error } = await db.rpc("set_pin", { p_profile: prof.id, p_pin: input.pin });
    if (error) throw new Error(error.message);
  }
  return id;
}

// ================================================================== Pourboires
export async function saveTips(input: { periodStart: string; periodEnd: string; totalCents: number; method: "heures" | "egal" }, user: SessionUser) {
  const data = await getPersonnel();
  const hours = new Map<string, number>();
  for (const e of data.entries.filter((x) => x.clockIn.slice(0, 10) >= input.periodStart && x.clockIn.slice(0, 10) <= input.periodEnd && x.clockOut)) {
    const h = (new Date(e.clockOut!).getTime() - new Date(e.clockIn).getTime()) / 3_600_000 - e.breakMinutes / 60;
    hours.set(e.employeeId, (hours.get(e.employeeId) ?? 0) + h);
  }
  const eligible = data.employees.filter((e) => e.active && e.position !== "gerant");
  const allocations = splitTips(input.totalCents, eligible.map((e) => ({ employeeId: e.id, hours: Math.round((hours.get(e.id) ?? 0) * 100) / 100 })), input.method)
    .map((a) => ({ employeeId: a.employeeId, hours: a.hours, amountCents: a.amountCents }));
  if (!allocations.length) throw new Error("Aucune heure pointée sur la période.");
  if (!isSupabaseConfigured()) {
    demoPersonnel().tips.unshift({ id: uid(), ...input, allocations, validatedAt: nowIso() });
    return;
  }
  const db = await sb();
  const { error } = await db.from("tip_distributions").insert({
    restaurant_id: user.restaurantId, period_start: input.periodStart, period_end: input.periodEnd, total_cents: input.totalCents, method: input.method,
    allocations: allocations.map((a) => ({ employee_id: a.employeeId, hours: a.hours, amount_cents: a.amountCents })), validated_at: nowIso(), validated_by: user.id,
  });
  if (error) throw new Error(error.message);
}

// ================================================================== Démo
function demoPersonnel(): DemoPersonnel {
  const db = demoDb() as ReturnType<typeof demoDb> & { personnel?: DemoPersonnel };
  if (!db.personnel?.seeded) db.personnel = seedPersonnel();
  return db.personnel;
}

type Def = [key: string, first: string, last: string, position: Employee["position"], dep: Employee["department"], color: string, hours: number, rate: number, contract: Employee["contract"]["type"], days: number[], services: ("midi" | "soir")[]];

const DEFS: Def[] = [
  ["gerant", "Laurent", "Mercier", "gerant", "direction", "#5eead4", 39, 0, "cdi", [2, 3, 4, 5, 6], ["midi", "soir"]],
  ["chef", "Antoine", "Girard", "chef", "cuisine", "#f59e0b", 39, 2050, "cdi", [2, 3, 4, 5, 6], ["midi", "soir"]],
  ["second", "Julie", "Perrin", "second", "cuisine", "#fb923c", 39, 1620, "cdi", [3, 4, 5, 6, 7], ["midi", "soir"]],
  ["cuisinier", "Mehdi", "Benali", "cuisinier", "cuisine", "#facc15", 35, 1420, "cdi", [2, 4, 5, 6, 7], ["midi", "soir"]],
  ["patissier", "Chloé", "Martin", "patissier", "cuisine", "#f472b6", 35, 1440, "cdi", [2, 3, 5, 6, 7], ["midi"]],
  ["commis", "Kevin", "Robert", "commis", "cuisine", "#a3e635", 35, 1240, "cdd", [2, 3, 4, 6, 7], ["midi", "soir"]],
  ["plonge", "Ibrahima", "Diallo", "plongeur", "cuisine", "#94a3b8", 30, 1210, "cdi", [3, 4, 5, 6, 7], ["midi", "soir"]],
  ["maitre", "Sophie", "Lambert", "maitre_hotel", "salle", "#67e8f9", 39, 1580, "cdi", [2, 4, 5, 6, 7], ["midi", "soir"]],
  ["camille", "Camille", "Rey", "serveur", "salle", "#a78bfa", 35, 1310, "cdi", [2, 3, 4, 5, 6], ["midi", "soir"]],
  ["lucas", "Lucas", "Fontaine", "apprenti", "salle", "#60a5fa", 35, 780, "apprentissage", [3, 4, 5, 6, 7], ["midi", "soir"]],
];

function seedPersonnel(): DemoPersonnel {
  const t = today();
  let x = 777;
  const r = () => ((x = (x * 1664525 + 1013904223) >>> 0), x / 4294967296);
  const employees: Employee[] = DEFS.map(([key, first, last, position, department, color, weeklyHours, rate, type]) => ({
    id: sid(`emp:${key}`), firstName: first, lastName: last, position, department, color, weeklyHours, hiredOn: addDays(t, -Math.round(200 + r() * 1500)), active: true,
    email: `${first.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}@exemple.fr`, phone: `06 ${Math.floor(10 + r() * 89)} ${Math.floor(10 + r() * 89)} ${Math.floor(10 + r() * 89)} ${Math.floor(10 + r() * 89)}`,
    contract: { type, hourlyRateCents: rate, chargesRate: type === "apprentissage" ? 0.05 : position === "chef" || position === "second" ? 0.4 : 0.28, startsOn: addDays(t, -400), endsOn: type === "cdd" ? addDays(t, 75) : null, level: position === "chef" ? "Niveau V" : undefined },
    documents: [
      { kind: "contrat", label: "Contrat de travail", expiresOn: type === "cdd" ? addDays(t, 75) : null, uploaded: true },
      ...(department === "cuisine" ? [{ kind: "hygiene" as const, label: "Attestation formation hygiène HACCP", expiresOn: key === "commis" ? addDays(t, 18) : null, uploaded: key !== "plonge" }] : []),
      ...(key === "plonge" ? [{ kind: "titre_sejour" as const, label: "Titre de séjour", expiresOn: addDays(t, 24), uploaded: true }] : []),
      { kind: "visite_medicale", label: "Visite d’information et de prévention", expiresOn: key === "lucas" ? addDays(t, -10) : addDays(t, 300 + Math.round(r() * 400)), uploaded: true },
    ],
    hasPin: true,
  }));
  const pins: Record<string, string> = Object.fromEntries(employees.map((e, i) => [e.id, String(1001 + i * 111).slice(-4)]));

  // Planning : 5 semaines passées, semaine en cours, 2 semaines à venir (la dernière en brouillon)
  const shifts: Shift[] = [];
  const entries: TimeEntry[] = [];
  const monday = mondayOf(t);
  const nowMs = Date.now();
  for (let w = -5; w <= 2; w++) {
    const m = addDays(monday, w * 7);
    for (const [key, , , position, dep, , , , , days, services] of DEFS) {
      const e = employees.find((y) => y.id === sid(`emp:${key}`))!;
      for (const wd of days) {
        const day = addDays(m, wd - 1);
        const soirOpen = wd >= 4 && wd <= 6;
        for (const service of services) {
          if (service === "soir" && !soirOpen) continue;
          const kitchen = dep === "cuisine";
          const start = service === "midi" ? (kitchen ? (position === "patissier" ? "08:30" : position === "plongeur" ? "10:30" : "10:00") : "11:00") : kitchen ? "17:30" : "18:30";
          const end = service === "midi" ? (kitchen ? "14:45" : "15:00") : position === "plongeur" ? "23:30" : "23:00";
          const id = uid();
          shifts.push({ id, employeeId: e.id, day, service, start, end, breakMinutes: service === "midi" ? 30 : 0, status: w >= 2 ? "brouillon" : "publie" });
          // Pointages réels pour les créneaux passés
          const sIn = new Date(`${day}T${start}:00+01:00`).getTime() + Math.round((r() - 0.6) * 10) * 60_000;
          const sOut = new Date(`${day}T${end}:00+01:00`).getTime() + Math.round((r() - 0.2) * 35) * 60_000 + (end <= start ? 86_400_000 : 0);
          if (sIn < nowMs) entries.push({ id: uid(), employeeId: e.id, shiftId: id, clockIn: new Date(sIn).toISOString(), clockOut: sOut < nowMs ? new Date(sOut).toISOString() : null, breakMinutes: service === "midi" ? 30 : 0, source: "tablette" });
        }
      }
    }
  }
  // Sous-effectif volontaire la semaine prochaine (samedi soir côté salle)
  const satNext = addDays(monday, 12);
  const camilleSat = shifts.find((s) => s.employeeId === sid("emp:camille") && s.day === satNext && s.service === "soir");
  if (camilleSat) shifts.splice(shifts.indexOf(camilleSat), 1);

  const absences: Absence[] = [
    { id: uid(), employeeId: sid("emp:camille"), type: "conges_payes", startsOn: addDays(monday, 12), endsOn: addDays(monday, 13), halfDay: false, status: "validee", note: "Mariage d’une amie" },
    { id: uid(), employeeId: sid("emp:mehdi"), type: "conges_payes", startsOn: addDays(monday, 21), endsOn: addDays(monday, 27), halfDay: false, status: "demandee" },
    { id: uid(), employeeId: sid("emp:kevin"), type: "maladie", startsOn: addDays(monday, -16), endsOn: addDays(monday, -15), halfDay: false, status: "validee" },
    { id: uid(), employeeId: sid("emp:lucas"), type: "formation", startsOn: addDays(monday, 8), endsOn: addDays(monday, 8), halfDay: false, status: "validee", note: "École (CFA)" },
  ].map((a) => ({ ...a, employeeId: a.employeeId === sid("emp:mehdi") ? sid("emp:cuisinier") : a.employeeId === sid("emp:kevin") ? sid("emp:commis") : a.employeeId })) as Absence[];

  return { seeded: true, employees, shifts, entries, absences, tips: [], pins };
}

/** Codes PIN de démonstration (affichés sur la badgeuse en mode démo uniquement). */
export async function demoPins(): Promise<{ name: string; pin: string }[]> {
  if (isSupabaseConfigured()) return [];
  const p = demoPersonnel();
  return p.employees.map((e) => ({ name: `${e.firstName} ${e.lastName}`, pin: p.pins[e.id] ?? "" }));
}

/** publishWeek + déclenchement de l'automatisation n8n correspondante. */
export async function publishWeek(monday: string) {
  const res = await publishWeekImpl(monday);
  fireAutomation("schedule.published", { week: monday, publishedAt: new Date().toISOString(), planningUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/personnel?onglet=planning` });
  return res;
}

/** Paramètres > utilisateurs (démo) : définit ou retire le code PIN d'un salarié. */
export async function setDemoPin(employeeId: string, pin: string | null) {
  const p = demoPersonnel();
  const e = p.employees.find((x) => x.id === employeeId);
  if (!e) throw new Error("Salarié introuvable.");
  if (pin && Object.entries(p.pins).some(([k, v]) => v === pin && k !== employeeId)) throw new Error("Ce code PIN est déjà utilisé.");
  if (pin) p.pins[employeeId] = pin;
  else delete p.pins[employeeId];
  e.hasPin = !!pin;
}
