import { PageHeader } from "@/components/data/page-header";
import { QuickBar } from "@/components/actions/quick-bar";
import { getUnansweredReviews } from "@/lib/data/today-actions";
import { requireUser } from "@/lib/auth/session";
import { canSeeFinancials } from "@/lib/auth/roles";
import { getClients } from "@/lib/data/clients";
import { parisParts } from "@/lib/menu/service";
import { ClientsView, type ClientsTab } from "./clients-view";

export const metadata = { title: "Clients & avis" };
export const dynamic = "force-dynamic";

const TABS: ClientsTab[] = ["fiches", "segments", "fidelite", "avis"];

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ onglet?: string; client?: string }> }) {
  const user = await requireUser("clients");
  const sp = await searchParams;
  const data = await getClients();
  return (
    <>
      <PageHeader
        eyebrow="Gestion"
        title="Clients & avis"
        description="Fichier clients, fidélité, cartes cadeaux et avis en ligne."
      />
      <QuickBar data={["gerant","manager"].includes(user.role) ? { reviews: await getUnansweredReviews() } : {}} />
      <ClientsView
        initialTab={TABS.includes(sp.onglet as ClientsTab) ? (sp.onglet as ClientsTab) : "fiches"}
        initialClientId={sp.client ?? null}
        role={user.role}
        financials={canSeeFinancials(user.role) || user.role === "manager"}
        today={parisParts(new Date()).date}
        {...data}
      />
    </>
  );
}
