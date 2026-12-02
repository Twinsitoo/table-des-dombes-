import { PageHeader } from "@/components/data/page-header";
import { CarteNav } from "@/components/carte/carte-nav";

export default function CarteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader
        eyebrow="Carte & produits"
        title="Carte, menus & fiches techniques"
        description="Prix sur place / à emporter, ruptures, suggestions de la semaine et coût de revient en temps réel."
      />
      <CarteNav />
      {children}
    </>
  );
}
