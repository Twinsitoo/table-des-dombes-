import { PageHeader } from "@/components/data/page-header";
import { QuickBar } from "@/components/actions/quick-bar";
import { getAutomationTasks } from "@/lib/data/quick-tasks";
import { requireUser } from "@/lib/auth/session";
import { getAutomations } from "@/lib/automations/run";
import { AutomationsView, type AutoTab } from "./automations-view";

export const metadata = { title: "Automatisations" };
export const dynamic = "force-dynamic";

const TABS: AutoTab[] = ["liste", "journal", "planifiees"];

export default async function AutomatisationsPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  await requireUser("automatisations");
  const sp = await searchParams;
  const data = await getAutomations();
  return (
    <>
      <PageHeader
        eyebrow="Gestion"
        title="Automatisations"
        description="Emails, SMS et rapports envoyés automatiquement."
      />
      <QuickBar data={{ tasks: await getAutomationTasks() }} />
      <AutomationsView initialTab={TABS.includes(sp.onglet as AutoTab) ? (sp.onglet as AutoTab) : "liste"} {...data} />
    </>
  );
}
