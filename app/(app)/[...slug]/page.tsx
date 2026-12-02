import { notFound } from "next/navigation";
import { Hammer } from "lucide-react";
import { ALL_NAV_ITEMS } from "@/lib/navigation";
import { PageHeader } from "@/components/data/page-header";
import { EmptyState } from "@/components/data/empty-state";

/** Écran provisoire des modules pas encore livrés (remplacé module par module). */
export default async function ModulePlaceholder({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const item = ALL_NAV_ITEMS.find((i) => i.href === `/${slug[0]}`);
  if (!item) notFound();

  return (
    <>
      <PageHeader eyebrow="Module" title={item.label} />
      <div className="glass rounded-2xl">
        <EmptyState
          icon={Hammer}
          title="Module en cours de construction"
          description="Ce module arrive dans une prochaine étape du développement."
        />
      </div>
    </>
  );
}
