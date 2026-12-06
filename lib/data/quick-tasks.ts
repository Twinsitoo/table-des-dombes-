import "server-only";
import { getFloor } from "./salle";
import { getPreorders, getTakeawayOrders } from "./emporter";
import { getCarte } from "./carte";
import { getCave } from "./cave";
import { getPersonnel } from "./personnel";
import { getAutomations } from "@/lib/automations/run";
import { AUTOMATION_BY_KEY } from "@/lib/automations/catalog";
import { mondayOf } from "@/lib/dashboard/engine";
import { addDaysIso, parisParts } from "@/lib/menu/service";

/**
 * Tâches « en 1 clic » propres à une page (salle, emporter, carte, cave, équipe, automatisations).
 * Chaque tâche porte la liste des identifiants à traiter ; l'action serveur `quickTaskAction` les exécute.
 */
export type QuickTaskKind =
  | "salle.fire" | "salle.served" | "salle.reset"
  | "emporter.accept" | "emporter.ready" | "precommande.confirm"
  | "carte.publish" | "carte.restore"
  | "cave.reorder" | "cave.close"
  | "equipe.absences" | "equipe.publish"
  | "auto.retry";

export interface QuickTask {
  kind: QuickTaskKind;
  ids: string[];
  title: string;
  sub: string;
  cta: string;
}

const s = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

export async function getSalleTasks(): Promise<QuickTask[]> {
  const floor = await getFloor();
  const label = (tableId: string | null) => floor.tables.find((t) => t.id === tableId)?.label ?? "?";
  const live = (o: (typeof floor.orders)[number]) => o.items.filter((i) => !i.voidedAt);
  const toFire = floor.orders.filter((o) => live(o).some((i) => i.fireStatus === "en_attente"));
  const toServe = floor.orders.filter((o) => live(o).some((i) => i.fireStatus === "envoye"));
  const toReset = floor.tables.filter((t) => t.state === "a_debarrasser");
  const out: QuickTask[] = [];
  if (toFire.length) out.push({
    kind: "salle.fire", ids: toFire.map((o) => o.id), cta: "Envoyer",
    title: `Envoyer ${s(toFire.length, "commande")}`,
    sub: `En cuisine · tables ${toFire.map((o) => label(o.tableId)).join(", ")}`,
  });
  if (toServe.length) out.push({
    kind: "salle.served", ids: toServe.map((o) => o.id), cta: "Tout servi",
    title: `${s(toServe.length, "table")} servie${toServe.length > 1 ? "s" : ""}`,
    sub: `Tables ${toServe.map((o) => label(o.tableId)).join(", ")}`,
  });
  if (toReset.length) out.push({
    kind: "salle.reset", ids: toReset.map((t) => t.id), cta: "Dresser",
    title: `Dresser ${s(toReset.length, "table")}`,
    sub: `Tables ${toReset.map((t) => t.label).join(", ")} à débarrasser`,
  });
  return out;
}

export async function getEmporterTasks(): Promise<QuickTask[]> {
  const today = parisParts(new Date()).date;
  const [orders, preorders] = await Promise.all([getTakeawayOrders(), getPreorders()]);
  const todays = orders.filter((o) => o.businessDate === today);
  const received = todays.filter((o) => o.takeawayStatus === "recue");
  const cooking = todays.filter((o) => o.takeawayStatus === "en_preparation");
  const toConfirm = preorders.filter((p) => p.status === "recue" && p.pickupDate >= today);
  const out: QuickTask[] = [];
  if (received.length) out.push({
    kind: "emporter.accept", ids: received.map((o) => o.id), cta: "Accepter",
    title: `Accepter ${s(received.length, "commande")}`, sub: received.map((o) => o.guestName || `n° ${o.number}`).join(", "),
  });
  if (cooking.length) out.push({
    kind: "emporter.ready", ids: cooking.map((o) => o.id), cta: "Prêtes",
    title: `${s(cooking.length, "commande")} prête${cooking.length > 1 ? "s" : ""}`, sub: "Le client est prévenu par SMS",
  });
  if (toConfirm.length) out.push({
    kind: "precommande.confirm", ids: toConfirm.map((p) => p.id), cta: "Confirmer",
    title: `Confirmer ${s(toConfirm.length, "précommande")}`,
    sub: `${(toConfirm.reduce((n, p) => n + p.quantityG, 0) / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg au total`,
  });
  return out;
}

