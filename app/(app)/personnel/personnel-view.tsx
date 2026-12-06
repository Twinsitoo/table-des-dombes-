"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, CalendarDays, CalendarOff, ChevronLeft, ChevronRight, Clock, Coins, Copy, Euro, FileSpreadsheet, Fingerprint, Send, Trash2, Users,
} from "lucide-react";
import { GlassCard, KpiCard } from "@/components/glass";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Role } from "@/lib/auth/roles";
import { formatCents, formatPercent } from "@/lib/format";
import {
  ABSENCE_META, DEPARTMENT_LABELS, POSITION_LABELS, SHIFT_PRESETS, addDays, fullName, initials, laborCostCents, shiftHours, understaffed, weekDays, weekSummary,
  type Absence, type Department, type Employee, type Shift, type TimeEntry,
} from "@/lib/personnel/engine";
import type { TipDistribution } from "@/lib/data/personnel";
import { cn } from "@/lib/utils";
import { copyWeekAction, deleteShiftAction, publishWeekAction, saveShiftAction } from "./actions";
import { AbsencesTab, BadgeuseTab, EquipeTab, PaieTab, PourboiresTab } from "./equipe-tabs";

export type PersonnelTab = "planning" | "badgeuse" | "equipe" | "absences" | "paie" | "pourboires";

export interface PersonnelProps {
  initialTab: PersonnelTab;
  role: Role;
  financials: boolean;
  today: string;
  monday: string;
  forecast: (number | null)[];
  demoPins: { name: string; pin: string }[];
  employees: Employee[];
  shifts: Shift[];
  entries: TimeEntry[];
  absences: Absence[];
  tips: TipDistribution[];
}

const DAY_FMT = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
export const dayLabel = (d: string) => DAY_FMT.format(new Date(`${d}T12:00:00Z`));
export const hours = (h: number) => `${Math.floor(h)} h${Math.round((h % 1) * 60) ? String(Math.round((h % 1) * 60)).padStart(2, "0") : ""}`;

