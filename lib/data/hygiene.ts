import "server-only";
import { fireAutomation } from "@/lib/automations/run";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import { demoDb } from "./demo-store";
import { parisParts } from "@/lib/menu/service";
import type { AllergenCode } from "@/lib/constants/allergens";
import {
  BATCH_KINDS, EQUIPMENT_KINDS, addDays, isCompliant, lotNumber, stepCompliant,
  type BatchKind, type BatchStatus, type CleaningLog, type CleaningTask, type Equipment, type EquipmentKind, type Frequency, type Moment,
  type NcCategory, type NcSeverity, type NcStatus, type NonConformity, type OilLog, type ProductionBatch, type ProductionLabel, type TempLog,
} from "@/lib/hygiene/engine";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const today = () => parisParts(new Date()).date;

async function sb() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

export interface HygieneData {
  equipment: Equipment[];
  temps: TempLog[];
  tasks: CleaningTask[];
  cleaning: CleaningLog[];
  oil: OilLog[];
  batches: ProductionBatch[];
  labels: ProductionLabel[];
  ncs: NonConformity[];
}

interface DemoHygiene extends HygieneData {
  seeded: boolean;
}

// ================================================================== Lecture
/** Fenêtre glissante : 45 jours (relevés, nettoyage), 120 jours (productions, non-conformités). */
export async function getHygiene(): Promise<HygieneData> {
  if (!isSupabaseConfigured()) return structuredClone(stripSeed(demoHygiene()));
  const db = await sb();
  const d45 = new Date(Date.now() - 45 * 86_400_000).toISOString();
  const d120 = new Date(Date.now() - 120 * 86_400_000).toISOString();
  const [eq, t, ct, cl, oil, b, lb, nc] = await Promise.all([
    db.from("haccp_equipment").select("*").order("name"),
    db.from("haccp_temperature_logs").select(`*, by:recorded_by(full_name)`).gte("recorded_at", d45).order("recorded_at", { ascending: false }),
    db.from("haccp_cleaning_tasks").select("*").order("area").order("name"),
    db.from("haccp_cleaning_logs").select(`*, by:done_by(full_name)`).gte("done_at", d45).order("done_at", { ascending: false }),
    db.from("haccp_oil_logs").select(`*, by:recorded_by(full_name)`).gte("recorded_at", d120).order("recorded_at", { ascending: false }),
    db.from("production_batches").select("*, menu_items(name)").gte("created_at", d120).order("created_at", { ascending: false }),
    db.from("haccp_labels").select(`*, by:printed_by(full_name)`).gte("printed_at", d45).order("printed_at", { ascending: false }),
    db.from("haccp_nonconformities").select(`*, by:reported_by(full_name), closer:closed_by(full_name)`).gte("occurred_at", d120).order("occurred_at", { ascending: false }),
  ]);
  for (const r of [eq, t, ct, cl, oil, b, lb, nc]) if (r.error) throw new Error(r.error.message);
  const name = (r: any, k = "by") => r?.[k]?.full_name ?? "—";
  return {
    equipment: (eq.data as any[]).map((r) => ({
      id: r.id, name: r.name, kind: r.kind, minC: r.min_temp_c == null ? null : Number(r.min_temp_c), maxC: r.max_temp_c == null ? null : Number(r.max_temp_c),
      checksPerDay: r.checks_per_day, location: r.location ?? undefined, active: r.active,
    })),
    temps: (t.data as any[]).map((r) => ({
      id: r.id, equipmentId: r.equipment_id, moment: r.moment, temperatureC: Number(r.temperature_c), compliant: r.is_compliant,
      correctiveAction: r.corrective_action ?? undefined, recordedBy: name(r), recordedAt: r.recorded_at,
    })),
    tasks: (ct.data as any[]).map((r) => ({
      id: r.id, name: r.name, area: r.area, frequency: r.frequency, assignedPosition: r.assigned_position ?? undefined, product: r.product ?? undefined,
      method: r.method ?? undefined, weekday: r.weekday, active: r.active,
    })),
    cleaning: (cl.data as any[]).map((r) => ({ id: r.id, taskId: r.task_id, doneAt: r.done_at, doneBy: name(r), note: r.note ?? undefined })),
    oil: (oil.data as any[]).map((r) => ({
      id: r.id, equipmentId: r.equipment_id, polarPct: r.polar_compounds_pct == null ? null : Number(r.polar_compounds_pct), action: r.action, recordedBy: name(r), recordedAt: r.recorded_at,
    })),
    batches: (b.data as any[]).map((r) => ({
      id: r.id, kind: r.kind, name: r.menu_items?.name ?? BATCH_KINDS[r.kind as BatchKind].label, lotNumber: r.lot_number, plannedFor: r.planned_for, forPickupDate: r.for_pickup_date,
      producedAt: r.produced_at, quantity: Number(r.quantity), unit: r.unit, dlc: r.dlc, status: r.status, checks: r.haccp_checks ?? [],
      coolingStartC: r.cooling_start_temp_c == null ? null : Number(r.cooling_start_temp_c), coolingEndC: r.cooling_end_temp_c == null ? null : Number(r.cooling_end_temp_c),
      coolingMinutes: r.cooling_minutes, labelPrintedAt: r.label_printed_at, notes: r.notes ?? undefined,
    })),
    labels: (lb.data as any[]).map((r) => ({
      id: r.id, batchId: r.production_batch_id, productName: r.product_name, lotNumber: r.lot_number ?? "", producedAt: r.produced_at, dlc: r.dlc, openedAt: r.opened_at,
      storage: r.storage ?? "0 à 4 °C", allergens: r.allergens ?? [], printedBy: name(r), printedAt: r.printed_at,
    })),
    ncs: (nc.data as any[]).map((r) => ({
      id: r.id, occurredAt: r.occurred_at, category: r.category, description: r.description, severity: r.severity, correctiveAction: r.corrective_action ?? undefined,
      preventiveAction: r.preventive_action ?? undefined, status: r.status, reportedBy: name(r), closedAt: r.closed_at, closedBy: r.closer?.full_name ?? undefined,
    })),
  };
}

