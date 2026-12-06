"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, BellRing, Check, FileDown, FileText, Landmark, Plus, Printer, Receipt, RotateCcw, Scale, Send, Trash2, Truck, Upload,
} from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { DataTable, type Column } from "@/components/data/data-table";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCents, formatDate } from "@/lib/format";
import { PAYMENT_LABELS, type PaymentMethod } from "@/lib/dashboard/engine";
import { CSV_EXAMPLE, POS_PROVIDERS, type PosProviderId } from "@/lib/pos/provider";
import {
  DEFAULT_PAYMENT_TERMS, INVOICE_STATUS, VAT_RATES, invoiceState, invoiceTotals, rateLabel, vatReturn,
  type DailyClosing, type Invoice, type SupplierInvoice,
} from "@/lib/billing/engine";
import { cn } from "@/lib/utils";
import {
  creditAction, importZAction, invoiceAction, issueAction, paidAction, readInvoiceAction, reconcileAction, remindAction, supplierInvoiceAction, supplierStatusAction,
} from "./actions";

export type BillingTab = "factures" | "fournisseurs" | "clotures" | "tva" | "export";

interface Props {
  initialTab: BillingTab;
  today: string;
  missingLegal: string[];
  customers: { id: string; name: string; company?: string }[];
  invoices: Invoice[];
  suppliers: SupplierInvoice[];
  closings: DailyClosing[];
  supplierList: { id: string; name: string }[];
  posProvider: PosProviderId;
}

const euros = (s: string) => Math.round(Number(s.replace(/\s/g, "").replace(",", ".")) * 100) || 0;
const toEuros = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const monthStart = (d: string, offset = 0) => {
  const x = new Date(`${d.slice(0, 7)}-01T12:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + offset);
  return x.toISOString().slice(0, 10);
};
const monthEnd = (d: string) => {
  const x = new Date(`${d.slice(0, 7)}-01T12:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + 1);
  x.setUTCDate(0);
  return x.toISOString().slice(0, 10);
};
const MONTH_FMT = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

export function FacturationView(props: Props) {
  const [tab, setTab] = React.useState<BillingTab>(props.initialTab);
  const { invoices, suppliers, closings, today, missingLegal } = props;
  const late = invoices.filter((i) => invoiceState(i, today) === "en_retard");
  const toRead = suppliers.filter((s) => s.aiStatus === "a_lire" || s.aiStatus === "lue").length;
  const unreconciled = closings.filter((c) => !c.reconciled).length;

  const tabs: { key: BillingTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { key: "factures", label: "Factures clients", icon: FileText, badge: late.length || undefined },
    { key: "fournisseurs", label: "Factures fournisseurs", icon: Truck, badge: toRead || undefined },
    { key: "clotures", label: "Clôtures de caisse", icon: Receipt, badge: unreconciled || undefined },
    { key: "tva", label: "TVA", icon: Scale },
    { key: "export", label: "Export comptable", icon: FileDown },
  ];
  function go(t: BillingTab) {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("onglet", t);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-5">
      {missingLegal.length > 0 && (
        <GlassCard className="flex flex-wrap items-center gap-3 border-warn/40">
          <AlertTriangle className="size-5 text-warn" />
          <p className="flex-1 text-sm">Mentions légales incomplètes sur les factures : <b>{missingLegal.join(", ")}</b>.</p>
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/parametres?onglet=etablissement" />}>Compléter dans les paramètres</Button>
        </GlassCard>
      )}
      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Sections facturation">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => go(t.key)} aria-current={tab === t.key ? "page" : undefined} className={cn("relative inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {tab === t.key && <motion.span layoutId="fac-tab" className="glass absolute inset-0 rounded-xl" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
            <t.icon className={cn("relative size-4", tab === t.key && "text-brand")} />
            <span className="relative">{t.label}</span>
            {t.badge && <span className="relative rounded-full bg-warn px-1.5 text-[11px] font-bold text-black tabular">{t.badge}</span>}
          </button>
        ))}
      </nav>
      {tab === "factures" && <FacturesTab {...props} />}
      {tab === "fournisseurs" && <FournisseursTab {...props} />}
      {tab === "clotures" && <CloturesTab {...props} />}
      {tab === "tva" && <TvaTab {...props} />}
      {tab === "export" && <ExportTab {...props} />}
    </div>
  );
}

