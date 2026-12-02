import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getFloor, getOrder, getPadCatalogue } from "@/lib/data/salle";
import { OrderPad } from "./order-pad";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await getOrder(id);
  return { title: res?.table ? `Table ${res.table.label}` : "Commande" };
}

export default async function CommandePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("salle");
  const { id } = await params;
  const [res, catalogue, floor] = await Promise.all([getOrder(id), getPadCatalogue("sur_place"), getFloor()]);
  if (!res) notFound();

  const busy = new Set(floor.orders.map((o) => o.tableId));
  const freeTables = floor.tables
    .filter((t) => !busy.has(t.id) && t.id !== res.table?.id)
    .map((t) => ({ id: t.id, label: t.label, seats: t.seats, room: floor.rooms.find((r) => r.id === t.roomId)?.name ?? "" }));

  return <OrderPad order={res.order} table={res.table} catalogue={catalogue} freeTables={freeTables} />;
}
