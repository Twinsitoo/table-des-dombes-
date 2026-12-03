import { NextResponse } from "next/server";
import { markOrderPaidOnline, markPreorderDepositPaid } from "@/lib/data/emporter";
import { setCardHold } from "@/lib/data/reservations";
import { verifyStripeSignature } from "@/lib/payments/stripe";

/** Retour de paiement Stripe : commande à emporter payée ou acompte de précommande réglé. */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook Stripe non configuré" }, { status: 503 });
  const payload = await req.text();
  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret)) {
    return NextResponse.json({ error: "Signature invalide" }, { status: 400 });
  }
  const event = JSON.parse(payload) as { type: string; data: { object: { id: string; payment_status?: string; payment_intent?: string | null; setup_intent?: string | null; mode?: string; metadata?: Record<string, string> } } };
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object;
    if (s.mode === "setup" && s.metadata?.kind === "reservation" && s.metadata.id) {
      await setCardHold(s.metadata.id, "enregistree", { setupIntentId: s.setup_intent ?? undefined });
    }
    if (s.payment_status === "paid") {
      const kind = s.metadata?.kind;
      const id = s.metadata?.id;
      if (kind === "order" && id) await markOrderPaidOnline(id, s.id, s.payment_intent ?? null);
      if (kind === "preorder" && id) await markPreorderDepositPaid(id, s.id, s.payment_intent ?? null);
    }
  }
  return NextResponse.json({ received: true });
}
