import { PageHeader } from "@/components/data/page-header";
import { QuickBar } from "@/components/actions/quick-bar";
import { getBillingTodos } from "@/lib/data/today-actions";
import { requireUser } from "@/lib/auth/session";
import { getBilling } from "@/lib/data/billing";
import { getEstablishment, missingLegalFields } from "@/lib/data/establishment";
import { getClients } from "@/lib/data/clients";
import { parisParts } from "@/lib/menu/service";
import { FacturationView, type BillingTab } from "./facturation-view";

export const metadata = { title: "Facturation" };
export const dynamic = "force-dynamic";

const TABS: BillingTab[] = ["factures", "fournisseurs", "clotures", "tva", "export"];

export default async function FacturationPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const user = await requireUser("facturation");
  const sp = await searchParams;
  const [data, est, clients] = await Promise.all([getBilling(), getEstablishment(), getClients()]);
  const customers = clients.customers
    .filter((c) => c.company || c.visitsCount >= 3)
    .map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`.trim(), company: c.company }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return (
    <>
      <PageHeader
        eyebrow="Gestion"
        title="Facturation"
        description="Factures, fournisseurs, clôtures de caisse et TVA."
      />
      {user.role === "gerant" && <QuickBar data={await getBillingTodos()} />}
      <FacturationView
        initialTab={TABS.includes(sp.onglet as BillingTab) ? (sp.onglet as BillingTab) : "factures"}
        today={parisParts(new Date()).date}
        missingLegal={missingLegalFields(est)}
        customers={customers}
        {...data}
      />
    </>
  );
}
