import { PageHeader } from "@/components/data/page-header";
import { requireUser } from "@/lib/auth/session";
import { getSettings } from "@/lib/data/settings";
import { ParametresView, type SettingsTab } from "./parametres-view";

export const metadata = { title: "Paramètres" };
export const dynamic = "force-dynamic";

const TABS: SettingsTab[] = ["etablissement", "services", "emporter", "tva", "objectifs", "caisse", "integrations", "utilisateurs"];

export default async function ParametresPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const user = await requireUser("parametres");
  const sp = await searchParams;
  const data = await getSettings();
  return (
    <>
      <PageHeader
        eyebrow="Pilotage"
        title="Paramètres"
        description="Établissement et mentions légales, services et horaires, vente à emporter, TVA, objectifs, caisse, intégrations et accès de l’équipe."
      />
      <ParametresView initialTab={TABS.includes(sp.onglet as SettingsTab) ? (sp.onglet as SettingsTab) : "etablissement"} currentUserId={user.id} {...data} />
    </>
  );
}
