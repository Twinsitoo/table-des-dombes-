import "server-only";
import { fireAutomation } from "@/lib/automations/run";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import { demoDb } from "./demo-store";
import { getSalesHistory } from "./dashboard";
import { getStocks } from "./stocks";
import { getEstablishment } from "./establishment";
import { parisParts } from "@/lib/menu/service";
import type { DailySales } from "@/lib/dashboard/engine";
import { getPosProvider, reconciliationDiff, type PosProviderId, type ZReport } from "@/lib/pos/provider";
import {
  DEFAULT_PAYMENT_TERMS, addVat, invoiceTotals, splitTtc,
  type DailyClosing, type Invoice, type InvoiceLine, type SupplierInvoice,
} from "@/lib/billing/engine";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const today = () => parisParts(new Date()).date;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function sb() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

export interface BillingData {
  invoices: Invoice[];
  suppliers: SupplierInvoice[];
  closings: DailyClosing[];
  supplierList: { id: string; name: string }[];
  posProvider: PosProviderId;
}

interface DemoBilling {
  seeded: boolean;
  invoices: Invoice[];
  suppliers: SupplierInvoice[];
  imported: Record<string, DailyClosing>;
  reconciled: Record<string, { reconciled: boolean; incidents?: string }>;
  seq: Record<string, number>;
}

// ================================================================== Clôtures (Z)
/** Ventilation de TVA estimée depuis les ventes du jour (en production, elle vient du Z importé). */
function closingFromSales(d: DailySales, i: number): DailyClosing {
  let vat: DailyClosing["vat"] = {};
  vat = addVat(vat, splitTtc(d.foodCents, [{ rate: 0.1, share: 1 }]));
  vat = addVat(vat, splitTtc(d.drinksCents, [{ rate: 0.2, share: 0.68 }, { rate: 0.1, share: 0.32 }]));
  vat = addVat(vat, splitTtc(d.surPlaceCents - d.foodCents - d.drinksCents + d.emporterCents, [{ rate: 0.1, share: 1 }]));
  vat = addVat(vat, splitTtc(d.kiloCents + d.epicerieCents, [{ rate: 0.055, share: 1 }]));
  for (const k of Object.keys(vat)) if (!vat[k].htCents) delete vat[k];
  const ttc = d.surPlaceCents + d.emporterCents + d.kiloCents + d.epicerieCents;
  const payments = { ...d.payments };
  // Petit écart d'espèces certains jours, pour l'exemple du rapprochement
  if (i % 17 === 5 && payments.especes) payments.especes -= 1240;
  return {
    date: d.date, zNumber: `Z${String(4100 + i).padStart(4, "0")}`, ttcCents: ttc, htCents: Object.values(vat).reduce((s, v) => s + v.htCents, 0), vat, payments,
    coversMidi: d.coversMidi, coversSoir: d.coversSoir, tickets: d.tickets, offeredCents: d.offeredCents, tipsCents: 0, source: "estimation", reconciled: false,
    diffCents: reconciliationDiff({ revenueTtcCents: ttc, payments }),
  };
}

function closingFromZ(z: ZReport): DailyClosing {
  return {
    date: z.businessDate, zNumber: z.zNumber, ttcCents: z.revenueTtcCents, htCents: Object.values(z.vat).reduce((s, v) => s + v.htCents, 0), vat: z.vat, payments: z.payments,
    coversMidi: z.coversMidi, coversSoir: z.coversSoir, tickets: z.tickets, offeredCents: z.offeredCents, tipsCents: z.tipsCents, source: "import", reconciled: false, diffCents: reconciliationDiff(z),
  };
}

async function demoClosings(b: DemoBilling): Promise<DailyClosing[]> {
  const t = today();
  const h = await getSalesHistory(addDays(t, -120), addDays(t, -1));
  const base = h.days.filter((d) => d.surPlaceCents + d.emporterCents + d.kiloCents + d.epicerieCents > 0 && !d.partial).map(closingFromSales);
  const byDate = new Map(base.map((c) => [c.date, c]));
  for (const [d, c] of Object.entries(b.imported)) byDate.set(d, c);
  return [...byDate.values()].map((c) => {
    const r = b.reconciled[c.date];
    const auto = c.date < addDays(t, -3) && Math.abs(c.diffCents) < 100;
    return { ...c, reconciled: r?.reconciled ?? auto, incidents: r?.incidents ?? (c.diffCents && c.date < addDays(t, -3) ? undefined : c.incidents) };
  }).sort((a, b2) => b2.date.localeCompare(a.date));
}

