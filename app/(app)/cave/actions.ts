"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import { moveWine, saveWine, updateOpenBottle } from "@/lib/data/cave";
import { uuid } from "@/lib/salle/schemas";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const id = await fn();
    revalidatePath("/cave");
    revalidatePath("/dashboard");
    return { ok: true, id: id ?? undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const MANAGE = ["gerant", "manager"] as const;
const SERVICE = ["gerant", "manager", "chef"] as const;
const cents = z.number().int().min(0).max(10_000_000);

const wineSchema = z.object({
  id: uuid.optional(),
  kind: z.enum(["vin", "champagne", "biere", "cidre", "spiritueux", "soft", "cafe_the"]),
  name: z.string().trim().min(2, "Nom requis").max(120),
  domain: z.string().trim().max(120).optional(),
  appellation: z.string().trim().max(120).optional(),
  region: z.string().trim().max(60).optional(),
  vintage: z.number().int().min(1900).max(2100).nullable().optional(),
  color: z.enum(["rouge", "blanc", "rose", "effervescent", "liquoreux", "orange"]).nullable().optional(),
  grapes: z.array(z.string().trim().min(1).max(40)).max(8),
  bottleCl: z.number().int().min(5).max(600),
  glassCl: z.number().int().min(2).max(50).nullable(),
  purchasePriceCents: cents,
  bottlePriceCents: cents.nullable(),
  glassPriceCents: cents.nullable(),
  takeawayPriceCents: cents.nullable(),
  supplierId: uuid.nullable(),
  minStock: z.number().int().min(0).max(2000),
  stock: z.number().int().min(0).max(5000).optional(),
  location: z.string().trim().max(60).optional(),
  description: z.string().trim().max(600).optional(),
  tastingNotes: z.string().trim().max(400).optional(),
  onList: z.boolean(),
  soldByGlass: z.boolean(),
  usedInMenuItemId: uuid.nullable(),
  pairings: z.array(uuid).max(12),
});

export async function saveWineAction(input: z.input<typeof wineSchema>) {
  return run(async () => saveWine(wineSchema.parse(input), await assertRole(...MANAGE)));
}

export async function wineMoveAction(wineId: string, type: "achat" | "vente_bouteille" | "ouverture_verre" | "perte" | "casse" | "inventaire", quantity: number, note?: string) {
  return run(async () => {
    const user = await assertRole(...SERVICE);
    const t = z.enum(["achat", "vente_bouteille", "ouverture_verre", "perte", "casse", "inventaire"]).parse(type);
    const q = z.number().int().min(-500).max(500).refine((n) => n !== 0, "Quantité nulle").parse(quantity);
    const signed = t === "achat" || t === "inventaire" ? q : -Math.abs(q);
    return moveWine(uuid.parse(wineId), t, signed, user, { note: note ? z.string().trim().max(200).parse(note) : undefined });
  });
}

export async function openBottleAction(movementId: string, patch: { served?: number; lost?: number; close?: boolean }) {
  return run(async () => {
    await assertRole(...SERVICE, "serveur");
    const v = z.object({ served: z.number().int().min(0).max(30).optional(), lost: z.number().int().min(0).max(30).optional(), close: z.boolean().optional() }).parse(patch);
    await updateOpenBottle(uuid.parse(movementId), v);
  });
}
