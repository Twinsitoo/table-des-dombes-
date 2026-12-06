"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import {
  countInventory, createPurchaseOrder, logWaste, receiveGoods, saveSupplier, setPurchaseOrderStatus, startInventory, updateStockSettings, validateInventory,
} from "@/lib/data/stocks";
import { uuid } from "@/lib/salle/schemas";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const id = await fn();
    revalidatePath("/stocks", "layout");
    revalidatePath("/dashboard");
    return { ok: true, id: id ?? undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const KITCHEN = ["gerant", "chef"] as const;
const ALL = ["gerant", "chef", "commis"] as const;
const kind = z.enum(["ingredient", "retail"]);
const unit = z.enum(["g", "kg", "ml", "cl", "l", "piece", "portion"]);
const qty = z.number().finite().min(0).max(100_000);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");

const poSchema = z.object({
  supplierId: uuid,
  origin: z.enum(["manuel", "seuil_minimum", "precommandes", "automatisation"]),
  expectedOn: date.nullable(),
  notes: z.string().trim().max(500).optional(),
  lines: z.array(z.object({ itemId: uuid, kind, quantity: qty.positive("Quantité nulle"), unit, unitPriceCents: z.number().int().min(0).max(10_000_000) })).min(1, "Bon de commande vide").max(80),
});

export async function createPoAction(input: z.input<typeof poSchema>) {
  return run(async () => createPurchaseOrder(poSchema.parse(input), await assertRole(...KITCHEN)));
}

export async function poStatusAction(id: string, status: "a_valider" | "envoye" | "annule", email?: string | null) {
  return run(async () => {
    const user = await assertRole(...KITCHEN);
    await setPurchaseOrderStatus(uuid.parse(id), z.enum(["a_valider", "envoye", "annule"]).parse(status), user, email ? z.email().parse(email) : null);
  });
}

const receiptSchema = z.object({
  supplierId: uuid,
  purchaseOrderId: uuid.nullable(),
  temperatureC: z.number().min(-40).max(40).nullable(),
  temperatureOk: z.boolean().nullable(),
  packagingOk: z.boolean(),
  hasPhoto: z.boolean(),
  notes: z.string().trim().max(500).optional(),
  lines: z.array(z.object({
    itemId: uuid, kind, unit, orderedQty: qty.nullable(), qty, unitPriceCents: z.number().int().min(0).max(10_000_000),
    expectedPriceCents: z.number().int().min(0).nullable(), lot: z.string().trim().max(40).optional(), dlc: date.optional(), ok: z.boolean(),
  })).min(1, "Aucune ligne reçue").max(80),
});

export async function receiveAction(input: z.input<typeof receiptSchema>) {
  return run(async () => receiveGoods(receiptSchema.parse(input), await assertRole(...ALL)));
}

export async function wasteAction(input: { itemId: string; kind: "ingredient" | "retail"; quantity: number; reason: string; note?: string }) {
  return run(async () => {
    const user = await assertRole(...ALL);
    const v = z.object({
      itemId: uuid, kind, quantity: qty.positive("Quantité nulle"),
      reason: z.enum(["dlc_depassee", "casse", "erreur_preparation", "retour_client", "surproduction", "qualite", "autre"]),
      note: z.string().trim().max(300).optional(),
    }).parse(input);
    await logWaste(v, user);
  });
}

export async function stockSettingsAction(k: "ingredient" | "retail", id: string, patch: { min?: number; zone?: string; supplierId?: string | null }) {
  return run(async () => {
    await assertRole(...KITCHEN);
    const v = z.object({ min: qty.optional(), zone: z.string().trim().min(1).max(60).optional(), supplierId: uuid.nullable().optional() }).parse(patch);
    await updateStockSettings(kind.parse(k), uuid.parse(id), v);
  });
}

export async function startInventoryAction(zone: string | null) {
  return run(async () => startInventory(zone ? z.string().trim().max(60).parse(zone) : null, await assertRole(...ALL)));
}

export async function countInventoryAction(id: string, counts: { itemId: string; counted: number | null }[]) {
  return run(async () => {
    const user = await assertRole(...ALL);
    await countInventory(uuid.parse(id), z.array(z.object({ itemId: uuid, counted: qty.nullable() })).max(500).parse(counts), user);
  });
}

export async function validateInventoryAction(id: string) {
  return run(async () => validateInventory(uuid.parse(id), await assertRole(...KITCHEN)));
}

const supplierSchema = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(2, "Nom requis").max(120),
  type: z.enum(["pisciculteur", "eleveur", "volailler", "maraicher", "fromager", "vigneron", "epicerie_fine", "grossiste", "boulanger", "boucher", "autre"]),
  isLocalProducer: z.boolean(),
  contactName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.union([z.email("Email invalide"), z.literal("")]).optional().transform((v) => v || undefined),
  city: z.string().trim().max(80).optional(),
  deliveryDays: z.array(z.number().int().min(1).max(7)).max(7),
  marketDays: z.string().trim().max(120).optional(),
  minOrderCents: z.number().int().min(0).max(10_000_000).optional(),
  labels: z.array(z.string().trim().min(1).max(60)).max(10),
  notes: z.string().trim().max(500).optional(),
});

export async function saveSupplierAction(input: z.input<typeof supplierSchema>) {
  return run(async () => saveSupplier(supplierSchema.parse(input), await assertRole(...KITCHEN)));
}
