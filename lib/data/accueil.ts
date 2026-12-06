import "server-only";
import { getFloor } from "./salle";
import { listReservations } from "./reservations";
import { parisParts } from "@/lib/menu/service";
import { planSeating, seatingAlerts, type SeatingGroup, type SeatingTable } from "@/lib/salle/seating";
import type { AllergenCode } from "@/lib/constants/allergens";

export interface AccueilTable extends SeatingTable {
  shape: "carre" | "rectangle" | "rond";
  guestName?: string;
  covers?: number;
  serverName?: string | null;
  /** Table rapprochée d'une autre (ex. « T1 »). */
  joinedTo?: string;
  /** Réservation attendue sur cette table dans l'heure. */
  booking?: { time: string; guestName: string; partySize: number };
  orderId?: string;
}

export interface AccueilGroup extends SeatingGroup {
  phone?: string;
  allergies: AllergenCode[];
  occasion?: string;
  notes?: string;
  arrivedAt?: string | null;
  walkIn: boolean;
  suggestion: string[];
}

export interface AccueilData {
  rooms: { id: string; name: string; outdoor: boolean; width: number; height: number }[];
  tables: AccueilTable[];
  waiting: AccueilGroup[];
  expected: AccueilGroup[];
  recent: { id: string; name: string; partySize: number; tables: string; at: string; by: string | null; left: boolean }[];
  alerts: ReturnType<typeof seatingAlerts>;
}

/** Tout ce dont l'hôte·sse d'accueil a besoin : file d'arrivée, attendus, plan et alertes. */
export async function getAccueil(now = new Date()): Promise<AccueilData> {
  const today = parisParts(now).date;
  const [floor, resas] = await Promise.all([getFloor(), listReservations(today, today)]);
  const t0 = now.getTime();
  const rooms = floor.rooms.filter((r) => r.active !== false);
  const outdoor = new Set(rooms.filter((r) => r.isOutdoor).map((r) => r.id));
  const labelOf = new Map(floor.tables.map((t) => [t.id, t.label]));

  // Tables jointes : réservations installées sur plusieurs tables dont la commande est ouverte
  const joined = new Map<string, string>();
  for (const r of resas.filter((x) => x.status === "installee" && x.tableIds.length > 1)) {
    if (floor.orders.some((o) => o.tableId === r.tableIds[0])) for (const id of r.tableIds.slice(1)) joined.set(id, labelOf.get(r.tableIds[0]) ?? "?");
  }
  const upcoming = resas.filter((r) => (r.status === "confirmee" || r.status === "en_attente") && new Date(r.startsAt).getTime() - t0 < 60 * 60_000 && t0 - new Date(r.startsAt).getTime() < 45 * 60_000);

  const tables: AccueilTable[] = floor.tables.filter((t) => t.active).map((t) => {
    const o = floor.orders.find((x) => x.tableId === t.id);
    const b = upcoming.find((r) => r.tableIds.includes(t.id));
    return {
      id: t.id, label: t.label, shape: t.shape, roomId: t.roomId, seats: t.seats, minSeats: t.minSeats, outdoor: outdoor.has(t.roomId),
      x: t.x, y: t.y, width: t.width, height: t.height,
      status: o || joined.has(t.id) ? "occupee" : t.state === "a_debarrasser" ? "a_debarrasser" : "libre",
      since: o?.openedAt ?? t.stateSince,
      guestName: o?.guestName, covers: o?.covers ?? undefined, serverName: o?.serverName, orderId: o?.id,
      joinedTo: joined.get(t.id),
      booking: !o && b ? { time: parisParts(new Date(b.startsAt)).time, guestName: b.guestName, partySize: b.partySize } : undefined,
    };
  });

  const toGroup = (r: (typeof resas)[number], waiting: boolean): AccueilGroup => ({
    id: r.id, name: r.guestName, partySize: r.partySize, waiting, at: r.startsAt, preassigned: r.tableIds,
    phone: r.guestPhone, allergies: r.allergies, occasion: r.occasion, notes: r.notes, arrivedAt: r.arrivedAt, walkIn: r.source === "sans_rdv", suggestion: [],
  });
  const waiting = resas.filter((r) => r.status === "arrivee").sort((a, b) => (a.arrivedAt ?? "").localeCompare(b.arrivedAt ?? "")).map((r) => toGroup(r, true));
  const expected = upcoming.sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((r) => toGroup(r, false));
  const plan = planSeating(tables, [...waiting, ...expected]);
  for (const g of [...waiting, ...expected]) g.suggestion = plan.get(g.id) ?? [];

  const recent = resas
    .filter((r) => (r.status === "installee" && r.seatedAt && t0 - new Date(r.seatedAt).getTime() < 2 * 3600_000) || (r.status === "terminee" && r.finishedAt && t0 - new Date(r.finishedAt).getTime() < 3600_000))
    .map((r) => ({
      id: r.id, name: r.guestName, partySize: r.partySize, tables: r.tableIds.map((id) => labelOf.get(id) ?? "?").join(" + "),
      at: (r.status === "terminee" ? r.finishedAt : r.seatedAt)!, left: r.status === "terminee",
      by: floor.orders.find((o) => o.tableId === r.tableIds[0])?.serverName ?? null,
    }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .filter((r, i, all) => !r.left || all.slice(0, i).filter((x) => x.left).length < 4)
    .slice(0, 10);

  return {
    rooms: rooms.map((r) => ({ id: r.id, name: r.name, outdoor: r.isOutdoor, width: r.width, height: r.height })),
    tables, waiting, expected, recent, alerts: seatingAlerts(tables, [...waiting, ...expected], t0),
  };
}
