"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import {
  addBatchCheck, checkCleaning, createBatch, createLabel, finishBatch, logOil, recordTemperature, saveCleaningTask, saveEquipment, saveNonConformity,
} from "@/lib/data/hygiene";
import { ALLERGENS } from "@/lib/constants/allergens";
import { uuid } from "@/lib/salle/schemas";

export type ActionResult<T = string> = { ok: true; id?: string; data?: T } | { ok: false; error: string };

async function run<T>(fn: () => Promise<string | void | { data: T }>): Promise<ActionResult<T>> {
  try {
    const out = await fn();
    revalidatePath("/hygiene");
    revalidatePath("/dashboard");
    if (out && typeof out === "object") return { ok: true, data: out.data };
    return { ok: true, id: out ?? undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const ALL = ["gerant", "manager", "chef", "commis"] as const;
const LEAD = ["gerant", "manager", "chef"] as const;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");
const temp = z.number({ error: "Température invalide" }).min(-40, "Température invalide").max(250, "Température invalide");
const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);

export async function temperatureAction(input: { equipmentId: string; moment: string; temperatureC: number; correctiveAction?: string }) {
  return run<{ compliant: boolean }>(async () => {
    const user = await assertRole(...ALL);
    const v = z.object({ equipmentId: uuid, moment: z.enum(["matin", "soir", "ponctuel"]), temperatureC: temp, correctiveAction: text(400) }).parse(input);
    return { data: await recordTemperature(v, user) };
  });
}

export async function equipmentAction(input: { id?: string; name: string; kind: string; minC: number | null; maxC: number | null; checksPerDay: number; location?: string; active: boolean }) {
  return run(async () => {
    const user = await assertRole("gerant", "chef");
    const v = z.object({
      id: uuid.optional(), name: z.string().trim().min(2, "Nom requis").max(80),
      kind: z.enum(["chambre_froide_positive", "chambre_froide_negative", "frigo", "congelateur", "vitrine", "cellule_refroidissement", "friteuse", "autre"]),
      minC: temp.nullable(), maxC: temp.nullable(), checksPerDay: z.number().int().min(0).max(4), location: text(80), active: z.boolean(),
    }).parse(input);
    if (v.minC != null && v.maxC != null && v.minC > v.maxC) throw new Error("La température minimale dépasse la maximale.");
    await saveEquipment(v, user);
  });
}

export async function cleaningAction(taskId: string, note?: string) {
  return run(async () => checkCleaning(uuid.parse(taskId), text(200).parse(note), await assertRole("gerant", "manager", "chef", "commis", "serveur")));
}

export async function cleaningTaskAction(input: { id?: string; name: string; area: string; frequency: string; assignedPosition?: string; product?: string; method?: string; weekday?: number | null; active: boolean }) {
  return run(async () => {
    const user = await assertRole(...LEAD);
    const v = z.object({
      id: uuid.optional(), name: z.string().trim().min(2, "Nom requis").max(80), area: z.string().trim().min(2, "Zone requise").max(40),
      frequency: z.enum(["apres_service", "quotidien", "hebdomadaire", "mensuel"]), assignedPosition: text(40), product: text(120), method: text(300),
      weekday: z.number().int().min(1).max(7).nullable().optional(), active: z.boolean(),
    }).parse(input);
    await saveCleaningTask(v, user);
  });
}

export async function oilAction(input: { equipmentId: string | null; polarPct: number | null; action: string }) {
  return run(async () => {
    const user = await assertRole(...ALL);
    const v = z.object({ equipmentId: uuid.nullable(), polarPct: z.number().min(0).max(60).nullable(), action: z.enum(["controle", "filtrage", "changement"]) }).parse(input);
    await logOil(v, user);
  });
}

export async function batchAction(input: { kind: string; name: string; quantity: number; unit: string; plannedFor: string; forPickupDate?: string | null; notes?: string }) {
  return run(async () => {
    const user = await assertRole(...LEAD);
    const v = z.object({
      kind: z.enum(["fumage_saumon", "foie_gras", "terrine", "conserve", "preparation_base", "autre"]), name: z.string().trim().max(120),
      quantity: z.number().positive("Quantité requise").max(10_000), unit: z.enum(["kg", "g", "l", "piece", "portion"]), plannedFor: date,
      forPickupDate: date.nullable().optional(), notes: text(300),
    }).parse(input);
    return createBatch(v, user);
  });
}

export async function batchCheckAction(batchId: string, input: { step: string; tempC: number | null; note?: string }) {
  return run<boolean>(async () => {
    const user = await assertRole(...ALL);
    const v = z.object({ step: z.string().trim().min(2).max(80), tempC: temp.nullable(), note: text(300) }).parse(input);
    return { data: await addBatchCheck(uuid.parse(batchId), v, user) };
  });
}

export async function finishBatchAction(batchId: string, input: { status: string; dlc: string | null; coolingStartC: number | null; coolingEndC: number | null; coolingMinutes: number | null }) {
  return run(async () => {
    await assertRole(...LEAD);
    const v = z.object({
      status: z.enum(["termine", "jete"]), dlc: date.nullable(), coolingStartC: temp.nullable(), coolingEndC: temp.nullable(), coolingMinutes: z.number().int().min(0).max(1440).nullable(),
    }).parse(input);
    if (v.status === "termine" && !v.dlc) throw new Error("Indiquez la DLC du lot.");
    await finishBatch(uuid.parse(batchId), v);
  });
}

const allergenCodes = ALLERGENS.map((a) => a.code) as [string, ...string[]];

export async function labelAction(input: { batchId: string | null; productName: string; lotNumber: string; producedAt: string; dlc: string; storage: string; allergens: string[]; opened: boolean }) {
  return run<{ id: string }>(async () => {
    const user = await assertRole(...ALL);
    const v = z.object({
      batchId: uuid.nullable(), productName: z.string().trim().min(2, "Produit requis").max(120), lotNumber: z.string().trim().min(1, "Numéro de lot requis").max(40),
      producedAt: z.iso.datetime({ offset: true }), dlc: date, storage: z.string().trim().max(60), allergens: z.array(z.enum(allergenCodes)), opened: z.boolean(),
    }).parse(input);
    const l = await createLabel(v as Parameters<typeof createLabel>[0], user);
    return { data: { id: l.id } };
  });
}

export async function ncAction(input: { id?: string; category: string; description: string; severity: string; correctiveAction?: string; preventiveAction?: string; status: string }) {
  return run(async () => {
    const user = await assertRole(...ALL);
    const v = z.object({
      id: uuid.optional(), category: z.enum(["temperature", "reception", "nettoyage", "dlc", "nuisibles", "production", "allergene", "autre"]),
      description: z.string().trim().min(5, "Décrivez la non-conformité").max(500), severity: z.enum(["mineure", "majeure", "critique"]),
      correctiveAction: text(500), preventiveAction: text(500), status: z.enum(["ouverte", "en_cours", "cloturee"]),
    }).parse(input);
    if (v.status === "cloturee" && !v.correctiveAction) throw new Error("Indiquez l’action corrective avant de clôturer.");
    await saveNonConformity(v, user);
  });
}
