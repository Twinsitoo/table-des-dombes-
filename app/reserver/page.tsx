import type { Metadata } from "next";
import { getServiceCalendar } from "@/lib/data/calendar";
import { getReservationSettings } from "@/lib/data/reservations";
import { cardHoldRequired, noShowFee, openDays } from "@/lib/reservations/engine";
import { stripeEnabled } from "@/lib/payments/stripe";
import { PublicShell } from "../commander/public-shell";
import { ReserverView } from "./reserver-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Réserver une table",
  description: "Réservez votre table à La Table des Dombes : créneaux disponibles en temps réel, midi et soir.",
};

export default async function ReserverPage({ searchParams }: { searchParams: Promise<{ embed?: string }> }) {
  const { embed } = await searchParams;
  const [cal, settings] = await Promise.all([getServiceCalendar(), getReservationSettings()]);
  const days = openDays(cal, new Date(), settings.onlineHorizonDays);
  const policy = settings.noShow;

  return (
    <PublicShell embed={embed === "1"} nav={{ href: "/menu", label: "Voir la carte" }}>
      <ReserverView
        embed={embed === "1"}
        days={days}
        maxParty={settings.onlineMaxParty}
        hold={
          policy.enabled
            ? {
                minParty: policy.minPartySize,
                feeLabel: `${(noShowFee(1, policy) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })} par personne`,
                cancelHours: policy.cancelHours,
                online: stripeEnabled() && cardHoldRequired(policy.minPartySize, policy),
              }
            : null
        }
      />
    </PublicShell>
  );
}
