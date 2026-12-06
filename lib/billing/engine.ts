/**
 * Facturation et comptabilité : règles pures (totaux, TVA, statuts, FEC).
 * Les taux de TVA restent paramétrables et doivent être validés par l'expert-comptable.
 */
import type { Tone } from "@/lib/constants/statuses";
import type { PaymentMethod } from "@/lib/dashboard/engine";

export type InvoiceStatus = "brouillon" | "envoyee" | "payee" | "en_retard" | "annulee";
export type InvoiceKind = "facture" | "avoir" | "acompte";

export interface InvoiceLine {
  id: string;
  label: string;
  quantity: number;
  unitPriceHtCents: number;
  vatRate: number; // 0.055, 0.1, 0.2
}

export interface Invoice {
  id: string;
  number: string | null;
  kind: InvoiceKind;
  status: InvoiceStatus;
  customerId: string | null;
  billTo: { name: string; company?: string; address?: string; vatNumber?: string; siret?: string };
  issueDate: string | null;
  serviceDate: string | null;
  dueDate: string | null;
  lines: InvoiceLine[];
  paymentTerms: string;
  notes?: string;
  sentAt: string | null;
  paidAt: string | null;
  creditedInvoiceId: string | null;
  reminders: string[];
  createdAt: string;
}

export interface SupplierInvoice {
  id: string;
  supplierId: string | null;
  supplierName: string;
  number: string;
  issueDate: string;
  dueDate: string | null;
  htCents: number;
  vatCents: number;
  ttcCents: number;
  fileName?: string;
  aiStatus: "a_lire" | "en_cours" | "lue" | "validee" | "erreur";
  lines: { label: string; qty: number; unit: string; unitPriceCents: number }[];
  receiptId: string | null;
  paidAt: string | null;
  exportedAt: string | null;
}

export interface DailyClosing {
  date: string;
  zNumber: string;
  ttcCents: number;
  htCents: number;
  vat: Record<string, { htCents: number; tvaCents: number }>;
  payments: Partial<Record<PaymentMethod, number>>;
  coversMidi: number;
  coversSoir: number;
  tickets: number;
  offeredCents: number;
  tipsCents: number;
  source: "import" | "estimation";
  reconciled: boolean;
  diffCents: number;
  incidents?: string;
}

