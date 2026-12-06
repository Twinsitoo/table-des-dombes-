import { PageHeader } from "@/components/data/page-header";
import { QuickBar } from "@/components/actions/quick-bar";
import { getCaveTasks } from "@/lib/data/quick-tasks";
import { requireUser } from "@/lib/auth/session";
import { getCave } from "@/lib/data/cave";
import { getCarte } from "@/lib/data/carte";
import { CaveView } from "./cave-view";

export const metadata = { title: "Cave" };
export const dynamic = "force-dynamic";

export default async function CavePage() {
  const user = await requireUser("cave");
  const [cave, carte] = await Promise.all([getCave(), getCarte()]);
  const dishes = carte.items
    .filter((i) => i.active && (i.kind === "plat" || i.kind === "gourmand" || i.kind === "suggestion") && i.dineInAvailable)
    .map((i) => ({ id: i.id, name: i.name, category: carte.categories.find((c) => c.id === i.categoryId)?.name ?? "" }));
  return (
    <>
      <PageHeader
        eyebrow="Ma carte"
        title="Cave"
        description="Vins, boissons, verres ouverts et réassort."
      />
      <QuickBar data={{ tasks: user.role === "serveur" ? [] : await getCaveTasks() }} />
      <CaveView
        wines={cave.wines}
        movements={cave.movements}
        dishes={dishes}
        suppliers={carte.suppliers.map((s) => ({ id: s.id, name: s.name }))}
        canEdit={user.role === "gerant" || user.role === "manager"}
        showCosts={user.role === "gerant" || user.role === "manager"}
        now={Date.now()}
      />
    </>
  );
}
