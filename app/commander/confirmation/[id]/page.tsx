import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock, CreditCard, MapPin, Package, Store } from "lucide-react";
import { GlassCard } from "@/components/glass";
import { getPublicOrder } from "@/lib/data/emporter";
import { TAKEAWAY_STATUS_META } from "@/lib/emporter/engine";
import { formatCents, formatLongDate, formatTime } from "@/lib/format";
import { PublicShell } from "../../public-shell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Commande confirmée", robots: { index: false } };

export default async function ConfirmationPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paiement?: string }>;
}) {
  const { id } = await params;
  const { paiement } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const res = await getPublicOrder(id);
  if (!res || res.order.mode !== "emporter") notFound();
  const o = res.order;
  const status = o.takeawayStatus ?? "recue";
  const lines = o.items.filter((i) => !i.voidedAt);
  const cancelled = status === "annulee";

  return (
    <PublicShell>
      <div className="text-center">
        {cancelled ? <Package className="mx-auto size-14 text-alert" /> : <CheckCircle2 className="mx-auto size-14 text-ok" />}
        <h1 className="mt-3 font-serif text-4xl font-semibold">{cancelled ? "Commande annulée" : "Merci, c’est noté !"}</h1>
        <p className="mt-2 text-muted-foreground">
          Commande n° <strong className="text-foreground">{o.number}</strong> au nom de {o.guestName} ·{" "}
          <span className="font-medium text-foreground">{TAKEAWAY_STATUS_META[status].label}</span>
        </p>
      </div>

      {paiement === "annule" && !o.paidOnline && (
        <p className="mt-5 rounded-xl border border-warn/40 bg-warn/10 px-4 py-2 text-center text-sm text-warn">
          Le paiement en ligne n’a pas abouti : votre commande est bien enregistrée, vous réglerez au retrait.
        </p>
      )}

      <GlassCard className="mt-6 space-y-4">
        {o.pickupAt && (
          <p className="flex items-center gap-3 text-lg">
            <Clock className="size-5 shrink-0 text-emporter" />
            <span>
              Retrait <strong>{formatLongDate(o.pickupAt)}</strong> à <strong className="tabular">{formatTime(o.pickupAt)}</strong>
            </span>
          </p>
        )}
        <p className="flex items-center gap-3 text-sm text-muted-foreground"><MapPin className="size-5 text-emporter" /> Au comptoir de La Table des Dombes</p>
        <ul className="divide-y divide-glass-border border-y border-glass-border">
          {lines.map((i) => (
            <li key={i.id} className="flex gap-3 py-2 text-sm">
              <span className="w-6 font-semibold tabular">{i.quantity}×</span>
              <span className="flex-1">
                {i.label}
                {i.choices.length > 0 && <span className="block text-xs text-muted-foreground">{i.choices.map((c) => c.label).join(" · ")}</span>}
              </span>
              <span className="tabular">{formatCents(i.totalCents)}</span>
            </li>
          ))}
        </ul>
        <p className="flex items-baseline justify-between">
          <span className="text-muted-foreground">Total TTC</span>
          <span className="font-serif text-2xl font-semibold tabular">{formatCents(o.totalCents)}</span>
        </p>
        <p className="flex items-center gap-2 text-sm">
          {o.paidOnline ? (
            <><CreditCard className="size-4 text-ok" /> Payée en ligne.</>
          ) : (
            <><Store className="size-4 text-emporter" /> À régler au retrait (CB, espèces, titres-restaurant).</>
          )}
        </p>
      </GlassCard>
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Un empêchement ? Appelez-nous pour modifier ou annuler votre commande. Gardez cette page : elle affiche l’état de votre commande.
      </p>
    </PublicShell>
  );
}
