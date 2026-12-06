"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, History, ListChecks, Play, ShieldCheck, Webhook, Zap } from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { DataTable, type Column } from "@/components/data/data-table";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDateTime, formatRelative } from "@/lib/format";
import {
  AUTOMATIONS, AUTOMATION_BY_KEY, AUTOMATION_GROUPS, RUN_STATUS,
  type AutomationDef, type AutomationGroup, type AutomationKey, type AutomationLog, type AutomationState,
} from "@/lib/automations/catalog";
import { cn } from "@/lib/utils";
import { runNowAction, toggleAction } from "./actions";

export type AutoTab = "liste" | "journal" | "planifiees";

interface Props {
  initialTab: AutoTab;
  states: AutomationState[];
  logs: AutomationLog[];
  signed: boolean;
  demo: boolean;
}

const TYPE_LABEL = { event: "Événement", schedule: "Planifiée", manual: "Manuelle" } as const;

export function AutomationsView(props: Props) {
  const [tab, setTab] = React.useState<AutoTab>(props.initialTab);
  const [open, setOpen] = React.useState<AutomationKey | null>(null);
  const byKey = new Map(props.states.map((s) => [s.key, s]));
  const active = props.states.filter((s) => s.enabled).length;
  const since = Date.now() - 7 * 86_400_000;
  const week = props.logs.filter((l) => l.direction === "out" && new Date(l.createdAt).getTime() >= since);
  const weekErrors = week.filter((l) => l.status === "error").length;
  const missing = props.states.filter((s) => s.enabled && !s.configured).length;

  const tabs: { key: AutoTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: "liste", label: "Automatisations", icon: Zap },
    { key: "journal", label: "Journal", icon: History },
    { key: "planifiees", label: "Tâches planifiées", icon: CalendarClock },
  ];
  function go(t: AutoTab) {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("onglet", t);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Actives" value={active} format={(v) => `${Math.round(v)} / ${AUTOMATIONS.length}`} icon={Zap} accent="brand" />
        <KpiCard label="Exécutions (7 j)" value={week.length} format={(v) => String(Math.round(v))} icon={ListChecks} accent="salle" />
        <KpiCard label="Taux de succès (7 j)" value={week.length ? ((week.length - weekErrors) / week.length) * 100 : 100} format={(v) => `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`} icon={CheckCircle2} accent={weekErrors ? "cuisine" : "ok"} hint={`${weekErrors} erreur(s)`} />
        <KpiCard label="Webhooks à configurer" value={missing} format={(v) => String(Math.round(v))} icon={Webhook} accent={missing && !props.demo ? "alert" : "ok"} hint={props.demo ? "exécutions simulées en démo" : "variables N8N_WEBHOOK_*"} />
      </div>

      {props.demo && (
        <GlassCard className="flex items-start gap-3 text-sm">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand" />
          <p className="text-muted-foreground">
            Mode démonstration : sans URL de webhook, les exécutions sont <b className="text-foreground">simulées</b> et ajoutées au journal. En production, chaque automatisation appelle son workflow n8n
            (variable <code className="font-mono">N8N_WEBHOOK_…</code>) avec une signature HMAC{props.signed ? "" : " (définissez N8N_WEBHOOK_SECRET)"}.
          </p>
        </GlassCard>
      )}

      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Sections automatisations">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => go(t.key)} aria-current={tab === t.key ? "page" : undefined} className={cn("relative inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {tab === t.key && <motion.span layoutId="auto-tab" className="glass absolute inset-0 rounded-xl" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
            <t.icon className={cn("relative size-4", tab === t.key && "text-brand")} />
            <span className="relative">{t.label}</span>
          </button>
        ))}
      </nav>

      {tab === "liste" && (
        <div className="space-y-5">
          {(Object.keys(AUTOMATION_GROUPS) as AutomationGroup[]).map((g) => {
            const defs = AUTOMATIONS.filter((a) => a.group === g);
            return (
              <GlassCard key={g} padding="none">
                <GlassCardHeader title={AUTOMATION_GROUPS[g]} description={`${defs.filter((d) => byKey.get(d.key)?.enabled).length} active(s) sur ${defs.length}`} icon={Zap} accent="brand" />
                <ul className="divide-y divide-glass-border/60">
                  {defs.map((d) => <AutomationRow key={d.key} def={d} state={byKey.get(d.key)!} onOpen={() => setOpen(d.key)} />)}
                </ul>
              </GlassCard>
            );
          })}
        </div>
      )}
      {tab === "journal" && <JournalTab logs={props.logs} onOpen={setOpen} />}
      {tab === "planifiees" && <PlannedTab states={props.states} />}
      {open && <AutomationDialog def={AUTOMATION_BY_KEY[open]} state={byKey.get(open)!} logs={props.logs.filter((l) => l.key === open)} onClose={() => setOpen(null)} />}
    </div>
  );
}