export const VAT_RATES = [
  { rate: 0.1, label: "10 %", usage: "Sur place et emporter à consommer immédiatement" },
  { rate: 0.055, label: "5,5 %", usage: "Produits alimentaires à emporter non consommés immédiatement (épicerie, foie gras, saumon au kilo)" },
  { rate: 0.2, label: "20 %", usage: "Boissons alcoolisées" },
] as const;
export const rateKey = (r: number) => String(Math.round(r * 1000) / 1000);
export const rateLabel = (r: number | string) => `${(Number(r) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  brouillon: { label: "Brouillon", tone: "neutral" },
  envoyee: { label: "Envoyée", tone: "salle" },
  payee: { label: "Payée", tone: "ok" },
  en_retard: { label: "En retard", tone: "alert" },
  annulee: { label: "Annulée", tone: "neutral" },
};

export const DEFAULT_PAYMENT_TERMS = "Paiement à 30 jours à réception de facture, par virement.";
export const LATE_PENALTIES = "Pénalités de retard : trois fois le taux d’intérêt légal. Indemnité forfaitaire pour frais de recouvrement : 40 € (art. L441-10 du Code de commerce). Pas d’escompte pour paiement anticipé.";

// ------------------------------------------------------------------ Totaux
export function lineHt(l: Pick<InvoiceLine, "quantity" | "unitPriceHtCents">) {
  return Math.round(l.quantity * l.unitPriceHtCents);
}

/** TVA calculée par taux sur le total HT du taux (et non ligne à ligne), arrondie au centime. */
export function invoiceTotals(lines: Pick<InvoiceLine, "quantity" | "unitPriceHtCents" | "vatRate">[]) {
  const vat: Record<string, { htCents: number; tvaCents: number }> = {};
  for (const l of lines) {
    const k = rateKey(l.vatRate);
    vat[k] ??= { htCents: 0, tvaCents: 0 };
    vat[k].htCents += lineHt(l);
  }
  for (const [k, v] of Object.entries(vat)) v.tvaCents = Math.round(v.htCents * Number(k));
  const ht = Object.values(vat).reduce((s, v) => s + v.htCents, 0);
  const tva = Object.values(vat).reduce((s, v) => s + v.tvaCents, 0);
  return { htCents: ht, tvaCents: tva, ttcCents: ht + tva, vat };
}

export function invoiceState(i: Invoice, today: string): InvoiceStatus {
  if (i.status === "envoyee" && i.dueDate && i.dueDate < today) return "en_retard";
  return i.status;
}

/** Ventilation TTC → HT / TVA d’un montant mixte (ex. Champagne gourmand) selon les parts de chaque taux. */
export function splitTtc(ttcCents: number, shares: { rate: number; share: number }[]) {
  const out: Record<string, { htCents: number; tvaCents: number }> = {};
  let left = ttcCents;
  shares.forEach((s, i) => {
    const part = i === shares.length - 1 ? left : Math.round(ttcCents * s.share);
    left -= part;
    const ht = Math.round(part / (1 + s.rate));
    out[rateKey(s.rate)] = { htCents: (out[rateKey(s.rate)]?.htCents ?? 0) + ht, tvaCents: (out[rateKey(s.rate)]?.tvaCents ?? 0) + part - ht };
  });
  return out;
}

export function addVat(a: Record<string, { htCents: number; tvaCents: number }>, b: Record<string, { htCents: number; tvaCents: number }>, sign = 1) {
  const out = structuredClone(a);
  for (const [k, v] of Object.entries(b)) {
    out[k] ??= { htCents: 0, tvaCents: 0 };
    out[k].htCents += sign * v.htCents;
    out[k].tvaCents += sign * v.tvaCents;
  }
  return out;
}

// ------------------------------------------------------------------ TVA
export function vatReturn(closings: DailyClosing[], invoices: Invoice[], suppliers: SupplierInvoice[], from: string, to: string) {
  const inR = (d: string | null) => !!d && d >= from && d <= to;
  let collected: Record<string, { htCents: number; tvaCents: number }> = {};
  for (const c of closings.filter((c) => inR(c.date))) collected = addVat(collected, c.vat);
  // Les factures liées à un ticket de caisse sont déjà dans le Z ; seules les factures hors caisse (événements, pros) s’ajoutent.
  for (const i of invoices.filter((i) => i.status !== "brouillon" && i.status !== "annulee" && inR(i.issueDate))) {
    collected = addVat(collected, invoiceTotals(i.lines).vat, i.kind === "avoir" ? -1 : 1);
  }
  const deductible = suppliers.filter((s) => inR(s.issueDate) && s.aiStatus === "validee").reduce((s, x) => s + x.vatCents, 0);
  const collectedTotal = Object.values(collected).reduce((s, v) => s + v.tvaCents, 0);
  return { collected, collectedTotal, deductible, due: collectedTotal - deductible };
}

// ------------------------------------------------------------------ FEC
/**
 * Fichier des écritures comptables (art. A47 A-1 du LPF) : 18 colonnes séparées par des tabulations.
 * Plan de comptes simplifié, à ajuster avec l'expert-comptable.
 */
export const ACCOUNTS = {
  ventes: { "0.1": ["70610000", "Ventes restauration TVA 10 %"], "0.055": ["70620000", "Ventes à emporter TVA 5,5 %"], "0.2": ["70630000", "Ventes boissons alcoolisées TVA 20 %"] } as Record<string, [string, string]>,
  tvaCollectee: { "0.1": ["44571100", "TVA collectée 10 %"], "0.055": ["44571055", "TVA collectée 5,5 %"], "0.2": ["44571200", "TVA collectée 20 %"] } as Record<string, [string, string]>,
  tvaDeductible: ["44566000", "TVA déductible sur biens et services"] as [string, string],
  achats: ["60100000", "Achats de matières premières et boissons"] as [string, string],
  fournisseurs: ["40100000", "Fournisseurs"] as [string, string],
  clients: ["41100000", "Clients"] as [string, string],
  reglements: {
    cb: ["51120000", "Cartes bancaires à encaisser"], especes: ["53000000", "Caisse"], ticket_restaurant: ["51130000", "Titres-restaurant à encaisser"],
    cheque: ["51121000", "Chèques à encaisser"], cheque_vacances: ["51131000", "Chèques-vacances à encaisser"], carte_cadeau: ["41910000", "Cartes cadeaux (avances clients)"],
    virement: ["51200000", "Banque"], stripe: ["51150000", "Paiements en ligne à encaisser"], autre: ["47100000", "Compte d’attente"],
  } as Record<PaymentMethod, [string, string]>,
  ecart: ["65800000", "Écarts de caisse"] as [string, string],
};

const fecAmount = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const fecDate = (d: string) => d.replace(/-/g, "");

export function buildFec(input: { closings: DailyClosing[]; invoices: Invoice[]; suppliers: SupplierInvoice[]; from: string; to: string; validatedOn: string }) {
  const head = ["JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib", "CompAuxNum", "CompAuxLib", "PieceRef", "PieceDate", "EcritureLib", "Debit", "Credit", "EcritureLet", "DateLet", "ValidDate", "Montantdevise", "Idevise"];
  const rows: string[][] = [];
  let n = 0;
  const inR = (d: string | null) => !!d && d >= input.from && d <= input.to;
  const push = (j: [string, string], num: string, date: string, acc: [string, string], aux: [string, string] | null, piece: string, lib: string, debit: number, credit: number) => {
    if (!debit && !credit) return;
    rows.push([j[0], j[1], num, fecDate(date), acc[0], acc[1], aux?.[0] ?? "", aux?.[1] ?? "", piece, fecDate(date), lib.replace(/[\t\r\n]/g, " "), fecAmount(debit), fecAmount(credit), "", "", fecDate(input.validatedOn), "", ""]);
  };
  const VE: [string, string] = ["VE", "Ventes"];
  const HA: [string, string] = ["HA", "Achats"];

  for (const c of input.closings.filter((c) => inR(c.date)).sort((a, b) => a.date.localeCompare(b.date))) {
    const num = `VE${String(++n).padStart(6, "0")}`;
    const lib = `Z ${c.zNumber} du ${c.date.split("-").reverse().join("/")}`;
    let paid = 0;
    for (const [m, v] of Object.entries(c.payments) as [PaymentMethod, number][]) {
      paid += v;
      push(VE, num, c.date, ACCOUNTS.reglements[m] ?? ACCOUNTS.reglements.autre, null, c.zNumber, lib, v, 0);
    }
    for (const [k, v] of Object.entries(c.vat)) {
      push(VE, num, c.date, ACCOUNTS.ventes[k] ?? ACCOUNTS.ventes["0.1"], null, c.zNumber, lib, 0, v.htCents);
      push(VE, num, c.date, ACCOUNTS.tvaCollectee[k] ?? ACCOUNTS.tvaCollectee["0.1"], null, c.zNumber, lib, 0, v.tvaCents);
    }
    const sold = Object.values(c.vat).reduce((s, v) => s + v.htCents + v.tvaCents, 0);
    const diff = paid - sold;
    if (diff > 0) push(VE, num, c.date, ["75800000", "Produits divers de gestion"], null, c.zNumber, `${lib} écart`, 0, diff);
    if (diff < 0) push(VE, num, c.date, ACCOUNTS.ecart, null, c.zNumber, `${lib} écart`, -diff, 0);
  }

  for (const i of input.invoices.filter((i) => i.number && i.status !== "brouillon" && inR(i.issueDate))) {
    const num = `VE${String(++n).padStart(6, "0")}`;
    const t = invoiceTotals(i.lines);
    const avoir = i.kind === "avoir";
    const aux: [string, string] = [`C${(i.customerId ?? i.billTo.name).slice(0, 8).toUpperCase()}`, i.billTo.company || i.billTo.name];
    const lib = `${avoir ? "Avoir" : "Facture"} ${i.number} ${i.billTo.company || i.billTo.name}`;
    push(VE, num, i.issueDate!, ACCOUNTS.clients, aux, i.number!, lib, avoir ? 0 : t.ttcCents, avoir ? t.ttcCents : 0);
    for (const [k, v] of Object.entries(t.vat)) {
      push(VE, num, i.issueDate!, ACCOUNTS.ventes[k] ?? ACCOUNTS.ventes["0.1"], null, i.number!, lib, avoir ? v.htCents : 0, avoir ? 0 : v.htCents);
      push(VE, num, i.issueDate!, ACCOUNTS.tvaCollectee[k] ?? ACCOUNTS.tvaCollectee["0.1"], null, i.number!, lib, avoir ? v.tvaCents : 0, avoir ? 0 : v.tvaCents);
    }
  }

  let h = 0;
  for (const s of input.suppliers.filter((s) => s.aiStatus === "validee" && inR(s.issueDate))) {
    const num = `HA${String(++h).padStart(6, "0")}`;
    const aux: [string, string] = [`F${(s.supplierId ?? s.supplierName).slice(0, 8).toUpperCase()}`, s.supplierName];
    const lib = `Facture ${s.number} ${s.supplierName}`;
    push(HA, num, s.issueDate, ACCOUNTS.achats, null, s.number, lib, s.htCents, 0);
    push(HA, num, s.issueDate, ACCOUNTS.tvaDeductible, null, s.number, lib, s.vatCents, 0);
    push(HA, num, s.issueDate, ACCOUNTS.fournisseurs, aux, s.number, lib, 0, s.ttcCents);
  }

  const debit = rows.reduce((s, r) => s + Math.round(Number(r[11].replace(",", ".")) * 100), 0);
  const credit = rows.reduce((s, r) => s + Math.round(Number(r[12].replace(",", ".")) * 100), 0);
  return { content: [head, ...rows].map((r) => r.join("\t")).join("\r\n"), lines: rows.length, debit, credit, balanced: debit === credit };
}

export function fecFileName(siren: string, closingDate: string) {
  return `${(siren || "000000000").replace(/\D/g, "").slice(0, 9).padEnd(9, "0")}FEC${fecDate(closingDate)}.txt`;
}
