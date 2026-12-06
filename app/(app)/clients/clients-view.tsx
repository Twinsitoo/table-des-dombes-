"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, Download, Gift, Heart, Mail, Phone, Plus, Star, UserPlus, Users } from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { DataTable, type Column } from "@/components/data/data-table";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Role } from "@/lib/auth/roles";
import { ALLERGENS, ALLERGEN_BY_CODE, type AllergenCode } from "@/lib/constants/allergens";
import { formatCents, formatDate, formatDateTime } from "@/lib/format";
import {
  LOYALTY, SEGMENTS, TAG_SUGGESTIONS, VISIT_LABELS, campaignCsv, customerSegments, loyaltyLevel,
  type Customer, type GiftCard, type LoyaltyTx, type Review, type SegmentKey, type Visit,
} from "@/lib/clients/engine";
import type { Upcoming } from "@/lib/data/clients";
import { cn } from "@/lib/utils";
import { customerAction, loyaltyAction } from "./actions";
import { AvisTab, FideliteTab } from "./fidelite-avis";

export type ClientsTab = "fiches" | "segments" | "fidelite" | "avis";

export interface ClientsProps {
  initialTab: ClientsTab;
  initialClientId: string | null;
  role: Role;
  financials: boolean;
  today: string;
  customers: Customer[];
  visits: Visit[];
  loyalty: LoyaltyTx[];
  giftCards: GiftCard[];
  reviews: Review[];
  upcoming: Upcoming[];
  setMenus: { id: string; name: string; priceCents: number }[];
}

export const fullName = (c: Pick<Customer, "firstName" | "lastName">) => `${c.firstName} ${c.lastName}`.trim();

export function ClientsView(props: ClientsProps) {
  const [tab, setTab] = React.useState<ClientsTab>(props.initialTab);
  const [segment, setSegment] = React.useState<SegmentKey | null>(null);
  const { customers, visits, reviews, today } = props;
  const segOf = React.useMemo(() => new Map(customers.map((c) => [c.id, customerSegments(c, visits, today)])), [customers, visits, today]);
  const unanswered = reviews.filter((r) => !r.reply && r.rating <= 3).length;

  const tabs: { key: ClientsTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { key: "fiches", label: "Fiches clients", icon: Users },
    { key: "segments", label: "Segments & campagnes", icon: Mail },
    { key: "fidelite", label: "Fidélité & cartes cadeaux", icon: Gift },
    { key: "avis", label: "Avis", icon: Star, badge: unanswered || undefined },
  ];
  function go(t: ClientsTab) {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("onglet", t);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-5">
      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Sections clients">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => go(t.key)} aria-current={tab === t.key ? "page" : undefined} className={cn("relative inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {tab === t.key && <motion.span layoutId="cli-tab" className="glass absolute inset-0 rounded-xl" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
            <t.icon className={cn("relative size-4", tab === t.key && "text-brand")} />
            <span className="relative">{t.label}</span>
            {t.badge && <span className="relative rounded-full bg-alert px-1.5 text-[11px] font-bold text-white tabular">{t.badge}</span>}
          </button>
        ))}
      </nav>
      {tab === "fiches" && <FichesTab {...props} segOf={segOf} segment={segment} setSegment={setSegment} />}
      {tab === "segments" && <SegmentsTab {...props} segOf={segOf} openSegment={(s) => { setSegment(s); go("fiches"); }} />}
      {tab === "fidelite" && <FideliteTab {...props} />}
      {tab === "avis" && <AvisTab {...props} />}
    </div>
  );
}

