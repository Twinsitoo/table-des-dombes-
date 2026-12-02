import { PageHeader } from "@/components/data/page-header";
import { requireUser } from "@/lib/auth/session";
import { getFloor, workingSlot } from "@/lib/data/salle";
import { tableStateFor } from "@/lib/salle/engine";
import { FloorView, type TableSummary } from "./floor-view";

export const metadata = { title: "Salle & commandes" };
export const dynamic = "force-dynamic";

export default async function SallePage() {
  const user = await requireUser("salle");
  const [floor, slot] = await Promise.all([getFloor(), workingSlot()]);

  // Résumé par table : seules les infos utiles au plan partent au navigateur
  const summaries: TableSummary[] = floor.tables.map((t) => {
    const o = floor.orders.find((x) => x.tableId === t.id);
    const live = o?.items.filter((i) => !i.voidedAt) ?? [];
    return {
      table: t,
      state: o ? (o.status === "addition" ? "addition" : tableStateFor(o)) : t.state === "installee" || t.state === "commandee" || t.state === "servie" || t.state === "addition" ? "libre" : t.state,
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
        description="Touchez une table pour l'installer ou reprendre sa commande. L'encaissement se fait sur la caisse : l'application prépare la note et la transmet."
      />
      <FloorView rooms={floor.rooms} tables={summaries} canEditLayout={user.role === "gerant" || user.role === "manager"} />
    </>
  );
}