function useRun() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const run = (key: AutomationKey) => start(async () => {
    const res = await runNowAction(key);
    if (!res.ok) toast.error(res.error);
    else toast.success("Exécution lancée", { description: res.data });
    router.refresh();
  });
  return { pending, run };
}

function AutomationRow({ def, state, onOpen }: { def: AutomationDef; state: AutomationState; onOpen: () => void }) {
  const router = useRouter();
  const [enabled, setEnabled] = React.useState(state.enabled);
  const [pending, start] = React.useTransition();
  const { pending: running, run } = useRun();
  React.useEffect(() => setEnabled(state.enabled), [state.enabled]);
  function toggle(v: boolean) {
    setEnabled(v);
    start(async () => {
      const res = await toggleAction(def.key, v);
      if (!res.ok) {
        setEnabled(!v);
        return void toast.error(res.error);
      }
      toast.success(v ? `« ${def.name} » activée` : `« ${def.name} » désactivée`);
      router.refresh();
    });
  }
  return (
    <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-opacity", !enabled && "opacity-60")}>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/15 font-mono text-xs font-bold text-brand">{def.num}</span>
      <button className="min-w-0 flex-1 text-left" onClick={onOpen}>
        <p className="font-medium hover:underline">{def.name}</p>
        <p className="line-clamp-1 text-sm text-muted-foreground">{def.description}</p>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <StatusBadge label={TYPE_LABEL[def.type]} tone={def.type === "schedule" ? "salle" : def.type === "manual" ? "neutral" : "cave"} />
          <span>{def.schedule ? def.schedule.label : def.trigger}</span>
          <span aria-hidden>·</span>
          <span>{def.channels.join(", ")}</span>
        </p>
      </button>
      <div className="w-36 text-right text-xs">
        {state.lastRunAt ? (
          <>
            <StatusBadge label={RUN_STATUS[state.lastStatus ?? "success"].label} tone={RUN_STATUS[state.lastStatus ?? "success"].tone} dot />
            <p className="mt-1 text-muted-foreground" title={formatDateTime(state.lastRunAt)}>{formatRelative(state.lastRunAt)}</p>
          </>
        ) : <span className="text-muted-foreground">Jamais exécutée</span>}
      </div>
      <Button size="icon-sm" variant="ghost" aria-label={`Exécuter « ${def.name} » maintenant`} disabled={running} onClick={() => run(def.key)}><Play /></Button>
      <Switch checked={enabled} disabled={pending} onCheckedChange={toggle} aria-label={`Activer « ${def.name} »`} />
    </li>
  );
}

function JournalTab({ logs, onOpen }: { logs: AutomationLog[]; onOpen: (k: AutomationKey) => void }) {
  const [status, setStatus] = React.useState("");
  const data = logs.filter((l) => !status || l.status === status);
  const cols: Column<AutomationLog>[] = [
    { key: "date", header: "Date", sortable: true, value: (l) => l.createdAt, cell: (l) => <span className="tabular">{formatDateTime(l.createdAt)}</span> },
    { key: "auto", header: "Automatisation", sortable: true, value: (l) => AUTOMATION_BY_KEY[l.key]?.name ?? l.key, cell: (l) => <div><p className="font-medium">{AUTOMATION_BY_KEY[l.key]?.name ?? l.key}</p><p className="font-mono text-xs text-muted-foreground">{l.key}{l.direction === "in" ? " · retour n8n" : ""}</p></div> },
    { key: "statut", header: "Statut", value: (l) => l.status, cell: (l) => <div className="flex flex-wrap gap-1"><StatusBadge label={RUN_STATUS[l.status].label} tone={RUN_STATUS[l.status].tone} dot />{l.simulated && <StatusBadge label="Simulée" tone="neutral" />}</div> },
    { key: "http", header: "HTTP", align: "right", value: (l) => l.httpStatus ?? 0, cell: (l) => <span className="tabular text-muted-foreground">{l.httpStatus ?? "—"}</span>, hideBelow: "md" },
    { key: "duree", header: "Durée", align: "right", sortable: true, value: (l) => l.durationMs ?? 0, cell: (l) => <span className="tabular text-muted-foreground">{l.durationMs != null ? `${l.durationMs} ms` : "—"}</span>, hideBelow: "md" },
    { key: "err", header: "Détail", cell: (l) => <span className={cn("line-clamp-1 text-sm", l.error ? "text-alert" : "text-muted-foreground")}>{l.error ?? ""}</span>, hideBelow: "lg" },
  ];
  return (
    <GlassCard padding="none">
      <DataTable
        data={data}
        columns={cols}
        rowKey={(l) => l.id}
        onRowClick={(l) => onOpen(l.key)}
        initialSort={{ key: "date", dir: "desc" }}
        pageSize={20}
        searchPlaceholder="Automatisation, erreur…"
        toolbar={
          <NativeSelect aria-label="Filtrer par statut" value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
            <option value="">Tous les statuts</option>
            <option value="success">Succès</option>
            <option value="error">Erreurs</option>
            <option value="skipped">Ignorées</option>
          </NativeSelect>
        }
      />
    </GlassCard>
  );
}

