"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import { AUTOMATIONS, AUTOMATION_BY_KEY, type AutomationKey } from "@/lib/automations/catalog";
import { setAutomationEnabled, triggerAutomation } from "@/lib/automations/run";
import { runScheduled } from "@/lib/automations/jobs";

export type ActionResult<T = string> = { ok: true; data?: T } | { ok: false; error: string };

const keySchema = z.enum(AUTOMATIONS.map((a) => a.key) as [AutomationKey, ...AutomationKey[]]);

export async function toggleAction(key: string, enabled: boolean): Promise<ActionResult> {
  try {
    await assertRole("gerant");
    await setAutomationEnabled(keySchema.parse(key), enabled);
    revalidatePath("/automatisations");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Erreur" };
  }
}

/** Exécution manuelle : tâche planifiée avec les données du jour, ou envoi de l'exemple pour un événement. */
export async function runNowAction(key: string): Promise<ActionResult<string>> {
  try {
    await assertRole("gerant");
    const k = keySchema.parse(key);
    const def = AUTOMATION_BY_KEY[k];
    const res = def.type === "schedule"
      ? await runScheduled(k, { withData: true, force: true })
      : await triggerAutomation(k, { ...def.sample, test: true }, { force: true });
    revalidatePath("/automatisations");
    if (res.status === "nothing") return { ok: true, data: "Rien à envoyer aujourd’hui pour cette tâche." };
    if (res.status === "error") return { ok: false, error: ("error" in res && res.error) || "Échec de l’appel n8n" };
    if (res.status === "skipped") return { ok: true, data: `Ignorée : URL du webhook (${def.env}) non renseignée.` };
    return { ok: true, data: "simulated" in res && res.simulated ? "Exécution simulée (mode démo) ajoutée au journal." : "Webhook n8n appelé avec succès." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Erreur" };
  }
}
