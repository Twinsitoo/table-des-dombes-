import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { AUTOMATION_BY_KEY, type AutomationKey } from "@/lib/automations/catalog";
import { logInbound, sign } from "@/lib/automations/run";

export const dynamic = "force-dynamic";

/**
 * Retour d'un workflow n8n : POST /api/webhooks/n8n/<clé>, corps JSON
 * { status: "success" | "error", error?, data? }, signé en HMAC-SHA256 (en-tête X-Signature).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!AUTOMATION_BY_KEY[key as AutomationKey]) return NextResponse.json({ error: "Automatisation inconnue" }, { status: 404 });
  const raw = await req.text();
  const expected = sign(raw);
  const got = req.headers.get("x-signature") ?? "";
  if (!expected || expected.length !== got.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(got))) {
    return NextResponse.json({ error: "Signature invalide" }, { status: 401 });
  }
  let body: { status?: string; error?: string; data?: Record<string, unknown> };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 });
  }
  const status = body.status === "error" ? "error" : "success";
  await logInbound(key as AutomationKey, body.data ?? {}, status, body.error);
  return NextResponse.json({ ok: true });
}