// ================================================================== Lecture
export async function getBilling(): Promise<BillingData> {
  const est = await getEstablishment();
  if (!isSupabaseConfigured()) {
    const b = await demoBilling();
    const stocks = await getStocks();
    return structuredClone({
      invoices: b.invoices, suppliers: b.suppliers, closings: await demoClosings(b),
      supplierList: stocks.carte.suppliers.map((s) => ({ id: s.id, name: s.name })), posProvider: est.posProvider,
    });
  }
  const db = await sb();
  const since = addDays(today(), -400);
  const [inv, sup, clo, sl] = await Promise.all([
    db.from("invoices").select("*, invoice_lines(*)").order("created_at", { ascending: false }),
    db.from("supplier_invoices").select("*, suppliers(name)").gte("issue_date", since).order("issue_date", { ascending: false }),
    db.from("daily_closings").select("*").gte("business_date", since).order("business_date", { ascending: false }),
    db.from("suppliers").select("id, name").order("name"),
  ]);
  for (const r of [inv, sup, clo, sl]) if (r.error) throw new Error(r.error.message);
  return {
    invoices: (inv.data as any[]).map((r): Invoice => ({
      id: r.id, number: r.number, kind: r.kind, status: r.status, customerId: r.customer_id,
      billTo: { name: r.bill_to_name, company: r.bill_to_company ?? undefined, address: r.bill_to_address ?? undefined, vatNumber: r.bill_to_vat_number ?? undefined, siret: r.bill_to_siret ?? undefined },
      issueDate: r.issue_date, serviceDate: r.service_date, dueDate: r.due_date, paymentTerms: r.payment_terms ?? DEFAULT_PAYMENT_TERMS, notes: r.notes ?? undefined,
      sentAt: r.sent_at, paidAt: r.paid_at, creditedInvoiceId: r.credited_invoice_id, reminders: (r.reminders ?? []).map((x: any) => x.at ?? x), createdAt: r.created_at,
      lines: (r.invoice_lines ?? []).sort((a: any, b: any) => a.position - b.position).map((l: any) => ({ id: l.id, label: l.label, quantity: Number(l.quantity), unitPriceHtCents: l.unit_price_ht_cents, vatRate: Number(l.vat_rate) })),
    })),
    suppliers: (sup.data as any[]).map((r): SupplierInvoice => ({
      id: r.id, supplierId: r.supplier_id, supplierName: r.suppliers?.name ?? "Fournisseur", number: r.number ?? "", issueDate: r.issue_date, dueDate: r.due_date,
      htCents: r.total_ht_cents ?? 0, vatCents: r.total_vat_cents ?? 0, ttcCents: r.total_ttc_cents ?? 0, fileName: r.file_path?.split("/").pop(), aiStatus: r.ai_status,
      lines: (r.ai_extraction?.lines ?? r.ai_extraction ?? []).map((l: any) => ({ label: l.label, qty: Number(l.qty), unit: l.unit, unitPriceCents: l.unit_price_cents })),
      receiptId: r.goods_receipt_id, paidAt: r.paid_at, exportedAt: r.accounting_exported_at,
    })),
    closings: (clo.data as any[]).map((r): DailyClosing => ({
      date: r.business_date, zNumber: r.z_number ?? "", ttcCents: r.revenue_ttc_cents, htCents: r.revenue_ht_cents, vat: r.vat_breakdown ?? {}, payments: r.payments_breakdown ?? {},
      coversMidi: r.covers_midi, coversSoir: r.covers_soir, tickets: r.tickets_count, offeredCents: r.offered_cents, tipsCents: r.tips_cents, source: r.pos_import_id ? "import" : "estimation",
      reconciled: r.reconciled, diffCents: r.reconciliation_diff_cents ?? reconciliationDiff({ revenueTtcCents: r.revenue_ttc_cents, payments: r.payments_breakdown ?? {} }), incidents: r.incidents ?? undefined,
    })),
    supplierList: sl.data as { id: string; name: string }[],
    posProvider: est.posProvider,
  };
}

export async function getInvoice(id: string): Promise<Invoice | null> {
  const all = (await getBilling()).invoices;
  return all.find((i) => i.id === id) ?? null;
}