function stripSeed(h: DemoHygiene): HygieneData {
  const { equipment, temps, tasks, cleaning, oil, batches, labels, ncs } = h;
  return { equipment, temps, tasks, cleaning, oil, batches, labels, ncs };
}

// ================================================================== Températures
async function recordTemperatureImpl(input: { equipmentId: string; moment: Moment; temperatureC: number; correctiveAction?: string }, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const h = demoHygiene();
    const eq = h.equipment.find((e) => e.id === input.equipmentId);
    if (!eq) throw new Error("Équipement introuvable.");
    const compliant = isCompliant(eq, input.temperatureC);
    if (!compliant && !input.correctiveAction) throw new Error("Température hors norme : indiquez l’action corrective.");
    const log: TempLog = { id: uid(), ...input, compliant, recordedBy: user.fullName, recordedAt: nowIso() };
    h.temps.unshift(log);
    if (!compliant) {
      h.ncs.unshift({
        id: uid(), occurredAt: log.recordedAt, category: "temperature", description: `${eq.name} : ${String(input.temperatureC).replace(".", ",")} °C relevés (${input.moment})`,
        severity: "majeure", correctiveAction: input.correctiveAction, status: "en_cours", reportedBy: user.fullName, closedAt: null,
      });
    }
    return { compliant };
  }
  const db = await sb();
  const { data: eq } = await db.from("haccp_equipment").select("min_temp_c, max_temp_c").eq("id", input.equipmentId).single();
  const compliant = eq ? isCompliant({ minC: eq.min_temp_c, maxC: eq.max_temp_c }, input.temperatureC) : true;
  if (!compliant && !input.correctiveAction) throw new Error("Température hors norme : indiquez l’action corrective.");
  // is_compliant est recalculé par le trigger ; la non-conformité est créée côté base.
  const { error } = await db.from("haccp_temperature_logs").insert({
    restaurant_id: user.restaurantId, equipment_id: input.equipmentId, moment: input.moment, temperature_c: input.temperatureC, is_compliant: compliant,
    corrective_action: input.correctiveAction ?? null, recorded_by: user.id,
  });
  if (error) throw new Error(error.message);
  return { compliant };
}

export async function saveEquipment(input: { id?: string; name: string; kind: EquipmentKind; minC: number | null; maxC: number | null; checksPerDay: number; location?: string; active: boolean }, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const h = demoHygiene();
    const existing = input.id ? h.equipment.find((e) => e.id === input.id) : undefined;
    if (existing) Object.assign(existing, input);
    else h.equipment.push({ ...input, id: uid() });
    return;
  }
  const db = await sb();
  const row = {
    restaurant_id: user.restaurantId, name: input.name, kind: input.kind, min_temp_c: input.minC, max_temp_c: input.maxC, checks_per_day: input.checksPerDay,
    location: input.location ?? null, active: input.active,
  };
  const { error } = input.id ? await db.from("haccp_equipment").update(row).eq("id", input.id) : await db.from("haccp_equipment").insert(row);
  if (error) throw new Error(error.message);
}

// ================================================================== Nettoyage
export async function checkCleaning(taskId: string, note: string | undefined, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const h = demoHygiene();
    if (!h.tasks.some((t) => t.id === taskId)) throw new Error("Tâche introuvable.");
    h.cleaning.unshift({ id: uid(), taskId, doneAt: nowIso(), doneBy: user.fullName, note });
    return;
  }
  const db = await sb();
  const { error } = await db.from("haccp_cleaning_logs").insert({ restaurant_id: user.restaurantId, task_id: taskId, done_by: user.id, note: note ?? null });
  if (error) throw new Error(error.message);
}

