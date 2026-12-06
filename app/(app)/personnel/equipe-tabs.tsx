"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, Coins, Delete, Download, FileWarning, LogIn, LogOut, Pencil, Plus, UserPlus, X } from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { DataTable, type Column } from "@/components/data/data-table";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCents, formatDate, formatTime } from "@/lib/format";
import {
  ABSENCE_META, CONTRACT_LABELS, DEPARTMENT_LABELS, POSITION_LABELS, addDays, entryHours, expiringDocs, fullName, initials, payrollCsv, payrollRows, splitTips,
  type AbsenceType, type ContractType, type Department, type Employee, type Position, type TimeEntry,
} from "@/lib/personnel/engine";
import { cn } from "@/lib/utils";
import { absenceAction, absenceStatusAction, clockAction, correctEntryAction, saveEmployeeAction, tipsAction } from "./actions";
import { hours, type PersonnelProps } from "./personnel-view";

const empName = (list: Employee[], id: string) => {
  const e = list.find((x) => x.id === id);
  return e ? fullName(e) : "—";
};
const range = (a: string, b: string) => (a === b ? formatDate(a) : `${formatDate(a)} → ${formatDate(b)}`);

function Avatar({ e, size = 8 }: { e: Employee; size?: number }) {
  return <span className={cn("grid shrink-0 place-items-center rounded-full font-bold text-black", size === 8 ? "size-8 text-xs" : "size-11 text-sm")} style={{ background: e.color }}>{initials(e)}</span>;
}

