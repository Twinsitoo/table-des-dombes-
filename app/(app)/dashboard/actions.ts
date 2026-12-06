"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import { draftEmail, type Draft } from "@/lib/ai/draft";
import { getOrderTodos } from "@/lib/data/today-actions";
import { createPurchaseOrder, setPurchaseOrderStatus } from "@/lib/data/stocks";
import { setReservationStatus } from "@/lib/data/reservations";
import { remindInvoice, reconcileClosing } from "@/lib/data/billing";
import { replyReview } from "@/lib/data/clients";
import { triggerAutomation } from "@/lib/automations/run";
import { formatDate } from "@/lib/format";
import type { Role } from "@/lib/auth/roles";
import type { QuickTaskKind } from "@/lib/data/quick-tasks";
import { fireCourse, markServed, setTableState } from "@/lib/data/salle";
import { takeawayStep, updatePreorder } from "@/lib/data/emporter";
import { setItem86, setWeeklySpecialStatus } from "@/lib/data/carte";

export type ActionResult<T = string> = { ok: true; data?: T } | { ok: false; error: string };

const fail = (e: unknown): ActionResult<never> => ({ ok: false, error: e instanceof Error ? e.message : "Erreur" });

function refresh() {
  for (const p of ["/dashboard", "/stocks", "/reservations", "/facturation", "/clients", "/automatisations"]) revalidatePath(p);
}

/** Rédige (ou réécrit) l'email de commande d'un fournisseur avec Claude ; modèle intégré sans clé API. */
export async function draftSupplierEmailAction(supplierId: string): Promise<ActionResult<Draft>> {
  try {
    await assertRole("gerant", "manager", "chef");
    const todo = (await getOrderTodos()).find((o) => o.supplierId === z.string().parse(supplierId));
    if (!todo) throw new Error("Plus rien à commander chez ce fournisseur.");
    const instruction = `Rédige l'email de commande au fournisseur « ${todo.supplierName} »${todo.contactName ? ` (contact : ${todo.contactName})` : ""}.
Livraison souhaitée : ${todo.expectedOn ? formatDate(todo.expectedOn) : "prochaine tournée"}.
Articles (garde exactement ces quantités, une ligne par article) :
${todo.lines.map((l) => `- ${l.label} : ${l.qtyLabel} (${l.why})`).join("\n")}
Montant estimé : ${(todo.totalCents / 100).toFixed(2).replace(".", ",")} € HT.${todo.belowMinimum ? "\nLe minimum de commande n'est pas atteint : demande poliment s'il est possible de livrer quand même." : ""}
Demande de prévenir en cas d'indisponibilité ou de changement de prix. Court : 120 mots maximum.`;
    return { ok: true, data: await draftEmail(instruction, todo.draft) };
  } catch (e) {
    return fail(e);
  }
}

const sendSchema = z.array(z.object({ supplierId: z.string(), subject: z.string().min(1).max(200), body: z.string().min(1).max(5000), source: z.enum(["ia", "modele"]) })).min(1);

/** Crée les bons de commande, les marque envoyés et transmet les emails à n8n (un par fournisseur). */
export async function sendSupplierOrdersAction(input: z.infer<typeof sendSchema>): Promise<ActionResult<number>> {
  try {
    const user = await assertRole("gerant", "manager", "chef");
    const emails = sendSchema.parse(input);
    const todos = (await getOrderTodos());
    let sent = 0;
    for (const m of emails) {
      const todo = todos.find((o) => o.supplierId === m.supplierId);
      if (!todo) continue;
      const id = await createPurchaseOrder({
        supplierId: todo.supplierId, origin: "seuil_minimum", expectedOn: todo.expectedOn, notes: "Commande envoyée en 1 clic depuis l’accueil",
        lines: todo.lines.map((l) => ({ itemId: l.itemId, kind: l.kind, quantity: l.quantity, unit: l.unit, unitPriceCents: l.unitPriceCents })),
      }, user);
      await setPurchaseOrderStatus(id, "envoye", user, todo.email);
      await triggerAutomation("supplier.order", {
        purchaseOrderId: id, supplier: todo.supplierName, to: todo.email, subject: m.subject, body: m.body, draftedBy: m.source,
        totalCents: todo.totalCents, expectedOn: todo.expectedOn, lines: todo.lines.map((l) => ({ label: l.label, quantity: l.qtyLabel })),
      });
      sent++;
    }
    refresh();
    return { ok: true, data: sent };
  } catch (e) {
    return fail(e);
  }
}

