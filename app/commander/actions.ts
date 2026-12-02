"use server";

import { z } from "zod";
import { getPublicCarte } from "@/lib/data/carte";
import { getServiceCalendar } from "@/lib/data/calendar";
import { createOnlinePreorder, createOnlineTakeawayOrder, getPublicOrder } from "@/lib/data/emporter";
import { buildCatalogue, type LineRequest, type PadCatalogue } from "@/lib/salle/engine";
import { serviceForPickup } from "@/lib/emporter/engine";
import { appUrl, createCheckoutSession, stripeEnabled } from "@/lib/payments/stripe";
import { allergen, lineSchema, text, uuid } from "@/lib/salle/schemas";
import type { AllergenCode } from "@/lib/constants/allergens";

export type PublicResult = { ok: true; redirect: string } | { ok: false; error: string };

const fail = (e: unknown): PublicResult => ({
  ok: false,
  error: e instanceof z.ZodError ? (e.issues[0]?.message ?? "Informations incomplètes.") : e instanceof Error ? e.message : "Une erreur est survenue.",
});

/** Catalogue à emporter valable pour un créneau de retrait (suggestions, menus et ruptures du jour). */
export async function catalogueAction(pickupAt: string): Promise<PadCatalogue | null> {
  const at = new Date(z.iso.datetime({ offset: true }).parse(pickupAt));
  const [carte, cal] = await Promise.all([getPublicCarte(), getServiceCalendar()]);
  return buildCatalogue(carte, { ...serviceForPickup(cal, at), mode: "emporter" });
}

const contact = {
  guestName: z.string().trim().min(2, "Indiquez votre nom.").max(80),
  guestPhone: z.string().trim().min(8, "Indiquez un numéro de téléphone.").max(30).regex(/^[+\d\s().-]+$/, "Numéro de téléphone invalide."),
  guestEmail: z.union([z.literal(""), z.email("Adresse email invalide.")]).optional(),
  notes: text(300),
  /** Champ piège invisible : rempli uniquement par les robots. */
  website: z.string().max(0).optional(),
};

const orderSchema = z.object({
  ...contact,
  pickupAt: z.iso.datetime({ offset: true }),
  allergies: z.array(allergen).max(14),
  lines: z.array(lineSchema).min(1, "Votre panier est vide.").max(30),
  pay: z.enum(["online", "pickup"]),
});

export async function placeOrderAction(input: z.input<typeof orderSchema>): Promise<PublicResult> {
  try {
    const v = orderSchema.parse(input);
    const id = await createOnlineTakeawayOrder(
      { guestName: v.guestName, guestPhone: v.guestPhone, guestEmail: v.guestEmail || undefined, pickupAt: v.pickupAt, notes: v.notes, allergies: v.allergies as AllergenCode[] },
      v.lines as LineRequest[],
    );
    const confirm = `/commander/confirmation/${id}`;
    if (v.pay === "online" && stripeEnabled()) {
      const res = await getPublicOrder(id);
      if (!res) throw new Error("Commande introuvable.");
      const session = await createCheckoutSession({
        amountCents: res.order.totalCents,
        name: `Commande à emporter n° ${res.order.number}`,
        description: res.order.items.map((i) => `${i.quantity}× ${i.label}`).join(", ").slice(0, 400),
        email: v.guestEmail || undefined,
        successUrl: `${appUrl()}${confirm}?paiement=ok`,
        cancelUrl: `${appUrl()}${confirm}?paiement=annule`,
        metadata: { kind: "order", id },
      });
      return { ok: true, redirect: session.url };
    }
    return { ok: true, redirect: confirm };
  } catch (e) {
    return fail(e);
  }
}

const preorderSchema = z.object({
  ...contact,
  menuItemId: uuid,
  quantityG: z.number().int().min(100).max(20_000),
  pickupDate: z.iso.date(),
  pickupSlot: text(30),
  pay: z.enum(["online", "pickup"]),
});

export async function placePreorderAction(input: z.input<typeof preorderSchema>): Promise<PublicResult> {
  try {
    const v = preorderSchema.parse(input);
    const p = await createOnlinePreorder({
      guestName: v.guestName, guestPhone: v.guestPhone, guestEmail: v.guestEmail || undefined, menuItemId: v.menuItemId,
      quantityG: v.quantityG, pickupDate: v.pickupDate, pickupSlot: v.pickupSlot, notes: v.notes,
    });
    const confirm = `/commander/precommande/${p.id}`;
    if (v.pay === "online" && stripeEnabled() && p.depositCents > 0) {
      const session = await createCheckoutSession({
        amountCents: p.depositCents,
        name: `Acompte — ${p.itemName}`,
        description: `${(p.quantityG / 1000).toLocaleString("fr-FR")} kg, retrait le ${p.pickupDate.split("-").reverse().join("/")}`,
        email: v.guestEmail || undefined,
        successUrl: `${appUrl()}${confirm}?paiement=ok`,
        cancelUrl: `${appUrl()}${confirm}?paiement=annule`,
        metadata: { kind: "preorder", id: p.id },
      });
      return { ok: true, redirect: session.url };
    }
    return { ok: true, redirect: confirm };
  } catch (e) {
    return fail(e);
  }
}