export async function saveCleaningTask(input: Omit<CleaningTask, "id"> & { id?: string }, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const h = demoHygiene();
    const existing = input.id ? h.tasks.find((t) => t.id === input.id) : undefined;
    if (existing) Object.assign(existing, input);
    else h.tasks.push({ ...input, id: uid() });
    return;
  }
  const db = await sb();
  const row = {
    restaurant_id: user.restaurantId, name: input.name, area: input.area, frequency: input.frequency, assigned_position: input.assignedPosition ?? null,
    product: input.product ?? null, method: input.method ?? null, weekday: input.weekday ?? null, active: input.active,
  };
  const { error } = input.id ? await db.from("haccp_cleaning_tasks").update(row).eq("id", input.id) : await db.from("haccp_cleaning_tasks").insert(row);
  if (error) throw new Error(error.message);
}

// ================================================================== Huiles
export async function logOil(input: { equipmentId: string | null; polarPct: number | null; action: OilLog["action"] }, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const h = demoHygiene();
    h.oil.unshift({ id: uid(), ...input, recordedBy: user.fullName, recordedAt: nowIso() });
    if (input.polarPct != null && input.polarPct >= 25 && input.action !== "changement") {
      h.ncs.unshift({
        id: uid(), occurredAt: nowIso(), category: "production", description: `Huile de friture à ${input.polarPct} % de composés polaires (seuil 25 %)`,
        severity: "majeure", status: "ouverte", reportedBy: user.fullName, closedAt: null,
      });
    }
    return;
  }
  const db = await sb();
  const { error } = await db.from("haccp_oil_logs").insert({
    restaurant_id: user.restaurantId, equipment_id: input.equipmentId, polar_compounds_pct: input.polarPct, action: input.action, recorded_by: user.id,
  });
  if (error) throw new Error(error.message);
}

