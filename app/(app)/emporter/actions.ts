"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import { createPreorder, createTakeawayOrder, handOver, takeawayStep, updatePreorder } from "@/lib/data/emporter";
import { allergen, lineSchema, text, uuid } from "@/lib/salle/schemas";
import type { AllergenCode } from "@/lib/constants/allergens";
import type { LineRequest } from "@/lib/salle/engine";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const id = await fn();
    revalidatePath("/emporter", "layout");
    revalidatePath("/cuisine", "layout");
    return { ok: true, id: id ?? undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const FRONT = ["gerant", "manager", "serveur"] as const;
const KITCHEN = ["gerant", "manager", "serveur", "chef"] as const;
const phone = z.string().trim().max(30).regex(/^[+\d\s().-]*$/, "Numéro de téléphone invalide").optional();
const email = z.union([z.literal(""), z.email("Adresse email invalide")]).optional();

const takeawaySchema = z.object({
  guestName: z.string().trim().min(2, "Nom du client requis").max(80),
  guestPhone: phone,
  guestEmail: email,
  pickupAt: z.iso.datetime({ offset: true }),
  notes: text(300),
  allergies: z.array(allergen).max(14),
  channel: z.enum(["telephone", "salle", "autre"]),
});

export async function createTakeawayAction(input: z.input<typeof takeawaySchema>, lines: LineRequest[] = []) {
  return run(async () => {
    const user = await assertRole(...FRONT);
    const v = takeawaySchema.parse(input);
    return createTakeawayOrder(
      { ...v, guestEmail: v.guestEmail || undefined, allergies: v.allergies as AllergenCode[] },
      z.array(lineSchema).max(40).parse(lines) as LineRequest[],
      user,
    );
  });
}

export async function takeawayStepAction(orderId: string, action: "accepter" | "lancer" | "prete" | "annuler") {
  return run(async () => {
    const user = await assertRole(...(action === "annuler" || action === "accepter" ? FRONT : KITCHEN));
    await takeawayStep(uuid.parse(orderId), z.enum(["accepter", "lancer", "prete", "annuler"]).parse(action), user);
  });
}

export async function handOverAction(orderId: string, posTicketRef: string | null) {
  return run(async () => {
    await assertRole(...FRONT);
    await handOver(uuid.parse(orderId), z.string().trim().max(40).nullable().parse(posTicketRef || null));
  });
}

const preorderSchema = z.object({
  guestName: z.string().trim().min(2, "Nom du client requis").max(80),
  guestPhone: phone,
  guestEmail: email,
  menuItemId: uuid,
  quantityG: z.number().int().min(100).max(20_000),
  pickupDate: z.iso.date(),
  pickupSlot: text(30),
  notes: text(300),
  depositPaid: z.boolean().optional(),
});

export async function createPreorderAction(input: z.input<typeof preorderSchema>) {
  return run(async () => {
    const user = await assertRole(...FRONT);
    const v = preorderSchema.parse(input);
    const p = await createPreorder({ ...v, guestEmail: v.guestEmail || undefined, channel: "telephone" }, user);
    return p.id;
  });
}

export async function updatePreorderAction(id: string, patch: { status?: string; depositPaid?: boolean; notes?: string }) {
  return run(async () => {
    const v = z
      .object({
        status: z.enum(["recue", "confirmee", "en_production", "prete", "recuperee", "annulee"]).optional(),
        depositPaid: z.boolean().optional(),
        notes: text(300),
      })
      .parse(patch);
    const kitchenOnly = v.status === "en_production" || v.status === "prete";
    await assertRole(...(kitchenOnly && v.depositPaid === undefined ? KITCHEN : FRONT));
    await updatePreorder(uuid.parse(id), v);
  });
}
