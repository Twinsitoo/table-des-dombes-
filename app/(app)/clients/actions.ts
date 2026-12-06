"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import { addLoyalty, createGiftCard, redeemGiftCard, replyReview, saveCustomer } from "@/lib/data/clients";
import { ALLERGENS } from "@/lib/constants/allergens";
import type { GiftCard } from "@/lib/clients/engine";
import { uuid } from "@/lib/salle/schemas";

export type ActionResult<T = string> = { ok: true; id?: string; data?: T } | { ok: false; error: string };

async function run<T>(fn: () => Promise<string | void | { data: T }>): Promise<ActionResult<T>> {
  try {
    const out = await fn();
    revalidatePath("/clients");
    if (out && typeof out === "object") return { ok: true, data: out.data };
    return { ok: true, id: out ?? undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");
const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const codes = ALLERGENS.map((a) => a.code) as [string, ...string[]];

const customerSchema = z.object({
  id: uuid.optional(),
  firstName: z.string().trim().min(1, "Prénom requis").max(60),
  lastName: z.string().trim().min(1, "Nom requis").max(60),
  email: z.union([z.email("Email invalide"), z.literal("")]).optional().transform((v) => v || undefined),
  phone: opt(30), company: opt(80), birthday: date.nullable(),
  importantDates: z.array(z.object({ label: z.string().trim().min(1).max(60), date })).max(10),
  allergies: z.array(z.enum(codes)), allergyNotes: opt(300), preferences: opt(500), internalNotes: opt(1000),
  tags: z.array(z.string().trim().min(1).max(30)).max(12), marketingOptIn: z.boolean(), smsOptIn: z.boolean(),
});

export async function customerAction(input: z.input<typeof customerSchema>) {
  return run(async () => {
    const user = await assertRole("gerant", "manager", "serveur");
    const v = customerSchema.parse(input);
    if (!v.email && !v.phone) throw new Error("Indiquez au moins un email ou un téléphone.");
    return saveCustomer(v as Parameters<typeof saveCustomer>[0], user);
  });
}

export async function loyaltyAction(customerId: string, points: number, reason: string) {
  return run(async () => {
    const user = await assertRole("gerant", "manager", "serveur");
    await addLoyalty(uuid.parse(customerId), z.number().int().min(-10_000).max(10_000).refine((n) => n !== 0, "Nombre de points nul").parse(points), z.string().trim().min(2).max(80).parse(reason), user);
  });
}

export async function giftCardAction(input: { kind: string; amountCents: number | null; setMenuId: string | null; covers: number | null; purchaserName?: string; beneficiaryName?: string; message?: string; expiresOn: string }) {
  return run<GiftCard>(async () => {
    const user = await assertRole("gerant", "manager");
    const v = z.object({
      kind: z.enum(["montant", "menu"]), amountCents: z.number().int().min(1000, "10 € minimum").max(100_000).nullable(), setMenuId: uuid.nullable(),
      covers: z.number().int().min(1).max(12).nullable(), purchaserName: opt(80), beneficiaryName: opt(80), message: opt(200), expiresOn: date,
    }).parse(input);
    if (v.kind === "montant" && !v.amountCents) throw new Error("Indiquez le montant.");
    if (v.kind === "menu" && !v.setMenuId) throw new Error("Choisissez le menu offert.");
    return { data: await createGiftCard(v, user) };
  });
}

export async function redeemAction(code: string, amountCents: number | null) {
  return run(async () => {
    await assertRole("gerant", "manager", "serveur");
    await redeemGiftCard(z.string().trim().min(6, "Code invalide").max(20).parse(code), amountCents == null ? null : z.number().int().positive().parse(amountCents));
  });
}

export async function replyAction(id: string, reply: string) {
  return run(async () => replyReview(uuid.parse(id), z.string().trim().min(10, "Réponse trop courte").max(3000).parse(reply), await assertRole("gerant", "manager")));
}
