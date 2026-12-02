import type { Metadata } from "next";
import { PageHeader } from "@/components/data/page-header";
import { DesignPreview } from "./design-preview";

export const metadata: Metadata = { title: "Tableau de bord" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader eyebrow="Pilotage" title="Tableau de bord" description="Aperçu du design system (données fictives)." />
      <DesignPreview />
    </>
  );
}
