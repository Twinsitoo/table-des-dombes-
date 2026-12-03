"use server";

import { z } from "zod";
import { createOnlineReservation, getPublicAvailability, getReservationSettings, respondByToken, setCardHold } from "@/lib/data/reservations";
import { appUrl, createCardHoldSession, stripeEnabled } from "@/lib/payments/stripe";
import { cardHoldRequired, noShowFee, type AvailabilitySlot } from "@/lib/reservations/engine";
import { allergen, text } from "@/lib/salle/schemas";
import { formatCents } from "@/lib/format";
import type { AllergenCode } from "@/lib/constants/allergens";

export type PublicResult = { ok: true; redirect: string } | { ok: false; error: string };

/** Créneaux disponibles en temps réel pour une date et un nombre de personnes. */
export async function slotsAction(date: string, partySize: number): Promise<AvailabilitySlot[]> {
  const d = z.iso.date().parse(date);
  const n = z.number().int().min(1).max(40).parse(partySize);
  return (await getPublicAvailability(d, n)).filter((s) => s.available);
}

const schema = z.object({
  startsAt: z.iso.datetime({ offset: true }),
  adults: z.number().int().min(1, "Au moins un adulte.").max(30),
  children: z.number().int().min(0).max(20),
  guestName: z.string().trim().min(2, "Indiquez votre nom.").max(80),
  guestPhone: z.string().trim().min(8, "Indiquez un numéro de téléphone.").max(30).regex(/^[+\d\s().-]+$/, "Numéro de téléphone invalide."),
  guestEmail: z.union([z.literal(""), z.email("Adresse email invalide.")]).optional(),
  allergies: z.array(allergen).max(14),
  allergyNotes: text(200),
  occasion: text(80),
  notes: text(300),
  embed: z.boolean().optional(),
  /** Champ piège invisible : rempli uniquement par les robots. */
  website: z.string().max(0).optional(),
});

export async function reserveAction(input: z.input<typeof schema>): Promise<PublicResult> {
  try {
    const v = schema.parse(input);
    const r = await createOnlineReservation(
      {
        startsAt: v.startsAt, adults: v.adults, children: v.children, guestName: v.guestName, guestPhone: v.guestPhone,
        guestEmail: v.guestEmail || undefined, allergies: v.allergies as AllergenCode[], allergyNotes: v.allergyNotes,
        occasion: v.occasion, notes: v.notes,
      },
      v.embed ? "widget" : "en_ligne",
    );
    const confirm = `/reserver/confirmation/${r.confirmToken}`;
    const settings = await getReservationSettings();
    if (cardHoldRequired(r.partySize, settings.noShow) && stripeEnabled()) {
      const session = await createCardHoldSession({
        email: r.guestEmail,
        description: `Garantie de votre réservation de ${r.partySize} personnes. Aucun débit aujourd'hui ; en cas d'absence sans annulation ${settings.noShow.cancelHours} h avant, ${formatCents(noShowFee(r.partySize, settings.noShow))} pourront être prélevés.`,
        successUrl: `${appUrl()}${confirm}?empreinte=ok`,
        cancelUrl: `${appUrl()}${confirm}?empreinte=annule`,
        metadata: { kind: "reservation", id: r.id },
      });
      await setCardHold(r.id, "demandee", { paymentLink: session.url });
      return { ok: true, redirect: session.url };
    }
    return { ok: true, redirect: confirm };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof z.ZodError ? (e.issues[0]?.message ?? "Informations incomplètes.") : e instanceof Error ? e.message : "Une erreur est survenue.",
    };
  }
}

/** Lien du mail de confirmation / rappel J-1 : le client confirme ou annule sa venue. */
export async function respondAction(token: string, action: "confirmer" | "annuler"): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await respondByToken(z.guid().parse(token), z.enum(["confirmer", "annuler"]).parse(action));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error && !(e instanceof z.ZodError) ? e.message : "Lien invalide." };
  }
}
