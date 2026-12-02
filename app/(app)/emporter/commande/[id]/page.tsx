import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { catalogueForOrder } from "@/lib/data/emporter";
import { getOrder } from "@/lib/data/salle";
import { OrderPad } from "@/app/(app)/salle/commande/[id]/order-pad";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await getOrder(id);
  return { title: res ? `À emporter n° ${res.order.number}` : "Commande à emporter" };
}

/** Saisie d'une commande à emporter : même pavé que la salle, catalogue et prix à emporter du créneau de retrait. */
export default async function EmporterCommandePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("emporter");
  const { id } = await params;
  const res = await getOrder(id);
  if (!res) notFound();
  if (res.order.mode !== "emporter") redirect(`/salle/commande/${id}`);
  const catalogue = await catalogueForOrder(res.order);
  return <OrderPad order={res.order} table={null} catalogue={catalogue} freeTables={[]} variant="emporter" />;
}
