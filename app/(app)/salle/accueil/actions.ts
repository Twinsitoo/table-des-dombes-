"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import { createReservation, seatReservation, setReservationStatus } from "@/lib/data/reservations";
import { setTableState } from "@/lib/data/salle";
import { allergen, uuid } from "@/lib/salle/schemas";
import type { AllergenCode } from "@/lib/constants/allergens";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const id = await fn();
    revalidatePath("/salle", "layout");
    revalidatePath("/reservations", "layout");
    return { ok: true, id: id ?? undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const FRONT = ["gerant", "manager", "serveur"] as const;

/** Client sans réservation : il rejoint la file « à installer ». */
export async function walkInAction(input: { name: string; partySize: number; allergies: string[] }) {
  return run(async () => {
    const user = await assertRole(...FRONT);
    const v = z.object({
      name: z.string().trim().max(80),
      partySize: z.number().int().min(1, "Au moins une personne").max(40),
      allergies: z.array(allergen).max(14),
    }).parse(input);
    const r = await createReservation(
      { startsAt: new Date().toISOString(), adults: v.partySize, children: 0, guestName: v.name || `Sans réservation (${v.partySize})`, allergies: v.allergies as AllergenCode[], tableIds: [], source: "sans_rdv" },
      user,
      { force: true },
    );
    return r.id;
  });
}

/** Client avec réservation qui se présente à l'accueil. */
export async function arrivedAction(reservationId: string) {
  return run(async () => {
    const user = await assertRole(...FRONT);
    await setReservationStatus(uuid.parse(reservationId), "arrivee", user);
  });
}

/** Installe un groupe sur une ou plusieurs tables : la commande s'ouvre en salle. */
export async function seatAction(reservationId: string, tableIds: string[]) {
  return run(async () => {
    const user = await assertRole(...FRONT);
    return seatReservation(uuid.parse(reservationId), z.array(uuid).min(1, "Choisissez une table").max(4).parse(tableIds), user);
  });
}

/** Le groupe repart sans être installé (attente trop longue…). */
export async function leftQueueAction(reservationId: string) {
  return run(async () => {
    const user = await assertRole(...FRONT);
    await setReservationStatus(uuid.parse(reservationId), "annulee", user, "Reparti sans être installé");
  });
}

export async function tableReadyAction(tableId: string) {
  return run(async () => {
    await assertRole(...FRONT);
    await setTableState(uuid.parse(tableId), "libre");
  });
}
