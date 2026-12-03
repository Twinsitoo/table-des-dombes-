"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReservationStatus } from "@/lib/reservations/engine";
import { respondAction } from "../../actions";

export function RespondButtons({ token, status, pendingHold }: { token: string; status: ReservationStatus; pendingHold: boolean }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const act = (action: "confirmer" | "annuler") =>
    start(async () => {
      if (action === "annuler" && !window.confirm("Annuler votre réservation ?")) return;
      const res = await respondAction(token, action);
      if (!res.ok) return void toast.error(res.error);
      toast.success(action === "confirmer" ? "Merci, votre venue est confirmée." : "Votre réservation est annulée.");
      router.refresh();
    });
  return (
    <div className="mt-5 flex flex-wrap justify-center gap-2">
      {status === "en_attente" && !pendingHold && (
        <Button disabled={pending} onClick={() => act("confirmer")} className="bg-salle text-black hover:bg-salle/90"><Check /> Je confirme ma venue</Button>
      )}
      <Button variant="outline" disabled={pending} onClick={() => act("annuler")}><X /> Annuler la réservation</Button>
    </div>
  );
}
