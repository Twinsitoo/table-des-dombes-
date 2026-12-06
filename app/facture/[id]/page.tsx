import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getBilling } from "@/lib/data/billing";
import { getEstablishment } from "@/lib/data/establishment";
import { formatCents, formatDate } from "@/lib/format";
import { LATE_PENALTIES, invoiceTotals, lineHt, rateLabel } from "@/lib/billing/engine";
import { PrintButton } from "@/app/registre-haccp/print-button";

export const metadata = { title: "Facture" };
export const dynamic = "force-dynamic";

const KIND_TITLE = { facture: "Facture", avoir: "Facture d’avoir", acompte: "Facture d’acompte" } as const;

/** Facture imprimable (à enregistrer en PDF) avec les mentions obligatoires. */
export default async function FacturePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("facturation");
  const { id } = await params;
  const [{ invoices }, est] = await Promise.all([getBilling(), getEstablishment()]);
  const inv = invoices.find((i) => i.id === id);
  if (!inv) notFound();
  const t = invoiceTotals(inv.lines);
  const credited = inv.creditedInvoiceId ? invoices.find((i) => i.id === inv.creditedInvoiceId) : null;
  const sign = inv.kind === "avoir" ? -1 : 1;
  const money = (c: number) => formatCents(sign * Math.abs(c));

  return (
    <div className="facture min-h-dvh bg-white text-[12px] leading-snug text-black">
      <style>{`
        .facture table{width:100%;border-collapse:collapse}
        .facture th,.facture td{padding:5px 6px;text-align:left;vertical-align:top}
        .facture thead th{border-bottom:2px solid #000;font-weight:600}
        .facture tbody td{border-bottom:1px solid #ddd}
        .facture .r{text-align:right;font-variant-numeric:tabular-nums}
        @page{size:A4;margin:14mm}
        @media print{.no-print{display:none!important}}
      `}</style>
      <div className="mx-auto max-w-[800px] p-8 print:p-0">
        <div className="no-print mb-6 flex items-center justify-between rounded-lg bg-neutral-100 p-3 text-sm">
          <span>{inv.number ? "Aperçu de la facture. Utilisez « Enregistrer au format PDF » dans la fenêtre d’impression." : "Brouillon : la facture n’a pas encore de numéro. Émettez-la avant de l’envoyer."}</span>
          <PrintButton />
        </div>
        {!inv.number && <p className="mb-4 rounded border-2 border-dashed border-red-600 p-2 text-center text-lg font-bold text-red-600">BROUILLON · SANS VALEUR</p>}
        <header className="mb-8 flex items-start justify-between gap-6">
          <div>
            <p className="font-serif text-2xl font-bold">{est.name}</p>
            <p>{[est.legalName || est.name, est.legalForm].filter(Boolean).join(" · ")}{est.shareCapital ? ` au capital de ${est.shareCapital}` : ""}</p>
            {est.address && <p>{est.address}</p>}
            {(est.postalCode || est.city) && <p>{est.postalCode} {est.city}</p>}
            <p>{[est.phone, est.email].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-bold uppercase tracking-wide">{KIND_TITLE[inv.kind]}</h1>
            <p className="text-base font-semibold">N° {inv.number ?? "—"}</p>
            <p>Date d’émission : {inv.issueDate ? formatDate(inv.issueDate) : "—"}</p>
            {inv.serviceDate && <p>Date de la prestation : {formatDate(inv.serviceDate)}</p>}
            {inv.dueDate && inv.kind !== "avoir" && <p>Échéance : <b>{formatDate(inv.dueDate)}</b></p>}
            {credited?.number && <p>Annule la facture n° {credited.number}</p>}
          </div>
        </header>
        <section className="mb-8 ml-auto w-1/2 rounded border border-neutral-300 p-3">
          <p className="text-[10px] uppercase tracking-wider text-neutral-500">Facturé à</p>
          {inv.billTo.company && <p className="font-semibold">{inv.billTo.company}</p>}
          <p className={inv.billTo.company ? "" : "font-semibold"}>{inv.billTo.name}</p>
          {inv.billTo.address && <p className="whitespace-pre-line">{inv.billTo.address}</p>}
          {inv.billTo.siret && <p>SIRET : {inv.billTo.siret}</p>}
          {inv.billTo.vatNumber && <p>TVA intracom. : {inv.billTo.vatNumber}</p>}
        </section>
        <table>
          <thead><tr><th>Désignation</th><th className="r">Qté</th><th className="r">PU HT</th><th className="r">TVA</th><th className="r">Total HT</th></tr></thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.id}><td>{l.label}</td><td className="r">{l.quantity.toLocaleString("fr-FR")}</td><td className="r">{formatCents(l.unitPriceHtCents)}</td><td className="r">{rateLabel(l.vatRate)}</td><td className="r">{money(lineHt(l))}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 ml-auto w-72 space-y-1">
          <p className="flex justify-between"><span>Total HT</span><span className="tabular-nums">{money(t.htCents)}</span></p>
          {Object.entries(t.vat).map(([k, v]) => <p key={k} className="flex justify-between"><span>TVA {rateLabel(k)} sur {formatCents(v.htCents)}</span><span className="tabular-nums">{money(v.tvaCents)}</span></p>)}
          <p className="flex justify-between border-t-2 border-black pt-1 text-base font-bold"><span>Total TTC</span><span className="tabular-nums">{money(t.ttcCents)}</span></p>
          {inv.paidAt && <p className="text-right font-semibold">Acquittée le {formatDate(inv.paidAt.slice(0, 10))}</p>}
        </div>
        {inv.notes && <p className="mt-6 italic">{inv.notes}</p>}
        <footer className="mt-10 space-y-2 border-t border-neutral-300 pt-3 text-[10px] text-neutral-700">
          {inv.kind !== "avoir" && <p><b>Conditions de paiement :</b> {inv.paymentTerms}{est.iban ? ` IBAN ${est.iban}${est.bic ? ` · BIC ${est.bic}` : ""}.` : ""}</p>}
          {inv.kind !== "avoir" && <p>{LATE_PENALTIES}</p>}
          <p>
            {est.legalName || est.name}{est.legalForm ? `, ${est.legalForm}` : ""}{est.shareCapital ? ` au capital de ${est.shareCapital}` : ""} · SIRET {est.siret || "à compléter"}{est.rcs ? ` · RCS ${est.rcs}` : ""}{est.naf ? ` · NAF ${est.naf}` : ""} · TVA intracom. {est.vatNumber || "à compléter"}
          </p>
          {est.legalMentions && <p>{est.legalMentions}</p>}
        </footer>
      </div>
    </div>
  );
}