// ================================================================== Factures clients
export type InvoiceInput = { id?: string; kind: "facture" | "acompte"; customerId: string | null; billTo: Invoice["billTo"]; serviceDate: string | null; dueDays: number; lines: Omit<InvoiceLine, "id">[]; paymentTerms: string; notes?: string };

export async function saveInvoice(input: InvoiceInput, user: SessionUser): Promise<string> {
  const lines = input.lines.map((l) => ({ ...l, id: uid() }));
  if (!isSupabaseConfigured()) {
    const b = await demoBilling();
    const existing = input.id ? b.invoices.find((i) => i.id === input.id) : undefined;
    if (existing && existing.status !== "brouillon") throw new Error("Une facture émise ne peut plus être modifiée : établissez un avoir.");
    const data = { kind: input.kind, customerId: input.customerId, billTo: input.billTo, serviceDate: input.serviceDate, lines, paymentTerms: input.paymentTerms, notes: input.notes, dueDate: null };
    if (existing) {
      Object.assign(existing, data, { reminders: existing.reminders });
      (existing as any).dueDays = input.dueDays;
      return existing.id;
    }
    const inv: Invoice & { dueDays?: number } = { id: uid(), number: null, status: "brouillon", issueDate: null, sentAt: null, paidAt: null, creditedInvoiceId: null, reminders: [], createdAt: nowIso(), ...data, dueDays: input.dueDays };
    b.invoices.unshift(inv);
    return inv.id;
  }
  const db = await sb();
  const t = invoiceTotals(lines);
  const row = {
    kind: input.kind, customer_id: input.customerId, bill_to_name: input.billTo.name, bill_to_company: input.billTo.company ?? null, bill_to_address: input.billTo.address ?? null,
    bill_to_vat_number: input.billTo.vatNumber ?? null, bill_to_siret: input.billTo.siret ?? null, service_date: input.serviceDate, due_date: addDays(today(), input.dueDays),
    total_ht_cents: t.htCents, total_vat_cents: t.tvaCents, total_ttc_cents: t.ttcCents, vat_breakdown: t.vat, payment_terms: input.paymentTerms, notes: input.notes ?? null,
  };
  let id = input.id;
  if (id) {
    const { error } = await db.from("invoices").update(row).eq("id", id).eq("status", "brouillon");
    if (error) throw new Error(error.message);
    await db.from("invoice_lines").delete().eq("invoice_id", id);
  } else {
    const { data, error } = await db.from("invoices").insert({ ...row, restaurant_id: user.restaurantId }).select("id").single();
    if (error) throw new Error(error.message);
    id = data.id as string;
  }
  const { error } = await db.from("invoice_lines").insert(lines.map((l, i) => ({
    restaurant_id: user.restaurantId, invoice_id: id, label: l.label, quantity: l.quantity, unit_price_ht_cents: l.unitPriceHtCents, vat_rate: l.vatRate,
    total_ht_cents: Math.round(l.quantity * l.unitPriceHtCents), position: i,
  })));
  if (error) throw new Error(error.message);
  return id!;
}

/** Émission : numéro chronologique sans trou (F2026-00001), date d’émission et échéance figées. */
export async function issueInvoice(id: string) {
  if (!isSupabaseConfigured()) {
    const b = await demoBilling();
    const inv = b.invoices.find((i) => i.id === id) as (Invoice & { dueDays?: number }) | undefined;
    if (!inv) throw new Error("Facture introuvable.");
    if (inv.status !== "brouillon") throw new Error("Facture déjà émise.");
    if (!inv.lines.length) throw new Error("La facture n’a aucune ligne.");
    const t = today();
    const prefix = inv.kind === "avoir" ? "AV" : "F";
    const key = `${prefix}${t.slice(0, 4)}`;
    b.seq[key] = (b.seq[key] ?? 0) + 1;
    Object.assign(inv, { number: `${prefix}${t.slice(0, 4)}-${String(b.seq[key]).padStart(5, "0")}`, status: "envoyee", issueDate: t, dueDate: addDays(t, inv.dueDays ?? 30), sentAt: nowIso() });
    return inv.number!;
  }
  const db = await sb();
  const { data, error } = await db.from("invoices").update({ status: "envoyee", sent_at: nowIso() }).eq("id", id).eq("status", "brouillon").select("number").single();
  if (error) throw new Error(error.message);
  return data.number as string;
}

