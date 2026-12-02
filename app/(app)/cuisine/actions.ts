"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import { setTicketsStatus } from "@/lib/data/salle";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Bons cuisine : lancer, prêt, envoyé (servi) ou rappel. Chef, manager, gérant. */
export async function ticketStatusAction(ids: string[], status: string): Promise<ActionResult> {
  try {
    await assertRole("gerant", "manager", "chef");
    await setTicketsStatus(
      z.array(z.guid()).min(1).max(100).parse(ids),
      z.enum(["recu", "en_preparation", "pret", "servi"]).parse(status),
    );
    revalidatePath("/cuisine");
    revalidatePath("/salle", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}
