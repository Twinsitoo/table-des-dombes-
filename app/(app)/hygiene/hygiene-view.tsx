"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, Check, ClipboardCheck, FileText, Plus, Pencil, ShieldCheck, Sparkles, Tag, Thermometer, TriangleAlert,
} from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Role } from "@/lib/auth/roles";
import type { AllergenCode } from "@/lib/constants/allergens";
import { formatDate, formatDateTime, formatPercent, formatTime } from "@/lib/format";
import {
  EQUIPMENT_KINDS, FREQUENCY_LABELS, NC_CATEGORIES, NC_SEVERITY, NC_STATUS, addDays, cleaningRate, cleaningStatus, formatC, hygieneScore, isCompliant,
  missingChecks, monitored, rangeLabel, tempStats,
  type CleaningLog, type CleaningTask, type Equipment, type EquipmentKind, type Frequency, type NcCategory, type NcSeverity, type NcStatus,
  type NonConformity, type OilLog, type ProductionBatch, type ProductionLabel, type TempLog,
} from "@/lib/hygiene/engine";
import { cn } from "@/lib/utils";
import { cleaningAction, equipmentAction, ncAction, temperatureAction } from "./actions";
import { TracabiliteTab } from "./tracabilite-tab";

export type HygieneTab = "releves" | "nettoyage" | "tracabilite" | "non-conformites" | "registre";

export interface HygieneProps {
  initialTab: HygieneTab;
  role: Role;
  today: string;
  time: string;
  recipes: { id: string; name: string; shelfLifeDays: number; allergens: AllergenCode[] }[];
  equipment: Equipment[];
  temps: TempLog[];
  tasks: CleaningTask[];
  cleaning: CleaningLog[];
  oil: OilLog[];
  batches: ProductionBatch[];
  labels: ProductionLabel[];
  ncs: NonConformity[];
}

const parisDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
const parseNum = (s: string) => {
  const n = Number(s.replace(",", ".").replace("−", "-").trim());
  return s.trim() === "" || Number.isNaN(n) ? null : n;
};

export function HygieneView(props: HygieneProps) {
  const [tab, setTab] = React.useState<HygieneTab>(props.initialTab);
  const { equipment, temps, tasks, cleaning, ncs, today, time } = props;

  const stats = tempStats(equipment, temps, addDays(today, -30), addDays(today, -1));
  const cRate = cleaningRate(tasks, cleaning, today);
  const openNc = ncs.filter((n) => n.status !== "cloturee");
  const score = hygieneScore({ tempRate: stats.rate, tempNonCompliant: stats.nonCompliant, cleaningRate: cRate, openNc: openNc.length, criticalNc: openNc.filter((n) => n.severity === "critique").length });
  const missing = missingChecks(equipment, temps, today, time);
  const todayLogs = new Set(temps.filter((l) => parisDate(l.recordedAt) === today && l.moment !== "ponctuel").map((l) => `${l.equipmentId}:${l.moment}`)).size;
  const expectedToday = monitored(equipment).reduce((s, e) => s + e.checksPerDay, 0);
  const statuses = tasks.filter((t) => t.active).map((t) => cleaningStatus(t, cleaning, today));
  const lateTasks = statuses.filter((s) => s.late).length;

  const tabs: { key: HygieneTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { key: "releves", label: "Températures", icon: Thermometer, badge: missing.length || undefined },
    { key: "nettoyage", label: "Nettoyage", icon: Sparkles, badge: lateTasks || undefined },
    { key: "tracabilite", label: "Traçabilité & étiquettes", icon: Tag },
    { key: "non-conformites", label: "Non-conformités", icon: TriangleAlert, badge: openNc.length || undefined },
    { key: "registre", label: "Registre DDPP", icon: FileText },
  ];

  function go(t: HygieneTab) {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("onglet", t);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Indice de maîtrise" value={score} format={(v) => `${Math.round(v)} / 100`} icon={ShieldCheck} accent={score >= 85 ? "ok" : score >= 70 ? "cuisine" : "alert"} hint="relevés, nettoyage, non-conformités (30 j)" />
        <KpiCard label="Relevés du jour" value={todayLogs} format={(v) => `${Math.round(v)} / ${expectedToday}`} icon={Thermometer} accent={missing.length ? "alert" : "ok"} hint={missing.length ? `${missing.length} relevé(s) en retard` : `${formatPercent(stats.rate)} réalisés sur 30 jours`} onClick={() => go("releves")} />
        <KpiCard label="Plan de nettoyage" value={cRate * 100} format={(v) => `${Math.round(v)} %`} icon={Sparkles} accent={lateTasks ? "cuisine" : "ok"} hint={lateTasks ? `${lateTasks} tâche(s) à faire aujourd’hui` : "à jour aujourd’hui"} onClick={() => go("nettoyage")} />
        <KpiCard label="Non-conformités ouvertes" value={openNc.length} format={(v) => String(Math.round(v))} icon={TriangleAlert} accent={openNc.length ? "alert" : "ok"} hint={`${ncs.length} sur 120 jours`} onClick={() => go("non-conformites")} />
      </div>

      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Sections hygiène">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => go(t.key)} aria-current={tab === t.key ? "page" : undefined} className={cn("relative inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {tab === t.key && <motion.span layoutId="hyg-tab" className="glass absolute inset-0 rounded-xl" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
            <t.icon className={cn("relative size-4", tab === t.key && "text-ok")} />
            <span className="relative">{t.label}</span>
            {t.badge && <span className="relative rounded-full bg-alert px-1.5 text-[11px] font-bold text-white tabular">{t.badge}</span>}
          </button>
        ))}
      </nav>

      {tab === "releves" && <RelevesTab {...props} missing={missing} />}
      {tab === "nettoyage" && <NettoyageTab {...props} />}
      {tab === "tracabilite" && <TracabiliteTab {...props} />}
      {tab === "non-conformites" && <NcTab {...props} />}
      {tab === "registre" && <RegistreTab {...props} />}
    </div>
  );
}

