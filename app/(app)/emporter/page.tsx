import { requireUser } from "@/lib/auth/session";
import { PageHeader } from "@/components/data/page-header";
import { getCarte } from "@/lib/data/carte";
import { getServiceCalendar } from "@/lib/data/calendar";
import { getPreorderSettings, getPreorders, getTakeawayOrders } from "@/lib/data/emporter";
import { kiloItems, kiloPrice, pickupDays, preorderDates } from "@/lib/emporter/engine";
import { EmporterView } from "./emporter-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "À emporter" };

export default async function EmporterPage() {
  const user = await requireUser("emporter");
  const [orders, preorders, settings, carte, cal] = await Promise.all([
    getTakeawayOrders(), getPreorders(), getPreorderSettings(), getCarte(), getServiceCalendar(),
  ]);
  const now = new Date();
  const products = kiloItems(carte).map((i) => ({
    id: i.id, name: i.name, pricePerKgCents: kiloPrice(i)!, stepG: i.qtyStepG ?? 100, minG: i.minQtyG ?? 100, is86: i.is86,
  }));

  return (
    <>
      <PageHeader
        eyebrow="Click & collect · téléphone · sur commande"
        title="À emporter"
        description="Commandes à emporter du jour et précommandes au kilo. Le paiement se fait en ligne (Stripe) ou au retrait sur la caisse."
      />
      <EmporterView
        orders={orders}
        preorders={preorders}
        products={products}
        settings={settings}
        pickupDays={pickupDays(cal, now, 7, 0).map((d) => ({ date: d.date, slots: d.slots.map((s) => ({ at: s.at, time: s.time })) }))}
        preorderDates={preorderDates(cal, now, settings.minLeadDays)}
        role={user.role}
        serverNow={now.getTime()}
      />
    </>
  );
}
