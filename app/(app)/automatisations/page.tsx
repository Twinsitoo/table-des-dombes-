import { PageHeader } from "@/components/data/page-header";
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
        eyebrow="Pilotage"
        title="Centre d’automatisations"
        description="Les workflows n8n déclenchés par l’application : confirmations, rappels, alertes, campagnes et rapports. Chaque exécution est journalisée."
      />
      <AutomationsView initialTab={TABS.includes(sp.onglet as AutoTab) ? (sp.onglet as AutoTab) : "liste"} {...data} />
    </>
  );
}
