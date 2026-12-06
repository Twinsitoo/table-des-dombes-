import { BellRing, CheckCircle2, Clock, MessageSquareText } from "lucide-react";
import type { Reservation } from "@/lib/reservations/engine";

/**
 * Bandeau « Confirmations automatiques » : personne n'a à confirmer les réservations à la main.
 * Les clients reçoivent un SMS ~2 h avant l'arrivée s'ils n'ont pas déjà confirmé.
 */
export function AutoConfirmStrip({ today, minutesBefore }: { today: Reservation[]; minutesBefore: number }) {
  const live = today.filter((r) => ["confirmee", "en_attente", "arrivee", "installee", "terminee"].includes(r.status));
  if (!live.length) return null;
  const confirmed = live.filter((r) => r.guestConfirmedAt).length;
  const waiting = live.filter((r) => r.lastCallAt && !r.guestConfirmedAt && ["confirmee", "en_attente"].includes(r.status)).length;
  const now = Date.now();
  const upcoming = live.filter((r) => ["confirmee", "en_attente"].includes(r.status) && !r.guestConfirmedAt && !r.lastCallAt && r.guestPhone && Date.parse(r.startsAt) > now
    && Date.parse(r.startsAt) - Date.parse(r.createdAt) > 3 * 3_600_000);
  const cancelled = today.filter((r) => r.status === "annulee" && r.cancelReason === "Annulée par le client").length;
  const Item = ({ icon: Icon, tone, n, label }: { icon: typeof Clock; tone: string; n: number; label: string }) => (
    <div className="flex items-center gap-2.5 rounded-xl bg-background/30 px-3 py-2">
      <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tone}`}><Icon className="size-4" /></span>
      <p className="text-sm leading-tight"><strong className="tabular">{n}</strong> <span className="text-muted-foreground">{label}</span></p>
    </div>
  );
  return (
    <div className="glass mb-6 flex flex-col gap-2 rounded-2xl p-2 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="flex items-center gap-2 px-3 text-xs font-medium tracking-widest text-brand uppercase">
        <MessageSquareText className="size-3.5" /> Confirmation automatique
      </div>
      <Item icon={CheckCircle2} tone="text-ok bg-ok/15" n={confirmed} label={`client${confirmed > 1 ? "s" : ""} ${confirmed > 1 ? "ont" : "a"} confirmé`} />
      <Item icon={BellRing} tone="text-salle bg-salle/15" n={waiting} label={`SMS envoyé${waiting > 1 ? "s" : ""}, sans réponse`} />
      <Item icon={Clock} tone="text-brand bg-brand/15" n={upcoming.length} label={`SMS partira ${minutesBefore / 60} h avant l’arrivée`} />
      {cancelled > 0 && <Item icon={MessageSquareText} tone="text-alert bg-alert/15" n={cancelled} label={`annulation${cancelled > 1 ? "s" : ""} par SMS, table libérée`} />}
      <p className="px-3 text-xs text-muted-foreground sm:ml-auto">Rien à confirmer : c’est automatique.</p>
    </div>
  );
}