// ================================================================== Badgeuse
export function BadgeuseTab({ employees, entries, today, demoPins, role }: PersonnelProps) {
  const router = useRouter();
  const [pin, setPin] = React.useState("");
  const [last, setLast] = React.useState<{ employee: string; action: "in" | "out"; at: string } | null>(null);
  const [pending, start] = React.useTransition();
  const [editing, setEditing] = React.useState<TimeEntry | "new" | null>(null);
  const canCorrect = role === "gerant" || role === "manager";
  const todays = entries.filter((x) => x.clockIn.slice(0, 10) === today).sort((a, b) => b.clockIn.localeCompare(a.clockIn));
  const present = new Set(todays.filter((x) => !x.clockOut).map((x) => x.employeeId));

  function submit(p = pin) {
    if (p.length < 4) return;
    start(async () => {
      const res = await clockAction(p);
      setPin("");
      if (!res.ok || !res.data) return void toast.error(res.ok ? "Pointage impossible" : res.error);
      setLast(res.data);
      toast.success(`${res.data.employee} : ${res.data.action === "in" ? "arrivée" : "départ"} à ${formatTime(res.data.at)}`);
      router.refresh();
    });
  }

  React.useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      if (/^\d$/.test(ev.key)) setPin((p) => (p.length < 6 ? p + ev.key : p));
      else if (ev.key === "Backspace") setPin((p) => p.slice(0, -1));
      else if (ev.key === "Enter") submit();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_1fr]">
      <GlassCard className="flex flex-col items-center gap-4">
        <div className="text-center">
          <p className="font-serif text-2xl">Badgeuse</p>
          <p className="text-sm text-muted-foreground">Tapez votre code PIN pour pointer l’arrivée ou le départ.</p>
        </div>
        <div className="flex h-12 items-center gap-2" aria-live="polite" aria-label={`${pin.length} chiffres saisis`}>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
            <span key={i} className={cn("size-3.5 rounded-full border border-glass-border transition-colors", i < pin.length && "border-brand bg-brand")} />
          ))}
        </div>
        <div className="grid w-full max-w-[280px] grid-cols-3 gap-2.5">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <Button key={d} variant="outline" size="lg" className="h-16 text-2xl tabular" disabled={pending} onClick={() => setPin((p) => (p.length < 6 ? p + d : p))}>{d}</Button>
          ))}
          <Button variant="ghost" size="lg" className="h-16" aria-label="Effacer" onClick={() => setPin((p) => p.slice(0, -1))}><Delete className="size-6" /></Button>
          <Button variant="outline" size="lg" className="h-16 text-2xl" disabled={pending} onClick={() => setPin((p) => (p.length < 6 ? p + "0" : p))}>0</Button>
          <Button size="lg" className="h-16" aria-label="Valider" disabled={pending || pin.length < 4} onClick={() => submit()}><Check className="size-6" /></Button>
        </div>
        {last && (
          <p className={cn("flex items-center gap-2 rounded-xl px-3 py-2 text-sm", last.action === "in" ? "bg-ok/15 text-ok" : "bg-salle/15 text-salle")}>
            {last.action === "in" ? <LogIn className="size-4" /> : <LogOut className="size-4" />}
            {last.employee} · {last.action === "in" ? "Bon service !" : "Bonne fin de journée !"} ({formatTime(last.at)})
          </p>
        )}
        {demoPins.length > 0 && (
          <details className="w-full text-xs text-muted-foreground">
            <summary className="cursor-pointer">Codes PIN de démonstration</summary>
            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5">{demoPins.map((p) => <li key={p.name}>{p.name} : <span className="font-mono text-foreground">{p.pin}</span></li>)}</ul>
          </details>
        )}
      </GlassCard>

      <GlassCard padding="none">
        <GlassCardHeader
          title="Pointages du jour"
          description={`${present.size} personne(s) en poste`}
          icon={LogIn}
          accent="ok"
          action={canCorrect ? <Button size="sm" variant="outline" onClick={() => setEditing("new")}><Plus /> Saisie manuelle</Button> : undefined}
        />
        <ul className="divide-y divide-glass-border/60">
          {todays.length === 0 && <li className="px-5 py-6 text-sm text-muted-foreground">Aucun pointage aujourd’hui.</li>}
          {todays.map((x) => {
            const e = employees.find((y) => y.id === x.employeeId);
            return (
              <li key={x.id} className="flex items-center gap-3 px-5 py-2.5">
                {e && <Avatar e={e} />}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{e ? fullName(e) : "—"}</p>
                  <p className="text-xs text-muted-foreground tabular">
                    {formatTime(x.clockIn)} → {x.clockOut ? formatTime(x.clockOut) : "en poste"} · {hours(entryHours(x))}
                    {x.source !== "tablette" && ` · ${x.source === "manuel" ? "saisie manuelle" : "corrigé"}`}
                  </p>
                </div>
                {!x.clockOut && <StatusBadge label="En poste" tone="ok" dot />}
                {canCorrect && <Button size="icon-sm" variant="ghost" aria-label="Corriger" onClick={() => setEditing(x)}><Pencil /></Button>}
              </li>
            );
          })}
        </ul>
      </GlassCard>
      {editing && <EntryDialog entry={editing === "new" ? undefined : editing} employees={employees} today={today} onClose={() => setEditing(null)} />}
    </div>
  );
}

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function EntryDialog({ entry, employees, today, onClose }: { entry?: TimeEntry; employees: Employee[]; today: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({
    employeeId: entry?.employeeId ?? employees.find((e) => e.active)?.id ?? "",
    clockIn: entry ? toLocalInput(entry.clockIn) : `${today}T10:00`,
    clockOut: entry?.clockOut ? toLocalInput(entry.clockOut) : "",
    breakMinutes: String(entry?.breakMinutes ?? 0),
    note: entry?.note ?? "",
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{entry ? "Corriger un pointage" : "Saisie manuelle"}</DialogTitle>
          <DialogDescription>La correction est tracée (auteur et motif).</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1">
            <Label htmlFor="en-emp">Salarié</Label>
            <NativeSelect id="en-emp" value={v.employeeId} disabled={!!entry} onChange={(ev) => setV({ ...v, employeeId: ev.target.value })}>
              {employees.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{fullName(e)}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="en-in">Arrivée</Label><Input id="en-in" type="datetime-local" value={v.clockIn} onChange={(ev) => setV({ ...v, clockIn: ev.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="en-out">Départ</Label><Input id="en-out" type="datetime-local" value={v.clockOut} onChange={(ev) => setV({ ...v, clockOut: ev.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="en-br">Pause (min)</Label><Input id="en-br" inputMode="numeric" value={v.breakMinutes} onChange={(ev) => setV({ ...v, breakMinutes: ev.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="en-note">Motif</Label><Input id="en-note" value={v.note} onChange={(ev) => setV({ ...v, note: ev.target.value })} placeholder="Oubli de badge…" /></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending}
            onClick={() => start(async () => {
              const res = await correctEntryAction({
                id: entry?.id, employeeId: v.employeeId, clockIn: new Date(v.clockIn).toISOString(), clockOut: v.clockOut ? new Date(v.clockOut).toISOString() : null,
                breakMinutes: Number(v.breakMinutes) || 0, note: v.note || undefined,
              });
              if (!res.ok) return void toast.error(res.error);
              toast.success("Pointage enregistré");
              onClose();
              router.refresh();
            })}
          >
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Équipe
export function EquipeTab({ employees, today, role, financials }: PersonnelProps) {
  const [editing, setEditing] = React.useState<Employee | "new" | null>(null);
  const docs = expiringDocs(employees, today);
  const isGerant = role === "gerant";
  const deps: Department[] = ["direction", "cuisine", "salle"];
  return (
    <div className="space-y-5">
      {docs.length > 0 && (
        <GlassCard className="border-warn/40">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><FileWarning className="size-4 text-warn" /> Documents à renouveler</p>
          <ul className="space-y-1 text-sm">
            {docs.map(({ employee, doc, expired }) => (
              <li key={employee.id + doc.label} className="flex flex-wrap items-center gap-2">
                <StatusBadge label={expired ? "Expiré" : "Bientôt"} tone={expired ? "alert" : "warn"} />
                <span className="font-medium">{fullName(employee)}</span>
                <span className="text-muted-foreground">{doc.label} · {formatDate(doc.expiresOn!)}</span>
              </li>
            ))}
          </ul>
        </GlassCard>
      )}
      {isGerant && <div className="flex justify-end"><Button size="sm" onClick={() => setEditing("new")}><UserPlus /> Nouveau salarié</Button></div>}
      {deps.map((dep) => {
        const list = employees.filter((e) => e.department === dep);
        if (!list.length) return null;
        return (
          <section key={dep} className="space-y-2">
            <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{DEPARTMENT_LABELS[dep]} · {list.length}</h3>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((e) => (
                <GlassCard key={e.id} className={cn("flex gap-3", !e.active && "opacity-60")}>
                  <Avatar e={e} size={11} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{fullName(e)}</p>
                        <p className="text-sm text-muted-foreground">{POSITION_LABELS[e.position]}</p>
                      </div>
                      {isGerant && <Button size="icon-sm" variant="ghost" aria-label={`Modifier ${fullName(e)}`} onClick={() => setEditing(e)}><Pencil /></Button>}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge label={CONTRACT_LABELS[e.contract.type]} tone={e.contract.type === "cdi" ? "ok" : "salle"} />
                      <StatusBadge label={`${e.weeklyHours} h / sem.`} tone="neutral" />
                      {!e.active && <StatusBadge label="Sorti" tone="neutral" />}
                      {e.hasPin && <StatusBadge label="PIN" tone="brand" />}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Depuis le {formatDate(e.contract.startsOn)}{e.contract.endsOn ? ` · fin le ${formatDate(e.contract.endsOn)}` : ""}
                      {financials ? (e.contract.hourlyRateCents ? ` · ${formatCents(e.contract.hourlyRateCents)} brut / h` : " · non salarié (TNS)") : ""}
                    </p>
                    {e.phone && <a href={`tel:${e.phone.replace(/\s/g, "")}`} className="block text-xs text-brand hover:underline">{e.phone}</a>}
                    <p className="text-xs text-muted-foreground">{e.documents.filter((d) => d.uploaded).length}/{e.documents.length} documents</p>
                  </div>
                </GlassCard>
              ))}
            </div>
          </section>
        );
      })}
      {editing && <EmployeeDialog employee={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

const COLORS = ["#e9b872", "#7dd3fc", "#f9a8d4", "#86efac", "#c4b5fd", "#fca5a5", "#fdba74", "#5eead4", "#fde68a", "#a5b4fc"];
const DEP_OF: Record<Position, Department> = {
  gerant: "direction", chef: "cuisine", second: "cuisine", cuisinier: "cuisine", patissier: "cuisine", commis: "cuisine", plongeur: "cuisine",
  maitre_hotel: "salle", serveur: "salle", barman: "salle", apprenti: "cuisine", extra: "salle",
};

function EmployeeDialog({ employee, onClose }: { employee?: Employee; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({
    firstName: employee?.firstName ?? "", lastName: employee?.lastName ?? "", position: employee?.position ?? ("serveur" as Position),
    department: employee?.department ?? ("salle" as Department), email: employee?.email ?? "", phone: employee?.phone ?? "",
    color: employee?.color ?? COLORS[Math.floor(Math.random() * COLORS.length)], weeklyHours: String(employee?.weeklyHours ?? 39),
    hiredOn: employee?.hiredOn ?? new Date().toISOString().slice(0, 10), active: employee?.active ?? true, pin: "",
    type: employee?.contract.type ?? ("cdi" as ContractType), rate: employee ? (employee.contract.hourlyRateCents / 100).toFixed(2).replace(".", ",") : "12,50",
    charges: String(Math.round((employee?.contract.chargesRate ?? 0.42) * 100)), startsOn: employee?.contract.startsOn ?? new Date().toISOString().slice(0, 10),
    endsOn: employee?.contract.endsOn ?? "", level: employee?.contract.level ?? "",
  });
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));

  function save() {
    start(async () => {
      const res = await saveEmployeeAction({
        id: employee?.id, firstName: v.firstName, lastName: v.lastName, position: v.position, department: v.department, email: v.email, phone: v.phone || undefined,
        color: v.color, weeklyHours: Number(v.weeklyHours.replace(",", ".")) || 0, hiredOn: v.hiredOn || null, active: v.active, pin: v.pin,
        contract: {
          type: v.type, hourlyRateCents: Math.round(Number(v.rate.replace(",", ".")) * 100) || 0, chargesRate: (Number(v.charges) || 0) / 100,
          startsOn: v.startsOn, endsOn: v.endsOn || null, level: v.level || undefined,
        },
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(employee ? "Fiche mise à jour" : "Salarié ajouté");
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{employee ? fullName(employee) : "Nouveau salarié"}</DialogTitle>
          <DialogDescription>Fiche, contrat et code PIN de la badgeuse.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label htmlFor="em-fn">Prénom</Label><Input id="em-fn" value={v.firstName} onChange={(e) => set({ firstName: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="em-ln">Nom</Label><Input id="em-ln" value={v.lastName} onChange={(e) => set({ lastName: e.target.value })} /></div>
          <div className="space-y-1">
            <Label htmlFor="em-pos">Poste</Label>
            <NativeSelect id="em-pos" value={v.position} onChange={(e) => { const p = e.target.value as Position; set({ position: p, department: DEP_OF[p] }); }}>
              {(Object.keys(POSITION_LABELS) as Position[]).map((p) => <option key={p} value={p}>{POSITION_LABELS[p]}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="em-dep">Service</Label>
            <NativeSelect id="em-dep" value={v.department} onChange={(e) => set({ department: e.target.value as Department })}>
              {(Object.keys(DEPARTMENT_LABELS) as Department[]).map((d) => <option key={d} value={d}>{DEPARTMENT_LABELS[d]}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="em-mail">Email</Label><Input id="em-mail" type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="em-tel">Téléphone</Label><Input id="em-tel" type="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} /></div>
          <div className="space-y-1">
            <Label htmlFor="em-type">Contrat</Label>
            <NativeSelect id="em-type" value={v.type} onChange={(e) => set({ type: e.target.value as ContractType })}>
              {(Object.keys(CONTRACT_LABELS) as ContractType[]).map((c) => <option key={c} value={c}>{CONTRACT_LABELS[c]}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="em-lvl">Niveau / échelon HCR</Label><Input id="em-lvl" value={v.level} onChange={(e) => set({ level: e.target.value })} placeholder="Niveau II échelon 2" /></div>
          <div className="space-y-1"><Label htmlFor="em-start">Début du contrat</Label><Input id="em-start" type="date" value={v.startsOn} onChange={(e) => set({ startsOn: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="em-end">Fin (CDD, extra)</Label><Input id="em-end" type="date" value={v.endsOn} onChange={(e) => set({ endsOn: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="em-h">Heures / semaine</Label><Input id="em-h" inputMode="decimal" value={v.weeklyHours} onChange={(e) => set({ weeklyHours: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="em-rate">Taux horaire brut (€)</Label><Input id="em-rate" inputMode="decimal" value={v.rate} onChange={(e) => set({ rate: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="em-ch">Charges patronales (%)</Label><Input id="em-ch" inputMode="numeric" value={v.charges} onChange={(e) => set({ charges: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="em-pin">{employee?.hasPin ? "Nouveau code PIN" : "Code PIN"}</Label><Input id="em-pin" inputMode="numeric" autoComplete="off" maxLength={6} value={v.pin} onChange={(e) => set({ pin: e.target.value.replace(/\D/g, "") })} placeholder={employee?.hasPin ? "inchangé" : "4 à 6 chiffres"} /></div>
          <div className="col-span-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Couleur du planning">
              {COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={v.color === c} aria-label={c} onClick={() => set({ color: c })} className={cn("size-6 rounded-full ring-offset-2 ring-offset-background", v.color === c && "ring-2 ring-foreground")} style={{ background: c }} />
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm"><Switch checked={v.active} onCheckedChange={(c) => set({ active: c })} /> Actif</label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={save} disabled={pending}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Absences
export function AbsencesTab({ employees, absences, today, role }: PersonnelProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [open, setOpen] = React.useState(false);
  const canValidate = role === "gerant" || role === "manager";
  const sorted = [...absences].sort((a, b) => (a.status === "demandee" ? -1 : 0) - (b.status === "demandee" ? -1 : 0) || b.startsOn.localeCompare(a.startsOn));
  const current = absences.filter((a) => a.status === "validee" && a.startsOn <= today && a.endsOn >= today);

  function decide(id: string, status: "validee" | "refusee") {
    start(async () => {
      const res = await absenceStatusAction(id, status);
      if (!res.ok) return void toast.error(res.error);
      toast.success(status === "validee" ? "Absence validée" : "Demande refusée");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiCard label="Demandes en attente" value={absences.filter((a) => a.status === "demandee").length} format={(v) => String(Math.round(v))} icon={AlertTriangle} accent="cuisine" />
        <KpiCard label="Absents aujourd’hui" value={current.length} format={(v) => String(Math.round(v))} icon={X} accent="salle" hint={current.map((a) => empName(employees, a.employeeId).split(" ")[0]).join(", ") || "personne"} />
      </div>
      <GlassCard padding="none">
        <GlassCardHeader title="Congés et absences" description="Les absences validées apparaissent dans le planning." icon={X} accent="salle" action={<Button size="sm" onClick={() => setOpen(true)}><Plus /> Nouvelle demande</Button>} />
        <ul className="divide-y divide-glass-border/60">
          {sorted.length === 0 && <li className="px-5 py-6 text-sm text-muted-foreground">Aucune absence enregistrée.</li>}
          {sorted.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{empName(employees, a.employeeId)}</p>
                <p className="text-sm text-muted-foreground">{range(a.startsOn, a.endsOn)}{a.halfDay ? " (demi-journée)" : ""}{a.note ? ` · ${a.note}` : ""}</p>
              </div>
              <StatusBadge label={ABSENCE_META[a.type].label} tone={ABSENCE_META[a.type].tone} />
              {a.status === "demandee" && canValidate ? (
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => decide(a.id, "refusee")}><X /> Refuser</Button>
                  <Button size="sm" disabled={pending} onClick={() => decide(a.id, "validee")}><Check /> Valider</Button>
                </div>
              ) : (
                <StatusBadge label={a.status === "demandee" ? "En attente" : a.status === "validee" ? "Validée" : "Refusée"} tone={a.status === "validee" ? "ok" : a.status === "refusee" ? "alert" : "warn"} dot />
              )}
            </li>
          ))}
        </ul>
      </GlassCard>
      {open && <AbsenceDialog employees={employees} today={today} onClose={() => setOpen(false)} />}
    </div>
  );
}

function AbsenceDialog({ employees, today, onClose }: { employees: Employee[]; today: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({ employeeId: employees.find((e) => e.active)?.id ?? "", type: "conges_payes" as AbsenceType, startsOn: addDays(today, 14), endsOn: addDays(today, 20), halfDay: false, note: "" });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Demande d’absence</DialogTitle>
          <DialogDescription>Le gérant ou le manager la valide ensuite.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1">
            <Label htmlFor="ab-emp">Salarié</Label>
            <NativeSelect id="ab-emp" value={v.employeeId} onChange={(e) => setV({ ...v, employeeId: e.target.value })}>
              {employees.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{fullName(e)}</option>)}
            </NativeSelect>
          </div>
          <div className="col-span-2 space-y-1">
            <Label htmlFor="ab-type">Motif</Label>
            <NativeSelect id="ab-type" value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as AbsenceType })}>
              {(Object.keys(ABSENCE_META) as AbsenceType[]).map((t) => <option key={t} value={t}>{ABSENCE_META[t].label}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="ab-s">Du</Label><Input id="ab-s" type="date" value={v.startsOn} onChange={(e) => setV({ ...v, startsOn: e.target.value, endsOn: e.target.value > v.endsOn ? e.target.value : v.endsOn })} /></div>
          <div className="space-y-1"><Label htmlFor="ab-e">Au</Label><Input id="ab-e" type="date" value={v.endsOn} min={v.startsOn} onChange={(e) => setV({ ...v, endsOn: e.target.value })} /></div>
          <label className="col-span-2 flex items-center gap-2 text-sm"><Switch checked={v.halfDay} onCheckedChange={(c) => setV({ ...v, halfDay: c })} /> Demi-journée</label>
          <div className="col-span-2 space-y-1"><Label htmlFor="ab-n">Commentaire</Label><Input id="ab-n" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending}
            onClick={() => start(async () => {
              const res = await absenceAction({ ...v, note: v.note || undefined });
              if (!res.ok) return void toast.error(res.error);
              toast.success("Demande enregistrée");
              onClose();
              router.refresh();
            })}
          >
            Envoyer la demande
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Heures & paie
function monthBounds(today: string, offset: number) {
  const d = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + offset);
  const from = d.toISOString().slice(0, 10);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return { from, to: d.toISOString().slice(0, 10) };
}
const MONTH_FMT = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

export function PaieTab({ employees, shifts, entries, absences, today }: PersonnelProps) {
  const [offset, setOffset] = React.useState(0);
  const { from, to } = monthBounds(today, offset);
  const rows = payrollRows(employees, shifts, entries, absences, from, to);
  type Row = (typeof rows)[number];
  const label = MONTH_FMT.format(new Date(`${from}T12:00:00Z`));
  const totalWorked = rows.reduce((s, r) => s + r.worked, 0);
  const totalOt = rows.reduce((s, r) => s + r.h10 + r.h20 + r.h50, 0);

  function exportCsv() {
    const blob = new Blob(["﻿" + payrollCsv(rows, from, to)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `variables-paie-${from.slice(0, 7)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success("Export prêt pour le cabinet comptable");
  }

  const cols: Column<Row>[] = [
    { key: "nom", header: "Salarié", value: (r) => fullName(r.employee), sortable: true, cell: (r) => <div className="flex items-center gap-2"><Avatar e={r.employee} /><div><p className="font-medium">{fullName(r.employee)}</p><p className="text-xs text-muted-foreground">{POSITION_LABELS[r.employee.position]} · {CONTRACT_LABELS[r.employee.contract.type]}</p></div></div> },
    { key: "prevu", header: "Prévu", align: "right", sortable: true, value: (r) => r.planned, cell: (r) => <span className="tabular">{hours(r.planned)}</span>, hideBelow: "md" },
    { key: "pointe", header: "Pointé", align: "right", sortable: true, value: (r) => r.worked, cell: (r) => <span className={cn("tabular font-medium", Math.abs(r.worked - r.planned) > 4 && "text-warn")}>{hours(r.worked)}</span> },
    { key: "hs", header: "Heures sup (10 / 20 / 50 %)", align: "right", sortable: true, value: (r) => r.h10 + r.h20 + r.h50, cell: (r) => <span className="tabular text-sm">{[r.h10, r.h20, r.h50].map((h) => h.toFixed(1).replace(".", ",")).join(" / ")}</span> },
    { key: "abs", header: "CP / maladie / autres (j)", align: "right", value: (r) => r.cp + r.maladie + r.autres, cell: (r) => <span className="tabular text-sm">{r.cp} / {r.maladie} / {r.autres}</span>, hideBelow: "md" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={() => setOffset(offset - 1)}>Mois précédent</Button>
          <span className="px-3 font-medium capitalize">{label}</span>
          <Button size="sm" variant="outline" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}>Mois suivant</Button>
        </div>
        <Button size="sm" onClick={exportCsv}><Download /> Exporter les variables de paie (CSV)</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiCard label="Heures pointées" value={totalWorked} format={(v) => hours(v)} icon={LogIn} accent="brand" hint={`du ${formatDate(from)} au ${formatDate(to)}`} />
        <KpiCard label="Heures supplémentaires" value={totalOt} format={(v) => hours(v)} icon={AlertTriangle} accent={totalOt > 20 ? "alert" : "ok"} hint="majorations HCR 10 / 20 / 50 %" />
      </div>
      <GlassCard padding="none">
        <DataTable data={rows} columns={cols} rowKey={(r) => r.employee.id} initialSort={{ key: "pointe", dir: "desc" }} pageSize={20} searchPlaceholder="Rechercher un salarié…" />
      </GlassCard>
      <p className="text-xs text-muted-foreground">Les heures supplémentaires sont calculées semaine par semaine à partir des pointages (seuil de 35 h, convention HCR). L’export est un fichier de variables pour le logiciel de paie ou le cabinet comptable, pas un bulletin.</p>
    </div>
  );
}

// ================================================================== Pourboires
export function PourboiresTab({ employees, entries, tips, today }: PersonnelProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({ periodStart: addDays(today, -6), periodEnd: today, total: "", method: "heures" as "heures" | "egal" });
  const totalCents = Math.round(Number(v.total.replace(",", ".")) * 100) || 0;
  const rows = employees.filter((e) => e.active && e.position !== "gerant").map((e) => ({
    employeeId: e.id,
    hours: entries.filter((x) => x.employeeId === e.id && x.clockIn.slice(0, 10) >= v.periodStart && x.clockIn.slice(0, 10) <= v.periodEnd).reduce((s, x) => s + entryHours(x), 0),
  }));
  const preview = totalCents ? splitTips(totalCents, rows, v.method) : [];

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <GlassCard className="space-y-4">
        <div>
          <p className="font-serif text-xl">Répartir une cagnotte</p>
          <p className="text-sm text-muted-foreground">Au prorata des heures pointées sur la période, ou à parts égales.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label htmlFor="tp-s">Du</Label><Input id="tp-s" type="date" value={v.periodStart} onChange={(e) => setV({ ...v, periodStart: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="tp-e">Au</Label><Input id="tp-e" type="date" value={v.periodEnd} onChange={(e) => setV({ ...v, periodEnd: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="tp-t">Montant (€)</Label><Input id="tp-t" inputMode="decimal" value={v.total} onChange={(e) => setV({ ...v, total: e.target.value })} placeholder="420,00" /></div>
          <div className="space-y-1">
            <Label htmlFor="tp-m">Méthode</Label>
            <NativeSelect id="tp-m" value={v.method} onChange={(e) => setV({ ...v, method: e.target.value as "heures" | "egal" })}>
              <option value="heures">Au prorata des heures</option>
              <option value="egal">Parts égales</option>
            </NativeSelect>
          </div>
        </div>
        {preview.length > 0 && (
          <ul className="divide-y divide-glass-border/60 rounded-xl border border-glass-border">
            {preview.map((p) => (
              <li key={p.employeeId} className="flex items-center justify-between px-3 py-1.5 text-sm">
                <span>{empName(employees, p.employeeId)} <span className="text-muted-foreground tabular">· {hours(p.hours)}</span></span>
                <span className="font-medium tabular">{formatCents(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
        <Button
          className="w-full"
          disabled={pending || !totalCents || !preview.length}
          onClick={() => start(async () => {
            const res = await tipsAction({ periodStart: v.periodStart, periodEnd: v.periodEnd, totalCents, method: v.method });
            if (!res.ok) return void toast.error(res.error);
            toast.success("Répartition enregistrée");
            setV({ ...v, total: "" });
            router.refresh();
          })}
        >
          <Coins /> Enregistrer la répartition
        </Button>
      </GlassCard>
      <GlassCard padding="none">
        <GlassCardHeader title="Historique" description="Répartitions enregistrées" icon={Coins} accent="brand" />
        <ul className="divide-y divide-glass-border/60">
          {tips.length === 0 && <li className="px-5 py-6 text-sm text-muted-foreground">Aucune répartition pour l’instant.</li>}
          {tips.map((t) => (
            <li key={t.id} className="px-5 py-3">
              <div className="flex items-center justify-between">
                <p className="font-medium">{range(t.periodStart, t.periodEnd)}</p>
                <p className="font-semibold tabular">{formatCents(t.totalCents)}</p>
              </div>
              <p className="text-xs text-muted-foreground">
                {t.method === "heures" ? "Prorata des heures" : t.method === "egal" ? "Parts égales" : "Points"} · {t.allocations.length} bénéficiaires
                {t.allocations.length > 0 && ` · ${t.allocations.slice(0, 3).map((a) => `${empName(employees, a.employeeId).split(" ")[0]} ${formatCents(a.amountCents)}`).join(", ")}${t.allocations.length > 3 ? "…" : ""}`}
              </p>
            </li>
          ))}
        </ul>
      </GlassCard>
    </div>
  );
}