// ================================================================== Fiches
function FichesTab(props: ClientsProps & { segOf: Map<string, SegmentKey[]>; segment: SegmentKey | null; setSegment: (s: SegmentKey | null) => void }) {
  const { customers, financials, segOf, segment, setSegment, initialClientId, today } = props;
  const [open, setOpen] = React.useState<string | null>(initialClientId);
  const [editing, setEditing] = React.useState<Customer | "new" | null>(null);
  const list = segment ? customers.filter((c) => segOf.get(c.id)?.includes(segment)) : customers;
  const current = open ? customers.find((c) => c.id === open) : null;
  const active = customers.filter((c) => c.lastVisitAt && c.lastVisitAt >= new Date(Date.parse(today) - 365 * 86_400_000).toISOString()).length;
  const regulars = customers.filter((c) => segOf.get(c.id)?.includes("habitues")).length;
  const avgSpend = customers.length ? customers.reduce((s, c) => s + c.totalSpentCents, 0) / Math.max(1, customers.reduce((s, c) => s + c.visitsCount, 0)) : 0;

  const cols: Column<Customer>[] = [
    {
      key: "nom", header: "Client", sortable: true, value: (c) => `${c.lastName} ${c.firstName} ${c.email ?? ""} ${c.phone ?? ""} ${c.company ?? ""}`,
      cell: (c) => (
        <div className="min-w-0">
          <p className="font-medium">{fullName(c)}{c.tags.includes("vip") && <Star className="ml-1 inline size-3.5 fill-brand text-brand" />}</p>
          <p className="truncate text-xs text-muted-foreground">{c.company ?? c.email ?? c.phone}</p>
        </div>
      ),
    },
    { key: "segments", header: "Profil", cell: (c) => <div className="flex flex-wrap gap-1">{(segOf.get(c.id) ?? []).slice(0, 3).map((s) => <StatusBadge key={s} label={SEGMENTS[s].label} tone={SEGMENTS[s].tone} />)}{c.allergies.length > 0 && !segOf.get(c.id)?.includes("allergies") && <StatusBadge label="Allergies" tone="warn" />}</div>, hideBelow: "md" },
    { key: "visites", header: "Visites", align: "right", sortable: true, value: (c) => c.visitsCount, cell: (c) => <span className="tabular">{c.visitsCount}</span> },
    ...(financials ? [{ key: "depense", header: "Dépensé", align: "right" as const, sortable: true, value: (c: Customer) => c.totalSpentCents, cell: (c: Customer) => <span className="tabular">{formatCents(c.totalSpentCents)}</span>, hideBelow: "sm" as const }] : []),
    { key: "points", header: "Points", align: "right", sortable: true, value: (c) => c.loyaltyPoints, cell: (c) => <span className={cn("tabular", c.loyaltyPoints >= LOYALTY.rewardThreshold && "font-semibold text-brand")}>{c.loyaltyPoints}</span>, hideBelow: "md" },
    { key: "derniere", header: "Dernière visite", align: "right", sortable: true, value: (c) => c.lastVisitAt ?? "", cell: (c) => <span className="text-sm tabular">{c.lastVisitAt ? formatDate(c.lastVisitAt) : "—"}</span> },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Fiches clients" value={customers.length} format={(v) => String(Math.round(v))} icon={Users} accent="brand" hint={`${active} venus dans l’année`} />
        <KpiCard label="Habitués" value={regulars} format={(v) => String(Math.round(v))} icon={Heart} accent="ok" hint="5 visites ou plus sur 12 mois" onClick={() => setSegment("habitues")} />
        <KpiCard label="Clients perdus" value={customers.filter((c) => segOf.get(c.id)?.includes("perdus")).length} format={(v) => String(Math.round(v))} icon={AlertTriangle} accent="alert" hint="plus vus depuis 90 jours" onClick={() => setSegment("perdus")} />
        {financials && <KpiCard label="Panier moyen par visite" value={avgSpend / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Gift} accent="salle" hint="toutes visites confondues" />}
      </div>
      <GlassCard padding="none">
        <DataTable
          data={list}
          columns={cols}
          rowKey={(c) => c.id}
          onRowClick={(c) => setOpen(c.id)}
          initialSort={{ key: "derniere", dir: "desc" }}
          pageSize={15}
          searchPlaceholder="Nom, email, téléphone, entreprise…"
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              {segment && <Button size="sm" variant="outline" onClick={() => setSegment(null)}>{SEGMENTS[segment].label} ✕</Button>}
              <Button size="sm" onClick={() => setEditing("new")}><UserPlus /> Nouveau client</Button>
            </div>
          }
        />
      </GlassCard>
      {current && <CustomerSheet {...props} customer={current} onClose={() => setOpen(null)} onEdit={() => setEditing(current)} />}
      {editing && <CustomerDialog customer={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} onSaved={(id) => setOpen(id)} />}
    </div>
  );
}

