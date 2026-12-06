import { requireUser } from "@/lib/auth/session";
import { QuickBar } from "@/components/actions/quick-bar";
import { getPendingReservations } from "@/lib/data/today-actions";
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
        eyebrow="Aujourd’hui"
        title="Réservations"
        description="Le service du jour, le calendrier et la liste d’attente."
      />
      <QuickBar data={["gerant","manager"].includes(user.role) ? { reservations: await getPendingReservations() } : {}} />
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