export function PersonnelView(props: PersonnelProps) {
  const [tab, setTab] = React.useState<PersonnelTab>(props.initialTab);
  const { employees, absences, financials, role } = props;
  const pending = absences.filter((a) => a.status === "demandee").length;
  const tabs: { key: PersonnelTab; label: string; icon: React.ComponentType<{ className?: string }>; show: boolean; badge?: number }[] = [
    { key: "planning", label: "Planning", icon: CalendarDays, show: true },
    { key: "badgeuse", label: "Badgeuse", icon: Fingerprint, show: true },
    { key: "equipe", label: "Équipe", icon: Users, show: true },
    { key: "absences", label: "Absences", icon: CalendarOff, show: true, badge: pending || undefined },
    { key: "paie", label: "Heures & paie", icon: FileSpreadsheet, show: financials },
    { key: "pourboires", label: "Pourboires", icon: Coins, show: role === "gerant" || role === "manager" },
  ];

  function go(t: PersonnelTab) {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("onglet", t);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-5">
      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Sections du personnel">
        {tabs.filter((t) => t.show).map((t) => (
          <button key={t.key} onClick={() => go(t.key)} aria-current={tab === t.key ? "page" : undefined} className={cn("relative inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {tab === t.key && <motion.span layoutId="perso-tab" className="glass absolute inset-0 rounded-xl" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
            <t.icon className={cn("relative size-4", tab === t.key && "text-brand")} />
            <span className="relative">{t.label}</span>
            {t.badge && <span className="relative rounded-full bg-warn px-1.5 text-[11px] font-bold text-black tabular">{t.badge}</span>}
          </button>
        ))}
      </nav>
      {tab === "planning" && <PlanningTab {...props} />}
      {tab === "badgeuse" && <BadgeuseTab {...props} />}
      {tab === "equipe" && <EquipeTab {...props} />}
      {tab === "absences" && <AbsencesTab {...props} />}
      {tab === "paie" && financials && <PaieTab {...props} />}
      {tab === "pourboires" && <PourboiresTab {...props} />}
      {employees.length === 0 && <GlassCard>Aucun salarié : ajoutez l’équipe dans l’onglet Équipe.</GlassCard>}
    </div>
  );
}

// ================================================================== Planning
function PlanningTab({ employees, shifts, entries, absences, monday, today, forecast, financials }: PersonnelProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [editing, setEditing] = React.useState<{ shift?: Shift; employeeId: string; day: string } | null>(null);
  const [dragId, setDragId] = React.useState<string | null>(null);
  const days = weekDays(monday);
  const week = shifts.filter((s) => days.includes(s.day));
  const summary = weekSummary(employees, shifts, entries, monday);
  const drafts = week.filter((s) => s.status === "brouillon").length;
  const totalHours = summary.reduce((s, l) => s + l.planned, 0);
  const totalCost = summary.reduce((s, l) => s + l.costCents, 0);
  const forecastWeek = forecast.reduce<number>((s, f) => s + (f ?? 0), 0);
  const ratio = forecastWeek ? totalCost / forecastWeek : null;
  const issues = summary.flatMap((l) => l.issues.map((i) => `${l.employee.firstName} : ${i}`));
  const deps: Department[] = ["direction", "cuisine", "salle"];
  const absentOn = (empId: string, day: string) => absences.find((a) => a.employeeId === empId && a.status !== "refusee" && a.startsOn <= day && a.endsOn >= day);

  function weekUrl(m: string) {
    return `/personnel?semaine=${m}&onglet=planning`;
  }

  function moveShift(id: string, employeeId: string, day: string) {
    const s = shifts.find((x) => x.id === id);
    if (!s || (s.employeeId === employeeId && s.day === day)) return;
    start(async () => {
      const res = await saveShiftAction({ id: s.id, employeeId, day, service: s.service, start: s.start, end: s.end, breakMinutes: s.breakMinutes, roleLabel: s.roleLabel });
      if (!res.ok) return void toast.error(res.error);
      toast.success("Créneau déplacé");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Heures planifiées" value={totalHours} format={(v) => hours(v)} icon={Clock} accent="brand" hint={`${employees.filter((e) => e.active).length} salariés`} />
        {financials ? (
          <>
            <KpiCard label="Coût prévisionnel" value={totalCost / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Euro} accent="cuisine" hint="brut chargé, heures sup comprises" />
            <KpiCard label="Masse salariale / CA" value={ratio ?? 0} format={(v) => (ratio == null ? "—" : formatPercent(v))} icon={Euro} accent={ratio != null && ratio > 0.35 ? "alert" : "ok"} hint={`CA HT prévu ${formatCents(forecastWeek)}`} />
          </>
        ) : (
          <KpiCard label="Créneaux" value={week.length} format={(v) => String(Math.round(v))} icon={CalendarDays} accent="salle" hint={`${drafts} en brouillon`} />
        )}
        <KpiCard label="Alertes HCR" value={issues.length} format={(v) => String(Math.round(v))} icon={AlertTriangle} accent={issues.length ? "alert" : "ok"} hint="repos, amplitude, 48 h" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button size="icon-sm" variant="outline" aria-label="Semaine précédente" nativeButton={false} render={<Link href={weekUrl(addDays(monday, -7))} />}><ChevronLeft /></Button>
          <span className="px-2 text-sm font-medium">Semaine du {dayLabel(monday).replace(/^\S+ /, "")} au {dayLabel(addDays(monday, 6)).replace(/^\S+ /, "")}</span>
          <Button size="icon-sm" variant="outline" aria-label="Semaine suivante" nativeButton={false} render={<Link href={weekUrl(addDays(monday, 7))} />}><ChevronRight /></Button>
          {monday !== addDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7)) && <Button size="sm" variant="ghost" nativeButton={false} render={<Link href={weekUrl(today)} />}>Aujourd’hui</Button>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => start(async () => {
              const res = await copyWeekAction(monday);
              if (!res.ok) return void toast.error(res.error);
              toast.success(`${res.data ?? 0} créneau(x) copié(s) depuis la semaine précédente`);
              router.refresh();
            })}
          >
            <Copy /> Copier la semaine précédente
          </Button>
          <Button
            size="sm"
            disabled={pending || !drafts}
            onClick={() => start(async () => {
              const res = await publishWeekAction(monday);
              if (!res.ok) return void toast.error(res.error);
              toast.success(`Planning publié (${res.data ?? 0} créneaux)`, { description: "Chaque salarié reçoit son planning (automatisation n8n « Planning publié »)." });
              router.refresh();
            })}
          >
            <Send /> Publier{drafts ? ` (${drafts})` : ""}
          </Button>
        </div>
      </div>

      <GlassCard padding="none" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-glass-border text-xs text-muted-foreground">
                <th className="sticky left-0 z-10 w-44 bg-background/80 px-3 py-2 text-left font-medium backdrop-blur">Salarié</th>
                {days.map((d) => {
                  const under = understaffed(employees, shifts, d).filter((u) => u.have > 0 || true);
                  const open = shifts.some((s) => s.day === d);
                  return (
                    <th key={d} className={cn("px-1.5 py-2 text-center font-medium", d === today && "text-brand")}>
                      <span className="capitalize">{dayLabel(d)}</span>
                      {open && under.length > 0 && <span className="mt-0.5 block text-[10px] font-normal text-alert" title={under.map((u) => `${DEPARTMENT_LABELS[u.department]} ${u.service} : ${u.have}/${u.need}`).join(", ")}>sous-effectif</span>}
                    </th>
                  );
                })}
                <th className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {deps.map((dep) => {
                const emps = employees.filter((e) => e.active && e.department === dep);
                if (!emps.length) return null;
                return (
                  <React.Fragment key={dep}>
                    <tr><td colSpan={9} className="bg-glass px-3 py-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{DEPARTMENT_LABELS[dep]}</td></tr>
                    {emps.map((e) => {
                      const line = summary.find((l) => l.employee.id === e.id);
                      return (
                        <tr key={e.id} className="border-b border-glass-border/60">
                          <td className="sticky left-0 z-10 bg-background/80 px-3 py-1.5 backdrop-blur">
                            <div className="flex items-center gap-2">
                              <span className="grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-bold text-black" style={{ background: e.color }}>{initials(e)}</span>
                              <div className="min-w-0">
                                <p className="truncate font-medium">{e.firstName} {e.lastName[0]}.</p>
                                <p className="truncate text-[11px] text-muted-foreground">{POSITION_LABELS[e.position]}</p>
                              </div>
                            </div>
                          </td>
                          {days.map((d) => {
                            const own = week.filter((s) => s.employeeId === e.id && s.day === d).sort((a, b) => a.start.localeCompare(b.start));
                            const abs = absentOn(e.id, d);
                            return (
                              <td
                                key={d}
                                className={cn("h-16 px-1 py-1 align-top transition-colors", dragId && "hover:bg-brand/10", d === today && "bg-brand/[0.04]")}
                                onDragOver={(ev) => dragId && ev.preventDefault()}
                                onDrop={(ev) => {
                                  ev.preventDefault();
                                  const id = ev.dataTransfer.getData("text/shift");
                                  setDragId(null);
                                  if (id) moveShift(id, e.id, d);
                                }}
                              >
                                <div className="flex h-full flex-col gap-1">
                                  {abs && <span className={cn("rounded-md px-1.5 py-0.5 text-[10px]", abs.status === "demandee" ? "border border-dashed border-warn/60 text-warn" : "bg-muted text-muted-foreground")}>{ABSENCE_META[abs.type].label}{abs.status === "demandee" ? " ?" : ""}</span>}
                                  {own.map((s) => (
                                    <button
                                      key={s.id}
                                      draggable
                                      onDragStart={(ev) => { ev.dataTransfer.setData("text/shift", s.id); setDragId(s.id); }}
                                      onDragEnd={() => setDragId(null)}
                                      onClick={() => setEditing({ shift: s, employeeId: e.id, day: d })}
                                      className={cn("cursor-grab rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-tight tabular active:cursor-grabbing", s.status === "brouillon" ? "border-dashed" : "")}
                                      style={{ borderColor: e.color, background: `color-mix(in oklab, ${e.color} 18%, transparent)` }}
                                      title={`${s.service ?? ""} ${s.start}–${s.end}${s.breakMinutes ? `, pause ${s.breakMinutes} min` : ""}${s.status === "brouillon" ? " (brouillon)" : ""}`}
                                    >
                                      {s.start}–{s.end}
                                    </button>
                                  ))}
                                  {!abs && (
                                    <button onClick={() => setEditing({ employeeId: e.id, day: d })} className="mt-auto rounded-md border border-dashed border-transparent py-0.5 text-[11px] text-muted-foreground/0 transition-colors hover:border-glass-border hover:text-muted-foreground" aria-label={`Ajouter un créneau pour ${e.firstName} le ${dayLabel(d)}`}>
                                      +
                                    </button>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                          <td className="px-3 py-1.5 text-right">
                            <p className={cn("font-medium tabular", line && line.planned > e.weeklyHours + 0.01 && "text-warn")}>{hours(line?.planned ?? 0)}</p>
                            <p className="text-[11px] text-muted-foreground tabular">/ {e.weeklyHours} h{financials && line ? ` · ${formatCents(line.costCents)}` : ""}</p>
                            {line && line.issues.length > 0 && <AlertTriangle className="ml-auto size-3.5 text-alert" aria-label={line.issues.join(" ; ")} />}
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </tbody>
            {financials && (
              <tfoot>
                <tr className="text-xs text-muted-foreground">
                  <td className="sticky left-0 bg-background/80 px-3 py-2 backdrop-blur">Coût / CA prévu</td>
                  {days.map((d, i) => {
                    const cost = week.filter((s) => s.day === d).reduce((t, s) => {
                      const e = employees.find((x) => x.id === s.employeeId);
                      return t + (e ? laborCostCents(e, shiftHours(s)) : 0);
                    }, 0);
                    const f = forecast[i] ?? 0;
                    return (
                      <td key={d} className="px-1.5 py-2 text-center tabular">
                        {formatCents(cost)}
                        {f > 0 && <span className={cn("block", cost / f > 0.4 ? "text-alert" : "")}>{formatPercent(cost / f)}</span>}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-right font-medium text-foreground tabular">{formatCents(totalCost)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </GlassCard>

      {issues.length > 0 && (
        <GlassCard className="border-alert/40">
          <p className="mb-2 text-sm font-semibold"><AlertTriangle className="mr-1 inline size-4 text-alert" />Points à vérifier (convention HCR, règles simplifiées)</p>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">{issues.map((i) => <li key={i}>{i}</li>)}</ul>
        </GlassCard>
      )}
      <p className="text-xs text-muted-foreground">Glissez un créneau pour le déplacer (autre jour ou autre salarié). Les créneaux en pointillés sont en brouillon jusqu’à la publication.</p>

      {editing && <ShiftDialog {...editing} employees={employees} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ShiftDialog({ shift, employeeId, day, employees, onClose }: { shift?: Shift; employeeId: string; day: string; employees: Employee[]; onClose: () => void }) {
  const router = useRouter();
  const [v, setV] = React.useState({
    employeeId, day, service: shift?.service ?? ("midi" as "midi" | "soir" | null), start: shift?.start ?? "10:00", end: shift?.end ?? "15:00",
    breakMinutes: String(shift?.breakMinutes ?? 30), roleLabel: shift?.roleLabel ?? "",
  });
  const [pending, start] = React.useTransition();
  const e = employees.find((x) => x.id === v.employeeId);
  const h = shiftHours({ start: v.start, end: v.end, breakMinutes: Number(v.breakMinutes) || 0 });

  function save(extra?: { service: "midi" | "soir"; start: string; end: string; breakMinutes: number }) {
    const s = extra ?? { service: v.service, start: v.start, end: v.end, breakMinutes: Number(v.breakMinutes) || 0 };
    start(async () => {
      const res = await saveShiftAction({ id: shift?.id, employeeId: v.employeeId, day: v.day, roleLabel: v.roleLabel || undefined, ...s });
      if (!res.ok) return void toast.error(res.error);
      toast.success(shift ? "Créneau modifié" : "Créneau ajouté");
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{shift ? "Modifier le créneau" : "Nouveau créneau"}</DialogTitle>
          <DialogDescription>{e ? fullName(e) : ""} · <span className="capitalize">{dayLabel(v.day)}</span></DialogDescription>
        </DialogHeader>
        {!shift && (
          <div className="flex flex-wrap gap-1.5">
            {SHIFT_PRESETS.map((p) => (
              <Button key={p.label} size="sm" variant="outline" disabled={pending} onClick={() => save({ service: p.service, start: p.start, end: p.end, breakMinutes: p.breakMinutes })}>
                {p.label} <span className="text-muted-foreground">{p.start}–{p.end}</span>
              </Button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1">
            <Label htmlFor="sh-emp">Salarié</Label>
            <NativeSelect id="sh-emp" value={v.employeeId} onChange={(ev) => setV({ ...v, employeeId: ev.target.value })}>
              {employees.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{fullName(x)} · {POSITION_LABELS[x.position]}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sh-day">Jour</Label>
            <Input id="sh-day" type="date" value={v.day} onChange={(ev) => setV({ ...v, day: ev.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sh-svc">Service</Label>
            <NativeSelect id="sh-svc" value={v.service ?? ""} onChange={(ev) => setV({ ...v, service: (ev.target.value || null) as "midi" | "soir" | null })}>
              <option value="midi">Midi</option>
              <option value="soir">Soir</option>
              <option value="">Hors service (mise en place…)</option>
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="sh-start">Début</Label><Input id="sh-start" type="time" step={900} value={v.start} onChange={(ev) => setV({ ...v, start: ev.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="sh-end">Fin</Label><Input id="sh-end" type="time" step={900} value={v.end} onChange={(ev) => setV({ ...v, end: ev.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="sh-break">Pause (min)</Label><Input id="sh-break" inputMode="numeric" value={v.breakMinutes} onChange={(ev) => setV({ ...v, breakMinutes: ev.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="sh-role">Poste tenu</Label><Input id="sh-role" value={v.roleLabel} onChange={(ev) => setV({ ...v, roleLabel: ev.target.value })} placeholder={e ? POSITION_LABELS[e.position] : ""} /></div>
        </div>
        <p className="text-sm text-muted-foreground">Durée travaillée : <strong className="text-foreground">{hours(h)}</strong></p>
        <DialogFooter>
          {shift && (
            <Button
              variant="ghost"
              className="mr-auto text-alert"
              disabled={pending}
              onClick={() => start(async () => {
                const res = await deleteShiftAction(shift.id);
                if (!res.ok) return void toast.error(res.error);
                toast.success("Créneau supprimé");
                onClose();
                router.refresh();
              })}
            >
              <Trash2 /> Supprimer
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={() => save()} disabled={pending}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
