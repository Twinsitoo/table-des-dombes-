"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import {
  clockWithPin, copyPreviousWeek, correctEntry, deleteShift, publishWeek, requestAbsence, saveEmployee, saveShift, saveTips, setAbsenceStatus,
} from "@/lib/data/personnel";
import { uuid } from "@/lib/salle/schemas";

export type ActionResult<T = string> = { ok: true; id?: string; data?: T } | { ok: false; error: string };

async function run<T>(fn: () => Promise<string | void | { data: T }>): Promise<ActionResult<T>> {
  try {
    const out = await fn();
    revalidatePath("/personnel");
    revalidatePath("/dashboard");
    if (out && typeof out === "object") return { ok: true, data: out.data };
    return { ok: true, id: out ?? undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const PLAN = ["gerant", "manager", "chef"] as const;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure invalide");

const shiftSchema = z.object({
  id: uuid.optional(), employeeId: uuid, day: date, service: z.enum(["midi", "soir"]).nullable(), start: hhmm, end: hhmm,
  breakMinutes: z.number().int().min(0).max(180), roleLabel: z.string().trim().max(40).optional(), notes: z.string().trim().max(200).optional(),
});

export async function saveShiftAction(input: z.input<typeof shiftSchema>) {
  return run(async () => saveShift(shiftSchema.parse(input), await assertRole(...PLAN)));
}

export async function deleteShiftAction(id: string) {
  return run(async () => {
    await assertRole(...PLAN);
    await deleteShift(uuid.parse(id));
  });
}

export async function copyWeekAction(monday: string) {
  return run<number>(async () => ({ data: await copyPreviousWeek(date.parse(monday), await assertRole(...PLAN)) }));
}

export async function publishWeekAction(monday: string) {
  return run<number>(async () => {
    await assertRole(...PLAN);
    return { data: await publishWeek(date.parse(monday)) };
  });
}

/** Badgeuse : toute session de l'établissement (tablette commune) peut pointer avec un code PIN. */
export async function clockAction(pin: string) {
  return run<{ employee: string; action: "in" | "out"; at: string }>(async () => {
    const user = await assertRole("gerant", "manager", "serveur", "chef", "commis");
    return { data: await clockWithPin(z.string().regex(/^\d{4,6}$/, "Code PIN à 4 à 6 chiffres").parse(pin), user) };
  });
}

export async function correctEntryAction(input: { id?: string; employeeId: string; clockIn: string; clockOut: string | null; breakMinutes: number; note?: string }) {
  return run(async () => {
    const user = await assertRole("gerant", "manager");
    const v = z.object({
      id: uuid.optional(), employeeId: uuid, clockIn: z.iso.datetime({ offset: true }), clockOut: z.iso.datetime({ offset: true }).nullable(),
      breakMinutes: z.number().int().min(0).max(240), note: z.string().trim().max(200).optional(),
    }).parse(input);
    if (v.clockOut && v.clockOut <= v.clockIn) throw new Error("La sortie doit suivre l'entrée.");
    await correctEntry(v, user);
  });
}

export async function absenceAction(input: { employeeId: string; type: string; startsOn: string; endsOn: string; halfDay: boolean; note?: string }) {
  return run(async () => {
    const user = await assertRole(...PLAN);
    const v = z.object({
      employeeId: uuid, type: z.enum(["conges_payes", "repos", "maladie", "accident_travail", "formation", "sans_solde", "autre"]),
      startsOn: date, endsOn: date, halfDay: z.boolean(), note: z.string().trim().max(200).optional(),
    }).parse(input);
    await requestAbsence(v, user);
  });
}

export async function absenceStatusAction(id: string, status: "validee" | "refusee") {
  return run(async () => setAbsenceStatus(uuid.parse(id), z.enum(["validee", "refusee"]).parse(status), await assertRole("gerant", "manager")));
}

const employeeSchema = z.object({
  id: uuid.optional(),
  firstName: z.string().trim().min(1, "Prénom requis").max(60),
  lastName: z.string().trim().min(1, "Nom requis").max(60),
  position: z.enum(["gerant", "chef", "second", "cuisinier", "patissier", "commis", "plongeur", "maitre_hotel", "serveur", "barman", "apprenti", "extra"]),
  department: z.enum(["salle", "cuisine", "direction"]),
  email: z.union([z.email("Email invalide"), z.literal("")]).optional().transform((v) => v || undefined),
  phone: z.string().trim().max(30).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  weeklyHours: z.number().min(1).max(48),
  hiredOn: date.nullable(),
  active: z.boolean().optional(),
  pin: z.union([z.string().regex(/^\d{4,6}$/, "Code PIN à 4 à 6 chiffres"), z.literal("")]).optional().transform((v) => v || undefined),
  contract: z.object({
    type: z.enum(["cdi", "cdd", "extra", "apprentissage", "stage", "saisonnier"]),
    hourlyRateCents: z.number().int().min(0).max(20_000),
    chargesRate: z.number().min(0).max(1),
    startsOn: date,
    endsOn: date.nullable(),
    level: z.string().trim().max(40).optional(),
  }),
});

export async function saveEmployeeAction(input: z.input<typeof employeeSchema>) {
  return run(async () => saveEmployee(employeeSchema.parse(input), await assertRole("gerant")));
}

export async function tipsAction(input: { periodStart: string; periodEnd: string; totalCents: number; method: "heures" | "egal" }) {
  return run(async () => {
    const user = await assertRole("gerant", "manager");
    const v = z.object({ periodStart: date, periodEnd: date, totalCents: z.number().int().min(1, "Montant nul").max(10_000_000), method: z.enum(["heures", "egal"]) }).parse(input);
    await saveTips(v, user);
  });
}