const ids = z.array(z.string()).min(1).max(100);

export async function confirmReservationsAction(list: string[]): Promise<ActionResult<number>> {
  try {
    const user = await assertRole("gerant", "manager");
    let n = 0;
    for (const id of ids.parse(list)) {
      await setReservationStatus(id, "confirmee", user);
      n++;
    }
    refresh();
    return { ok: true, data: n };
  } catch (e) {
    return fail(e);
  }
}

export async function remindInvoicesAction(list: string[]): Promise<ActionResult<number>> {
  try {
    await assertRole("gerant");
    for (const id of ids.parse(list)) await remindInvoice(id);
    refresh();
    return { ok: true, data: list.length };
  } catch (e) {
    return fail(e);
  }
}

export async function publishRepliesAction(list: { id: string; reply: string }[]): Promise<ActionResult<number>> {
  try {
    const user = await assertRole("gerant", "manager");
    const parsed = z.array(z.object({ id: z.string(), reply: z.string().min(1).max(3000) })).min(1).max(50).parse(list);
    for (const r of parsed) await replyReview(r.id, r.reply, user);
    refresh();
    return { ok: true, data: parsed.length };
  } catch (e) {
    return fail(e);
  }
}

export async function reconcileClosingsAction(dates: string[]): Promise<ActionResult<number>> {
  try {
    await assertRole("gerant");
    const parsed = z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(31).parse(dates);
    for (const d of parsed) await reconcileClosing(d, true);
    refresh();
    return { ok: true, data: parsed.length };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ Tâches de page (salle, emporter, carte)
const TASK_ROLES: Record<QuickTaskKind, Role[]> = {
  "salle.fire": ["gerant", "manager", "serveur"],
  "salle.served": ["gerant", "manager", "serveur"],
  "salle.reset": ["gerant", "manager", "serveur"],
  "emporter.accept": ["gerant", "manager", "serveur", "chef"],
  "emporter.ready": ["gerant", "manager", "serveur", "chef"],
  "precommande.confirm": ["gerant", "manager", "chef"],
  "carte.publish": ["gerant", "manager", "chef"],
  "carte.restore": ["gerant", "manager", "chef"],
};

/** Exécute une tâche « en 1 clic » sur tous les éléments concernés. */
export async function quickTaskAction(kind: QuickTaskKind, list: string[]): Promise<ActionResult<number>> {
  try {
    const k = z.enum(Object.keys(TASK_ROLES) as [QuickTaskKind, ...QuickTaskKind[]]).parse(kind);
    const user = await assertRole(...TASK_ROLES[k]);
    const targets = ids.parse(list);
    for (const id of targets) {
      if (k === "salle.fire") await fireCourse(id, "all", user);
      else if (k === "salle.served") await markServed(id, "all");
      else if (k === "salle.reset") await setTableState(id, "libre");
      else if (k === "emporter.accept") await takeawayStep(id, "accepter", user);
      else if (k === "emporter.ready") await takeawayStep(id, "prete", user);
      else if (k === "precommande.confirm") await updatePreorder(id, { status: "confirmee" });
      else if (k === "carte.publish") await setWeeklySpecialStatus(id, "publiee");
      else await setItem86(id, false);
    }
    for (const p of ["/salle", "/emporter", "/carte", "/dashboard"]) revalidatePath(p, "layout");
    return { ok: true, data: targets.length };
  } catch (e) {
    return fail(e);
  }
}
