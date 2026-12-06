"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, Baby, CalendarDays, ChevronLeft, ChevronRight, Clock, Code2, CreditCard, Footprints, Gift, ListOrdered, MessageSquare, MessageSquareText,
  MoreHorizontal, Pencil, Phone, Plus, Search, Sparkles, Users, Wifi, X,
} from "lucide-react";
import { GlassCard, KpiCard } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ALLERGENS, ALLERGEN_BY_CODE, type AllergenCode } from "@/lib/constants/allergens";
import {
  NEXT_STATUSES, OCCASIONS, RESERVATION_STATUS_META, SOURCE_LABELS, cardHoldRequired, freeTables, isActive, noShowFee, reservationStats,
  serviceLoad, suggestTables, type AvailabilitySlot, type Reservation, type ReservationSettings, type ReservationStatus, type WaitlistEntry,
} from "@/lib/reservations/engine";
import { addDaysIso, isClosed, parisParts, periodFor, type ServiceCalendar } from "@/lib/menu/service";
import { formatCents, formatLongDate, formatTime } from "@/lib/format";
import type { Role } from "@/lib/auth/roles";
import type { Service } from "@/lib/carte/types";
import type { DiningTable } from "@/lib/salle/types";
import { cn } from "@/lib/utils";
import {
  addWaitlistAction, availabilityAction, cardHoldLinkAction, createReservationAction, setStatusAction, updateReservationAction, waitlistStatusAction,
} from "./actions";

type View = "service" | "calendrier" | "attente";
type DialogState =
  | { kind: "new"; preset?: Partial<Reservation> & { waitlistId?: string } }
  | { kind: "walkin" }
  | { kind: "edit"; r: Reservation }
  | { kind: "waitlist" }
  | { kind: "embed" }
  | null;

const SELECT = "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const SERVICE_LABEL: Record<Service, string> = { midi: "Midi", soir: "Soir" };
const ACTION_LABEL: Partial<Record<ReservationStatus, string>> = {
  confirmee: "Confirmer", arrivee: "Arrivée", installee: "Installer", terminee: "Terminer", no_show: "No-show", annulee: "Annuler",
};
const dateOf = (iso: string) => parisParts(new Date(iso)).date;
const longDate = (d: string, year = false) => formatLongDate(`${d}T12:00:00Z`, year);

export function ReservationsView({ date, today, view, cal, settings, reservations, waitlist, rooms, tables, role }: {
  date: string;
  today: string;
  view: View;
  cal: ServiceCalendar;
  settings: ReservationSettings;
  reservations: Reservation[];
  waitlist: WaitlistEntry[];
  rooms: { id: string; name: string; outdoor: boolean }[];
  tables: DiningTable[];
  role: Role;
}) {
  const router = useRouter();
  const [dialog, setDialog] = React.useState<DialogState>(null);
  const canEdit = role === "gerant" || role === "manager" || role === "serveur";
  const go = React.useCallback((d: string, v: View = view) => router.push(`/reservations?date=${d}${v === "service" ? "" : `&vue=${v}`}`), [router, view]);

  React.useEffect(() => {
    const id = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(id);
  }, [router]);

  const day = reservations.filter((r) => dateOf(r.startsAt) === date);
  const stats = reservationStats(day);
  const capacity = (s: Service) => (isClosed(cal, date, s) ? 0 : (periodFor(cal, date, s)?.capacityCovers ?? 0));
  const covers = (s: Service) => day.filter((r) => r.service === s && r.status !== "annulee" && r.status !== "no_show").reduce((n, r) => n + r.partySize, 0);
  const waiting = waitlist.filter((w) => w.status === "en_attente" || w.status === "prevenu");

  const tabs: { key: View; label: string; count?: number; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: "service", label: "Service du jour", count: stats.count, icon: ListOrdered },
    { key: "calendrier", label: "Calendrier", icon: CalendarDays },
    { key: "attente", label: "Liste d'attente", count: waiting.length, icon: Clock },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Réservations" value={stats.count} format={(v) => String(Math.round(v))} icon={CalendarDays} accent="salle" hint={`${stats.allergies} avec allergies · ${stats.children} enfant${stats.children > 1 ? "s" : ""}`} />
        <KpiCard label="Couverts midi" value={covers("midi")} format={(v) => String(Math.round(v))} icon={Users} accent="brand" hint={capacity("midi") ? `sur ${capacity("midi")} places` : "fermé"} />
        <KpiCard label="Couverts soir" value={covers("soir")} format={(v) => String(Math.round(v))} icon={Users} accent="cave" hint={capacity("soir") ? `sur ${capacity("soir")} places` : "fermé"} />
        <KpiCard label="À traiter" value={stats.pending} format={(v) => String(Math.round(v))} icon={AlertTriangle} accent="alert" hint={`en attente · ${waiting.length} en liste d'attente`} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="glass inline-flex flex-wrap rounded-xl p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => go(date, t.key)}
              className={cn("relative rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors", view === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {view === t.key && <motion.span layoutId="resa-tab" className="absolute inset-0 rounded-lg bg-salle/15" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              <span className="relative inline-flex items-center gap-1.5">
                <t.icon className="size-4" />{t.label} {t.count !== undefined && <span className="text-xs text-muted-foreground tabular">{t.count}</span>}
              </span>
            </button>
          ))}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => setDialog({ kind: "embed" })}><Code2 /> Widget</Button>
            <Button variant="outline" onClick={() => setDialog({ kind: "walkin" })}><Footprints /> Sans rendez-vous</Button>
            <Button onClick={() => setDialog({ kind: "new" })} className="bg-salle text-black hover:bg-salle/90"><Plus /> Réservation</Button>
          </div>
        )}
      </div>

      {view !== "attente" && (
        <DateNav date={date} today={today} view={view} onGo={(d) => go(d)} />
      )}

      {view === "service" && (
        <ServiceDay
          date={date} cal={cal} list={day} tables={tables} canEdit={canEdit} settings={settings}
          onEdit={(r) => setDialog({ kind: "edit", r })}
        />
      )}
      {view === "calendrier" && <MonthCalendar date={date} today={today} cal={cal} reservations={reservations} onPick={(d) => go(d, "service")} />}
      {view === "attente" && (
        <WaitlistView
          entries={waitlist} canEdit={canEdit}
          onAdd={() => setDialog({ kind: "waitlist" })}
          onConvert={(w) => setDialog({ kind: "new", preset: { guestName: w.guestName, guestPhone: w.guestPhone, adults: w.partySize, startsAt: w.desiredDate, waitlistId: w.id } })}
        />
      )}

      {(dialog?.kind === "new" || dialog?.kind === "walkin" || dialog?.kind === "edit") && (
        <ReservationDialog
          mode={dialog.kind}
          initial={dialog.kind === "edit" ? dialog.r : dialog.kind === "new" ? dialog.preset : undefined}
          defaultDate={date < today ? today : date}
          settings={settings}
          reservations={reservations}
          rooms={rooms}
          tables={tables}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "waitlist" && <WaitlistDialog date={date < today ? today : date} onClose={() => setDialog(null)} />}
      {dialog?.kind === "embed" && <EmbedDialog onClose={() => setDialog(null)} />}
    </div>
  );
}

