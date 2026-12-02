import type { Metadata } from "next";
import { getPublicCarte } from "@/lib/data/carte";
import { getServiceCalendar } from "@/lib/data/calendar";
import { getPreorderSettings } from "@/lib/data/emporter";
import { buildCatalogue } from "@/lib/salle/engine";
import { kiloItems, kiloPrice, pickupDays, preorderDates, serviceForPickup } from "@/lib/emporter/engine";
import { stripeEnabled } from "@/lib/payments/stripe";
import { CommanderView } from "./commander-view";

// Créneaux et carte du jour : rendu à chaque visite.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Commander à emporter",
  description: "Click & collect : commandez vos plats à emporter et réservez foie gras et saumon fumé maison au poids.",
};

export default async function CommanderPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const { onglet } = await searchParams;
  const [carte, cal, settings] = await Promise.all([getPublicCarte(), getServiceCalendar(), getPreorderSettings()]);
  const now = new Date();
  const days = pickupDays(cal, now, 7);
  const first = days[0]?.slots[0];
  const catalogue = first ? buildCatalogue(carte, { ...serviceForPickup(cal, new Date(first.at)), mode: "emporter" }) : null;
  const products = kiloItems(carte).filter((i) => !i.is86).map((i) => ({
    id: i.id, name: i.name, description: i.description ?? "", pricePerKgCents: kiloPrice(i)!, stepG: i.qtyStepG ?? 100, minG: i.minQtyG ?? 100,
    leadDays: Math.max(settings.minLeadDays, i.minLeadDays ?? 0), allergens: i.allergens,
  }));

  return (
    <CommanderView
      initialTab={onglet === "kilo" ? "kilo" : "emporter"}
      days={days.map((d) => ({ date: d.date, slots: d.slots.map((s) => ({ at: s.at, time: s.time, service: s.service })) }))}
      initialCatalogue={catalogue}
      products={products}
      preorderDates={preorderDates(cal, now, settings.minLeadDays)}
      settings={settings}
      online={stripeEnabled()}
    />
  );
}
