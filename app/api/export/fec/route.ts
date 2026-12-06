import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getBilling } from "@/lib/data/billing";
import { getEstablishment } from "@/lib/data/establishment";
import { buildFec, fecFileName } from "@/lib/billing/engine";
import { parisParts } from "@/lib/menu/service";

export const dynamic = "force-dynamic";

const valid = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

/** Export du fichier des écritures comptables (FEC) pour l’expert-comptable. Réservé au gérant. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || user.role !== "gerant") return NextResponse.json({ error: "Accès réservé au gérant." }, { status: 403 });
  const from = valid(req.nextUrl.searchParams.get("du"));
  const to = valid(req.nextUrl.searchParams.get("au"));
  if (!from || !to || from > to) return NextResponse.json({ error: "Période invalide." }, { status: 400 });
  const [b, est] = await Promise.all([getBilling(), getEstablishment()]);
  const fec = buildFec({ closings: b.closings, invoices: b.invoices, suppliers: b.suppliers, from, to, validatedOn: parisParts(new Date()).date });
  return new NextResponse(fec.content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fecFileName(est.siret.slice(0, 9), to)}"`,
      "X-Fec-Lines": String(fec.lines),
      "X-Fec-Balanced": String(fec.balanced),
    },
  });
}
