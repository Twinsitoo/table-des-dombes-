import { PageHeader } from "@/components/data/page-header";
import { QuickBar } from "@/components/actions/quick-bar";
import { getSalleTasks } from "@/lib/data/quick-tasks";
import { requireUser } from "@/lib/auth/session";
import { getFloor, workingSlot } from "@/lib/data/salle";
import { listReservations } from "@/lib/data/reservations";
import { parisParts } from "@/lib/menu/service";
import { formatTime } from "@/lib/format";
import { tableStateFor } from "@/lib/salle/engine";
import { FloorView, type TableSummary } from "./floor-view";
import { SalleNav } from "./salle-nav";

export const metadata = { title: "Salle & commandes" };
export const dynamic = "force-dynamic";

export default async function SallePage() {
  const user = await requireUser("salle");
  const today = parisParts(new Date()).date;
  const [floor, slot, bookings] = await Promise.all([getFloor(), workingSlot(), listReservations(today, today)]);
  const now = Date.now();
  // Réservations attendues dans l’heure (ou en retard de moins de 30 min) : la table apparaît « réservée »
  const upcoming = bookings.filter((r) => (r.status === "confirmee" || r.status === "en_attente" || r.status === "arrivee") && new Date(r.startsAt).getTime() - now < 60 * 60_000 && now - new Date(r.startsAt).getTime() < 30 * 60_000);
  const bookingFor = (tableId: string) => {
    const r = upcoming.find((x) => x.tableIds.includes(tableId));
    return r ? { time: formatTime(r.startsAt), guestName: r.guestName, partySize: r.partySize } : null;
  };

  // Tables rapprochées : groupe installé sur plusieurs tables, commande ouverte sur la première
  const joined = new Map<string, { label: string; orderId: string }>();
  for (const r of bookings.filter((x) => x.status === "installee" && x.tableIds.length > 1)) {
    const o = floor.orders.find((x) => x.tableId === r.tableIds[0]);
    const main = floor.tables.find((t) => t.id === r.tableIds[0]);
    if (o && main) for (const id of r.tableIds.slice(1)) joined.set(id, { label: main.label, orderId: o.id });
  }
  const waiting = bookings
    .filter((r) => r.status === "arrivee")
    .sort((a, b) => (a.arrivedAt ?? "").localeCompare(b.arrivedAt ?? ""))
    .map((r) => ({ id: r.id, name: r.guestName, partySize: r.partySize, arrivedAt: r.arrivedAt ?? null }));

  // Résumé par table : seules les infos utiles au plan partent au navigateur
  const summaries: TableSummary[] = floor.tables.map((t) => {
    const o = floor.orders.find((x) => x.tableId === t.id);
    const j = o ? null : joined.get(t.id) ?? null;
    const booking = o || j ? null : bookingFor(t.id);
    const live = o?.items.filter((i) => !i.voidedAt) ?? [];
    return {
      table: t,
      booking,
      joined: j,
      state: j ? "installee" : o ? (o.status === "addition" ? "addition" : tableStateFor(o)) : booking && t.state !== "a_debarrasser" ? "reservee" : t.state === "installee" || t.state === "commandee" || t.state === "servie" || t.state === "addition" ? "libre" : t.state,
      order: o
        ? {
            id: o.id,
            number: o.number,
            covers: o.covers ?? 0,
            totalCents: o.totalCents,
            openedAt: o.openedAt,
            pending: live.filter((i) => i.fireStatus === "en_attente").length,
            sent: live.filter((i) => i.fireStatus === "envoye").length,
            ready: live.some((i) => Object.values(i.courseReady ?? {}).some(Boolean)),
            allergies: o.allergies,
            serverName: o.serverName,
          }
        : null,
    };
  });

  return (
    <>
      <PageHeader
        eyebrow={`Service du ${slot.service}`}
        title="Salle & commandes"
        description="Touchez une table pour l’installer ou prendre la commande."
        actions={<SalleNav current="plan" waiting={waiting.length} />}
      />
      <QuickBar data={{ tasks: await getSalleTasks() }} />
      <FloorView rooms={floor.rooms} tables={summaries} canEditLayout={user.role === "gerant" || user.role === "manager"} waiting={waiting} />
    </>
  );
}