// ================================================================== Navigation par date
function DateNav({ date, today, view, onGo }: { date: string; today: string; view: View; onGo: (d: string) => void }) {
  const month = view === "calendrier";
  const shift = (n: number) => {
    if (!month) return onGo(addDaysIso(date, n));
    const [y, m] = date.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    onGo(d.toISOString().slice(0, 10));
  };
  const label = month
    ? new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`))
    : longDate(date, true);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="icon-sm" variant="outline" aria-label={month ? "Mois précédent" : "Jour précédent"} onClick={() => shift(-1)}><ChevronLeft /></Button>
      <Button size="icon-sm" variant="outline" aria-label={month ? "Mois suivant" : "Jour suivant"} onClick={() => shift(1)}><ChevronRight /></Button>
      <p className="font-serif text-xl font-semibold first-letter:uppercase">{label}</p>
      {date !== today && <Button size="sm" variant="ghost" onClick={() => onGo(today)}>Aujourd’hui</Button>}
      <Input type="date" value={date} onChange={(e) => e.target.value && onGo(e.target.value)} className="ml-auto w-auto" aria-label="Choisir une date" />
    </div>
  );
}

// ================================================================== Service du jour
function ServiceDay({ date, cal, list, tables, canEdit, settings, onEdit }: {
  date: string; cal: ServiceCalendar; list: Reservation[]; tables: DiningTable[]; canEdit: boolean; settings: ReservationSettings; onEdit: (r: Reservation) => void;
}) {
  const [query, setQuery] = React.useState("");
  const [showDone, setShowDone] = React.useState(true);
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const filtered = list.filter(
    (r) => (showDone || isActive(r)) && (!query || norm(`${r.guestName} ${r.guestPhone ?? ""}`).includes(norm(query))),
  );
  const services = (["midi", "soir"] as const).filter((s) => periodFor(cal, date, s) || list.some((r) => r.service === s));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nom ou téléphone…" className="pl-8" />
        </div>
        <label className="ml-auto inline-flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="accent-[var(--salle)]" /> Afficher terminées, no-shows et annulées
        </label>
      </div>
      {services.length === 0 && <GlassCard className="py-12 text-center text-sm text-muted-foreground">Restaurant fermé ce jour-là.</GlassCard>}
      {services.map((s) => (
        <ServiceBlock
          key={s} service={s} date={date} cal={cal} all={list.filter((r) => r.service === s)} list={filtered.filter((r) => r.service === s)}
          tables={tables} canEdit={canEdit} settings={settings} onEdit={onEdit}
        />
      ))}
    </div>
  );
}

function ServiceBlock({ service, date, cal, all, list, tables, canEdit, settings, onEdit }: {
  service: Service; date: string; cal: ServiceCalendar; all: Reservation[]; list: Reservation[]; tables: DiningTable[]; canEdit: boolean;
  settings: ReservationSettings; onEdit: (r: Reservation) => void;
}) {
  const p = periodFor(cal, date, service);
  const closed = isClosed(cal, date, service);
  const capacity = p?.capacityCovers ?? 0;
  const load = serviceLoad(cal, date, service, all);
  const peak = Math.max(1, capacity, ...load.map((l) => l.covers));
  const live = all.filter((r) => r.status !== "annulee" && r.status !== "no_show");
  const covers = live.reduce((n, r) => n + r.partySize, 0);
  const tableLabel = (ids: string[]) => ids.map((id) => tables.find((t) => t.id === id)?.label ?? "?").join(" + ");

  return (
    <GlassCard padding="sm" className="overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 px-2 pt-1 pb-3">
        <div>
          <p className="font-serif text-xl font-semibold">Service du {SERVICE_LABEL[service].toLowerCase()}</p>
          <p className="text-sm text-muted-foreground">
            {closed || !p ? "Fermé" : `${p.opensAt} – ${p.closesAt} · dernier placement ${p.lastSeatingAt}`} ·{" "}
            <strong className="text-foreground tabular">{covers}</strong>{capacity ? ` / ${capacity}` : ""} couverts · {live.length} table{live.length > 1 ? "s" : ""}
          </p>
        </div>
        {load.length > 0 && (
          <div className="flex h-14 items-end gap-0.5" role="img" aria-label={`Charge du service : maximum ${Math.max(...load.map((l) => l.covers))} couverts présents`}>
            {load.map((l) => (
              <div key={l.time} className="group relative flex w-3.5 flex-col items-center justify-end">
                <div
                  className={cn("w-full rounded-t-sm", capacity && l.covers > capacity ? "bg-alert" : capacity && l.covers > capacity * 0.85 ? "bg-warn" : "bg-salle/70")}
                  style={{ height: `${Math.max(2, (l.covers / peak) * 52)}px` }}
                />
                <span className="pointer-events-none absolute bottom-full mb-1 hidden rounded bg-popover px-1.5 py-0.5 text-[10px] whitespace-nowrap shadow group-hover:block">
                  {l.time} · {l.covers} couv.
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      {list.length === 0 ? (
        <p className="border-t border-glass-border px-2 py-8 text-center text-sm text-muted-foreground">Aucune réservation.</p>
      ) : (
        <ul className="divide-y divide-glass-border border-t border-glass-border">
          {list.map((r) => (
            <ReservationRow key={r.id} r={r} tableLabel={tableLabel(r.tableIds)} canEdit={canEdit} settings={settings} onEdit={() => onEdit(r)} />
          ))}
        </ul>
      )}
    </GlassCard>
  );
}

function ReservationRow({ r, tableLabel, canEdit, settings, onEdit }: { r: Reservation; tableLabel: string; canEdit: boolean; settings: ReservationSettings; onEdit: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const next = NEXT_STATUSES[r.status];
  const primary = next.find((s) => s !== "annulee" && s !== "no_show");
  const meta = RESERVATION_STATUS_META[r.status];
  const dim = r.status === "annulee" || r.status === "no_show" || r.status === "terminee";

  const setStatus = (status: ReservationStatus) =>
    start(async () => {
      let reason: string | undefined;
      if (status === "annulee") {
        const input = window.prompt(`Annuler la réservation de ${r.guestName} ? Motif (facultatif) :`, "");
        if (input === null) return;
        reason = input || undefined;
      }
      if (status === "no_show" && !window.confirm(`Marquer ${r.guestName} en no-show ?${r.cardHoldStatus === "enregistree" ? ` L'empreinte permet de débiter ${formatCents(noShowFee(r.partySize, settings.noShow))}.` : ""}`)) return;
      const res = await setStatusAction(r.id, status, reason);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${r.guestName} : ${RESERVATION_STATUS_META[status].label.toLowerCase()}`);
      if (status === "installee" && res.id) return router.push(`/salle/commande/${res.id}`);
      router.refresh();
    });

  const holdLink = () =>
    start(async () => {
      const res = await cardHoldLinkAction(r.id);
      if (!res.ok) return void toast.error(res.error);
      if (res.url) {
        await navigator.clipboard?.writeText(res.url).catch(() => {});
        toast.success("Lien d'empreinte copié : envoyez-le au client.");
      }
      router.refresh();
    });

  return (
    <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-2.5", dim && "opacity-55")}>
      <span className="w-12 font-serif text-lg font-semibold tabular">{formatTime(r.startsAt)}</span>
      <div className="min-w-44 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 font-medium">
          {r.guestName}
          {r.source !== "telephone" && (
            <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
              {r.source === "en_ligne" || r.source === "widget" ? <Wifi className="size-3" /> : r.source === "sans_rdv" ? <Footprints className="size-3" /> : null}
              {SOURCE_LABELS[r.source]}
            </span>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
          {r.guestPhone && <a href={`tel:${r.guestPhone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 hover:text-foreground"><Phone className="size-3" />{r.guestPhone}</a>}
          {r.occasion && <span className="inline-flex items-center gap-1 text-brand"><Gift className="size-3" />{r.occasion}</span>}
          {r.notes && <span className="inline-flex items-center gap-1 italic"><MessageSquare className="size-3" />{r.notes}</span>}
          {r.internalNotes && <span className="text-cave">Équipe : {r.internalNotes}</span>}
        </p>
      </div>
      <span className="inline-flex w-20 items-center gap-1.5 text-sm tabular" title={`${r.adults} adulte${r.adults > 1 ? "s" : ""}${r.children ? `, ${r.children} enfant${r.children > 1 ? "s" : ""}` : ""}`}>
        <Users className="size-4 text-muted-foreground" /><strong>{r.partySize}</strong>
        {r.children > 0 && <span className="inline-flex items-center text-xs text-muted-foreground"><Baby className="size-3" />{r.children}</span>}
      </span>
      <span className={cn("w-20 text-sm", tableLabel ? "font-medium" : "text-xs text-warn")}>{tableLabel ? `Table ${tableLabel}` : "Sans table"}</span>
      <span className="flex w-32 flex-wrap gap-1">
        {r.allergies.map((a) => (
          <span key={a} className="rounded bg-alert/15 px-1 text-[11px] font-semibold text-alert" title={ALLERGEN_BY_CODE[a]?.fr}>{ALLERGEN_BY_CODE[a]?.short ?? a}</span>
        ))}
        {r.cardHoldStatus && r.cardHoldStatus !== "aucune" && (
          <span className={cn("inline-flex items-center gap-0.5 rounded px-1 text-[11px]", r.cardHoldStatus === "enregistree" ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn")} title="Empreinte bancaire">
            <CreditCard className="size-3" />{r.cardHoldStatus === "enregistree" ? "CB" : r.cardHoldStatus === "debitee" ? "débitée" : "CB ?"}
          </span>
        )}
        {r.guestConfirmedAt ? (
          <span className="inline-flex items-center gap-0.5 rounded bg-ok/15 px-1 text-[11px] text-ok" title="Le client a confirmé sa venue par SMS"><MessageSquareText className="size-3" />Confirmé</span>
        ) : r.lastCallAt && (r.status === "confirmee" || r.status === "en_attente") ? (
          <span className="inline-flex items-center gap-0.5 rounded bg-salle/15 px-1 text-[11px] text-salle" title="SMS « vous venez toujours ? » envoyé, pas encore de réponse"><MessageSquareText className="size-3" />SMS envoyé</span>
        ) : null}
      </span>
      <StatusBadge label={meta.label} tone={meta.tone} className="w-24 justify-center" />
      <span className="ml-auto flex items-center gap-1">
        {canEdit && primary && (
          <Button size="xs" variant={primary === "installee" ? "default" : "outline"} disabled={pending} onClick={() => setStatus(primary)} className={cn(primary === "installee" && "bg-salle text-black hover:bg-salle/90")}>
            {ACTION_LABEL[primary]}
          </Button>
        )}
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="icon-xs" variant="ghost" aria-label={`Actions pour ${r.guestName}`} />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onEdit}><Pencil /> Modifier</DropdownMenuItem>
              {next.filter((s) => s !== primary).map((s) => (
                <DropdownMenuItem key={s} onClick={() => setStatus(s)} variant={s === "annulee" || s === "no_show" ? "destructive" : "default"}>
                  {ACTION_LABEL[s]}
                </DropdownMenuItem>
              ))}
              {isActive(r) && r.cardHoldStatus !== "enregistree" && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={holdLink}><CreditCard /> Demander une empreinte</DropdownMenuItem>
                </>
              )}
              {r.paymentLink && (
                <DropdownMenuItem onClick={() => navigator.clipboard?.writeText(r.paymentLink!).then(() => toast.success("Lien copié"))}>Copier le lien d’empreinte</DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </span>
    </li>
  );
}

// ================================================================== Calendrier mensuel
function MonthCalendar({ date, today, cal, reservations, onPick }: { date: string; today: string; cal: ServiceCalendar; reservations: Reservation[]; onPick: (d: string) => void }) {
  const first = `${date.slice(0, 7)}-01`;
  const start = addDaysIso(first, -((new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDaysIso(start, i));
  const byDay = new Map<string, Reservation[]>();
  for (const r of reservations) if (r.status !== "annulee") byDay.set(dateOf(r.startsAt), [...(byDay.get(dateOf(r.startsAt)) ?? []), r]);

  return (
    <GlassCard padding="sm">
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => <div key={d} className="py-1">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const list = byDay.get(d) ?? [];
          const inMonth = d.slice(0, 7) === date.slice(0, 7);
          const cell = (s: Service) => {
            const p = periodFor(cal, d, s);
            if (!p || isClosed(cal, d, s)) return null;
            const covers = list.filter((r) => r.service === s && r.status !== "no_show").reduce((n, r) => n + r.partySize, 0);
            const ratio = p.capacityCovers ? covers / p.capacityCovers : 0;
            return (
              <span className="flex items-center gap-1">
                <span className="w-7 text-muted-foreground">{s === "midi" ? "Midi" : "Soir"}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <span className={cn("block h-full rounded-full", ratio > 0.9 ? "bg-alert" : ratio > 0.65 ? "bg-warn" : "bg-salle")} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
                </span>
                <span className="w-5 text-right tabular">{covers}</span>
              </span>
            );
          };
          const midi = cell("midi");
          const soir = cell("soir");
          const pending = list.filter((r) => r.status === "en_attente").length;
          return (
            <button
              key={d}
              onClick={() => onPick(d)}
              className={cn(
                "flex min-h-20 flex-col gap-1 rounded-lg border border-transparent p-1.5 text-left text-[11px] transition-colors hover:border-salle/40 hover:bg-salle/5 sm:min-h-24",
                !inMonth && "opacity-40",
                d === date && "border-salle/50 bg-salle/10",
              )}
            >
              <span className="flex items-center justify-between">
                <span className={cn("text-sm font-semibold tabular", d === today && "rounded-full bg-salle px-1.5 text-black")}>{Number(d.slice(8))}</span>
                {pending > 0 && <span className="rounded bg-warn/20 px-1 text-warn">{pending}</span>}
              </span>
              {midi || soir ? (
                <span className="hidden flex-col gap-0.5 sm:flex">{midi}{soir}</span>
              ) : (
                <span className="text-muted-foreground">Fermé</span>
              )}
              {(midi || soir) && <span className="text-muted-foreground sm:hidden">{list.length} résa</span>}
            </button>
          );
        })}
      </div>
    </GlassCard>
  );
}

// ================================================================== Liste d'attente
const WAIT_META: Record<WaitlistEntry["status"], { label: string; tone: "warn" | "brand" | "ok" | "neutral" }> = {
  en_attente: { label: "En attente", tone: "warn" },
  prevenu: { label: "Prévenu", tone: "brand" },
  converti: { label: "Réservé", tone: "ok" },
  expire: { label: "Expiré", tone: "neutral" },
  annule: { label: "Annulé", tone: "neutral" },
};

function WaitlistView({ entries, canEdit, onAdd, onConvert }: { entries: WaitlistEntry[]; canEdit: boolean; onAdd: () => void; onConvert: (w: WaitlistEntry) => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const set = (w: WaitlistEntry, status: "prevenu" | "expire" | "annule") =>
    start(async () => {
      const res = await waitlistStatusAction(w.id, status);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${w.guestName} : ${WAIT_META[status].label.toLowerCase()}`);
      router.refresh();
    });

  return (
    <GlassCard padding="sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-3">
        <p className="text-sm text-muted-foreground">Clients à rappeler si une table se libère (annulation, no-show). Prévenez-les puis convertissez en réservation.</p>
        {canEdit && <Button size="sm" variant="outline" onClick={onAdd}><Plus /> Ajouter</Button>}
      </div>
      {entries.length === 0 ? (
        <p className="border-t border-glass-border py-8 text-center text-sm text-muted-foreground">Liste d’attente vide.</p>
      ) : (
        <ul className="divide-y divide-glass-border border-t border-glass-border">
          {entries.map((w) => {
            const open = w.status === "en_attente" || w.status === "prevenu";
            return (
              <li key={w.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-2.5", !open && "opacity-55")}>
                <span className="w-40 text-sm first-letter:uppercase">{longDate(w.desiredDate)}</span>
                <span className="w-24 text-sm">{SERVICE_LABEL[w.service]}{w.desiredTime ? ` · ${w.desiredTime}` : ""}</span>
                <span className="min-w-40 flex-1">
                  <p className="font-medium">{w.guestName}</p>
                  <p className="text-xs text-muted-foreground">{w.guestPhone ?? "—"}{w.notes ? ` · ${w.notes}` : ""}</p>
                </span>
                <span className="inline-flex w-12 items-center gap-1 text-sm tabular"><Users className="size-4 text-muted-foreground" />{w.partySize}</span>
                <StatusBadge label={WAIT_META[w.status].label} tone={WAIT_META[w.status].tone} />
                {canEdit && open && (
                  <span className="ml-auto flex gap-1">
                    {w.status === "en_attente" && <Button size="xs" variant="outline" disabled={pending} onClick={() => set(w, "prevenu")}>Prévenu</Button>}
                    <Button size="xs" disabled={pending} onClick={() => onConvert(w)} className="bg-salle text-black hover:bg-salle/90">Réserver</Button>
                    <Button size="icon-xs" variant="ghost" aria-label={`Retirer ${w.guestName} de la liste d'attente`} disabled={pending} onClick={() => set(w, "annule")}><X /></Button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </GlassCard>
  );
}

function WaitlistDialog({ date, onClose }: { date: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({ guestName: "", guestPhone: "", partySize: 2, desiredDate: date, service: "soir" as Service, desiredTime: "", notes: "" });
  const submit = () =>
    start(async () => {
      const res = await addWaitlistAction({ ...v, desiredTime: v.desiredTime || undefined });
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${v.guestName} ajouté à la liste d'attente`);
      router.refresh();
      onClose();
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Liste d’attente</DialogTitle>
          <DialogDescription>Le client sera rappelé si une table se libère.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1.5"><Label htmlFor="w-name">Nom</Label><Input id="w-name" value={v.guestName} onChange={(e) => setV({ ...v, guestName: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="w-phone">Téléphone</Label><Input id="w-phone" type="tel" value={v.guestPhone} onChange={(e) => setV({ ...v, guestPhone: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="w-size">Personnes</Label><Input id="w-size" type="number" min={1} max={40} value={v.partySize} onChange={(e) => setV({ ...v, partySize: Number(e.target.value) })} /></div>
          <div className="space-y-1.5"><Label htmlFor="w-date">Date</Label><Input id="w-date" type="date" value={v.desiredDate} onChange={(e) => setV({ ...v, desiredDate: e.target.value })} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="w-service">Service</Label>
            <select id="w-service" className={SELECT} value={v.service} onChange={(e) => setV({ ...v, service: e.target.value as Service })}>
              <option value="midi">Midi</option><option value="soir">Soir</option>
            </select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="w-time">Heure souhaitée</Label><Input id="w-time" type="time" step={900} value={v.desiredTime} onChange={(e) => setV({ ...v, desiredTime: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="w-notes">Note</Label><Input id="w-notes" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button disabled={pending || v.guestName.trim().length < 2} onClick={submit}>Ajouter</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Saisie / modification
function ReservationDialog({ mode, initial, defaultDate, settings, reservations, rooms, tables, onClose }: {
  mode: "new" | "walkin" | "edit";
  initial?: Partial<Reservation> & { waitlistId?: string };
  defaultDate: string;
  settings: ReservationSettings;
  reservations: Reservation[];
  rooms: { id: string; name: string; outdoor: boolean }[];
  tables: DiningTable[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const walkin = mode === "walkin";
  const editing = mode === "edit" ? (initial as Reservation) : null;
  const initDate = initial?.startsAt ? (initial.startsAt.length === 10 ? initial.startsAt : dateOf(initial.startsAt)) : defaultDate;

  const [date, setDate] = React.useState(initDate);
  const [time, setTime] = React.useState(editing ? formatTime(editing.startsAt) : "");
  const [adults, setAdults] = React.useState(initial?.adults ?? 2);
  const [children, setChildren] = React.useState(initial?.children ?? 0);
  const [guestName, setName] = React.useState(initial?.guestName ?? "");
  const [guestPhone, setPhone] = React.useState(initial?.guestPhone ?? "");
  const [guestEmail, setEmail] = React.useState(initial?.guestEmail ?? "");
  const [allergies, setAllergies] = React.useState<AllergenCode[]>(initial?.allergies ?? []);
  const [allergyNotes, setAllergyNotes] = React.useState(initial?.allergyNotes ?? "");
  const [occasion, setOccasion] = React.useState(initial?.occasion ?? "");
  const [notes, setNotes] = React.useState(initial?.notes ?? "");
  const [internalNotes, setInternal] = React.useState(initial?.internalNotes ?? "");
  const [tableIds, setTables] = React.useState<string[]>(initial?.tableIds ?? []);
  const [slots, setSlots] = React.useState<AvailabilitySlot[] | null>(null);
  const [force, setForce] = React.useState(false);
  const party = adults + children;

  React.useEffect(() => {
    if (walkin) return;
    let live = true;
    setSlots(null);
    availabilityAction(date, Math.max(1, party), editing?.id).then((s) => live && setSlots(s)).catch(() => live && setSlots([]));
    return () => { live = false; };
  }, [date, party, walkin, editing?.id]);

  const slot = slots?.find((s) => s.time === time);
  const startsAt = walkin ? new Date().toISOString() : slot?.startsAt ?? (editing && dateOf(editing.startsAt) === date && formatTime(editing.startsAt) === time ? editing.startsAt : null);
  const free = startsAt ? freeTables(tables, reservations, startsAt, settings.durationMinutes, editing?.id) : tables.filter((t) => t.active);
  const freeIds = new Set(free.map((t) => t.id));
  const full = !!slot && !slot.available;
  const hold = cardHoldRequired(party, { ...settings.noShow, enabled: true }) && settings.noShow.enabled;

  // Suggestion : salles intérieures d’abord, terrasse en dernier recours
  const outdoor = new Set(rooms.filter((r) => r.outdoor).map((r) => r.id));
  const suggest = (list: DiningTable[]) => {
    const inside = suggestTables(list.filter((t) => !outdoor.has(t.roomId)), party);
    return inside.length ? inside : suggestTables(list, party);
  };
  const toggleTable = (id: string) => setTables((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const seatsSelected = tableIds.reduce((n, id) => n + (tables.find((t) => t.id === id)?.seats ?? 0), 0);

  const submit = () =>
    start(async () => {
      if (!startsAt) return void toast.error("Choisissez un créneau.");
      const payload = {
        startsAt, adults, children, guestName, guestPhone, guestEmail, allergies, allergyNotes: allergyNotes || undefined,
        occasion: occasion || undefined, notes: notes || undefined, internalNotes: internalNotes || undefined, tableIds,
        source: walkin ? ("sans_rdv" as const) : ("telephone" as const),
      };
      const res = editing ? await updateReservationAction(editing.id, payload, force) : await createReservationAction(payload, force);
      if (!res.ok) return void toast.error(res.error);
      if (initial?.waitlistId && res.id) await waitlistStatusAction(initial.waitlistId, "converti", res.id);
      toast.success(editing ? "Réservation modifiée" : walkin ? `${guestName} installé` : `Réservation de ${guestName} enregistrée`);
      onClose();
      if (res.url) return router.push(res.url);
      if (!editing && !walkin && date !== defaultDate) return router.push(`/reservations?date=${date}`);
      router.refresh();
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? `Modifier · ${editing.guestName}` : walkin ? "Client sans rendez-vous" : "Nouvelle réservation"}</DialogTitle>
          <DialogDescription>
            {walkin ? "Choisissez la table : elle est ouverte en salle tout de suite." : "Saisie téléphone. Les créneaux tiennent compte de la capacité du service et des arrivées par créneau."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {!walkin && (
              <div className="space-y-1.5"><Label htmlFor="r-date">Date</Label><Input id="r-date" type="date" value={date} onChange={(e) => e.target.value && (setDate(e.target.value), setTime(""))} /></div>
            )}
            <div className="space-y-1.5"><Label htmlFor="r-adults">Adultes</Label><Input id="r-adults" type="number" min={1} max={80} value={adults} onChange={(e) => setAdults(Math.max(1, Number(e.target.value)))} /></div>
            <div className="space-y-1.5"><Label htmlFor="r-children">Enfants (−12 ans)</Label><Input id="r-children" type="number" min={0} max={40} value={children} onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))} /></div>
          </div>

          {!walkin && (
            <div className="space-y-2">
              <Label>Créneau</Label>
              {slots === null ? (
                <p className="text-sm text-muted-foreground">Calcul des disponibilités…</p>
              ) : slots.length === 0 ? (
                <p className="text-sm text-warn">Aucun créneau : restaurant fermé ou services passés ce jour-là.</p>
              ) : (
                (["midi", "soir"] as const).map((s) => {
                  const list = slots.filter((x) => x.service === s);
                  if (!list.length) return null;
                  return (
                    <div key={s} className="flex flex-wrap items-center gap-1.5">
                      <span className="w-10 text-xs text-muted-foreground">{SERVICE_LABEL[s]}</span>
                      {list.map((x) => (
                        <button
                          key={x.time}
                          type="button"
                          onClick={() => setTime(x.time)}
                          title={x.available ? `${x.remaining} places` : "Complet"}
                          className={cn(
                            "rounded-md border px-2 py-1 text-xs tabular transition-colors",
                            time === x.time ? "border-salle bg-salle text-black" : x.available ? "border-glass-border hover:border-salle/60" : "border-dashed border-alert/40 text-muted-foreground line-through",
                          )}
                        >
                          {x.time}
                        </button>
                      ))}
                    </div>
                  );
                })
              )}
              {full && (
                <label className="flex items-center gap-2 rounded-lg bg-alert/10 px-3 py-2 text-sm text-alert">
                  <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} className="accent-[var(--alert)]" />
                  Complet ({slot?.remaining} place{(slot?.remaining ?? 0) > 1 ? "s" : ""} restante{(slot?.remaining ?? 0) > 1 ? "s" : ""}) : forcer la réservation (surbooking)
                </label>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="r-name">Nom</Label><Input id="r-name" value={guestName} onChange={(e) => setName(e.target.value)} autoFocus /></div>
            <div className="space-y-1.5"><Label htmlFor="r-phone">Téléphone</Label><Input id="r-phone" type="tel" value={guestPhone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="r-email">Email</Label><Input id="r-email" type="email" value={guestEmail} onChange={(e) => setEmail(e.target.value)} /></div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Tables {tableIds.length > 0 && <span className="font-normal text-muted-foreground">· {seatsSelected} places pour {party}</span>}</Label>
              <Button type="button" size="xs" variant="ghost" disabled={!startsAt} onClick={() => setTables(suggest(free))}><Sparkles /> Suggérer</Button>
            </div>
            {rooms.map((room) => {
              const ts = tables.filter((t) => t.roomId === room.id && t.active);
              if (!ts.length) return null;
              return (
                <div key={room.id} className="flex flex-wrap items-center gap-1.5">
                  <span className="w-24 truncate text-xs text-muted-foreground">{room.name}</span>
                  {ts.map((t) => {
                    const busy = !freeIds.has(t.id) && !tableIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleTable(t.id)}
                        title={busy ? "Déjà réservée sur ce créneau" : `${t.seats} places`}
                        className={cn(
                          "rounded-md border px-2 py-1 text-xs transition-colors",
                          tableIds.includes(t.id) ? "border-salle bg-salle text-black" : busy ? "border-glass-border text-muted-foreground/50 line-through" : "border-glass-border hover:border-salle/60",
                        )}
                      >
                        {t.label}<span className="ml-1 opacity-60">{t.seats}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {tableIds.length > 0 && seatsSelected < party && <p className="text-xs text-warn">Pas assez de places sur les tables choisies.</p>}
          </div>

          <div className="space-y-2">
            <Label>Allergies</Label>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => (
                <button
                  key={a.code}
                  type="button"
                  onClick={() => setAllergies((l) => (l.includes(a.code as AllergenCode) ? l.filter((x) => x !== a.code) : [...l, a.code as AllergenCode]))}
                  className={cn("rounded-md border px-2 py-0.5 text-xs", allergies.includes(a.code as AllergenCode) ? "border-alert bg-alert/20 text-alert" : "border-glass-border text-muted-foreground hover:text-foreground")}
                >
                  {a.fr}
                </button>
              ))}
            </div>
            {allergies.length > 0 && <Input value={allergyNotes} onChange={(e) => setAllergyNotes(e.target.value)} placeholder="Précisions (traces, sévérité…)" aria-label="Précisions allergies" />}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="r-occasion">Occasion</Label>
              <select id="r-occasion" className={SELECT} value={occasion} onChange={(e) => setOccasion(e.target.value)}>
                <option value="">—</option>
                {OCCASIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                {occasion && !OCCASIONS.includes(occasion) && <option value={occasion}>{occasion}</option>}
              </select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="r-notes">Demande du client</Label><Input id="r-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Chaise haute, terrasse…" /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="r-internal">Note interne (équipe)</Label><Textarea id="r-internal" rows={2} value={internalNotes} onChange={(e) => setInternal(e.target.value)} /></div>

          {hold && !editing && (
            <p className="flex items-start gap-2 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">
              <CreditCard className="mt-0.5 size-4 shrink-0" />
              Groupe de {party} : la politique no-show prévoit une empreinte bancaire ({formatCents(noShowFee(party, settings.noShow))} en cas d’absence). Envoyez le lien depuis le menu de la réservation.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending || guestName.trim().length < 2 || !startsAt || (full && !force) || (walkin && !tableIds.length)}
            onClick={submit}
            className="bg-salle text-black hover:bg-salle/90"
          >
            {editing ? "Enregistrer" : walkin ? "Installer" : "Réserver"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Widget
function EmbedDialog({ onClose }: { onClose: () => void }) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const link = `${origin}/reserver`;
  const iframe = `<iframe src="${origin}/reserver?embed=1" title="Réserver une table — La Table des Dombes" style="width:100%;max-width:640px;height:820px;border:0;border-radius:16px" loading="lazy"></iframe>`;
  const copy = (s: string) => navigator.clipboard?.writeText(s).then(() => toast.success("Copié"));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Réservation en ligne</DialogTitle>
          <DialogDescription>Lien à partager (Google, réseaux sociaux, signature mail) et widget à intégrer sur le site du restaurant.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Lien partageable</Label>
            <div className="flex gap-2"><Input readOnly value={link} /><Button variant="outline" onClick={() => copy(link)}>Copier</Button></div>
          </div>
          <div className="space-y-1.5">
            <Label>Code du widget</Label>
            <Textarea readOnly rows={4} value={iframe} className="font-mono text-xs" />
            <div className="flex justify-between gap-2">
              <a href="/reserver?embed=1" target="_blank" rel="noreferrer" className="text-sm text-salle underline-offset-4 hover:underline">Aperçu du widget</a>
              <Button variant="outline" onClick={() => copy(iframe)}>Copier le code</Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