// ================================================================== Factures clients
function FacturesTab({ invoices, today, customers }: Props) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [editing, setEditing] = React.useState<Invoice | "new" | null>(null);
  const withState = invoices.map((i) => ({ ...i, state: invoiceState(i, today), totals: invoiceTotals(i.lines) }));
  type Row = (typeof withState)[number];
  const outstanding = withState.filter((i) => i.state === "envoyee" || i.state === "en_retard");
  const lateSum = withState.filter((i) => i.state === "en_retard").reduce((s, i) => s + i.totals.ttcCents, 0);
  const monthPaid = withState.filter((i) => i.state === "payee" && i.paidAt && i.paidAt.slice(0, 7) === today.slice(0, 7)).reduce((s, i) => s + i.totals.ttcCents, 0);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) => start(async () => {
    const res = await fn();
    if (!res.ok) return void toast.error(res.error);
    toast.success(msg);
    router.refresh();
  });

  const cols: Column<Row>[] = [
    { key: "num", header: "N°", sortable: true, value: (i) => i.number ?? "", cell: (i) => <span className="font-mono text-sm">{i.number ?? <span className="text-muted-foreground">brouillon</span>}</span> },
    { key: "client", header: "Client", sortable: true, value: (i) => `${i.billTo.company ?? ""} ${i.billTo.name}`, cell: (i) => <div><p className="font-medium">{i.billTo.company ?? i.billTo.name}</p>{i.billTo.company && <p className="text-xs text-muted-foreground">{i.billTo.name}</p>}</div> },
    { key: "date", header: "Émise le", sortable: true, value: (i) => i.issueDate ?? i.createdAt, cell: (i) => <span className="tabular">{i.issueDate ? formatDate(i.issueDate) : "—"}</span>, hideBelow: "md" },
    { key: "due", header: "Échéance", sortable: true, value: (i) => i.dueDate ?? "", cell: (i) => <span className={cn("tabular", i.state === "en_retard" && "font-semibold text-alert")}>{i.dueDate ? formatDate(i.dueDate) : "—"}</span>, hideBelow: "md" },
    { key: "ttc", header: "Montant TTC", align: "right", sortable: true, value: (i) => i.totals.ttcCents, cell: (i) => <span className="font-medium tabular">{i.kind === "avoir" ? "−" : ""}{formatCents(i.totals.ttcCents)}</span> },
    { key: "statut", header: "Statut", value: (i) => i.state, cell: (i) => <div className="flex flex-wrap gap-1"><StatusBadge label={i.kind === "avoir" ? "Avoir" : INVOICE_STATUS[i.state].label} tone={i.kind === "avoir" ? "cave" : INVOICE_STATUS[i.state].tone} dot />{i.reminders.length > 0 && i.state !== "payee" && <span className="text-xs text-muted-foreground">{i.reminders.length} relance(s)</span>}</div> },
    {
      key: "actions", header: "", align: "right",
      cell: (i) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {i.state === "brouillon" && <Button size="sm" disabled={pending} onClick={() => act(() => issueAction(i.id), "Facture émise et numérotée")}><Send /> Émettre</Button>}
          {(i.state === "envoyee" || i.state === "en_retard") && i.kind !== "avoir" && <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => paidAction(i.id), "Facture marquée payée")}><Check /> Payée</Button>}
          {i.state === "en_retard" && <Button size="icon-sm" variant="ghost" aria-label="Relancer" disabled={pending} onClick={() => act(() => remindAction(i.id), "Relance envoyée (automatisation n8n)")}><BellRing /></Button>}
          {i.number && i.kind !== "avoir" && i.state !== "annulee" && <Button size="icon-sm" variant="ghost" aria-label="Établir un avoir" disabled={pending} onClick={() => confirm(`Établir un avoir annulant la facture ${i.number} ?`) && act(() => creditAction(i.id), "Avoir émis")}><RotateCcw /></Button>}
          <Button size="icon-sm" variant="ghost" aria-label="Imprimer / PDF" nativeButton={false} render={<a href={`/facture/${i.id}`} target="_blank" rel="noopener" />}><Printer /></Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="À encaisser" value={outstanding.reduce((s, i) => s + i.totals.ttcCents, 0) / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Landmark} accent="salle" hint={`${outstanding.length} facture(s) émise(s)`} />
        <KpiCard label="En retard" value={lateSum / 100} format={(v) => formatCents(Math.round(v * 100))} icon={AlertTriangle} accent={lateSum ? "alert" : "ok"} hint={`${withState.filter((i) => i.state === "en_retard").length} facture(s)`} />
        <KpiCard label="Encaissé ce mois" value={monthPaid / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Check} accent="ok" hint="factures payées" />
        <KpiCard label="Brouillons" value={withState.filter((i) => i.state === "brouillon").length} format={(v) => String(Math.round(v))} icon={FileText} accent="brand" hint="non numérotés" />
      </div>
      <GlassCard padding="none">
        <DataTable
          data={withState}
          columns={cols}
          rowKey={(i) => i.id}
          onRowClick={(i) => i.state === "brouillon" && setEditing(i)}
          initialSort={{ key: "date", dir: "desc" }}
          pageSize={15}
          searchPlaceholder="Numéro, client…"
          toolbar={<Button size="sm" onClick={() => setEditing("new")}><Plus /> Nouvelle facture</Button>}
        />
      </GlassCard>
      <p className="text-xs text-muted-foreground">Le numéro est attribué à l’émission, dans une séquence continue par année. Une facture émise n’est plus modifiable : on établit un avoir. Les tickets de caisse restent émis par la caisse certifiée NF525.</p>
      {editing && <InvoiceDialog invoice={editing === "new" ? undefined : editing} customers={customers} onClose={() => setEditing(null)} />}
    </div>
  );
}