// ================================================================== Températures
function RelevesTab({ equipment, temps, today, time, role, missing }: HygieneProps & { missing: ReturnType<typeof missingChecks> }) {
  const [editing, setEditing] = React.useState<Equipment | "new" | null>(null);
  const cold = monitored(equipment);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, -6 + i));
  const canEdit = role === "gerant" || role === "chef";
  const defaultMoment = time < "15:00" ? "matin" : "soir";

  return (
    <div className="space-y-5">
      {missing.length > 0 && (
        <GlassCard className="border-alert/40">
          <p className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="size-4 text-alert" /> Relevés manquants</p>
          <p className="mt-1 text-sm text-muted-foreground">{missing.map((m) => `${m.equipment.name} (${m.moment})`).join(" · ")}</p>
        </GlassCard>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cold.map((e) => <TempCard key={e.id} equipment={e} logs={temps.filter((l) => l.equipmentId === e.id)} today={today} defaultMoment={defaultMoment} />)}
      </div>

      <GlassCard padding="none">
        <GlassCardHeader
          title="Historique des 7 derniers jours"
          description="Matin / soir. En rouge : relevé hors norme (action corrective dans le registre)."
          icon={ClipboardCheck}
          accent="ok"
          action={canEdit ? <Button size="sm" variant="outline" onClick={() => setEditing("new")}><Plus /> Équipement</Button> : undefined}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-glass-border text-xs text-muted-foreground">
                <th className="px-4 py-2 text-left font-medium">Équipement</th>
                {days.map((d) => <th key={d} className={cn("px-2 py-2 text-center font-medium", d === today && "text-ok")}>{formatDate(d).slice(0, 5)}</th>)}
              </tr>
            </thead>
            <tbody>
              {equipment.filter((e) => e.active && e.checksPerDay > 0).map((e) => (
                <tr key={e.id} className="border-b border-glass-border/50">
                  <td className="px-4 py-2">
                    <button className={cn("text-left", canEdit && "hover:text-ok")} onClick={() => canEdit && setEditing(e)} disabled={!canEdit}>
                      <p className="font-medium">{e.name}</p>
                      <p className="text-xs text-muted-foreground">{rangeLabel(e)}</p>
                    </button>
                  </td>
                  {days.map((d) => {
                    const logs = temps.filter((l) => l.equipmentId === e.id && parisDate(l.recordedAt) === d);
                    const m = logs.find((l) => l.moment === "matin");
                    const s = logs.find((l) => l.moment === "soir");
                    const cell = (l?: TempLog) => (l ? <span className={cn("tabular", !l.compliant && "font-semibold text-alert")} title={`${formatTime(l.recordedAt)} · ${l.recordedBy}${l.correctiveAction ? ` · ${l.correctiveAction}` : ""}`}>{l.temperatureC.toLocaleString("fr-FR")}</span> : <span className="text-muted-foreground/50">–</span>);
                    return <td key={d} className="px-2 py-2 text-center text-xs">{cell(m)} / {cell(s)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
      {editing && <EquipmentDialog equipment={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function TempCard({ equipment: e, logs, today, defaultMoment }: { equipment: Equipment; logs: TempLog[]; today: string; defaultMoment: "matin" | "soir" }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [value, setValue] = React.useState("");
  const [moment, setMoment] = React.useState<"matin" | "soir" | "ponctuel">(defaultMoment);
  const [action, setAction] = React.useState("");
  const todays = logs.filter((l) => parisDate(l.recordedAt) === today);
  const num = parseNum(value);
  const bad = num != null && !isCompliant(e, num);
  const last = logs[0];

  function save() {
    if (num == null) return void toast.error("Saisissez la température relevée.");
    start(async () => {
      const res = await temperatureAction({ equipmentId: e.id, moment, temperatureC: num, correctiveAction: action || undefined });
      if (!res.ok) return void toast.error(res.error);
      if (res.data?.compliant === false) toast.warning("Relevé hors norme enregistré", { description: "Une non-conformité a été ouverte automatiquement." });
      else toast.success(`${e.name} : ${formatC(num)} enregistré`);
      setValue("");
      setAction("");
      router.refresh();
    });
  }

  return (
    <GlassCard className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{e.name}</p>
          <p className="text-xs text-muted-foreground">{EQUIPMENT_KINDS[e.kind].label} · {rangeLabel(e)}{e.location ? ` · ${e.location}` : ""}</p>
        </div>
        {last && <span className={cn("rounded-lg px-2 py-1 text-lg font-semibold tabular", last.compliant ? "text-ok" : "bg-alert/15 text-alert")}>{formatC(last.temperatureC)}</span>}
      </div>
      <div className="flex gap-2 text-xs">
        {(["matin", "soir"] as const).map((m) => {
          const l = todays.find((x) => x.moment === m);
          return (
            <span key={m} className={cn("flex-1 rounded-lg border px-2 py-1", l ? (l.compliant ? "border-ok/40 text-ok" : "border-alert/50 text-alert") : "border-dashed border-glass-border text-muted-foreground")}>
              {m === "matin" ? "Matin" : "Soir"} : {l ? `${formatC(l.temperatureC)} à ${formatTime(l.recordedAt)}` : "à faire"}
            </span>
          );
        })}
      </div>
      <div className="flex gap-2">
        <NativeSelect aria-label="Moment du relevé" value={moment} onChange={(ev) => setMoment(ev.target.value as typeof moment)} className="w-28">
          <option value="matin">Matin</option>
          <option value="soir">Soir</option>
          <option value="ponctuel">Ponctuel</option>
        </NativeSelect>
        <Input aria-label={`Température ${e.name}`} inputMode="decimal" placeholder="°C" value={value} onChange={(ev) => setValue(ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && !bad && save()} className={cn("tabular", bad && "border-alert")} />
        <Button onClick={save} disabled={pending || num == null || (bad && action.trim().length < 5)}><Check /></Button>
      </div>
      {bad && (
        <div className="space-y-1">
          <Label htmlFor={`ca-${e.id}`} className="text-alert">Hors norme : action corrective obligatoire</Label>
          <Textarea id={`ca-${e.id}`} rows={2} value={action} onChange={(ev) => setAction(ev.target.value)} placeholder="Produits contrôlés à cœur, transférés, technicien prévenu…" />
        </div>
      )}
    </GlassCard>
  );
}

function EquipmentDialog({ equipment, onClose }: { equipment?: Equipment; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({
    name: equipment?.name ?? "", kind: equipment?.kind ?? ("frigo" as EquipmentKind), minC: equipment?.minC?.toString() ?? "0", maxC: equipment?.maxC?.toString() ?? "4",
    checksPerDay: String(equipment?.checksPerDay ?? 2), location: equipment?.location ?? "", active: equipment?.active ?? true,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{equipment ? equipment.name : "Nouvel équipement"}</DialogTitle>
          <DialogDescription>Plage de températures autorisée et nombre de relevés par jour.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1"><Label htmlFor="eq-n">Nom</Label><Input id="eq-n" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
          <div className="col-span-2 space-y-1">
            <Label htmlFor="eq-k">Type</Label>
            <NativeSelect id="eq-k" value={v.kind} onChange={(e) => { const k = e.target.value as EquipmentKind; setV({ ...v, kind: k, minC: EQUIPMENT_KINDS[k].min?.toString() ?? "", maxC: EQUIPMENT_KINDS[k].max?.toString() ?? "" }); }}>
              {(Object.keys(EQUIPMENT_KINDS) as EquipmentKind[]).map((k) => <option key={k} value={k}>{EQUIPMENT_KINDS[k].label}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="eq-min">Minimum (°C)</Label><Input id="eq-min" inputMode="decimal" value={v.minC} onChange={(e) => setV({ ...v, minC: e.target.value })} placeholder="aucun" /></div>
          <div className="space-y-1"><Label htmlFor="eq-max">Maximum (°C)</Label><Input id="eq-max" inputMode="decimal" value={v.maxC} onChange={(e) => setV({ ...v, maxC: e.target.value })} placeholder="aucun" /></div>
          <div className="space-y-1">
            <Label htmlFor="eq-c">Relevés par jour</Label>
            <NativeSelect id="eq-c" value={v.checksPerDay} onChange={(e) => setV({ ...v, checksPerDay: e.target.value })}>
              <option value="0">Aucun</option><option value="1">1 (matin)</option><option value="2">2 (matin et soir)</option>
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="eq-l">Emplacement</Label><Input id="eq-l" value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} /></div>
          <label className="col-span-2 flex items-center gap-2 text-sm"><Switch checked={v.active} onCheckedChange={(c) => setV({ ...v, active: c })} /> En service</label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending}
            onClick={() => start(async () => {
              const res = await equipmentAction({ id: equipment?.id, name: v.name, kind: v.kind, minC: parseNum(v.minC), maxC: parseNum(v.maxC), checksPerDay: Number(v.checksPerDay), location: v.location || undefined, active: v.active });
              if (!res.ok) return void toast.error(res.error);
              toast.success("Équipement enregistré");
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

// ================================================================== Nettoyage
function NettoyageTab({ tasks, cleaning, today }: HygieneProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [area, setArea] = React.useState<string>("toutes");
  const areas = [...new Set(tasks.map((t) => t.area))];
  const statuses = tasks.filter((t) => t.active && (area === "toutes" || t.area === area)).map((t) => cleaningStatus(t, cleaning, today));
  const order: Frequency[] = ["apres_service", "quotidien", "hebdomadaire", "mensuel"];

  function done(taskId: string, name: string) {
    start(async () => {
      const res = await cleaningAction(taskId);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`« ${name} » validé`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5">
        {["toutes", ...areas].map((a) => (
          <Button key={a} size="sm" variant={area === a ? "default" : "outline"} onClick={() => setArea(a)}>{a === "toutes" ? "Toutes les zones" : a}</Button>
        ))}
      </div>
      {order.map((f) => {
        const list = statuses.filter((s) => s.task.frequency === f);
        if (!list.length) return null;
        return (
          <GlassCard key={f} padding="none">
            <GlassCardHeader title={FREQUENCY_LABELS[f]} description={`${list.filter((s) => s.done).length} / ${list.length} faites`} icon={Sparkles} accent="ok" />
            <ul className="divide-y divide-glass-border/60">
              {list.map(({ task, last, done: isDone, late, doneCount, expectedCount }) => (
                <li key={task.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <button
                    onClick={() => done(task.id, task.name)}
                    disabled={pending}
                    aria-label={`Valider ${task.name}`}
                    className={cn("grid size-9 shrink-0 place-items-center rounded-xl border-2 transition-colors", isDone ? "border-ok bg-ok/20 text-ok" : late ? "border-alert/60 hover:bg-alert/10" : "border-glass-border hover:border-ok")}
                  >
                    {isDone && <Check className="size-5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{task.name}</p>
                    <p className="text-xs text-muted-foreground">{task.area} · {task.assignedPosition ?? "—"}{task.product && task.product !== "—" ? ` · ${task.product}` : ""}</p>
                    {task.method && <p className="text-xs text-muted-foreground/80">{task.method}</p>}
                  </div>
                  <div className="text-right text-xs">
                    {task.frequency === "apres_service" && <p className="tabular">{doneCount} / {expectedCount} services</p>}
                    {last ? <p className="text-muted-foreground">Dernière fois : {formatDateTime(last.doneAt)} · {last.doneBy}</p> : <p className="text-muted-foreground">Jamais réalisée</p>}
                  </div>
                  {late && <StatusBadge label="À faire" tone="alert" dot />}
                </li>
              ))}
            </ul>
          </GlassCard>
        );
      })}
    </div>
  );
}

// ================================================================== Non-conformités
function NcTab({ ncs }: HygieneProps) {
  const [filter, setFilter] = React.useState<"ouvertes" | "toutes">("ouvertes");
  const [editing, setEditing] = React.useState<NonConformity | "new" | null>(null);
  const list = ncs.filter((n) => filter === "toutes" || n.status !== "cloturee");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          <Button size="sm" variant={filter === "ouvertes" ? "default" : "outline"} onClick={() => setFilter("ouvertes")}>À traiter ({ncs.filter((n) => n.status !== "cloturee").length})</Button>
          <Button size="sm" variant={filter === "toutes" ? "default" : "outline"} onClick={() => setFilter("toutes")}>Toutes ({ncs.length})</Button>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}><Plus /> Déclarer une non-conformité</Button>
      </div>
      <GlassCard padding="none">
        <ul className="divide-y divide-glass-border/60">
          {list.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted-foreground">Aucune non-conformité à traiter.</li>}
          {list.map((n) => (
            <li key={n.id}>
              <button className="flex w-full flex-wrap items-start gap-3 px-5 py-3 text-left hover:bg-glass" onClick={() => setEditing(n)}>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge label={NC_CATEGORIES[n.category]} tone="neutral" />
                    <StatusBadge label={NC_SEVERITY[n.severity].label} tone={NC_SEVERITY[n.severity].tone} />
                    <span className="text-xs text-muted-foreground">{formatDateTime(n.occurredAt)} · {n.reportedBy}</span>
                  </div>
                  <p className="font-medium">{n.description}</p>
                  {n.correctiveAction && <p className="text-sm text-muted-foreground">Action corrective : {n.correctiveAction}</p>}
                  {n.preventiveAction && <p className="text-sm text-muted-foreground">Prévention : {n.preventiveAction}</p>}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge label={NC_STATUS[n.status].label} tone={NC_STATUS[n.status].tone} dot />
                  {n.closedAt && <span className="text-xs text-muted-foreground">le {formatDate(n.closedAt)}{n.closedBy ? ` par ${n.closedBy}` : ""}</span>}
                  <Pencil className="size-3.5 text-muted-foreground" />
                </div>
              </button>
            </li>
          ))}
        </ul>
      </GlassCard>
      {editing && <NcDialog nc={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function NcDialog({ nc, onClose }: { nc?: NonConformity; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({
    category: nc?.category ?? ("autre" as NcCategory), description: nc?.description ?? "", severity: nc?.severity ?? ("mineure" as NcSeverity),
    correctiveAction: nc?.correctiveAction ?? "", preventiveAction: nc?.preventiveAction ?? "", status: nc?.status ?? ("ouverte" as NcStatus),
  });
  function save(status = v.status) {
    start(async () => {
      const res = await ncAction({ id: nc?.id, ...v, status });
      if (!res.ok) return void toast.error(res.error);
      toast.success(status === "cloturee" ? "Non-conformité clôturée" : "Non-conformité enregistrée");
      onClose();
      router.refresh();
    });
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{nc ? "Non-conformité" : "Déclarer une non-conformité"}</DialogTitle>
          <DialogDescription>{nc ? `Déclarée le ${formatDateTime(nc.occurredAt)} par ${nc.reportedBy}` : "Elle est horodatée et figure dans le registre."}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="nc-c">Catégorie</Label>
            <NativeSelect id="nc-c" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value as NcCategory })}>
              {(Object.keys(NC_CATEGORIES) as NcCategory[]).map((c) => <option key={c} value={c}>{NC_CATEGORIES[c]}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="nc-s">Gravité</Label>
            <NativeSelect id="nc-s" value={v.severity} onChange={(e) => setV({ ...v, severity: e.target.value as NcSeverity })}>
              {(Object.keys(NC_SEVERITY) as NcSeverity[]).map((s) => <option key={s} value={s}>{NC_SEVERITY[s].label}</option>)}
            </NativeSelect>
          </div>
          <div className="col-span-2 space-y-1"><Label htmlFor="nc-d">Constat</Label><Textarea id="nc-d" rows={2} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></div>
          <div className="col-span-2 space-y-1"><Label htmlFor="nc-a">Action corrective immédiate</Label><Textarea id="nc-a" rows={2} value={v.correctiveAction} onChange={(e) => setV({ ...v, correctiveAction: e.target.value })} /></div>
          <div className="col-span-2 space-y-1"><Label htmlFor="nc-p">Action préventive</Label><Textarea id="nc-p" rows={2} value={v.preventiveAction} onChange={(e) => setV({ ...v, preventiveAction: e.target.value })} /></div>
          <div className="space-y-1">
            <Label htmlFor="nc-st">Statut</Label>
            <NativeSelect id="nc-st" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as NcStatus })}>
              {(Object.keys(NC_STATUS) as NcStatus[]).map((s) => <option key={s} value={s}>{NC_STATUS[s].label}</option>)}
            </NativeSelect>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          {nc && nc.status !== "cloturee" && <Button variant="outline" disabled={pending} onClick={() => save("cloturee")}><Check /> Clôturer</Button>}
          <Button disabled={pending} onClick={() => save()}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Registre
function RegistreTab({ today, temps, cleaning, batches, labels, ncs, oil }: HygieneProps) {
  const [from, setFrom] = React.useState(addDays(today, -30));
  const [to, setTo] = React.useState(today);
  const inR = (iso: string | null) => !!iso && parisDate(iso) >= from && parisDate(iso) <= to;
  const counts = [
    { label: "Relevés de température", n: temps.filter((l) => inR(l.recordedAt)).length },
    { label: "Tâches de nettoyage validées", n: cleaning.filter((l) => inR(l.doneAt)).length },
    { label: "Lots de production maison", n: batches.filter((b) => inR(b.producedAt)).length },
    { label: "Étiquettes imprimées", n: labels.filter((l) => inR(l.printedAt)).length },
    { label: "Contrôles des huiles", n: oil.filter((o) => inR(o.recordedAt)).length },
    { label: "Non-conformités", n: ncs.filter((n) => inR(n.occurredAt)).length },
  ];
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_1fr]">
      <GlassCard className="space-y-4">
        <div>
          <p className="font-serif text-xl">Registre HACCP</p>
          <p className="text-sm text-muted-foreground">Document daté et paginé à présenter lors d’un contrôle de la DDPP (Direction départementale de la protection des populations de l’Ain).</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label htmlFor="rg-f">Du</Label><Input id="rg-f" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="rg-t">Au</Label><Input id="rg-t" type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[7, 30, 90].map((n) => <Button key={n} size="sm" variant="outline" onClick={() => { setFrom(addDays(today, -n)); setTo(today); }}>{n} jours</Button>)}
        </div>
        <Button className="w-full" nativeButton={false} render={<a href={`/registre-haccp?du=${from}&au=${to}`} target="_blank" rel="noopener" />}>
          <FileText /> Ouvrir le registre (impression / PDF)
        </Button>
        <p className="text-xs text-muted-foreground">Le registre s’ouvre dans un nouvel onglet ; choisissez « Enregistrer au format PDF » dans la fenêtre d’impression.</p>
      </GlassCard>
      <GlassCard padding="none">
        <GlassCardHeader title="Contenu de la période" description={`du ${formatDate(from)} au ${formatDate(to)}`} icon={ClipboardCheck} accent="ok" />
        <ul className="divide-y divide-glass-border/60">
          {counts.map((c) => (
            <li key={c.label} className="flex items-center justify-between px-5 py-2.5 text-sm">
              <span>{c.label}</span>
              <span className="font-semibold tabular">{c.n}</span>
            </li>
          ))}
        </ul>
      </GlassCard>
    </div>
  );
}
