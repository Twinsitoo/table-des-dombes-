import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarDays, CheckCircle2, Clock, CreditCard, Gift, MapPin, Users, XCircle } from "lucide-react";
import { GlassCard } from "@/components/glass";
import { getReservationByToken } from "@/lib/data/reservations";
import { RESERVATION_STATUS_META, isActive } from "@/lib/reservations/engine";
import { formatLongDate, formatTime } from "@/lib/format";
import { ALLERGEN_BY_CODE } from "@/lib/constants/allergens";
import { PublicShell } from "../../../commander/public-shell";
import { RespondButtons } from "./respond-buttons";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Votre réservation", robots: { index: false } };

export default async function ReservationConfirmationPage({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ embed?: string; empreinte?: string; action?: string }>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  const r = await getReservationByToken(token);
  if (!r) notFound();
  const cancelled = r.status === "annulee";
  const pendingHold = r.status === "en_attente" && r.cardHoldStatus === "demandee";
  const editable = isActive(r) && (r.status === "en_attente" || r.status === "confirmee") && new Date(r.startsAt).getTime() > Date.now();

  return (
    <PublicShell embed={sp.embed === "1"} nav={{ href: "/reserver", label: "Nouvelle réservation" }}>
      <div className="text-center">
        {cancelled ? <XCircle className="mx-auto size-14 text-alert" /> : <CheckCircle2 className={pendingHold || r.status === "en_attente" ? "mx-auto size-14 text-warn" : "mx-auto size-14 text-ok"} />}
        <h1 className="mt-3 font-serif text-4xl font-semibold">
          {cancelled ? "Réservation annulée" : r.status === "en_attente" ? "Demande enregistrée" : "À très bientôt !"}
        </h1>
        <p className="mt-2 text-muted-foreground">
          Au nom de {r.guestName} · <span className="font-medium text-foreground">{RESERVATION_STATUS_META[r.status].label}</span>
        </p>
      </div>

      {sp.empreinte === "annule" && pendingHold && (
        <p className="mt-5 rounded-xl border border-warn/40 bg-warn/10 px-4 py-2 text-center text-sm text-warn">
          L’empreinte bancaire n’a pas été enregistrée : votre demande reste en attente, nous vous recontacterons.
        </p>
      )}
      {sp.empreinte === "ok" && (
        <p className="mt-5 rounded-xl border border-ok/40 bg-ok/10 px-4 py-2 text-center text-sm text-ok">Empreinte enregistrée : merci, votre table est garantie.</p>
      )}

      <GlassCard className="mt-6 space-y-3">
        <p className="flex items-center gap-3 text-lg">
          <CalendarDays className="size-5 shrink-0 text-salle" />
          <span className="first-letter:uppercase"><strong>{formatLongDate(r.startsAt, true)}</strong></span>
        </p>
        <p className="flex items-center gap-3 text-lg"><Clock className="size-5 shrink-0 text-salle" /><strong className="tabular">{formatTime(r.startsAt)}</strong></p>
        <p className="flex items-center gap-3">
          <Users className="size-5 shrink-0 text-salle" />
          {r.adults} adulte{r.adults > 1 ? "s" : ""}{r.children ? ` et ${r.children} enfant${r.children > 1 ? "s" : ""}` : ""}
        </p>
        {r.occasion && <p className="flex items-center gap-3"><Gift className="size-5 shrink-0 text-brand" />{r.occasion}</p>}
        {r.allergies.length > 0 && (
          <p className="text-sm text-muted-foreground">Allergies signalées : {r.allergies.map((a) => ALLERGEN_BY_CODE[a]?.fr ?? a).join(", ")}. La cuisine est prévenue.</p>
        )}
        {r.cardHoldStatus === "enregistree" && <p className="flex items-center gap-2 text-sm text-ok"><CreditCard className="size-4" /> Réservation garantie par empreinte bancaire.</p>}
        {pendingHold && r.paymentLink && (
          <a href={r.paymentLink} className="flex items-center gap-2 text-sm font-medium text-warn underline underline-offset-4">
            <CreditCard className="size-4" /> Enregistrer l’empreinte bancaire pour confirmer
          </a>
        )}
        <p className="flex items-center gap-3 text-sm text-muted-foreground"><MapPin className="size-5 text-salle" /> La Table des Dombes</p>
      </GlassCard>

      {editable && <RespondButtons token={token} status={r.status} pendingHold={pendingHold} />}
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Gardez cette page : elle vous permet de confirmer ou d’annuler votre venue. Un rappel vous sera envoyé la veille.
      </p>
    </PublicShell>
  );
}