export async function markInvoicePaid(id: string) {
  if (!isSupabaseConfigured()) {
    const inv = (await demoBilling()).invoices.find((i) => i.id === id);
    if (!inv || inv.status === "brouillon") throw new Error("Facture non émise.");
    Object.assign(inv, { status: "payee", paidAt: nowIso() });
    return;
  }
  const db = await sb();
  const { error } = await db.from("invoices").update({ status: "payee" }).eq("id", id);
  if (error) throw new Error(error.message);
}

async function remindInvoiceImpl(id: string) {
  if (!isSupabaseConfigured()) {
    const inv = (await demoBilling()).invoices.find((i) => i.id === id);
    if (!inv) throw new Error("Facture introuvable.");
    inv.reminders.push(nowIso());
    return;
  }
  const db = await sb();
  const { data } = await db.from("invoices").select("reminders").eq("id", id).single();
  const { error } = await db.from("invoices").update({ reminders: [...((data?.reminders as any[]) ?? []), { at: nowIso() }] }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Avoir total : nouvelle pièce numérotée (AV2026-…) qui annule la facture d’origine. */
export async function creditInvoice(id: string, user: SessionUser): Promise<string> {
  const src = await getInvoice(id);
  if (!src || !src.number) throw new Error("Seule une facture émise peut faire l’objet d’un avoir.");
  if (!isSupabaseConfigured()) {
    const b = await demoBilling();
    const av: Invoice & { dueDays?: number } = {
      ...structuredClone(src), id: uid(), number: null, kind: "avoir", status: "brouillon", issueDate: null, sentAt: null, paidAt: null, creditedInvoiceId: src.id, reminders: [],
      createdAt: nowIso(), notes: `Avoir sur la facture ${src.number}`, dueDays: 0,
    };
    b.invoices.unshift(av);
    await issueInvoice(av.id);
    const o = b.invoices.find((i) => i.id === id)!;
    o.status = "annulee";
    return av.id;
  }
  const db = await sb();
  const t = invoiceTotals(src.lines);
  const { data, error } = await db.from("invoices").insert({
    restaurant_id: user.restaurantId, kind: "avoir", customer_id: src.customerId, credited_invoice_id: src.id, bill_to_name: src.billTo.name, bill_to_company: src.billTo.company ?? null,
    bill_to_address: src.billTo.address ?? null, bill_to_vat_number: src.billTo.vatNumber ?? null, total_ht_cents: t.htCents, total_vat_cents: t.tvaCents, total_ttc_cents: t.ttcCents,
    vat_breakdown: t.vat, notes: `Avoir sur la facture ${src.number}`, due_date: today(),
  }).select("id").single();
  if (error) throw new Error(error.message);
  await db.from("invoice_lines").insert(src.lines.map((l, i) => ({ restaurant_id: user.restaurantId, invoice_id: data.id, label: l.label, quantity: l.quantity, unit_price_ht_cents: l.unitPriceHtCents, vat_rate: l.vatRate, total_ht_cents: Math.round(l.quantity * l.unitPriceHtCents), position: i })));
  await db.from("invoices").update({ status: "envoyee", sent_at: nowIso() }).eq("id", data.id);
  await db.from("invoices").update({ status: "annulee" }).eq("id", src.id);
  return data.id as string;
}

// ================================================================== Factures fournisseurs
export async function saveSupplierInvoice(input: { supplierId: string | null; number: string; issueDate: string; dueDate: string | null; htCents: number; vatCents: number; fileName?: string }, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const b = await demoBilling();
    const name = (await getStocks()).carte.suppliers.find((s) => s.id === input.supplierId)?.name ?? "Fournisseur";
    b.suppliers.unshift({ id: uid(), ...input, supplierName: name, ttcCents: input.htCents + input.vatCents, aiStatus: input.fileName && !input.htCents ? "a_lire" : "lue", lines: [], receiptId: null, paidAt: null, exportedAt: null });
    return;
  }
  const db = await sb();
  const { error } = await db.from("supplier_invoices").insert({
    restaurant_id: user.restaurantId, supplier_id: input.supplierId, number: input.number, issue_date: input.issueDate, due_date: input.dueDate, total_ht_cents: input.htCents,
    total_vat_cents: input.vatCents, total_ttc_cents: input.htCents + input.vatCents, file_path: input.fileName ?? null, ai_status: input.htCents ? "lue" : "a_lire",
  });
  if (error) throw new Error(error.message);
}

/**
 * Lecture de la facture : en production, la photo est envoyée à l’automatisation n8n (OCR + IA) qui renvoie les lignes.
 * En démonstration, les lignes sont reprises de la réception de marchandise correspondante.
 */
async function readSupplierInvoiceImpl(id: string) {
  if (!isSupabaseConfigured()) {
    const b = await demoBilling();
    const inv = b.suppliers.find((s) => s.id === id);
    if (!inv) throw new Error("Facture introuvable.");
    const stocks = await getStocks();
    const rec = stocks.receipts.filter((r) => r.supplierId === inv.supplierId && r.receivedAt.slice(0, 10) <= inv.issueDate).sort((a, c) => c.receivedAt.localeCompare(a.receivedAt))[0];
    if (!rec) throw new Error("Aucune réception de ce fournisseur à rapprocher : saisissez les montants.");
    inv.lines = rec.lines.map((l) => ({ label: l.label, qty: l.qty, unit: l.unit, unitPriceCents: l.unitPriceCents }));
    inv.htCents = inv.lines.reduce((s, l) => s + Math.round(l.qty * l.unitPriceCents), 0);
    const rate = /vin|cave|boisson|brass|spirit/i.test(inv.supplierName) ? 0.2 : 0.055;
    inv.vatCents = Math.round(inv.htCents * rate);
    inv.ttcCents = inv.htCents + inv.vatCents;
    inv.receiptId = rec.id;
    inv.aiStatus = "lue";
    return;
  }
  const db = await sb();
  const { error } = await db.from("supplier_invoices").update({ ai_status: "en_cours" }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function setSupplierInvoice(id: string, patch: { validate?: boolean; paid?: boolean }) {
  if (!isSupabaseConfigured()) {
    const inv = (await demoBilling()).suppliers.find((s) => s.id === id);
    if (!inv) throw new Error("Facture introuvable.");
    if (patch.validate) {
      if (!inv.htCents) throw new Error("Montants manquants : lancez la lecture ou saisissez-les.");
      inv.aiStatus = "validee";
    }
    if (patch.paid) inv.paidAt = nowIso();
    return;
  }
  const db = await sb();
  const { error } = await db.from("supplier_invoices").update({ ...(patch.validate ? { ai_status: "validee" } : {}), ...(patch.paid ? { paid_at: nowIso() } : {}) }).eq("id", id);
  if (error) throw new Error(error.message);
}

// ================================================================== Import du Z et rapprochement
export async function importZ(content: string, providerId: PosProviderId, user: SessionUser) {
  const reports = getPosProvider(providerId).parseZ(content);
  if (!isSupabaseConfigured()) {
    const b = await demoBilling();
    for (const z of reports) b.imported[z.businessDate] = closingFromZ(z);
    return reports.length;
  }
  const db = await sb();
  const { data: imp, error } = await db.from("pos_imports").insert({
    restaurant_id: user.restaurantId, provider: providerId, kind: "z_caisse", period_start: reports.map((r) => r.businessDate).sort()[0], period_end: reports.map((r) => r.businessDate).sort().at(-1),
    status: "termine", rows_count: reports.length, imported_by: user.id,
  }).select("id").single();
  if (error) throw new Error(error.message);
  const { error: e2 } = await db.from("daily_closings").upsert(reports.map((z) => {
    const c = closingFromZ(z);
    return {
      restaurant_id: user.restaurantId, business_date: c.date, z_number: c.zNumber, pos_import_id: imp.id, revenue_ttc_cents: c.ttcCents, revenue_ht_cents: c.htCents,
      covers_midi: c.coversMidi, covers_soir: c.coversSoir, tickets_count: c.tickets, offered_cents: c.offeredCents, tips_cents: c.tipsCents,
      vat_breakdown: c.vat, payments_breakdown: c.payments, reconciliation_diff_cents: c.diffCents, closed_by: user.id,
    };
  }), { onConflict: "restaurant_id,business_date" });
  if (e2) throw new Error(e2.message);
  return reports.length;
}

export async function reconcileClosing(date: string, reconciled: boolean, incidents?: string) {
  if (!isSupabaseConfigured()) {
    (await demoBilling()).reconciled[date] = { reconciled, incidents };
    return;
  }
  const db = await sb();
  const { error } = await db.from("daily_closings").update({ reconciled, incidents: incidents ?? null }).eq("business_date", date);
  if (error) throw new Error(error.message);
}

// ================================================================== Démo
async function demoBilling(): Promise<DemoBilling> {
  const db = demoDb() as ReturnType<typeof demoDb> & { billing?: DemoBilling };
  if (!db.billing?.seeded) db.billing = await seedBilling();
  return db.billing;
}

async function seedBilling(): Promise<DemoBilling> {
  const t = today();
  const year = t.slice(0, 4);
  let seq = 0;
  const L = (label: string, quantity: number, unitPriceHtCents: number, vatRate: number): InvoiceLine => ({ id: uid(), label, quantity, unitPriceHtCents, vatRate });
  const defs: { ago: number; due: number; status: Invoice["status"]; billTo: Invoice["billTo"]; lines: InvoiceLine[]; service: number; notes?: string }[] = [
    { ago: 70, due: 30, status: "payee", billTo: { name: "Mme Claire Rousseau", company: "Notaires des Dombes", address: "12 place de la Mairie\n01330 Villars-les-Dombes", siret: "48291736500021" }, service: 72, lines: [L("Repas d’affaires, menu Terroir", 8, 4091, 0.1), L("Forfait vins (Bugey, Mâcon)", 8, 1250, 0.2)] },
    { ago: 55, due: 30, status: "payee", billTo: { name: "Service comptabilité", company: "Mairie de Villars-les-Dombes", address: "Place de l’Hôtel de Ville\n01330 Villars-les-Dombes" }, service: 56, lines: [L("Repas des élus, menu du marché", 14, 2909, 0.1), L("Apéritif Cerdon du Bugey", 14, 500, 0.2)] },
    { ago: 40, due: 30, status: "payee", billTo: { name: "M. Olivier Garnier", company: "Cabinet Morel & associés", address: "8 rue du Commerce\n01400 Châtillon-sur-Chalaronne", vatNumber: "FR21512345678" }, service: 41, lines: [L("Séminaire : déjeuner menu Terroir", 22, 4091, 0.1), L("Pause café gourmande", 22, 591, 0.1), L("Vins au verre", 30, 667, 0.2)] },
    { ago: 34, due: 30, status: "envoyee", billTo: { name: "Comité d’entreprise", company: "Crédit Agricole Centre-Est", address: "1 rue Pierre de Truchis de Lays\n69410 Champagne-au-Mont-d’Or", vatNumber: "FR40399973825" }, service: 34, lines: [L("Repas de fin d’année (privatisation), menu Fêtes", 36, 5455, 0.1), L("Forfait boissons", 36, 1500, 0.2), L("Privatisation de la salle", 1, 25000, 0.2)] },
    { ago: 21, due: 15, status: "envoyee", billTo: { name: "Mme Sylvie Garnier", address: "45 chemin des Étangs\n01330 Bouligneux" }, service: 22, lines: [L("Repas d’anniversaire, menu dégustation", 12, 5909, 0.1), L("Accord mets et vins", 12, 2083, 0.2)], notes: "Acompte de 300 € déjà versé" },
    { ago: 9, due: 30, status: "envoyee", billTo: { name: "Service achats", company: "Groupe Boiron", address: "2 avenue de l’Ouest Lyonnais\n69510 Messimy", vatNumber: "FR39967504697" }, service: 10, lines: [L("Coffrets foie gras mi-cuit 500 g", 15, 6635, 0.055), L("Saumon fumé maison 1 kg", 10, 6635, 0.055)] },
    { ago: 3, due: 30, status: "envoyee", billTo: { name: "M. Pierre Morel", company: "Cabinet Morel & associés", address: "8 rue du Commerce\n01400 Châtillon-sur-Chalaronne", vatNumber: "FR21512345678" }, service: 3, lines: [L("Déjeuner clients, menu du marché", 6, 2909, 0.1), L("Bouteilles Chiroubles 2022", 2, 2917, 0.2)] },
  ];
  const invoices: Invoice[] = defs.map((d) => {
    const issue = addDays(t, -d.ago);
    seq++;
    return {
      id: uid(), number: `F${year}-${String(seq).padStart(5, "0")}`, kind: "facture", status: d.status, customerId: null, billTo: d.billTo, issueDate: issue,
      serviceDate: addDays(t, -d.service), dueDate: addDays(issue, d.due), lines: d.lines, paymentTerms: DEFAULT_PAYMENT_TERMS, notes: d.notes,
      sentAt: new Date(`${issue}T10:00:00+01:00`).toISOString(), paidAt: d.status === "payee" ? new Date(`${addDays(issue, 18)}T10:00:00+01:00`).toISOString() : null,
      creditedInvoiceId: null, reminders: d.status === "envoyee" && addDays(issue, d.due) < t ? [new Date(`${addDays(issue, d.due + 7)}T09:00:00+01:00`).toISOString()] : [],
      createdAt: new Date(`${issue}T09:00:00+01:00`).toISOString(),
    };
  });
  invoices.unshift({
    id: uid(), number: null, kind: "facture", status: "brouillon", customerId: null, billTo: { name: "M. Benoît Lemoine", company: "Lemoine Immobilier", address: "3 rue de la Gare\n01330 Villars-les-Dombes" },
    issueDate: null, serviceDate: addDays(t, 12), dueDate: null, lines: [L("Repas de Noël de l’agence, menu Fêtes", 18, 5455, 0.1), L("Champagne gourmand (part alcool)", 18, 750, 0.2), L("Champagne gourmand (part dessert)", 18, 455, 0.1)],
    paymentTerms: DEFAULT_PAYMENT_TERMS, notes: "Acompte de 30 % à la signature", sentAt: null, paidAt: null, creditedInvoiceId: null, reminders: [], createdAt: nowIso(),
  });

  // Factures fournisseurs depuis les réceptions de marchandises
  const stocks = await getStocks();
  const supName = new Map(stocks.carte.suppliers.map((s) => [s.id, s.name]));
  const suppliers: SupplierInvoice[] = stocks.receipts.slice(0, 40).map((r, i) => {
    const ht = r.lines.reduce((s, l) => s + Math.round(l.qty * l.unitPriceCents), 0);
    const name = supName.get(r.supplierId) ?? "Fournisseur";
    const rate = /vin|cave|boisson|brass/i.test(name) ? 0.2 : 0.055;
    const date = r.receivedAt.slice(0, 10);
    const recent = i < 4; // les 4 dernières réceptions restent à lire ou à valider
    return {
      id: uid(), supplierId: r.supplierId, supplierName: name, number: `${name.replace(/[^A-Z]/g, "").slice(0, 3) || "FAC"}-${date.replace(/-/g, "").slice(2)}${i}`, issueDate: date, dueDate: addDays(date, 30),
      htCents: recent && i % 2 === 0 ? 0 : ht, vatCents: recent && i % 2 === 0 ? 0 : Math.round(ht * rate), ttcCents: recent && i % 2 === 0 ? 0 : ht + Math.round(ht * rate),
      fileName: `facture-${i + 1}.jpg`, aiStatus: recent ? (i % 2 === 0 ? "a_lire" : "lue") : "validee",
      lines: recent && i % 2 === 0 ? [] : r.lines.map((l) => ({ label: l.label, qty: l.qty, unit: l.unit, unitPriceCents: l.unitPriceCents })),
      receiptId: recent && i % 2 === 0 ? null : r.id, paidAt: date < addDays(t, -30) ? new Date(`${addDays(date, 28)}T09:00:00+01:00`).toISOString() : null, exportedAt: null,
    };
  });

  return { seeded: true, invoices, suppliers, imported: {}, reconciled: {}, seq: { [`F${year}`]: seq } };
}

export { invoiceTotals };

/** remindInvoice + déclenchement de l'automatisation n8n correspondante. */
export async function remindInvoice(id: string) {
  const res = await remindInvoiceImpl(id);
  const inv = await getInvoice(id);
  if (inv) fireAutomation("invoice.overdue", { invoiceId: inv.id, number: inv.number, customer: inv.billTo.company ?? inv.billTo.name, dueDate: inv.dueDate, amountCents: invoiceTotals(inv.lines).ttcCents, reminder: inv.reminders.length, manual: true });
  return res;
}

/** readSupplierInvoice + déclenchement de l'automatisation n8n correspondante. */
export async function readSupplierInvoice(id: string) {
  const res = await readSupplierInvoiceImpl(id);
  fireAutomation("supplier_invoice.ocr", { supplierInvoiceId: id, requestedAt: new Date().toISOString() });
  return res;
}
