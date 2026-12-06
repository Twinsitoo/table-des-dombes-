import { PageHeader } from "@/components/data/page-header";
import { CarteNav } from "@/components/carte/carte-nav";

export default function CarteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader
        eyebrow="Ma carte"
        title="Carte & menus"
        description="Plats, menus, suggestions de la semaine et coûts de revient."
      />
      <CarteNav />
      {children}
    </>
  );
}