// ================================================================== Productions maison
export async function createBatch(input: { kind: BatchKind; name: string; quantity: number; unit: ProductionBatch["unit"]; plannedFor: string; forPickupDate?: string | null; notes?: string }, user: SessionUser) {
  const day = input.plannedFor;
  if (!isSupabaseConfigured()) {
    const h = demoHygiene();
    const seq = h.batches.filter((b) => b.kind === input.kind && b.lotNumber.includes(day.slice(2).replace(/-/g, ""))).length + 1;
    const batch: ProductionBatch = {
      id: uid(), kind: input.kind, name: input.name || BATCH_KINDS[input.kind].label, lotNumber: lotNumber(input.kind, day, seq), plannedFor: day, forPickupDate: input.forPickupDate ?? null,
      producedAt: null, quantity: input.quantity, unit: input.unit, dlc: null, status: "planifie", checks: [], coolingStartC: null, coolingEndC: null, coolingMinutes: null,
      labelPrintedAt: null, notes: input.notes,
    };
    h.batches.unshift(batch);
    return batch.id;
  }
  const db = await sb();
  const { count } = await db.from("production_batches").select("id", { count: "exact", head: true }).eq("kind", input.kind).eq("planned_for", day);
  const { data, error } = await db.from("production_batches").insert({
    restaurant_id: user.restaurantId, kind: input.kind, lot_number: lotNumber(input.kind, day, (count ?? 0) + 1), planned_for: day, for_pickup_date: input.forPickupDate ?? null,
    quantity: input.quantity, unit: input.unit, notes: [input.name, input.notes].filter(Boolean).join(" · ") || null, produced_by: user.id,
  }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function addBatchCheck(batchId: string, input: { step: string; tempC: number | null; note?: string }, user: SessionUser) {
  const apply = (b: ProductionBatch) => {
    const ok = stepCompliant(b.kind, input.step, input.tempC);
    const checks = [...b.checks, { step: input.step, at: nowIso(), tempC: input.tempC, ok, by: user.fullName, note: input.note }];
    const status: BatchStatus = b.status === "planifie" ? "en_cours" : b.status;
    return { checks, status, ok, producedAt: b.producedAt ?? nowIso() };
  };
  if (!isSupabaseConfigured()) {
    const h = demoHygiene();
    const b = h.batches.find((x) => x.id === batchId);
    if (!b) throw new Error("Lot introuvable.");
    const r = apply(b);
    Object.assign(b, { checks: r.checks, status: r.status, producedAt: r.producedAt });
    if (!r.ok) {
      h.ncs.unshift({
        id: uid(), occurredAt: nowIso(), category: "production", description: `${b.name} (lot ${b.lotNumber}) : « ${input.step} » hors cible (${input.tempC} °C)`,
        severity: "majeure", status: "ouverte", reportedBy: user.fullName, closedAt: null, correctiveAction: input.note,
      });
    }
    return r.ok;
  }
  const db = await sb();
  const { data: b, error: e1 } = await db.from("production_batches").select("*").eq("id", batchId).single();
  if (e1) throw new Error(e1.message);
  const r = apply({ kind: b.kind, checks: b.haccp_checks ?? [], status: b.status, producedAt: b.produced_at } as ProductionBatch);
  const { error } = await db.from("production_batches").update({ haccp_checks: r.checks, status: r.status, produced_at: r.producedAt }).eq("id", batchId);
  if (error) throw new Error(error.message);
  if (!r.ok) {
    await db.from("haccp_nonconformities").insert({
      restaurant_id: user.restaurantId, category: "production", severity: "majeure", description: `Lot ${b.lot_number} : « ${input.step} » hors cible (${input.tempC} °C)`,
      related_table: "production_batches", related_id: batchId, reported_by: user.id, corrective_action: input.note ?? null,
    });
  }
  return r.ok;
}

export async function finishBatch(batchId: string, input: { status: "termine" | "jete"; dlc: string | null; coolingStartC: number | null; coolingEndC: number | null; coolingMinutes: number | null }) {
  if (!isSupabaseConfigured()) {
    const b = demoHygiene().batches.find((x) => x.id === batchId);
    if (!b) throw new Error("Lot introuvable.");
    Object.assign(b, input, { producedAt: b.producedAt ?? nowIso() });
    return;
  }
  const db = await sb();
  const { error } = await db.from("production_batches").update({
    status: input.status, dlc: input.dlc, cooling_start_temp_c: input.coolingStartC, cooling_end_temp_c: input.coolingEndC, cooling_minutes: input.coolingMinutes,
  }).eq("id", batchId);
  if (error) throw new Error(error.message);
}

// ================================================================== Étiquettes
export async function createLabel(input: { batchId: string | null; productName: string; lotNumber: string; producedAt: string; dlc: string; storage: string; allergens: AllergenCode[]; opened: boolean }, user: SessionUser) {
  const label: ProductionLabel = {
    id: uid(), batchId: input.batchId, productName: input.productName, lotNumber: input.lotNumber, producedAt: input.producedAt, dlc: input.dlc,
    openedAt: input.opened ? nowIso() : null, storage: input.storage, allergens: input.allergens, printedBy: user.fullName, printedAt: nowIso(),
  };
  if (!isSupabaseConfigured()) {
    const h = demoHygiene();
    h.labels.unshift(label);
    const b = input.batchId ? h.batches.find((x) => x.id === input.batchId) : undefined;
    if (b) b.labelPrintedAt = label.printedAt;
    return label;
  }
  const db = await sb();
  const { data, error } = await db.from("haccp_labels").insert({
    restaurant_id: user.restaurantId, production_batch_id: input.batchId, product_name: input.productName, lot_number: input.lotNumber, produced_at: input.producedAt,
    dlc: input.dlc, opened_at: label.openedAt, storage: input.storage, allergens: input.allergens, printed_by: user.id,
  }).select("id").single();
  if (error) throw new Error(error.message);
  if (input.batchId) await db.from("production_batches").update({ label_printed_at: label.printedAt }).eq("id", input.batchId);
  return { ...label, id: data.id as string };
}

// ================================================================== Non-conformités
export async function saveNonConformity(input: { id?: string; category: NcCategory; description: string; severity: NcSeverity; correctiveAction?: string; preventiveAction?: string; status: NcStatus }, user: SessionUser) {
  const closing = input.status === "cloturee";
  if (!isSupabaseConfigured()) {
    const h = demoHygiene();
    const existing = input.id ? h.ncs.find((n) => n.id === input.id) : undefined;
    if (existing) {
      Object.assign(existing, input, closing && !existing.closedAt ? { closedAt: nowIso(), closedBy: user.fullName } : {}, !closing ? { closedAt: null, closedBy: undefined } : {});
    } else {
      h.ncs.unshift({ ...input, id: uid(), occurredAt: nowIso(), reportedBy: user.fullName, closedAt: closing ? nowIso() : null, closedBy: closing ? user.fullName : undefined });
    }
    return;
  }
  const db = await sb();
  const row = {
    category: input.category, description: input.description, severity: input.severity, corrective_action: input.correctiveAction ?? null,
    preventive_action: input.preventiveAction ?? null, status: input.status, closed_at: closing ? nowIso() : null, closed_by: closing ? user.id : null,
  };
  const { error } = input.id
    ? await db.from("haccp_nonconformities").update(row).eq("id", input.id)
    : await db.from("haccp_nonconformities").insert({ ...row, restaurant_id: user.restaurantId, reported_by: user.id });
  if (error) throw new Error(error.message);
}

// ================================================================== Démo
function demoHygiene(): DemoHygiene {
  const db = demoDb() as ReturnType<typeof demoDb> & { hygiene?: DemoHygiene };
  if (!db.hygiene?.seeded) db.hygiene = seedHygiene();
  return db.hygiene;
}

const STAFF = { chef: "Antoine Girard", second: "Julie Perrin", cuisinier: "Mehdi Benali", patissier: "Chloé Martin", commis: "Kevin Robert", plonge: "Ibrahima Diallo", salle: "Sophie Lambert" };

/** Ouverture : midi du mardi au dimanche, soir du jeudi au samedi. */
const openDay = (d: string) => ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1 !== 1;
const eveningDay = (d: string) => {
  const wd = ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  return wd >= 4 && wd <= 6;
};
const at = (d: string, hhmm: string, jitterMin = 0) => new Date(new Date(`${d}T${hhmm}:00+01:00`).getTime() + jitterMin * 60_000).toISOString();

function seedHygiene(): DemoHygiene {
  const t = today();
  const now = parisParts(new Date()).time;
  let x = 4242;
  const r = () => ((x = (x * 1664525 + 1013904223) >>> 0), x / 4294967296);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];

  const eqDefs: [string, EquipmentKind, string, number?][] = [
    ["Chambre froide positive", "chambre_froide_positive", "Réserve"],
    ["Chambre froide négative", "chambre_froide_negative", "Réserve"],
    ["Frigo poissons et crustacés", "frigo", "Cuisine, poste chaud"],
    ["Saladette garde-manger", "frigo", "Cuisine, poste froid"],
    ["Frigo pâtisserie", "frigo", "Pâtisserie"],
    ["Vitrine des desserts", "vitrine", "Passe"],
    ["Congélateur coffre", "congelateur", "Réserve"],
    ["Cellule de refroidissement", "cellule_refroidissement", "Cuisine", 0],
    ["Friteuse double bac", "friteuse", "Cuisine, poste chaud", 0],
  ];
  const equipment: Equipment[] = eqDefs.map(([name, kind, location, cpd]) => ({
    id: uid(), name, kind, location, minC: EQUIPMENT_KINDS[kind].min, maxC: kind === "frigo" && name.startsWith("Frigo poissons") ? 2 : EQUIPMENT_KINDS[kind].max,
    checksPerDay: cpd ?? 2, active: true,
  }));
  if (equipment[2].maxC === 2) equipment[2].minC = 0;

  // ---- Relevés de température (35 jours)
  const temps: TempLog[] = [];
  const cold = equipment.filter((e) => e.checksPerDay > 0);
  for (let i = 35; i >= 0; i--) {
    const d = addDays(t, -i);
    if (!openDay(d)) continue;
    for (const e of cold) {
      for (const moment of ["matin", "soir"] as const) {
        if (i === 0 && (moment === "soir" ? now < "19:00" : now < "09:00")) continue;
        if (i > 0 && r() < 0.015) continue; // relevé oublié (rare)
        const base = e.maxC! < 0 ? -21 + r() * 2.5 : (e.minC ?? 0) + 1 + r() * ((e.maxC ?? 4) - (e.minC ?? 0) - 1.4);
        let temp = Math.round(base * 10) / 10;
        let corrective: string | undefined;
        if ((i === 9 && e.name.startsWith("Saladette") && moment === "soir") || (i === 22 && e.kind === "chambre_froide_positive" && moment === "matin")) {
          temp = e.kind === "chambre_froide_positive" ? 6.8 : 7.4;
          corrective = e.kind === "chambre_froide_positive"
            ? "Porte mal fermée la nuit : joint vérifié, produits contrôlés à cœur (≤ 4 °C), nouveau relevé conforme à 9 h 30."
            : "Saladette surchargée pendant le service : produits transférés en chambre froide, dégivrage, technicien prévenu.";
        }
        const log: TempLog = {
          id: uid(), equipmentId: e.id, moment, temperatureC: temp, compliant: isCompliant(e, temp), correctiveAction: corrective,
          recordedBy: moment === "matin" ? pick([STAFF.second, STAFF.commis, STAFF.cuisinier]) : pick([STAFF.chef, STAFF.second, STAFF.commis]),
          recordedAt: at(d, moment === "matin" ? "08:45" : "22:40", Math.round(r() * 40) - 10),
        };
        temps.push(log);
      }
    }
  }
  temps.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));

  // ---- Plan de nettoyage
  const taskDefs: [string, string, Frequency, string, string, string, number?][] = [
    ["Plans de travail et planches", "Cuisine", "apres_service", "Commis", "Dégraissant désinfectant alimentaire, dilution 2 %", "Racler, laver, rincer, désinfecter, laisser agir 5 min, rincer"],
    ["Piano, plancha et salamandre", "Cuisine", "apres_service", "Cuisinier", "Dégraissant four et plancha", "Plancha tiède, dégraisser, rincer à l’eau chaude"],
    ["Sols de la cuisine", "Cuisine", "apres_service", "Plongeur", "Détergent désinfectant sols", "Balayer, laver à la raclette, rincer"],
    ["Trancheuse", "Cuisine", "apres_service", "Second", "Désinfectant contact alimentaire", "Démonter, laver, désinfecter, sécher"],
    ["Lave-vaisselle : filtres et bras", "Plonge", "quotidien", "Plongeur", "—", "Vidanger, nettoyer filtres et bras de lavage"],
    ["Poubelles et local déchets", "Plonge", "quotidien", "Plongeur", "Détergent désinfectant", "Vider, laver les conteneurs, désinfecter"],
    ["Poignées, interrupteurs, portes", "Cuisine", "quotidien", "Commis", "Lingettes désinfectantes", "Essuyer toutes les surfaces de contact"],
    ["Saladette et frigos du poste", "Cuisine", "quotidien", "Commis", "Désinfectant contact alimentaire", "Vider, laver, désinfecter, contrôler les DLC"],
    ["Sanitaires clients et personnel", "Salle", "quotidien", "Serveur", "Détartrant désinfectant", "Cuvettes, lavabos, sols, réassort savon"],
    ["Chambre froide positive", "Réserve", "hebdomadaire", "Second", "Désinfectant contact alimentaire", "Vider par étagère, laver, désinfecter, contrôler les DLC", 2],
    ["Hotte et filtres", "Cuisine", "hebdomadaire", "Plongeur", "Dégraissant puissant", "Filtres au lave-vaisselle, carénage dégraissé", 6],
    ["Friteuse : vidange et nettoyage", "Cuisine", "hebdomadaire", "Cuisinier", "Nettoyant friteuse", "Vidanger l’huile, bouillir à l’eau et au nettoyant, sécher", 3],
    ["Chambre froide négative : dégivrage", "Réserve", "mensuel", "Second", "Désinfectant", "Transférer, dégivrer, laver, désinfecter"],
    ["Murs, plafonds et luminaires", "Cuisine", "mensuel", "Plongeur", "Détergent désinfectant", "Lavage du haut vers le bas"],
  ];
  const tasks: CleaningTask[] = taskDefs.map(([name, area, frequency, assignedPosition, product, method, weekday]) => ({
    id: uid(), name, area, frequency, assignedPosition, product, method, weekday: weekday ?? null, active: true,
  }));
  const posStaff: Record<string, string> = { Commis: STAFF.commis, Cuisinier: STAFF.cuisinier, Plongeur: STAFF.plonge, Second: STAFF.second, Serveur: "Camille Rey" };
  const cleaning: CleaningLog[] = [];
  for (let i = 35; i >= 0; i--) {
    const d = addDays(t, -i);
    if (!openDay(d)) continue;
    const wd = ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
    for (const task of tasks) {
      const by = posStaff[task.assignedPosition ?? ""] ?? STAFF.commis;
      if (task.frequency === "apres_service") {
        if (i === 0 && now < "15:00") continue;
        if (r() > 0.03) cleaning.push({ id: uid(), taskId: task.id, doneAt: at(d, "15:05", Math.round(r() * 20)), doneBy: by });
        if (eveningDay(d) && i > 0 && r() > 0.04) cleaning.push({ id: uid(), taskId: task.id, doneAt: at(d, "23:20", Math.round(r() * 25)), doneBy: by });
      } else if (task.frequency === "quotidien") {
        if (i === 0 && task.area !== "Salle") continue; // fait en fin de journée
        if (r() > 0.04) cleaning.push({ id: uid(), taskId: task.id, doneAt: at(d, eveningDay(d) ? "23:30" : "15:30", Math.round(r() * 20)), doneBy: by });
      } else if (task.frequency === "hebdomadaire" && wd === task.weekday && i > 0) {
        cleaning.push({ id: uid(), taskId: task.id, doneAt: at(d, "15:20", Math.round(r() * 30)), doneBy: by });
      } else if (task.frequency === "mensuel" && Number(d.slice(8)) === 3) {
        cleaning.push({ id: uid(), taskId: task.id, doneAt: at(d, "15:30"), doneBy: by });
      }
    }
  }
  cleaning.sort((a, b) => b.doneAt.localeCompare(a.doneAt));

  // ---- Huiles de friture
  const fryer = equipment.find((e) => e.kind === "friteuse")!;
  const oil: OilLog[] = [];
  let pct = 6;
  for (let i = 56; i >= 1; i--) {
    const d = addDays(t, -i);
    if (!openDay(d)) continue;
    pct += 1.2 + r() * 1.2;
    const change = pct >= 23;
    if (i % 2 === 0 || change) oil.push({ id: uid(), equipmentId: fryer.id, polarPct: Math.round(pct * 10) / 10, action: change ? "changement" : "controle", recordedBy: STAFF.cuisinier, recordedAt: at(d, "11:15") });
    if (change) pct = 4;
  }
  oil.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));

  // ---- Productions maison (lots)
  const batches: ProductionBatch[] = [];
  const mkBatch = (kind: BatchKind, name: string, daysAgo: number, quantity: number, unit: ProductionBatch["unit"], opts: Partial<ProductionBatch> = {}, temps?: (number | null)[]) => {
    const d = addDays(t, -daysAgo);
    const seq = batches.filter((b) => b.kind === kind && b.plannedFor === d).length + 1;
    const def = BATCH_KINDS[kind];
    const status: BatchStatus = opts.status ?? (daysAgo > 0 ? "termine" : "en_cours");
    const steps = status === "planifie" ? [] : def.steps.slice(0, status === "en_cours" ? Math.max(1, Math.ceil(def.steps.length / 2)) : def.steps.length);
    const checks = steps.map((s, k) => {
      const tempC = temps?.[k] ?? (s.minC != null ? s.minC + 2 + Math.round(r() * 20) / 10 : s.maxC != null ? Math.round((s.maxC - 1.5 - r() * 1.5) * 10) / 10 : null);
      return { step: s.step, at: at(d, "09:00", k * 90 + Math.round(r() * 20)), tempC, ok: stepCompliant(kind, s.step, tempC), by: pick([STAFF.chef, STAFF.second]) };
    });
    const cooling = def.steps.some((s) => s.step === "Refroidissement rapide") && status === "termine";
    batches.push({
      id: uid(), kind, name, lotNumber: lotNumber(kind, d, seq), plannedFor: d, forPickupDate: null, producedAt: status === "planifie" ? null : at(d, "09:00"),
      quantity, unit, dlc: status === "termine" ? addDays(d, def.shelfDays) : null, status, checks,
      coolingStartC: cooling ? 66 + Math.round(r() * 40) / 10 : null, coolingEndC: cooling ? 6 + Math.round(r() * 30) / 10 : null, coolingMinutes: cooling ? 85 + Math.round(r() * 30) : null,
      labelPrintedAt: status === "termine" ? at(d, "16:00") : null, ...opts,
    });
  };
  mkBatch("fumage_saumon", "Saumon fumé maison (Label Rouge d’Écosse)", 33, 6.2, "kg");
  mkBatch("foie_gras", "Foie gras de canard mi-cuit", 30, 3.5, "kg");
  mkBatch("terrine", "Terrine de campagne aux noisettes", 26, 2.4, "kg");
  mkBatch("conserve", "Confit d’oignons des Dombes", 24, 18, "piece");
  mkBatch("terrine", "Pâté en croûte volaille de Bresse et morilles", 19, 3.2, "kg");
  mkBatch("fumage_saumon", "Saumon fumé maison (Label Rouge d’Écosse)", 16, 7.8, "kg");
  mkBatch("foie_gras", "Foie gras de canard mi-cuit", 12, 4.2, "kg");
  mkBatch("terrine", "Terrine de carpe des Dombes", 9, 2, "kg", {}, [3.1, 72.4, 8.2]);
  mkBatch("preparation_base", "Fond de volaille", 5, 12, "l");
  mkBatch("terrine", "Terrine de campagne aux noisettes", 4, 2.4, "kg", {}, [3.4, 68.5, 7.9]); // cuisson insuffisante → non-conformité
  mkBatch("foie_gras", "Foie gras de canard mi-cuit (précommandes de Noël)", 2, 8.5, "kg", { forPickupDate: addDays(t, 16) });
  mkBatch("fumage_saumon", "Saumon fumé maison (précommandes de Noël)", 1, 12, "kg", { forPickupDate: addDays(t, 17) });
  mkBatch("fumage_saumon", "Saumon fumé maison (précommandes de Noël)", 0, 9.5, "kg", { forPickupDate: addDays(t, 18) });
  mkBatch("foie_gras", "Foie gras de canard mi-cuit (précommandes de Noël)", -7, 10, "kg", { status: "planifie", forPickupDate: addDays(t, 17) });
  mkBatch("fumage_saumon", "Saumon fumé maison (précommandes de Noël)", -9, 14, "kg", { status: "planifie", forPickupDate: addDays(t, 18) });
  batches.reverse();

  // ---- Étiquettes imprimées
  const labels: ProductionLabel[] = [];
  for (const b of batches.filter((b) => b.status === "termine" && b.dlc && b.dlc >= addDays(t, -10))) {
    const allergens: AllergenCode[] = b.kind === "fumage_saumon" ? ["poissons"] : b.kind === "terrine" ? (b.name.includes("croûte") ? ["gluten", "oeufs", "lait", "celeri"] : b.name.includes("noisettes") ? ["fruits_coque", "oeufs"] : ["poissons", "oeufs"]) : b.kind === "foie_gras" ? ["sulfites"] : b.kind === "preparation_base" ? ["celeri"] : [];
    labels.push({
      id: uid(), batchId: b.id, productName: b.name, lotNumber: b.lotNumber, producedAt: b.producedAt!, dlc: b.dlc!, openedAt: null,
      storage: BATCH_KINDS[b.kind].storage, allergens, printedBy: STAFF.second, printedAt: b.labelPrintedAt ?? b.producedAt!,
    });
  }
  const quick: [string, number, AllergenCode[]][] = [["Sauce vierge", 2, []], ["Beurre blanc", 1, ["lait"]], ["Crème anglaise", 2, ["lait", "oeufs"]], ["Pâte sablée", 3, ["gluten", "lait", "oeufs"]], ["Vinaigrette maison", 5, ["moutarde"]]];
  quick.forEach(([name, days, allergens], k) => {
    const d = addDays(t, -(k % 3));
    labels.push({ id: uid(), batchId: null, productName: name, lotNumber: `PRE-${d.slice(2).replace(/-/g, "")}-${k + 1}`, producedAt: at(d, "10:30"), dlc: addDays(d, days), openedAt: null, storage: "0 à 4 °C", allergens, printedBy: pick([STAFF.second, STAFF.patissier, STAFF.commis]), printedAt: at(d, "10:35") });
  });
  labels.sort((a, b) => b.printedAt.localeCompare(a.printedAt));

  // ---- Non-conformités
  const ncs: NonConformity[] = [];
  for (const l of temps.filter((l) => !l.compliant)) {
    const e = equipment.find((q) => q.id === l.equipmentId)!;
    ncs.push({
      id: uid(), occurredAt: l.recordedAt, category: "temperature", description: `${e.name} : ${String(l.temperatureC).replace(".", ",")} °C relevés (${l.moment})`, severity: "majeure",
      correctiveAction: l.correctiveAction, preventiveAction: e.kind === "chambre_froide_positive" ? "Rappel au personnel, contrôle du joint chaque lundi" : "Ne plus surcharger la saladette, maintenance planifiée",
      status: "cloturee", reportedBy: l.recordedBy, closedAt: new Date(Date.parse(l.recordedAt) + 86_400_000).toISOString(), closedBy: STAFF.chef,
    });
  }
  const badTerrine = batches.find((b) => b.checks.some((c) => !c.ok));
  if (badTerrine) {
    ncs.push({
      id: uid(), occurredAt: badTerrine.checks.find((c) => !c.ok)!.at, category: "production",
      description: `${badTerrine.name} (lot ${badTerrine.lotNumber}) : cuisson à 68,5 °C à cœur (cible ≥ 70 °C)`, severity: "majeure",
      correctiveAction: "Remise au four jusqu’à 72 °C à cœur, nouveau contrôle conforme.", preventiveAction: "Sonde de cuisson recalibrée",
      status: "en_cours", reportedBy: STAFF.second, closedAt: null,
    });
  }
  ncs.push(
    {
      id: uid(), occurredAt: at(addDays(t, -2), "07:40"), category: "reception", description: "Livraison Marée des Dombes : bac de sandre à 5,8 °C à cœur (max 2 °C)", severity: "majeure",
      correctiveAction: "Lot refusé et rendu au livreur, avoir demandé.", status: "en_cours", reportedBy: STAFF.second, closedAt: null,
    },
    {
      id: uid(), occurredAt: at(addDays(t, -14), "15:30"), category: "nuisibles", description: "Traces de rongeurs derrière le local déchets", severity: "critique",
      correctiveAction: "Intervention de la société de dératisation sous 24 h, nettoyage complet.", preventiveAction: "Bas de porte posé, contrat d’intervention mensuel",
      status: "cloturee", reportedBy: STAFF.plonge, closedAt: at(addDays(t, -12), "10:00"), closedBy: "Laurent Mercier",
    },
    {
      id: uid(), occurredAt: at(addDays(t, -1), "12:50"), category: "allergene", description: "Fiche allergènes de la suggestion du jour (velouté de châtaignes) non mise à jour : lait manquant", severity: "mineure",
      correctiveAction: "Fiche corrigée dans la carte, équipe de salle informée.", status: "ouverte", reportedBy: STAFF.salle, closedAt: null,
    },
  );
  ncs.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  return { seeded: true, equipment, temps, tasks, cleaning, oil, batches, labels, ncs };
}

/** recordTemperature + déclenchement de l'automatisation n8n correspondante. */
export async function recordTemperature(input: { equipmentId: string; moment: Moment; temperatureC: number; correctiveAction?: string }, user: SessionUser) {
  const res = await recordTemperatureImpl(input, user);
  if (!res.compliant) {
    const eq = (await getHygiene()).equipment.find((e) => e.id === input.equipmentId);
    fireAutomation("haccp.alert", { kind: "temperature", equipment: eq?.name ?? input.equipmentId, temperatureC: input.temperatureC, minC: eq?.minC ?? null, maxC: eq?.maxC ?? null, moment: input.moment, correctiveAction: input.correctiveAction ?? null, recordedBy: user.fullName });
  }
  return res;
}
