import "server-only";
import { getFloor } from "./salle";
import { getPreorders, getTakeawayOrders } from "./emporter";
import { getCarte } from "./carte";
import { addDaysIso, parisParts } from "@/lib/menu/service";

/**
 * Tâches « en 1 clic » propres à une page (salle, vente à emporter, carte).
 * Chaque tâche porte la liste des identifiants à traiter ; l'action serveur `quickTaskAction` les exécute.
 */
export type QuickTaskKind =
  | "salle.fire" | "salle.served" | "salle.reset"
  | "emporter.accept" | "emporter.ready" | "precommande.confirm"
  | "carte.publish" | "carte.restore";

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
