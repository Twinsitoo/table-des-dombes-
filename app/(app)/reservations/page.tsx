import { requireUser } from "@/lib/auth/session";
import { PageHeader } from "@/components/data/page-header";
import { getServiceCalendar } from "@/lib/data/calendar";
import { getFloor } from "@/lib/data/salle";
import { getReservationSettings, getWaitlist, listReservations } from "@/lib/data/reservations";
import { addDaysIso, parisParts } from "@/lib/menu/service";
import { ReservationsView } from "./reservations-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Réservations" };

export default async function ReservationsPage({ searchParams }: { searchParams: Promise<{ date?: string; vue?: string }> }) {
  const user = await requireUser("reservations");
  const sp = await searchParams;
  const now = new Date();
  const today = parisParts(now).date;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const view = sp.vue === "calendrier" || sp.vue === "attente" ? sp.vue : "service";

  // Mois affiché par le calendrier, élargi aux semaines entières (lundi → dimanche)
  const first = `${date.slice(0, 7)}-01`;
  const wd = (d: string) => ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7);
  const gridStart = addDaysIso(first, -wd(first));
  const gridEnd = addDaysIso(gridStart, 41);

  const [cal, settings, list, waitlist, floor] = await Promise.all([
    getServiceCalendar(), getReservationSettings(), listReservations(gridStart, gridEnd), getWaitlist(today), getFloor(),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Midi · soir · liste d'attente"
        title="Réservations"
        description="Saisie téléphone et sans rendez-vous, déroulé du service, calendrier et liste d'attente. Les réservations en ligne arrivent ici en temps réel."
      />
      <ReservationsView
        date={date}
        today={today}
        view={view}
        cal={cal}
        settings={settings}
        reservations={list}
        waitlist={waitlist}
        rooms={floor.rooms.map((r) => ({ id: r.id, name: r.name, outdoor: r.isOutdoor }))}
        tables={floor.tables}
        role={user.role}
      />
    </>
  );
}