type LineDraft = { label: string; quantity: string; price: string; vatRate: number };

function InvoiceDialog({ invoice, customers, onClose }: { invoice?: Invoice; customers: Props["customers"]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({
    kind: (invoice?.kind === "acompte" ? "acompte" : "facture") as "facture" | "acompte", customerId: invoice?.customerId ?? "",
    name: invoice?.billTo.name ?? "", company: invoice?.billTo.company ?? "", address: invoice?.billTo.address ?? "", vatNumber: invoice?.billTo.vatNumber ?? "", siret: invoice?.billTo.siret ?? "",
    serviceDate: invoice?.serviceDate ?? "", dueDays: "30", paymentTerms: invoice?.paymentTerms ?? DEFAULT_PAYMENT_TERMS, notes: invoice?.notes ?? "",
  });
  const [lines, setLines] = React.useState<LineDraft[]>(invoice?.lines.map((l) => ({ label: l.label, quantity: String(l.quantity).replace(".", ","), price: toEuros(l.unitPriceHtCents), vatRate: l.vatRate })) ?? [{ label: "", quantity: "1", price: "", vatRate: 0.1 }]);
  const parsed = lines.map((l) => ({ label: l.label, quantity: Number(l.quantity.replace(",", ".")) || 0, unitPriceHtCents: euros(l.price), vatRate: l.vatRate }));
  const t = invoiceTotals(parsed);
  const setLine = (i: number, p: Partial<LineDraft>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));

  function pickCustomer(id: string) {
    const c = customers.find((x) => x.id === id);
    setV({ ...v, customerId: id, name: c?.name ?? v.name, company: c?.company ?? v.company });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{invoice ? "Modifier le brouillon" : "Nouvelle facture"}</DialogTitle>
          <DialogDescription>TVA calculée par taux : 10 % restauration, 5,5 % produits à emporter non consommés immédiatement, 20 % alcools. Pour un article mixte, saisissez une ligne par taux.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="iv-k">Type</Label>
            <NativeSelect id="iv-k" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as "facture" | "acompte" })}><option value="facture">Facture</option><option value="acompte">Facture d’acompte</option></NativeSelect>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="iv-c">Client existant</Label>
            <NativeSelect id="iv-c" value={v.customerId} onChange={(e) => pickCustomer(e.target.value)}>
              <option value="">Saisie libre</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` · ${c.company}` : ""}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="iv-n">Nom</Label><Input id="iv-n" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="iv-co">Société</Label><Input id="iv-co" value={v.company} onChange={(e) => setV({ ...v, company: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="iv-tva">N° TVA intracom.</Label><Input id="iv-tva" value={v.vatNumber} onChange={(e) => setV({ ...v, vatNumber: e.target.value })} placeholder="FR…" /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="iv-a">Adresse de facturation</Label><Textarea id="iv-a" rows={2} value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="iv-s">SIRET client</Label><Input id="iv-s" value={v.siret} onChange={(e) => setV({ ...v, siret: e.target.value })} /></div>
        </div>
        <div className="space-y-2">
          <div className="hidden grid-cols-[1fr_80px_110px_90px_100px_32px] gap-2 px-1 text-xs text-muted-foreground sm:grid"><span>Désignation</span><span>Qté</span><span>PU HT (€)</span><span>TVA</span><span className="text-right">Total HT</span><span /></div>
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_80px_110px_90px_100px_32px]">
              <Input aria-label="Désignation" className="col-span-2 sm:col-span-1" value={l.label} onChange={(e) => setLine(i, { label: e.target.value })} placeholder="Menu Terroir, forfait boissons…" />
              <Input aria-label="Quantité" inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
              <Input aria-label="Prix unitaire HT" inputMode="decimal" value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} />
              <NativeSelect aria-label="Taux de TVA" value={String(l.vatRate)} onChange={(e) => setLine(i, { vatRate: Number(e.target.value) })}>
                {VAT_RATES.map((r) => <option key={r.rate} value={r.rate}>{r.label}</option>)}
              </NativeSelect>
              <span className="self-center text-right text-sm tabular">{formatCents(Math.round(parsed[i].quantity * parsed[i].unitPriceHtCents))}</span>
              <Button size="icon-sm" variant="ghost" aria-label="Supprimer la ligne" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, k) => k !== i))}><Trash2 /></Button>
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={() => setLines([...lines, { label: "", quantity: "1", price: "", vatRate: 0.1 }])}><Plus /> Ligne</Button>
        </div>
        <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
          <p className="flex justify-between"><span className="text-muted-foreground">Total HT</span><span className="tabular">{formatCents(t.htCents)}</span></p>
          {Object.entries(t.vat).map(([k, x]) => <p key={k} className="flex justify-between"><span className="text-muted-foreground">TVA {rateLabel(k)} sur {formatCents(x.htCents)}</span><span className="tabular">{formatCents(x.tvaCents)}</span></p>)}
          <p className="flex justify-between border-t border-glass-border pt-1 text-base font-semibold"><span>Total TTC</span><span className="tabular">{formatCents(t.ttcCents)}</span></p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1"><Label htmlFor="iv-sd">Date de la prestation</Label><Input id="iv-sd" type="date" value={v.serviceDate} onChange={(e) => setV({ ...v, serviceDate: e.target.value })} /></div>
          <div className="space-y-1">
            <Label htmlFor="iv-dd">Échéance</Label>
            <NativeSelect id="iv-dd" value={v.dueDays} onChange={(e) => setV({ ...v, dueDays: e.target.value })}><option value="0">À réception</option><option value="15">15 jours</option><option value="30">30 jours</option><option value="45">45 jours</option></NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="iv-pt">Conditions de paiement</Label><Input id="iv-pt" value={v.paymentTerms} onChange={(e) => setV({ ...v, paymentTerms: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-3"><Label htmlFor="iv-no">Note</Label><Input id="iv-no" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending}
            onClick={() => start(async () => {
              const res = await invoiceAction({
                id: invoice?.id, kind: v.kind, customerId: v.customerId || null, billTo: { name: v.name, company: v.company, address: v.address, vatNumber: v.vatNumber, siret: v.siret },
                serviceDate: v.serviceDate || null, dueDays: Number(v.dueDays), lines: parsed.filter((l) => l.label.trim()) as { label: string; quantity: number; unitPriceHtCents: number; vatRate: 0.055 | 0.1 | 0.2 }[],
                paymentTerms: v.paymentTerms, notes: v.notes,
              });
              if (!res.ok) return void toast.error(res.error);
              toast.success("Brouillon enregistré", { description: "Émettez-le pour lui attribuer son numéro." });
              onClose();
              router.refresh();
            })}
          >
            Enregistrer le brouillon
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Factures fournisseurs
const AI_STATUS: Record<SupplierInvoice["aiStatus"], { label: string; tone: "neutral" | "warn" | "salle" | "ok" | "alert" }> = {
  a_lire: { label: "À lire", tone: "warn" }, en_cours: { label: "Lecture en cours", tone: "salle" }, lue: { label: "À valider", tone: "salle" }, validee: { label: "Validée", tone: "ok" }, erreur: { label: "Erreur", tone: "alert" },
};

function FournisseursTab({ suppliers, supplierList, today }: Props) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [adding, setAdding] = React.useState(false);
  const [open, setOpen] = React.useState<SupplierInvoice | null>(null);
  const due = suppliers.filter((s) => !s.paidAt && s.aiStatus === "validee");
  const lateDue = due.filter((s) => s.dueDate && s.dueDate < today);
  const month = suppliers.filter((s) => s.issueDate.slice(0, 7) === today.slice(0, 7)).reduce((t, s) => t + s.htCents, 0);
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) => start(async () => {
    const res = await fn();
    if (!res.ok) return void toast.error(res.error);
    toast.success(msg);
    router.refresh();
  });
  const cols: Column<SupplierInvoice>[] = [
    { key: "date", header: "Date", sortable: true, value: (s) => s.issueDate, cell: (s) => <span className="tabular">{formatDate(s.issueDate)}</span> },
    { key: "fourn", header: "Fournisseur", sortable: true, value: (s) => `${s.supplierName} ${s.number}`, cell: (s) => <div><p className="font-medium">{s.supplierName}</p><p className="font-mono text-xs text-muted-foreground">{s.number}</p></div> },
    { key: "ht", header: "HT", align: "right", sortable: true, value: (s) => s.htCents, cell: (s) => <span className="tabular">{s.htCents ? formatCents(s.htCents) : "—"}</span>, hideBelow: "md" },
    { key: "ttc", header: "TTC", align: "right", sortable: true, value: (s) => s.ttcCents, cell: (s) => <span className="font-medium tabular">{s.ttcCents ? formatCents(s.ttcCents) : "—"}</span> },
    { key: "statut", header: "Statut", cell: (s) => <div className="flex flex-wrap gap-1"><StatusBadge label={AI_STATUS[s.aiStatus].label} tone={AI_STATUS[s.aiStatus].tone} dot />{s.aiStatus === "validee" && <StatusBadge label={s.paidAt ? "Réglée" : s.dueDate && s.dueDate < today ? "Échue" : "À régler"} tone={s.paidAt ? "ok" : s.dueDate && s.dueDate < today ? "alert" : "neutral"} />}</div> },
    {
      key: "a", header: "", align: "right",
      cell: (s) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {s.aiStatus === "a_lire" && <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => readInvoiceAction(s.id), "Facture lue : vérifiez les lignes")}>Lire</Button>}
          {s.aiStatus === "lue" && <Button size="sm" disabled={pending} onClick={() => act(() => supplierStatusAction(s.id, { validate: true }), "Facture validée")}><Check /> Valider</Button>}
          {s.aiStatus === "validee" && !s.paidAt && <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => supplierStatusAction(s.id, { paid: true }), "Règlement enregistré")}>Réglée</Button>}
        </div>
      ),
    },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Achats du mois (HT)" value={month / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Truck} accent="cuisine" />
        <KpiCard label="À régler" value={due.reduce((t, s) => t + s.ttcCents, 0) / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Landmark} accent="salle" hint={`${due.length} facture(s)`} />
        <KpiCard label="Échues" value={lateDue.length} format={(v) => String(Math.round(v))} icon={AlertTriangle} accent={lateDue.length ? "alert" : "ok"} />
        <KpiCard label="À lire ou valider" value={suppliers.filter((s) => s.aiStatus === "a_lire" || s.aiStatus === "lue").length} format={(v) => String(Math.round(v))} icon={FileText} accent="brand" />
      </div>
      <GlassCard padding="none">
        <DataTable data={suppliers} columns={cols} rowKey={(s) => s.id} onRowClick={setOpen} initialSort={{ key: "date", dir: "desc" }} pageSize={15} searchPlaceholder="Fournisseur, numéro…" toolbar={<Button size="sm" onClick={() => setAdding(true)}><Upload /> Ajouter une facture</Button>} />
      </GlassCard>
      <p className="text-xs text-muted-foreground">La photo de la facture est lue par l’automatisation n8n (OCR et IA) qui extrait les lignes et les rapproche de la réception de marchandise ; en démonstration, les lignes sont reprises de la réception.</p>
      {adding && <SupplierInvoiceDialog supplierList={supplierList} today={today} onClose={() => setAdding(false)} />}
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="glass-strong sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="font-serif text-xl">{open.supplierName} · {open.number}</DialogTitle>
              <DialogDescription>Du {formatDate(open.issueDate)}{open.dueDate ? `, échéance ${formatDate(open.dueDate)}` : ""}{open.fileName ? ` · ${open.fileName}` : ""}</DialogDescription>
            </DialogHeader>
            {open.lines.length ? (
              <ul className="divide-y divide-glass-border/60 rounded-xl border border-glass-border text-sm">
                {open.lines.map((l, i) => <li key={i} className="flex justify-between gap-2 px-3 py-1.5"><span>{l.label} <span className="text-muted-foreground">× {l.qty.toLocaleString("fr-FR")} {l.unit}</span></span><span className="tabular">{formatCents(Math.round(l.qty * l.unitPriceCents))}</span></li>)}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Lignes non encore extraites.</p>}
            <div className="ml-auto w-56 space-y-0.5 text-sm">
              <p className="flex justify-between"><span className="text-muted-foreground">HT</span><span className="tabular">{formatCents(open.htCents)}</span></p>
              <p className="flex justify-between"><span className="text-muted-foreground">TVA déductible</span><span className="tabular">{formatCents(open.vatCents)}</span></p>
              <p className="flex justify-between font-semibold"><span>TTC</span><span className="tabular">{formatCents(open.ttcCents)}</span></p>
            </div>
            <DialogFooter><Button variant="ghost" onClick={() => setOpen(null)}>Fermer</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function SupplierInvoiceDialog({ supplierList, today, onClose }: { supplierList: Props["supplierList"]; today: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({ supplierId: supplierList[0]?.id ?? "", number: "", issueDate: today, dueDate: "", ht: "", vat: "", fileName: "" });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Facture fournisseur</DialogTitle>
          <DialogDescription>Joignez la photo pour une lecture automatique, ou saisissez les montants.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1">
            <Label htmlFor="si-s">Fournisseur</Label>
            <NativeSelect id="si-s" value={v.supplierId} onChange={(e) => setV({ ...v, supplierId: e.target.value })}>{supplierList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="si-n">N° de facture</Label><Input id="si-n" value={v.number} onChange={(e) => setV({ ...v, number: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="si-d">Date</Label><Input id="si-d" type="date" value={v.issueDate} onChange={(e) => setV({ ...v, issueDate: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="si-ht">Total HT (€)</Label><Input id="si-ht" inputMode="decimal" value={v.ht} onChange={(e) => setV({ ...v, ht: e.target.value })} placeholder="laisser vide : lecture" /></div>
          <div className="space-y-1"><Label htmlFor="si-tva">TVA (€)</Label><Input id="si-tva" inputMode="decimal" value={v.vat} onChange={(e) => setV({ ...v, vat: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="si-due">Échéance</Label><Input id="si-due" type="date" value={v.dueDate} onChange={(e) => setV({ ...v, dueDate: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="si-f">Photo / PDF</Label><Input id="si-f" type="file" accept="image/*,application/pdf" capture="environment" onChange={(e) => setV({ ...v, fileName: e.target.files?.[0]?.name ?? "" })} /></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending}
            onClick={() => start(async () => {
              const res = await supplierInvoiceAction({ supplierId: v.supplierId || null, number: v.number, issueDate: v.issueDate, dueDate: v.dueDate || null, htCents: euros(v.ht), vatCents: euros(v.vat), fileName: v.fileName || undefined });
              if (!res.ok) return void toast.error(res.error);
              toast.success("Facture ajoutée");
              onClose();
              router.refresh();
            })}
          >
            Ajouter
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Clôtures
function CloturesTab({ closings, posProvider }: Props) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [importing, setImporting] = React.useState(false);
  const [open, setOpen] = React.useState<DailyClosing | null>(null);
  const unrec = closings.filter((c) => !c.reconciled);
  const cols: Column<DailyClosing>[] = [
    { key: "date", header: "Date", sortable: true, value: (c) => c.date, cell: (c) => <div><p className="font-medium capitalize tabular">{formatDate(c.date)}</p><p className="font-mono text-xs text-muted-foreground">{c.zNumber}</p></div> },
    { key: "ttc", header: "CA TTC", align: "right", sortable: true, value: (c) => c.ttcCents, cell: (c) => <span className="font-medium tabular">{formatCents(c.ttcCents)}</span> },
    { key: "ht", header: "CA HT", align: "right", value: (c) => c.htCents, cell: (c) => <span className="tabular">{formatCents(c.htCents)}</span>, hideBelow: "md" },
    { key: "couverts", header: "Couverts", align: "right", value: (c) => c.coversMidi + c.coversSoir, cell: (c) => <span className="tabular">{c.coversMidi} / {c.coversSoir}</span>, hideBelow: "lg" },
    { key: "ecart", header: "Écart règlements", align: "right", sortable: true, value: (c) => Math.abs(c.diffCents), cell: (c) => <span className={cn("tabular", c.diffCents !== 0 && "font-semibold text-alert")}>{c.diffCents === 0 ? "0,00 €" : `${c.diffCents > 0 ? "+" : ""}${formatCents(c.diffCents)}`}</span> },
    { key: "src", header: "Source", cell: (c) => <StatusBadge label={c.source === "import" ? "Z importé" : "Estimé"} tone={c.source === "import" ? "ok" : "neutral"} />, hideBelow: "md" },
    {
      key: "rap", header: "Rapprochement", align: "right",
      cell: (c) => c.reconciled ? <StatusBadge label="Rapproché" tone="ok" dot /> : (
        <Button size="sm" variant="outline" disabled={pending} onClick={(e) => { e.stopPropagation(); if (c.diffCents) return setOpen(c); start(async () => { const r = await reconcileAction(c.date, true); if (!r.ok) return void toast.error(r.error); toast.success("Journée rapprochée"); router.refresh(); }); }}>
          <Check /> Rapprocher
        </Button>
      ),
    },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Journées à rapprocher" value={unrec.length} format={(v) => String(Math.round(v))} icon={Receipt} accent={unrec.length ? "cuisine" : "ok"} />
        <KpiCard label="Écarts non expliqués" value={unrec.filter((c) => c.diffCents).length} format={(v) => String(Math.round(v))} icon={AlertTriangle} accent={unrec.some((c) => c.diffCents) ? "alert" : "ok"} />
        <KpiCard label="CA TTC 30 derniers jours" value={closings.slice(0, 30).reduce((s, c) => s + c.ttcCents, 0) / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Landmark} accent="brand" />
        <KpiCard label="Caisse" value={0} format={() => POS_PROVIDERS.find((p) => p.id === posProvider)?.label ?? posProvider} icon={Upload} accent="salle" hint="modifiable dans les paramètres" />
      </div>
      <GlassCard padding="none">
        <DataTable data={closings} columns={cols} rowKey={(c) => c.date} onRowClick={setOpen} initialSort={{ key: "date", dir: "desc" }} pageSize={15} searchPlaceholder="Date, numéro de Z…" toolbar={<Button size="sm" onClick={() => setImporting(true)}><Upload /> Importer des Z</Button>} />
      </GlassCard>
      <p className="text-xs text-muted-foreground">L’application n’encaisse pas : les clôtures (Z) viennent de la caisse certifiée NF525 via le connecteur choisi. Sans Z importé, la journée est estimée à partir des commandes saisies dans l’application.</p>
      {importing && <ImportDialog posProvider={posProvider} onClose={() => setImporting(false)} />}
      {open && <ClosingDialog closing={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ImportDialog({ posProvider, onClose }: { posProvider: PosProviderId; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [content, setContent] = React.useState("");
  const [provider, setProvider] = React.useState<PosProviderId>(posProvider);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Importer des clôtures de caisse</DialogTitle>
          <DialogDescription>Fichier CSV séparé par des points-virgules, une ligne par journée. Les journées déjà présentes sont remplacées.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="im-p">Caisse</Label>
            <NativeSelect id="im-p" value={provider} onChange={(e) => setProvider(e.target.value as PosProviderId)}>
              {POS_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}{p.available ? "" : " (export CSV en attendant le connecteur)"}</option>)}
            </NativeSelect>
          </div>
          <Input type="file" accept=".csv,text/csv" aria-label="Fichier CSV" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setContent(await f.text()); }} />
          <Textarea rows={6} className="font-mono text-xs" value={content} onChange={(e) => setContent(e.target.value)} placeholder={CSV_EXAMPLE} />
          <Button size="sm" variant="ghost" onClick={() => setContent(CSV_EXAMPLE)}>Utiliser l’exemple</Button>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending || content.trim().length < 10}
            onClick={() => start(async () => {
              const res = await importZAction(content, provider);
              if (!res.ok) return void toast.error(res.error);
              toast.success(`${res.data} clôture(s) importée(s)`);
              onClose();
              router.refresh();
            })}
          >
            <Upload /> Importer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ClosingDialog({ closing: c, onClose }: { closing: DailyClosing; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [note, setNote] = React.useState(c.incidents ?? "");
  const paid = Object.values(c.payments).reduce((s, v) => s + (v ?? 0), 0);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Clôture du {formatDate(c.date)}</DialogTitle>
          <DialogDescription>{c.zNumber} · {c.source === "import" ? "Z importé de la caisse" : "estimation depuis les commandes"} · {c.coversMidi + c.coversSoir} couverts, {c.tickets} tickets</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1 text-sm">
            <p className="font-semibold">TVA</p>
            {Object.entries(c.vat).map(([k, v]) => <p key={k} className="flex justify-between"><span className="text-muted-foreground">{rateLabel(k)} sur {formatCents(v.htCents)}</span><span className="tabular">{formatCents(v.tvaCents)}</span></p>)}
            <p className="flex justify-between border-t border-glass-border pt-1 font-semibold"><span>CA TTC</span><span className="tabular">{formatCents(c.ttcCents)}</span></p>
          </div>
          <div className="space-y-1 text-sm">
            <p className="font-semibold">Règlements</p>
            {(Object.entries(c.payments) as [PaymentMethod, number][]).map(([m, v]) => <p key={m} className="flex justify-between"><span className="text-muted-foreground">{PAYMENT_LABELS[m]}</span><span className="tabular">{formatCents(v)}</span></p>)}
            <p className="flex justify-between border-t border-glass-border pt-1 font-semibold"><span>Total</span><span className="tabular">{formatCents(paid)}</span></p>
          </div>
        </div>
        {c.diffCents !== 0 && <p className="rounded-xl bg-alert/10 px-3 py-2 text-sm text-alert">Écart de {formatCents(c.diffCents)} entre les règlements et le CA : expliquez-le avant de rapprocher.</p>}
        <div className="space-y-1"><Label htmlFor="cl-n">Incident / explication</Label><Input id="cl-n" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Erreur de rendu monnaie, ticket annulé…" /></div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Fermer</Button>
          <Button
            disabled={pending || (c.diffCents !== 0 && note.trim().length < 4)}
            onClick={() => start(async () => {
              const res = await reconcileAction(c.date, !c.reconciled, note || undefined);
              if (!res.ok) return void toast.error(res.error);
              toast.success(c.reconciled ? "Rapprochement annulé" : "Journée rapprochée");
              onClose();
              router.refresh();
            })}
          >
            {c.reconciled ? "Annuler le rapprochement" : <><Check /> Rapprocher</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== TVA
function TvaTab({ closings, invoices, suppliers, today }: Props) {
  const [offset, setOffset] = React.useState(-1);
  const from = monthStart(today, offset);
  const to = monthEnd(from);
  const r = vatReturn(closings, invoices, suppliers, from, to);
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" onClick={() => setOffset(offset - 1)}>Mois précédent</Button>
        <span className="px-3 font-medium capitalize">{MONTH_FMT.format(new Date(`${from}T12:00:00Z`))}</span>
        <Button size="sm" variant="outline" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}>Mois suivant</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiCard label="TVA collectée" value={r.collectedTotal / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Scale} accent="salle" />
        <KpiCard label="TVA déductible" value={r.deductible / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Truck} accent="cuisine" hint="factures fournisseurs validées" />
        <KpiCard label={r.due >= 0 ? "TVA à reverser" : "Crédit de TVA"} value={Math.abs(r.due) / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Landmark} accent={r.due >= 0 ? "brand" : "ok"} hint="déclaration CA3" />
      </div>
      <GlassCard padding="none">
        <GlassCardHeader title="TVA collectée par taux" description="Clôtures de caisse et factures émises hors caisse" icon={Scale} accent="salle" />
        <table className="w-full text-sm">
          <thead><tr className="border-b border-glass-border text-xs text-muted-foreground"><th className="px-5 py-2 text-left font-medium">Taux</th><th className="px-5 py-2 text-left font-medium">Usage</th><th className="px-5 py-2 text-right font-medium">Base HT</th><th className="px-5 py-2 text-right font-medium">TVA</th></tr></thead>
          <tbody>
            {VAT_RATES.map((v) => {
              const x = r.collected[String(v.rate)] ?? { htCents: 0, tvaCents: 0 };
              return <tr key={v.rate} className="border-b border-glass-border/50"><td className="px-5 py-2 font-medium">{v.label}</td><td className="px-5 py-2 text-muted-foreground">{v.usage}</td><td className="px-5 py-2 text-right tabular">{formatCents(x.htCents)}</td><td className="px-5 py-2 text-right tabular">{formatCents(x.tvaCents)}</td></tr>;
            })}
          </tbody>
        </table>
      </GlassCard>
      <p className="text-xs text-muted-foreground">Les taux et la ventilation des articles mixtes (alcool / nourriture) sont paramétrables et doivent être validés par l’expert-comptable. Ce récapitulatif prépare la déclaration ; il ne la remplace pas.</p>
    </div>
  );
}

// ================================================================== Export
function ExportTab({ today }: Props) {
  const [from, setFrom] = React.useState(monthStart(today, -1));
  const [to, setTo] = React.useState(monthEnd(monthStart(today, -1)));
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <GlassCard className="space-y-4">
        <div>
          <p className="font-serif text-xl">Fichier des écritures comptables (FEC)</p>
          <p className="text-sm text-muted-foreground">Format réglementaire (article A47 A-1 du Livre des procédures fiscales) : journaux des ventes (Z et factures) et des achats (factures fournisseurs validées).</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label htmlFor="fx-f">Du</Label><Input id="fx-f" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="fx-t">Au</Label><Input id="fx-t" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[[-1, "Mois dernier"], [0, "Mois en cours"]].map(([o, l]) => <Button key={l} size="sm" variant="outline" onClick={() => { const f = monthStart(today, o as number); setFrom(f); setTo(o === 0 ? today : monthEnd(f)); }}>{l}</Button>)}
          <Button size="sm" variant="outline" onClick={() => { setFrom(`${today.slice(0, 4)}-01-01`); setTo(today); }}>Depuis le 1er janvier</Button>
        </div>
        <Button className="w-full" nativeButton={false} render={<a href={`/api/export/fec?du=${from}&au=${to}`} download />}><FileDown /> Télécharger le FEC</Button>
      </GlassCard>
      <GlassCard className="space-y-2 text-sm text-muted-foreground">
        <p className="font-semibold text-foreground">Plan de comptes utilisé</p>
        <p>706xxxxx ventes par taux · 4457xxxx TVA collectée · 4456600 TVA déductible · 601 achats · 401 fournisseurs · 411 clients · 5112 CB à encaisser · 530 caisse · 5113 titres-restaurant · 4191 cartes cadeaux.</p>
        <p>Le plan de comptes est à aligner avec celui du cabinet comptable avant le premier envoi. Le fichier est équilibré (total des débits = total des crédits) et encodé en UTF-8, séparateur tabulation.</p>
      </GlassCard>
    </div>
  );
}