export async function getCarteTasks(): Promise<QuickTask[]> {
  const today = parisParts(new Date()).date;
  const carte = await getCarte();
  const drafts = carte.weeklySpecials.filter((w) => w.status === "brouillon" && w.validTo >= today && w.validFrom <= addDaysIso(today, 7));
  const out86 = carte.items.filter((i) => i.is86 && i.active !== false);
  const out: QuickTask[] = [];
  if (drafts.length) out.push({
    kind: "carte.publish", ids: drafts.map((w) => w.id), cta: "Publier",
    title: `Publier ${drafts.length > 1 ? `${drafts.length} suggestions` : "les suggestions"} de la semaine`, sub: drafts.map((w) => w.title).join(", "),
  });
  if (out86.length) out.push({
    kind: "carte.restore", ids: out86.map((i) => i.id), cta: "Remettre en vente",
    title: `Remettre ${s(out86.length, "plat")} en vente`, sub: out86.map((i) => i.name).slice(0, 4).join(", ") + (out86.length > 4 ? "…" : ""),
  });
  return out;
}

export async function getCaveTasks(): Promise<QuickTask[]> {
  const [{ wines, movements }, carte, { logs }] = await Promise.all([getCave(), getCarte(), getAutomations()]);
  // Vins déjà commandés ces 3 derniers jours (en attente de livraison)
  const ordered = new Set(logs
    .filter((l) => l.key === "supplier.order" && l.status === "success" && Date.now() - Date.parse(l.createdAt) < 3 * 86_400_000)
    .flatMap((l) => ((l.payload as { wineIds?: string[] } | null)?.wineIds ?? [])));
  const low = wines.filter((w) => w.minStock > 0 && w.stock < w.minStock && w.supplierId && !ordered.has(w.id));
  const suppliers = new Set(low.map((w) => w.supplierId));
  const old = movements.filter((m) => m.type === "ouverture_verre" && !m.closedAt && m.openedAt && Date.now() - Date.parse(m.openedAt) > 3 * 86_400_000);
  const out: QuickTask[] = [];
  if (low.length) out.push({
    kind: "cave.reorder", ids: low.map((w) => w.id), cta: "Commander",
    title: `Réassort : ${s(low.length, "vin")}`,
    sub: [...suppliers].map((id) => carte.suppliers.find((x) => x.id === id)?.name ?? "").filter(Boolean).join(", "),
  });
  if (old.length) out.push({
    kind: "cave.close", ids: old.map((m) => m.id), cta: "Terminer",
    title: `Terminer ${s(old.length, "bouteille")}`, sub: "Ouvertes au verre depuis plus de 3 jours",
  });
  return out;
}

export async function getEquipeTasks(): Promise<QuickTask[]> {
  const today = parisParts(new Date()).date;
  const p = await getPersonnel();
  const name = (id: string) => p.employees.find((e) => e.id === id)?.firstName ?? "";
  const pending = p.absences.filter((a) => a.status === "demandee");
  const next = addDaysIso(mondayOf(today), 7);
  const drafts = p.shifts.filter((x) => x.status === "brouillon" && x.day >= next && x.day < addDaysIso(next, 7));
  const out: QuickTask[] = [];
  if (pending.length) out.push({
    kind: "equipe.absences", ids: pending.map((a) => a.id), cta: "Valider",
    title: `Valider ${s(pending.length, "absence")}`, sub: [...new Set(pending.map((a) => name(a.employeeId)))].join(", "),
  });
  if (drafts.length) out.push({
    kind: "equipe.publish", ids: [next], cta: "Publier",
    title: "Publier le planning", sub: `Semaine du ${next.slice(8)}/${next.slice(5, 7)} · ${s(drafts.length, "créneau", "créneaux")} · envoi par SMS`,
  });
  return out;
}

export async function getAutomationTasks(): Promise<QuickTask[]> {
  const { logs } = await getAutomations();
  const since = Date.now() - 7 * 86_400_000;
  // Erreurs récentes qui n'ont pas déjà été relancées avec succès
  const failed = logs.filter((l) => l.direction === "out" && l.status === "error" && Date.parse(l.createdAt) > since
    && !logs.some((x) => x.key === l.key && x.status === "success" && x.createdAt > l.createdAt && (x.payload as { retryOf?: string } | null)?.retryOf === l.id));
  if (!failed.length) return [];
  return [{
    kind: "auto.retry", ids: failed.map((l) => l.id), cta: "Relancer",
    title: `Relancer ${s(failed.length, "envoi")} en échec`, sub: [...new Set(failed.map((l) => AUTOMATION_BY_KEY[l.key]?.name ?? l.key))].join(", "),
  }];
}
