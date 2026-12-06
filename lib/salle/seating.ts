/**
 * Moteur pur de l'accueil : quelle table pour quel groupe, et alertes de mise en place
 * (plus de tables de 2, groupe trop grand, tables à débarrasser alors que des clients attendent).
 */

export interface SeatingTable {
  id: string;
  label: string;
  roomId: string;
  seats: number;
  minSeats: number;
  outdoor: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  /** libre : ni commande ouverte, ni à débarrasser, ni jointe à une autre table. */
  status: "libre" | "occupee" | "a_debarrasser";
  /** Occupée depuis (ISO) — sert à prévoir les prochaines libérations. */
  since?: string;
}

export interface SeatingGroup {
  id: string;
  name: string;
  partySize: number;
  /** Arrivé et en attente d'être installé. */
  waiting: boolean;
  /** Heure de réservation (ISO) pour les groupes attendus. */
  at?: string;
  /** Tables choisies à la réservation. */
  preassigned: string[];
}

const center = (t: SeatingTable) => ({ x: t.x + t.width / 2, y: t.y + t.height / 2 });
const dist = (a: SeatingTable, b: SeatingTable) => Math.hypot(center(a).x - center(b).x, center(a).y - center(b).y);

/**
 * Meilleure table pour un groupe parmi les tables libres : la plus petite qui suffit
 * (intérieur d'abord), sinon deux tables proches d'une même salle à rapprocher.
 */
export function fitTables(free: SeatingTable[], party: number): string[] {
  const pools = [free.filter((t) => !t.outdoor), free];
  for (const pool of pools) {
    const single = pool.filter((t) => t.seats >= party && t.minSeats <= party).sort((a, b) => a.seats - b.seats || a.label.localeCompare(b.label, "fr", { numeric: true }))[0];
    if (single) return [single.id];
  }
  for (const pool of pools) {
    let best: { ids: string[]; waste: number; d: number } | null = null;
    for (const a of pool) {
      for (const b of pool) {
        if (a.id >= b.id || a.roomId !== b.roomId || a.seats + b.seats < party) continue;
        const d = dist(a, b);
        if (d > 260) continue; // trop éloignées pour être rapprochées
        const waste = a.seats + b.seats - party;
        if (!best || waste < best.waste || (waste === best.waste && d < best.d)) best = { ids: [a.id, b.id], waste, d };
      }
    }
    if (best) return best.ids;
  }
  return [];
}

/** Affectation proposée : groupes en attente d'abord, puis attendus par heure d'arrivée. */
export function planSeating(tables: SeatingTable[], groups: SeatingGroup[]) {
  const free = new Map(tables.filter((t) => t.status === "libre").map((t) => [t.id, t]));
  const order = [...groups].sort((a, b) => Number(b.waiting) - Number(a.waiting) || (a.at ?? "").localeCompare(b.at ?? ""));
  const plan = new Map<string, string[]>();
  for (const g of order) {
    const pre = g.preassigned.filter((id) => free.has(id));
    const seatsPre = pre.reduce((s, id) => s + free.get(id)!.seats, 0);
    const ids = pre.length && seatsPre >= g.partySize ? pre : fitTables([...free.values()], g.partySize);
    plan.set(g.id, ids);
    for (const id of ids) free.delete(id);
  }
  return plan;
}

export interface SeatingAlert {
  id: string;
  tone: "alert" | "warn" | "info";
  title: string;
  detail: string;
}

/**
 * Alertes de mise en place sur l'horizon donné (groupes en attente + attendus).
 * Ex. « Plus de table de 2 : 3 groupes de 2 arrivent, 1 table de 2 libre ».
 */
export function seatingAlerts(tables: SeatingTable[], groups: SeatingGroup[], now: number, horizonMin = 45): SeatingAlert[] {
  const soon = groups.filter((g) => g.waiting || (g.at && new Date(g.at).getTime() - now <= horizonMin * 60_000));
  const free = tables.filter((t) => t.status === "libre");
  const toClear = tables.filter((t) => t.status === "a_debarrasser");
  const plan = planSeating(tables, soon);
  const tbl = (ids: string[]) => `${ids.length > 1 ? "les tables" : "la table"} ${label(ids)}`;
  const label = (ids: string[]) => ids.map((id) => tables.find((t) => t.id === id)?.label ?? "?").join(", ");
  const out: SeatingAlert[] = [];

  // Tables de 2
  const small = soon.filter((g) => g.partySize <= 2);
  const free2 = free.filter((t) => t.seats <= 2);
  if (small.length > free2.length) {
    const big = free.filter((t) => t.seats > 2 && !t.outdoor).sort((a, b) => a.seats - b.seats);
    out.push({
      id: "tables-2",
      tone: free2.length === 0 ? "alert" : "warn",
      title: free2.length === 0 ? "Plus de table de 2 disponible" : `Plus assez de tables de 2 (${free2.length} libre${free2.length > 1 ? "s" : ""})`,
      detail: `${small.length} groupe${small.length > 1 ? "s" : ""} de 1-2 personnes ${small.some((g) => g.waiting) ? "à installer ou " : ""}attendu${small.length > 1 ? "s" : ""} d’ici ${horizonMin} min. `
        + (big.length ? `Mettre en place : dresser ${tbl(big.slice(0, small.length - free2.length).map((t) => t.id))} pour 2` : "Aucune grande table libre non plus")
        + (toClear.length ? `, ou débarrasser ${tbl(toClear.map((t) => t.id))}.` : "."),
    });
  }

  // Groupes sans table possible
  for (const g of soon) {
    if ((plan.get(g.id) ?? []).length) continue;
    const pair = fitTables([...free, ...toClear.map((t) => ({ ...t, status: "libre" as const }))], g.partySize);
    out.push({
      id: `nofit-${g.id}`,
      tone: g.waiting ? "alert" : "warn",
      title: `Pas de table pour ${g.name} (${g.partySize} pers.)`,
      detail: pair.length
        ? `Débarrasser puis ${pair.length > 1 ? "rapprocher" : "dresser"} ${tbl(pair)}.`
        : `Prochaines libérations : ${label(tables.filter((t) => t.status === "occupee" && t.seats >= Math.min(g.partySize, 4)).sort((a, b) => (a.since ?? "").localeCompare(b.since ?? "")).slice(0, 2).map((t) => t.id)) || "—"}.`,
    });
  }

  // Tables rapprochées à préparer
  for (const g of soon) {
    const ids = plan.get(g.id) ?? [];
    if (ids.length > 1 && !g.waiting) {
      out.push({ id: `join-${g.id}`, tone: "info", title: `Rapprocher ${label(ids)}`, detail: `Pour ${g.name}, ${g.partySize} personnes${g.at ? ` à ${new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date(g.at))}` : ""}.` });
    }
  }

  // Tables à débarrasser alors que des clients attendent
  const waiting = soon.filter((g) => g.waiting).length;
  const stuck = soon.some((g) => g.waiting && !(plan.get(g.id) ?? []).length);
  if (toClear.length && stuck) {
    out.push({ id: "clear", tone: "warn", title: `${toClear.length} table${toClear.length > 1 ? "s" : ""} à débarrasser`, detail: `Table ${label(toClear.map((t) => t.id))} : ${waiting} groupe${waiting > 1 ? "s" : ""} attend${waiting > 1 ? "ent" : ""} à l’accueil.` });
  }
  return out;
}
