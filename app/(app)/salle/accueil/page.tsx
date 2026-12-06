import { PageHeader } from "@/components/data/page-header";
import { requireUser } from "@/lib/auth/session";
import { getAccueil } from "@/lib/data/accueil";
import { SalleNav } from "../salle-nav";
import { AccueilView } from "./accueil-view";

export const metadata = { title: "Accueil" };
export const dynamic = "force-dynamic";

export default async function AccueilPage() {
  await requireUser("salle");
  const now = new Date();
  const data = await getAccueil(now);
  return (
    <>
      <PageHeader
        eyebrow="Salle"
        title="Accueil"
        description="Les clients arrivent : ajoutez-les à la file, l'équipe les installe et vous voyez en direct qui est à quelle table, ce qui se libère et ce qu'il faut mettre en place."
        actions={<SalleNav current="accueil" waiting={data.waiting.length} />}
      />
      <AccueilView data={data} serverNow={now.getTime()} />
    </>
  );
}
