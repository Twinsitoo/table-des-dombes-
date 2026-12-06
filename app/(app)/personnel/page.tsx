import { PageHeader } from "@/components/data/page-header";
import { QuickBar } from "@/components/actions/quick-bar";
import { getEquipeTasks } from "@/lib/data/quick-tasks";
import { requireUser } from "@/lib/auth/session";
import { canSeeFinancials } from "@/lib/auth/roles";
import { demoPins, getPersonnel } from "@/lib/data/personnel";
import { getSalesHistory } from "@/lib/data/dashboard";
import { parisParts } from "@/lib/menu/service";
import { addDays, mondayOf } from "@/lib/personnel/engine";
import { PersonnelView, type PersonnelTab } from "./personnel-view";

export const metadata = { title: "Personnel" };
export const dynamic = "force-dynamic";

const TABS: PersonnelTab[] = ["planning", "badgeuse", "equipe", "absences", "paie", "pourboires"];

export default async function PersonnelPage({ searchParams }: { searchParams: Promise<{ semaine?: string; onglet?: string }> }) {
  const user = await requireUser("personnel");
  const sp = await searchParams;
  const today = parisParts(new Date()).date;
  const monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(sp.semaine ?? "") ? sp.semaine! : today);
  const financials = canSeeFinancials(user.role);
  const [data, pins, sales] = await Promise.all([
    getPersonnel(),
    demoPins(),
    financials ? getSalesHistory(addDays(monday, -35), addDays(monday, -1)) : Promise.resolve(null),
  ]);

  // CA HT prévisionnel par jour : moyenne du même jour de semaine sur les 4 semaines précédentes
  const forecast = Array.from({ length: 7 }, (_, i) => {
    if (!sales) return null;
    const same = sales.days.filter((d) => (new Date(`${d.date}T12:00:00Z`).getUTCDay() + 6) % 7 === i).slice(-4);
    return same.length ? Math.round(same.reduce((s, d) => s + d.revenueHtCents, 0) / same.length) : 0;
  });

  return (
    <>
      <PageHeader
        eyebrow="Gestion"
        title="Équipe"
        description="Planning, pointage, absences et préparation de la paie."
      />
      <QuickBar data={{ tasks: user.role === "gerant" || user.role === "manager" ? await getEquipeTasks() : [] }} />
      <PersonnelView
        initialTab={TABS.includes(sp.onglet as PersonnelTab) ? (sp.onglet as PersonnelTab) : "planning"}
        role={user.role}
        financials={financials}
        today={today}
        monday={monday}
        forecast={forecast}
        demoPins={pins}
        {...data}
      />
    </>
  );
}