function CustomerSheet({ customer: c, visits, loyalty, upcoming, reviews, financials, segOf, onClose, onEdit }: ClientsProps & { customer: Customer; segOf: Map<string, SegmentKey[]>; onClose: () => void; onEdit: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const own = visits.filter((v) => v.customerId === c.id);
  const next = upcoming.filter((u) => u.customerId === c.id).sort((a, b) => a.at.localeCompare(b.at));
  const pts = loyalty.filter((l) => l.customerId === c.id).slice(0, 6);
  const rv = reviews.filter((r) => r.customerId === c.id);
  const level = loyaltyLevel(c.visitsCount, c.totalSpentCents);
  const dine = own.filter((v) => v.kind === "sur_place" && v.covers);
  const perCover = dine.length ? dine.reduce((s, v) => s + v.amountCents, 0) / dine.reduce((s, v) => s + (v.covers ?? 0), 0) : 0;

  function points(n: number, reason: string) {
    start(async () => {
      const res = await loyaltyAction(c.id, n, reason);
      if (!res.ok) return void toast.error(res.error);
      toast.success(n > 0 ? `${n} points ajoutés` : "Récompense utilisée");
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 font-serif text-2xl">{fullName(c)} <StatusBadge label={level.label} tone={level.tone} /></DialogTitle>
          <DialogDescription>
            {c.company ? `${c.company} · ` : ""}client depuis {c.firstVisitAt ? formatDate(c.firstVisitAt) : formatDate(c.createdAt)}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2 text-sm">
          {c.phone && <Button size="sm" variant="outline" nativeButton={false} render={<a href={`tel:${c.phone.replace(/\s/g, "")}`} />}><Phone /> {c.phone}</Button>}
          {c.email && <Button size="sm" variant="outline" nativeButton={false} render={<a href={`mailto:${c.email}`} />}><Mail /> {c.email}</Button>}
          {(segOf.get(c.id) ?? []).map((s) => <StatusBadge key={s} label={SEGMENTS[s].label} tone={SEGMENTS[s].tone} />)}
          {c.tags.filter((t) => t !== "habitué").map((t) => <StatusBadge key={t} label={t} tone="neutral" />)}
        </div>
        {c.allergies.length > 0 && (
          <div className="rounded-xl border border-warn/50 bg-warn/10 px-3 py-2 text-sm">
            <p className="font-semibold text-warn"><AlertTriangle className="mr-1 inline size-4" />Allergies : {c.allergies.map((a) => ALLERGEN_BY_CODE[a]?.fr ?? a).join(", ")}</p>
            {c.allergyNotes && <p className="text-muted-foreground">{c.allergyNotes}</p>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Visites", String(c.visitsCount)],
            ["No-shows", String(c.noShowCount)],
            ...(financials ? [["Dépensé", formatCents(c.totalSpentCents)], ["Par couvert", perCover ? formatCents(Math.round(perCover)) : "—"]] : [["Points", String(c.loyaltyPoints)]]),
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border border-glass-border px-3 py-2"><p className="text-xs text-muted-foreground">{k}</p><p className="font-semibold tabular">{v}</p></div>
          ))}
        </div>
        {(c.preferences || c.internalNotes || c.birthday || c.importantDates.length > 0) && (
          <div className="space-y-1 text-sm">
            {c.preferences && <p><span className="text-muted-foreground">Préférences : </span>{c.preferences}</p>}
            {c.birthday && <p><span className="text-muted-foreground">Anniversaire : </span>{formatDate(c.birthday).slice(0, 5)}</p>}
            {c.importantDates.map((d) => <p key={d.label}><span className="text-muted-foreground">{d.label} : </span>{formatDate(d.date).slice(0, 5)}</p>)}
            {c.internalNotes && <p className="rounded-lg bg-muted/40 px-2 py-1"><span className="text-muted-foreground">Note interne : </span>{c.internalNotes}</p>}
          </div>
        )}
        {next.length > 0 && (
          <div className="space-y-1">
            <p className="text-sm font-semibold"><CalendarClock className="mr-1 inline size-4 text-brand" />À venir</p>
            {next.map((u) => <p key={u.at + u.label} className="text-sm">{formatDateTime(u.at)} · {u.label}</p>)}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
          <div>
            <p className="mb-1 text-sm font-semibold">Historique</p>
            <ul className="max-h-56 divide-y divide-glass-border/60 overflow-y-auto rounded-xl border border-glass-border">
              {own.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Aucune visite enregistrée.</li>}
              {own.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                  <span><span className="tabular">{formatDate(v.date)}</span> · {v.label} <span className="text-xs text-muted-foreground">({VISIT_LABELS[v.kind]})</span></span>
                  {financials && <span className="tabular">{formatCents(v.amountCents)}</span>}
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-semibold">Fidélité : <span className="text-brand tabular">{c.loyaltyPoints} points</span></p>
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (c.loyaltyPoints % LOYALTY.rewardThreshold) / LOYALTY.rewardThreshold * 100 + (c.loyaltyPoints >= LOYALTY.rewardThreshold ? 100 : 0))}%` }} /></div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" disabled={pending} onClick={() => points(10, "Geste commercial")}><Plus /> 10 pts</Button>
              <Button size="sm" disabled={pending || c.loyaltyPoints < LOYALTY.rewardThreshold} onClick={() => points(-LOYALTY.rewardThreshold, `Récompense : ${LOYALTY.rewardLabel}`)}><Gift /> Utiliser {LOYALTY.rewardThreshold} pts</Button>
            </div>
            <ul className="space-y-0.5 text-xs text-muted-foreground">
              {pts.map((p) => <li key={p.id}>{formatDate(p.createdAt)} · {p.reason} <span className={cn("tabular", p.points < 0 ? "text-alert" : "text-ok")}>{p.points > 0 ? "+" : ""}{p.points}</span></li>)}
            </ul>
          </div>
        </div>
        {rv.length > 0 && (
          <div className="space-y-1">
            <p className="text-sm font-semibold">Avis laissés</p>
            {rv.map((r) => <p key={r.id} className="text-sm"><span className="text-brand">{"★".repeat(Math.round(r.rating))}</span> {r.content}</p>)}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Fermer</Button>
          <Button onClick={onEdit}>Modifier la fiche</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CustomerDialog({ customer, onClose, onSaved }: { customer?: Customer; onClose: () => void; onSaved: (id: string) => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({
    firstName: customer?.firstName ?? "", lastName: customer?.lastName ?? "", email: customer?.email ?? "", phone: customer?.phone ?? "", company: customer?.company ?? "",
    birthday: customer?.birthday ?? "", allergies: customer?.allergies ?? ([] as AllergenCode[]), allergyNotes: customer?.allergyNotes ?? "", preferences: customer?.preferences ?? "",
    internalNotes: customer?.internalNotes ?? "", tags: customer?.tags ?? ([] as string[]), marketingOptIn: customer?.marketingOptIn ?? false, smsOptIn: customer?.smsOptIn ?? false,
  });
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));
  function save() {
    start(async () => {
      const res = await customerAction({ ...v, id: customer?.id, birthday: v.birthday || null, importantDates: customer?.importantDates ?? [] });
      if (!res.ok) return void toast.error(res.error);
      toast.success(customer ? "Fiche mise à jour" : "Client créé");
      onClose();
      if (res.id) onSaved(res.id);
      router.refresh();
    });
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{customer ? `Modifier ${fullName(customer)}` : "Nouveau client"}</DialogTitle>
          <DialogDescription>Les consentements sont requis (RGPD) pour inclure le client dans les campagnes.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label htmlFor="cu-f">Prénom</Label><Input id="cu-f" value={v.firstName} onChange={(e) => set({ firstName: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="cu-l">Nom</Label><Input id="cu-l" value={v.lastName} onChange={(e) => set({ lastName: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="cu-e">Email</Label><Input id="cu-e" type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="cu-p">Téléphone</Label><Input id="cu-p" type="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="cu-c">Entreprise</Label><Input id="cu-c" value={v.company} onChange={(e) => set({ company: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="cu-b">Date de naissance</Label><Input id="cu-b" type="date" value={v.birthday} onChange={(e) => set({ birthday: e.target.value })} /></div>
          <fieldset className="col-span-2 space-y-1.5">
            <legend className="text-sm font-medium">Allergies</legend>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const on = v.allergies.includes(a.code);
                return <button key={a.code} type="button" aria-pressed={on} onClick={() => set({ allergies: on ? v.allergies.filter((x) => x !== a.code) : [...v.allergies, a.code] })} className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-warn bg-warn/20" : "border-glass-border text-muted-foreground")}>{a.fr}</button>;
              })}
            </div>
          </fieldset>
          {v.allergies.length > 0 && <div className="col-span-2 space-y-1"><Label htmlFor="cu-an">Précisions allergies</Label><Input id="cu-an" value={v.allergyNotes} onChange={(e) => set({ allergyNotes: e.target.value })} /></div>}
          <div className="col-span-2 space-y-1"><Label htmlFor="cu-pr">Préférences</Label><Textarea id="cu-pr" rows={2} value={v.preferences} onChange={(e) => set({ preferences: e.target.value })} /></div>
          <div className="col-span-2 space-y-1"><Label htmlFor="cu-n">Notes internes</Label><Textarea id="cu-n" rows={2} value={v.internalNotes} onChange={(e) => set({ internalNotes: e.target.value })} /></div>
          <fieldset className="col-span-2 space-y-1.5">
            <legend className="text-sm font-medium">Étiquettes</legend>
            <div className="flex flex-wrap gap-1.5">
              {TAG_SUGGESTIONS.map((t) => {
                const on = v.tags.includes(t);
                return <button key={t} type="button" aria-pressed={on} onClick={() => set({ tags: on ? v.tags.filter((x) => x !== t) : [...v.tags, t] })} className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-brand bg-brand/20" : "border-glass-border text-muted-foreground")}>{t}</button>;
              })}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm"><Switch checked={v.marketingOptIn} onCheckedChange={(c) => set({ marketingOptIn: c })} /> Accepte les emails</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={v.smsOptIn} onCheckedChange={(c) => set({ smsOptIn: c })} /> Accepte les SMS</label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button disabled={pending} onClick={save}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Segments
function SegmentsTab({ customers, segOf, openSegment }: ClientsProps & { segOf: Map<string, SegmentKey[]>; openSegment: (s: SegmentKey) => void }) {
  function exportSeg(s: SegmentKey, channel: "email" | "sms") {
    const list = customers.filter((c) => segOf.get(c.id)?.includes(s) && (channel === "email" ? c.marketingOptIn && c.email : c.smsOptIn && c.phone));
    if (!list.length) return void toast.error("Aucun client consentant dans ce segment.");
    const blob = new Blob(["﻿" + campaignCsv(list)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `campagne-${s}-${channel}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(`${list.length} contact(s) exporté(s)`, { description: "Seuls les clients ayant donné leur consentement sont inclus." });
  }
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(SEGMENTS) as SegmentKey[]).map((s) => {
          const list = customers.filter((c) => segOf.get(c.id)?.includes(s));
          const emails = list.filter((c) => c.marketingOptIn && c.email).length;
          const sms = list.filter((c) => c.smsOptIn && c.phone).length;
          return (
            <GlassCard key={s} className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{SEGMENTS[s].label}</p>
                  <p className="text-xs text-muted-foreground">{SEGMENTS[s].description}</p>
                </div>
                <span className="font-serif text-3xl tabular">{list.length}</span>
              </div>
              <p className="text-xs text-muted-foreground">{emails} joignables par email · {sms} par SMS</p>
              <div className="mt-auto flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" onClick={() => openSegment(s)}><Users /> Voir</Button>
                <Button size="sm" variant="outline" disabled={!emails} onClick={() => exportSeg(s, "email")}><Download /> Emails</Button>
                <Button size="sm" variant="outline" disabled={!sms} onClick={() => exportSeg(s, "sms")}><Download /> SMS</Button>
              </div>
            </GlassCard>
          );
        })}
      </div>
      <GlassCardHeader title="Idées de campagnes" description="Les envois passent par les automatisations n8n (emails et SMS) une fois les webhooks configurés." icon={Mail} accent="brand" />
      <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
        <li className="glass rounded-xl px-4 py-3"><b className="text-foreground">Clients perdus :</b> « Vous nous manquez », avec un dessert offert sur présentation du message.</li>
        <li className="glass rounded-xl px-4 py-3"><b className="text-foreground">Précommandes de fêtes :</b> ouverture des précommandes de foie gras et saumon fumé dès la mi-novembre.</li>
        <li className="glass rounded-xl px-4 py-3"><b className="text-foreground">Anniversaires :</b> une coupe de Cerdon offerte le mois de l’anniversaire.</li>
        <li className="glass rounded-xl px-4 py-3"><b className="text-foreground">Gros paniers :</b> invitation au dîner accords mets et vins avec un vigneron du Bugey.</li>
      </ul>
    </div>
  );
}
