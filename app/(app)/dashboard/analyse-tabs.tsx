import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Retour à l'accueil simplifié depuis l'analyse détaillée. */
export function AnalyseTabs() {
  return (
    <Button variant="outline" nativeButton={false} render={<Link href="/dashboard" />}>
      <ArrowLeft className="size-4" /> Accueil
    </Button>
  );
}
