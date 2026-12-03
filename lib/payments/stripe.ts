import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Paiement en ligne Stripe Checkout (click & collect, acomptes des précommandes).
 * Appels REST directs (pas de SDK). Sans STRIPE_SECRET_KEY : paiement au retrait,
 * sur la caisse certifiée — l'application n'encaisse jamais elle-même.
 */
export const stripeEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);

export interface CheckoutInput {
  amountCents: number;
  name: string;
  description?: string;
  email?: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}

export async function createCheckoutSession(input: CheckoutInput): Promise<{ id: string; url: string }> {
  const body = new URLSearchParams({
    mode: "payment",
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    locale: "fr",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": String(input.amountCents),
    "line_items[0][price_data][product_data][name]": input.name,
  });
  if (input.description) body.set("line_items[0][price_data][product_data][description]", input.description);
  if (input.email) body.set("customer_email", input.email);
  for (const [k, v] of Object.entries(input.metadata)) {
    body.set(`metadata[${k}]`, v);
    body.set(`payment_intent_data[metadata][${k}]`, v);
  }
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await res.json()) as { id?: string; url?: string; error?: { message?: string } };
  if (!res.ok || !json.url || !json.id) throw new Error(json.error?.message ?? "Paiement en ligne indisponible.");
  return { id: json.id, url: json.url };
}

/** Vérifie l'en-tête `Stripe-Signature` (HMAC SHA-256, tolérance 5 min). */
export function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSec = 300): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

export function appUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Empreinte bancaire (groupes) : Checkout en mode « setup ». La carte est enregistrée
 * sans débit ; elle ne pourra être débitée qu'en cas de no-show, selon la politique affichée.
 */
export async function createCardHoldSession(input: {
  email?: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<{ id: string; url: string }> {
  const body = new URLSearchParams({
    mode: "setup",
    currency: "eur",
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    locale: "fr",
    "payment_method_types[0]": "card",
    "custom_text[submit][message]": input.description.slice(0, 1000),
  });
  if (input.email) body.set("customer_email", input.email);
  body.set("customer_creation", "always");
  for (const [k, v] of Object.entries(input.metadata)) {
    body.set(`metadata[${k}]`, v);
    body.set(`setup_intent_data[metadata][${k}]`, v);
  }
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await res.json()) as { id?: string; url?: string; error?: { message?: string } };
  if (!res.ok || !json.url || !json.id) throw new Error(json.error?.message ?? "Empreinte bancaire indisponible.");
  return { id: json.id, url: json.url };
}
