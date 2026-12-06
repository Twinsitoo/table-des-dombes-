import { NextResponse, type NextRequest } from "next/server";
import { AUTOMATION_BY_KEY, type AutomationKey } from "@/lib/automations/catalog";
import { runScheduled } from "@/lib/automations/jobs";

export const dynamic = "force-dynamic";

/**
 * Tâches planifiées (cron Vercel, voir vercel.json, ou n8n) : GET /api/cron/<clé>
 * avec l'en-tête « Authorization: Bearer $CRON_SECRET ».
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const { key } = await params;
  const def = AUTOMATION_BY_KEY[key as AutomationKey];
  if (!def || def.type !== "schedule") return NextResponse.json({ error: "Tâche inconnue" }, { status: 404 });
  const result = await runScheduled(def.key, { withData: false });
  return NextResponse.json({ key, ...result });
}