function PlannedTab({ states }: { states: AutomationState[] }) {
  const byKey = new Map(states.map((s) => [s.key, s]));
  const { pending, run } = useRun();
  const planned = AUTOMATIONS.filter((a) => a.schedule);
  return (
    <div className="space-y-4">
      <GlassCard padding="none">
        <GlassCardHeader title="Tâches planifiées" description="Crons Vercel (vercel.json) appelant /api/cron/<clé> ; heures de Paris" icon={Clock} accent="salle" />
        <table className="w-full text-sm">
          <thead><tr className="border-b border-glass-border text-xs text-muted-foreground"><th className="px-5 py-2 text-left font-medium">Tâche</th><th className="px-5 py-2 text-left font-medium">Fréquence</th><th className="hidden px-5 py-2 text-left font-medium md:table-cell">Cron</th><th className="px-5 py-2 text-left font-medium">Dernière exécution</th><th className="px-5 py-2" /></tr></thead>
          <tbody>
            {planned.map((a) => {
              const s = byKey.get(a.key)!;
              return (
                <tr key={a.key} className={cn("border-b border-glass-border/50", !s.enabled && "opacity-60")}>
                  <td className="px-5 py-2.5"><p className="font-medium">{a.name}</p><p className="text-xs text-muted-foreground">{s.enabled ? "active" : "désactivée"}</p></td>
                  <td className="px-5 py-2.5">{a.schedule!.label}</td>
                  <td className="hidden px-5 py-2.5 font-mono text-xs text-muted-foreground md:table-cell">{a.schedule!.cron}</td>
                  <td className="px-5 py-2.5">{s.lastRunAt ? <span className="flex items-center gap-2"><StatusBadge label={RUN_STATUS[s.lastStatus ?? "success"].label} tone={RUN_STATUS[s.lastStatus ?? "success"].tone} dot /><span className="text-xs text-muted-foreground">{formatDateTime(s.lastRunAt)}</span></span> : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-5 py-2.5 text-right"><Button size="sm" variant="outline" disabled={pending} onClick={() => run(a.key)}><Play /> Exécuter</Button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </GlassCard>
      <p className="text-xs text-muted-foreground">Chaque appel de cron est protégé par l’en-tête <code className="font-mono">Authorization: Bearer CRON_SECRET</code>. Une tâche désactivée est ignorée ; « Exécuter » la lance immédiatement avec les données du jour.</p>
    </div>
  );
}

function AutomationDialog({ def, state, logs, onClose }: { def: AutomationDef; state: AutomationState; logs: AutomationLog[]; onClose: () => void }) {
  const { pending, run } = useRun();
  const last = logs.find((l) => l.direction === "out");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{def.num}. {def.name}</DialogTitle>
          <DialogDescription>{def.description}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Déclencheur</dt><dd>{def.schedule ? `${def.trigger} · ${def.schedule.label}` : def.trigger}</dd>
          <dt className="text-muted-foreground">Canaux</dt><dd>{def.channels.join(", ")}</dd>
          <dt className="text-muted-foreground">Webhook</dt><dd className="font-mono text-xs">{def.env} {state.configured ? <StatusBadge label="configuré" tone="ok" /> : <StatusBadge label="non renseigné" tone="warn" />}</dd>
          <dt className="text-muted-foreground">Exécutions</dt><dd className="tabular">{state.runs} dont {state.errors} erreur(s)</dd>
        </dl>
        <div>
          <p className="mb-1 text-sm font-semibold">{last ? "Dernière charge utile envoyée" : "Exemple de charge utile"}</p>
          <pre className="max-h-56 overflow-auto rounded-xl border border-glass-border bg-black/30 p-3 font-mono text-xs">{JSON.stringify({ key: def.key, data: last?.payload ?? def.sample }, null, 2)}</pre>
        </div>
        <div>
          <p className="mb-1 text-sm font-semibold">Dernières exécutions</p>
          {logs.length ? (
            <ul className="divide-y divide-glass-border/60 rounded-xl border border-glass-border text-sm">
              {logs.slice(0, 8).map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                  <span className="tabular text-muted-foreground">{formatDateTime(l.createdAt)}</span>
                  <span className="flex-1 truncate text-alert">{l.error ?? ""}</span>
                  <StatusBadge label={RUN_STATUS[l.status].label} tone={RUN_STATUS[l.status].tone} dot />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Aucune exécution pour l’instant.</p>}
        </div>
        {!state.enabled && <p className="flex items-center gap-2 text-sm text-warn"><AlertTriangle className="size-4" /> Automatisation désactivée : les événements sont ignorés.</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Fermer</Button>
          <Button disabled={pending} onClick={() => run(def.key)}><Play /> {def.type === "schedule" ? "Exécuter maintenant" : "Envoyer un test"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
