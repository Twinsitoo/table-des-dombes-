import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarDays, CheckCircle2, CreditCard, Store } from "lucide-react";
import { GlassCard } from "@/components/glass";
import { getPublicPreorder } from "@/lib/data/emporter";
import { PREORDER_STATUS_META } from "@/lib/emporter/engine";
import { formatCents, formatLongDate, formatWeight } from "@/lib/format";
import { PublicShell } from "../../public-shell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Précommande enregistrée", robots: { index: false } };

export default async function PreorderConfirmationPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paiement?: string }>;
}) {
  const { id } = await params;
  const { paiement } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const p = await getPublicPreorder(id);
  if (!p) notFound();
  const due = p.totalCents - (p.depositPaidAt ? p.depositCents : 0);

  return (
    <PublicShell>
      <div className="text-center">
        <CheckCircle2 className="mx-auto size-14 text-ok" />
        <h1 className="mt-3 font-serif text-4xl font-semibold">Précommande enregistrée</h1>
        <p className="mt-2 text-muted-foreground">
          Au nom de {p.guestName} · <span className="font-medium text-foreground">{PREORDER_STATUS_META[p.status].label}</span>
        </p>
      </div>
      {paiement === "annule" && !p.depositPaidAt && (
        <p className="mt-5 rounded-xl border border-warn/40 bg-warn/10 px-4 py-2 text-center text-sm text-warn">
          Le paiement de l’acompte n’a pas abouti : nous vous contacterons pour le régler.
        </p>
      )}
      <GlassCard className="mt-6 space-y-3">
        <p className="font-serif text-2xl font-semibold">{p.itemName}</p>
        <p className="text-lg"><strong className="tabular">{formatWeight(p.quantityG)}</strong> · {formatCents(p.totalCents)}</p>
        <p className="flex items-center gap-2">
          <CalendarDays className="size-5 shrink-0 text-emporter" />
          <span>Retrait le <strong>{formatLongDate(`${p.pickupDate}T12:00:00Z`, true)}</strong>{p.pickupSlot ? `, ${p.pickupSlot}` : ""}</span>
        </p>
        {p.depositCents > 0 && (
          <p className="flex items-center gap-2 text-sm">
            {p.depositPaidAt ? (
              <><CreditCard className="size-4 text-ok" /> Acompte de {formatCents(p.depositCents)} réglé.</>
            ) : (
              <><Store className="size-4 text-emporter" /> Acompte de {formatCents(p.depositCents)} à régler au restaurant pour confirmer.</>
            )}
          </p>
        )}
        <p className="text-sm text-muted-foreground">Reste à régler au retrait : {formatCents(due)}. Un rappel vous sera envoyé la veille.</p>
      </GlassCard>
    </PublicShell>
  );
}
