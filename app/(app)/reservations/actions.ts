"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import {
  addToWaitlist, createReservation, getAvailability, getReservation, getReservationSettings, setCardHold, setReservationStatus,
  updateReservation, updateWaitlist,
} from "@/lib/data/reservations";
import { allergen, text, uuid } from "@/lib/salle/schemas";
import { appUrl, createCardHoldSession, stripeEnabled } from "@/lib/payments/stripe";
import { noShowFee, type AvailabilitySlot, type ReservationStatus } from "@/lib/reservations/engine";
import { formatCents } from "@/lib/format";
import type { AllergenCode } from "@/lib/constants/allergens";

export type ActionResult = { ok: true; id?: string; url?: string } | { ok: false; error: string };

async function run(fn: () => Promise<string | void | { id?: string; url?: string }>): Promise<ActionResult> {
  try {
    const r = await fn();
    revalidatePath("/reservations", "layout");
    revalidatePath("/salle", "layout");
    return { ok: true, ...(typeof r === "string" ? { id: r } : (r ?? {})) };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const FRONT = ["gerant", "manager", "serveur"] as const;
const phone = z.string().trim().max(30).regex(/^[+\d\s().-]*$/, "Numéro de téléphone invalide").optional();
const email = z.union([z.literal(""), z.email("Adresse email invalide")]).optional();
const STATUSES = ["en_attente", "confirmee", "arrivee", "installee", "terminee", "no_show", "annulee"] as const;

const reservationSchema = z.object({
  startsAt: z.iso.datetime({ offset: true }),
  adults: z.number().int().min(1, "Au moins un adulte").max(80),
  children: z.number().int().min(0).max(40),
  guestName: z.string().trim().min(2, "Nom du client requis").max(80),
  guestPhone: phone,
  guestEmail: email,
  allergies: z.array(allergen).max(14),
  allergyNotes: text(200),
  occasion: text(80),
  notes: text(300),
  internalNotes: text(300),
  tableIds: z.array(uuid).max(6),
  source: z.enum(["telephone", "sans_rdv", "en_ligne", "widget", "thefork", "autre"]),
});

const clean = (v: z.infer<typeof reservationSchema>) => ({
  ...v,
  guestPhone: v.guestPhone || undefined,
  guestEmail: v.guestEmail || undefined,
  allergies: v.allergies as AllergenCode[],
});

export async function availabilityAction(date: string, partySize: number, excludeId?: string): Promise<AvailabilitySlot[]> {
  await assertRole(...FRONT);
  return getAvailability(z.iso.date().parse(date), z.number().int().min(1).max(80).parse(partySize), {
    publicView: false,
    excludeId: excludeId ? uuid.parse(excludeId) : undefined,
  });
}

export async function createReservationAction(input: z.input<typeof reservationSchema>, force = false) {
  return run(async () => {
    const user = await assertRole(...FRONT);
    const v = clean(reservationSchema.parse(input));
    const r = await createReservation(v, user, { force });
    // Sans rendez-vous : la table est ouverte en salle tout de suite
    if (v.source === "sans_rdv" && v.tableIds.length) {
      const orderId = await setReservationStatus(r.id, "installee", user);
      return { id: r.id, url: orderId ? `/salle/commande/${orderId}` : undefined };
    }
    return r.id;
  });
}

export async function updateReservationAction(id: string, input: z.input<typeof reservationSchema>, force = false) {
  return run(async () => {
    await assertRole(...FRONT);
    const { source: _source, ...patch } = clean(reservationSchema.parse(input));
    void _source;
    await updateReservation(uuid.parse(id), patch, { force });
  });
}

export async function setStatusAction(id: string, status: ReservationStatus, reason?: string) {
  return run(async () => {
    const user = await assertRole(...FRONT);
    const orderId = await setReservationStatus(uuid.parse(id), z.enum(STATUSES).parse(status), user, reason ? z.string().max(200).parse(reason) : undefined);
    return orderId ?? undefined;
  });
}

/** Lien d'empreinte bancaire (Stripe, mode setup) à envoyer au client d'un groupe. */
export async function cardHoldLinkAction(id: string) {
  return run(async () => {
    await assertRole("gerant", "manager", "serveur");
    const r = (await getReservation(uuid.parse(id))) ?? (() => { throw new Error("Réservation introuvable."); })();
    if (!stripeEnabled()) {
      await setCardHold(r.id, "demandee");
      throw new Error("Stripe n'est pas configuré : l'empreinte ne peut pas être demandée en ligne (clé STRIPE_SECRET_KEY absente).");
    }
    const settings = await getReservationSettings();
    const back = `${appUrl()}/reserver/confirmation/${r.confirmToken}`;
    const session = await createCardHoldSession({
      email: r.guestEmail,
      description: `Garantie de votre réservation de ${r.partySize} personnes. Aucun débit aujourd'hui ; en cas d'absence sans annulation ${settings.noShow.cancelHours} h avant, ${formatCents(noShowFee(r.partySize, settings.noShow))} pourront être prélevés.`,
      successUrl: `${back}?empreinte=ok`,
      cancelUrl: `${back}?empreinte=annule`,
      metadata: { kind: "reservation", id: r.id },
    });
    await setCardHold(r.id, "demandee", { paymentLink: session.url });
    return { id: r.id, url: session.url };
  });
}

const waitlistSchema = z.object({
  guestName: z.string().trim().min(2, "Nom requis").max(80),
  guestPhone: phone,
  partySize: z.number().int().min(1).max(40),
  desiredDate: z.iso.date(),
  service: z.enum(["midi", "soir"]),
  desiredTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  notes: text(200),
});

export async function addWaitlistAction(input: z.input<typeof waitlistSchema>) {
  return run(async () => {
    const user = await assertRole(...FRONT);
    const v = waitlistSchema.parse(input);
    await addToWaitlist({ ...v, guestPhone: v.guestPhone || undefined }, user);
  });
}

export async function waitlistStatusAction(id: string, status: "prevenu" | "converti" | "expire" | "annule", reservationId?: string) {
  return run(async () => {
    await assertRole(...FRONT);
    await updateWaitlist(uuid.parse(id), z.enum(["prevenu", "converti", "expire", "annule"]).parse(status), reservationId ? uuid.parse(reservationId) : undefined);
  });
}
