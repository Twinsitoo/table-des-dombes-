"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from "recharts";
import {
  Activity, AlertTriangle, Armchair, BadgePercent, Bell, CalendarCheck, CreditCard, Euro, Flame, Gift, Grid3x3, HandCoins, LineChart,
  Package, Percent, Receipt, Scale, ShoppingBag, Sparkles, Star, TrendingDown, TrendingUp, Trophy, Users, UtensilsCrossed, Wallet,
} from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { ENGINEERING_META, PAYMENT_LABELS, WEEKDAYS, type Channel, type EngineeringClass, type PaymentMethod } from "@/lib/dashboard/engine";
import { formatCents, formatEuros, formatNumber, formatPercent, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Period = "semaine" | "mois" | "annee";

interface Stats {
  totalCents: number;
  byChannel: Record<Channel, number>;
  covers: number;
  coversMidi: number;
  coversSoir: number;
  avgFoodCents: number | null;
  avgDrinksCents: number | null;
  avgTicketCents: number | null;
  foodCostPct: number | null;
  laborPct: number | null;
  grossMarginCents: number | null;
  offeredCents: number;
  menuShare: number | null;
  occupancy: number | null;
}

export interface DashboardData {
  today: string;
  period: Period;
  revenue: {
    day: { cents: number; byChannel: Record<Channel, number>; delta: number | null; partial: boolean; covers: number };
    week: { cents: number; byChannel: Record<Channel, number>; delta: number | null; covers: number };
    month: { cents: number; byChannel: Record<Channel, number>; delta: number | null; deltaYear: number | null; covers: number };
  };
  current: Stats;
  previous: Stats;
  foodCostTarget: number;
  laborTarget: number;
  today_: {
    reservations: number;
    reservationCovers: number;
    pendingReservations: number;
    takeaway: number;
    takeawayCents: number;
    preorderKg: number;
    preorderDetail: { name: string; kg: number }[];
    stockValueCents: number;
    caveValueCents: number;
  };
  daily: { key: string; sur_place: number; emporter: number; kilo: number; epicerie: number; total: number; midi: number; soir: number; partial: boolean }[];
  monthly: { key: string; sur_place: number; emporter: number; kilo: number; epicerie: number; total: number; covers: number }[];
  channels: { key: Channel; label: string; color: string }[];
  top: { label: string; quantity: number; revenueCents: number }[];
  menus: { label: string; quantity: number; revenueCents: number }[];
  supplements: { label: string; quantity: number; revenueCents: number }[];
  suggestions: { key: string; label: string; title: string; dishes: number; formules: number; revenueCents: number; takeRate: number; best: string; current: boolean }[];
  engineering: { popularityThreshold: number; marginThreshold: number; rows: { label: string; quantity: number; unitMarginCents: number; share: number; cls: EngineeringClass }[] };
  heatmap: { grid: number[][]; max: number; hours: number[] };
  payments: { method: string; cents: number }[];
  feed: { id: string; at: string; type: string; severity: "info" | "success" | "warning" | "alert"; message: string; link?: string }[];
  alerts: { id: string; tone: "alert" | "warn" | "cuisine" | "brand"; label: string; message: string; link: string }[];
}

const PERIODS: { key: Period; label: string; compare: string }[] = [
  { key: "semaine", label: "7 jours", compare: "7 derniers jours complets, vs les 7 précédents" },
  { key: "mois", label: "30 jours", compare: "30 derniers jours complets, vs les 30 précédents" },
  { key: "annee", label: "12 mois", compare: "12 derniers mois, vs les 12 précédents" },
];

const eur = (cents: number) => formatEuros(cents / 100, { compact: cents >= 1_000_000 });
const eurAxis = (cents: number) => (cents >= 100_000 ? `${formatNumber(cents / 100_000, 0)} k€` : `${formatNumber(cents / 100, 0)} €`);
const d = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : (a - b) / b);
const pts = (a: number | null, b: number | null) => (a == null || b == null ? null : a - b);
const dayLabel = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const monthLabel = (key: string) => new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(new Date(`${key}-15T12:00:00Z`)).replace(".", "");
const AXIS = { fontSize: 11, fill: "var(--muted-foreground)" };

export function DashboardView({ data }: { data: DashboardData }) {
  const router = useRouter();
  React.useEffect(() => {
    const id = setInterval(() => router.refresh(), 60_000);
    return () => clearInterval(id);
  }, [router]);
  const c = data.current;
  const p = data.previous;
  const compare = PERIODS.find((x) => x.key === data.period)!.compare;

  return (
    <div className="space-y-6">
      {/* Chiffre d’affaires */}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        <RevenueCard title="CA du jour" icon={Euro} cents={data.revenue.day.cents} byChannel={data.revenue.day.byChannel} channels={data.channels}
          delta={data.revenue.day.delta} sub={data.revenue.day.partial ? (data.revenue.day.cents ? `Journée en cours · ${data.revenue.day.covers} couverts` : "Aucun service ouvert pour l’instant aujourd’hui") : `vs même jour S-1 · ${data.revenue.day.covers} couverts`} />
        <RevenueCard title="CA de la semaine" icon={LineChart} cents={data.revenue.week.cents} byChannel={data.revenue.week.byChannel} channels={data.channels}
          delta={data.revenue.week.delta} sub={`vs semaine précédente à date · ${formatNumber(data.revenue.week.covers)} couverts`} />
        <RevenueCard title="CA du mois" icon={TrendingUp} cents={data.revenue.month.cents} byChannel={data.revenue.month.byChannel} channels={data.channels}
          delta={data.revenue.month.delta}
          sub={<>vs 4 semaines plus tôt · {data.revenue.month.deltaYear != null && <span className={data.revenue.month.deltaYear >= 0 ? "text-ok" : "text-alert"}>{data.revenue.month.deltaYear >= 0 ? "+" : ""}{formatPercent(data.revenue.month.deltaYear)} sur un an</span>}</>} />
      </div>

      {/* Indicateurs de la période */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-semibold">Indicateurs</h2>
          <p className="text-sm text-muted-foreground">{compare}</p>
        </div>
        <div className="glass inline-flex rounded-xl p-1">
          {PERIODS.map((x) => (
            <Link
              key={x.key}
              href={x.key === "mois" ? "/dashboard" : `/dashboard?periode=${x.key}`}
              scroll={false}
              className={cn("relative rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors", data.period === x.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {data.period === x.key && <motion.span layoutId="dash-period" className="absolute inset-0 rounded-lg bg-brand/15" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              <span className="relative">{x.label}</span>
            </Link>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard label="Couverts" value={c.covers} format={(v) => formatNumber(Math.round(v))} icon={Users} accent="salle" delta={d(c.covers, p.covers)} hint={`Midi ${formatNumber(c.coversMidi)} · Soir ${formatNumber(c.coversSoir)}`} />
        <KpiCard label="Ticket moyen" value={(c.avgTicketCents ?? 0) / 100} format={(v) => formatEuros(v)} icon={Receipt} accent="emporter" delta={d(c.avgTicketCents, p.avgTicketCents)}
          hint={`Nourriture ${formatCents(Math.round(c.avgFoodCents ?? 0))} · Boissons ${formatCents(Math.round(c.avgDrinksCents ?? 0))}`} />
        <KpiCard label="Part des menus" value={c.menuShare ?? 0} format={(v) => formatPercent(v)} icon={UtensilsCrossed} accent="brand" delta={d(c.menuShare, p.menuShare)} hint="des couverts prennent un menu ou une formule" />
        <KpiCard label="Taux d'occupation" value={c.occupancy ?? 0} format={(v) => formatPercent(v)} icon={Armchair} accent="salle" delta={d(c.occupancy, p.occupancy)} hint="couverts / places offertes sur les services ouverts" />
        <KpiCard label="Food cost" value={c.foodCostPct ?? 0} format={(v) => formatPercent(v)} icon={Percent} accent="cuisine" higherIsBetter={false} delta={pts(c.foodCostPct, p.foodCostPct)}
          target={{ value: data.foodCostTarget, label: "Objectif" }} />
        <KpiCard label="Masse salariale" value={c.laborPct ?? 0} format={(v) => formatPercent(v)} icon={Wallet} accent="cave" higherIsBetter={false} delta={pts(c.laborPct, p.laborPct)}
          target={{ value: data.laborTarget, label: "Plafond" }} />
        <KpiCard label="Marge brute" value={(c.grossMarginCents ?? 0) / 100} format={(v) => formatEuros(v, { compact: v >= 10_000 })} icon={HandCoins} accent="ok" delta={d(c.grossMarginCents, p.grossMarginCents)} hint="CA HT − coût matière théorique" />
        <KpiCard label="Offerts" value={c.offeredCents / 100} format={(v) => formatEuros(v)} icon={Gift} accent="alert" higherIsBetter={false} delta={d(c.offeredCents, p.offeredCents)}
          hint={c.totalCents ? `${formatPercent(c.offeredCents / Math.max(1, c.byChannel.sur_place))} du CA sur place` : undefined} />
      </div>

      {/* Exploitation du jour */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard label="Réservations du jour" value={data.today_.reservations} format={(v) => String(Math.round(v))} icon={CalendarCheck} accent="salle"
          hint={`${data.today_.reservationCovers} couverts attendus${data.today_.pendingReservations ? ` · ${data.today_.pendingReservations} à confirmer` : ""}`} onClick={() => router.push("/reservations")} />
        <KpiCard label="À emporter du jour" value={data.today_.takeaway} format={(v) => String(Math.round(v))} icon={ShoppingBag} accent="emporter" hint={formatCents(data.today_.takeawayCents)} onClick={() => router.push("/emporter")} />
        <KpiCard label="Précommandes à produire" value={data.today_.preorderKg} format={(v) => `${formatNumber(v, 1)} kg`} icon={Scale} accent="cuisine"
          hint={data.today_.preorderDetail.map((x) => `${x.name.replace(/ maison$/i, "")} ${formatNumber(x.kg, 1)} kg`).join(" · ") || "aucune précommande en cours"} onClick={() => router.push("/emporter")} />
        <KpiCard label="Stock et cave" value={(data.today_.stockValueCents + data.today_.caveValueCents) / 100} format={(v) => formatEuros(v)} icon={Package} accent="brand" hint={`matières ${formatEuros(data.today_.stockValueCents / 100)} · cave ${formatEuros(data.today_.caveValueCents / 100)}`} onClick={() => router.push("/stocks")} />
      </div>

      {/* Graphiques */}
      <div className="grid grid-flow-row-dense gap-4 md:grid-cols-2 xl:grid-cols-3">
        <RevenueChart data={data} />
        <AlertsPanel alerts={data.alerts} />
        <CoversChart data={data} />
        <FeedPanel feed={data.feed} />
        <HeatmapCard heatmap={data.heatmap} />
        <PaymentsCard payments={data.payments} />
        <TopCard top={data.top} />
        <MenusCard menus={data.menus} supplements={data.supplements} />
        <SuggestionsCard suggestions={data.suggestions} />
        <EngineeringCard engineering={data.engineering} />
      </div>
    </div>
  );
}

// ================================================================== CA
function RevenueCard({ title, icon: Icon, cents, byChannel, channels, delta, sub }: {
  title: string; icon: React.ComponentType<{ className?: string }>; cents: number; byChannel: Record<Channel, number>;
  channels: DashboardData["channels"]; delta: number | null; sub: React.ReactNode;
}) {
  return (
    <GlassCard accent="brand" className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</span>
        <span className="grid size-8 place-items-center rounded-lg bg-brand/15 text-brand"><Icon className="size-4" /></span>
      </div>
      <div className="flex items-end justify-between gap-2">
        <span className="truncate font-serif text-3xl leading-none font-semibold tabular sm:text-4xl">{eur(cents)}</span>
        {delta != null && (
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular", delta >= 0 ? "bg-ok/15 text-ok" : "bg-alert/15 text-alert")}>
            {delta >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}{delta > 0 ? "+" : ""}{formatPercent(delta)}
          </span>
        )}
      </div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={channels.map((ch) => `${ch.label} ${formatCents(byChannel[ch.key])}`).join(", ")}>
        {cents > 0 ? channels.map((ch) => byChannel[ch.key] > 0 && (
          <span key={ch.key} style={{ width: `${(byChannel[ch.key] / cents) * 100}%`, background: ch.color }} />
        )) : <span className="w-full bg-muted" />}
      </div>
      <ul className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
        {channels.map((ch) => (
          <li key={ch.key} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-muted-foreground"><span className="size-2 rounded-sm" style={{ background: ch.color }} />{ch.label}</span>
            <span className="tabular">{formatCents(byChannel[ch.key])}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </GlassCard>
  );
}

function ChartTooltip({ active, payload, label, title, unit = "euros" }: {
  active?: boolean; payload?: { name?: string; value?: number; color?: string; dataKey?: string | number; payload?: Record<string, unknown> }[]; label?: string | number;
  title: (l: string) => string; unit?: "euros" | "couverts";
}) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((s, x) => s + (Number(x.value) || 0), 0);
  const fmt = (v: number) => (unit === "euros" ? formatCents(v) : `${formatNumber(v)} couv.`);
  return (
    <div className="glass-strong min-w-44 rounded-xl px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-semibold first-letter:uppercase">{title(String(label))}</p>
      {[...payload].reverse().map((x) => (
        <p key={String(x.dataKey)} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground"><span className="size-2 rounded-sm" style={{ background: x.color }} />{x.name}</span>
          <span className="tabular">{fmt(Number(x.value) || 0)}</span>
        </p>
      ))}
      {payload.length > 1 && <p className="mt-1 flex justify-between border-t border-glass-border pt-1 font-medium"><span>Total</span><span className="tabular">{fmt(total)}</span></p>}
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => <li key={i.label} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: i.color }} />{i.label}</li>)}
    </ul>
  );
}

function RevenueChart({ data }: { data: DashboardData }) {
  const [view, setView] = React.useState<"jours" | "mois">("jours");
  type Row = { key: string } & Record<Channel | "total", number>;
  const rows: Row[] = view === "jours" ? data.daily : data.monthly;
  const visible = data.channels.filter((ch) => rows.some((r) => r[ch.key] > 0));
  return (
    <GlassCard className="min-w-0 md:col-span-2">
      <GlassCardHeader
        title="Chiffre d'affaires par canal"
        description={view === "jours" ? "30 derniers jours, TTC" : "12 derniers mois, TTC"}
        icon={LineChart}
        accent="brand"
        action={
          <div className="inline-flex rounded-lg bg-muted/50 p-0.5 text-xs">
            {(["jours", "mois"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} className={cn("rounded-md px-2.5 py-1", view === v ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}>
                {v === "jours" ? "30 jours" : "12 mois"}
              </button>
            ))}
          </div>
        }
      />
      <Legend items={visible} />
      <div className="mt-3 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap={view === "jours" ? "18%" : "28%"}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="key" tickFormatter={view === "jours" ? dayLabel : monthLabel} tick={AXIS} tickLine={false} axisLine={false} interval={view === "jours" ? 3 : 0} />
            <YAxis tickFormatter={eurAxis} tick={AXIS} tickLine={false} axisLine={false} width={52} />
            <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.4 }} content={<ChartTooltip title={(l) => (view === "jours" ? new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${l}T12:00:00Z`)) : new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${l}-15T12:00:00Z`)))} />} />
            {visible.map((ch, i) => (
              <Bar key={ch.key} dataKey={ch.key} name={ch.label} stackId="ca" fill={ch.color} stroke="var(--background)" strokeWidth={1} radius={i === visible.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={view === "jours" ? 18 : 36} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">Voir les données</summary>
        <div className="mt-2 max-h-56 overflow-auto">
          <table className="w-full tabular">
            <thead><tr className="text-left"><th className="py-1 font-medium">{view === "jours" ? "Jour" : "Mois"}</th>{visible.map((ch) => <th key={ch.key} className="py-1 text-right font-medium">{ch.label}</th>)}<th className="py-1 text-right font-medium">Total</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.key} className="border-t border-glass-border"><td className="py-1">{view === "jours" ? dayLabel(r.key) : monthLabel(r.key)}</td>{visible.map((ch) => <td key={ch.key} className="py-1 text-right">{formatCents(r[ch.key])}</td>)}<td className="py-1 text-right text-foreground">{formatCents(r.total)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </GlassCard>
  );
}

function CoversChart({ data }: { data: DashboardData }) {
  const series = [{ key: "midi", label: "Midi", color: "var(--series-1)" }, { key: "soir", label: "Soir", color: "var(--series-2)" }];
  return (
    <GlassCard className="min-w-0 md:col-span-2">
      <GlassCardHeader title="Couverts par service" description="30 derniers jours" icon={Users} accent="salle" />
      <Legend items={series} />
      <div className="mt-3 h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data.daily} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="key" tickFormatter={dayLabel} tick={AXIS} tickLine={false} axisLine={false} interval={3} />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
            <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.4 }} content={<ChartTooltip unit="couverts" title={(l) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${l}T12:00:00Z`))} />} />
            {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} stackId="c" fill={s.color} stroke="var(--background)" strokeWidth={1} radius={i === 1 ? [4, 4, 0, 0] : 0} maxBarSize={18} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </GlassCard>
  );
}

// ================================================================== Alertes & fil d'activité
const TYPE_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  reservation: CalendarCheck, emporter: ShoppingBag, precommande: Scale, encaissement: CreditCard, avis: Star, stock: Package, haccp: Flame,
};

function AlertsPanel({ alerts }: { alerts: DashboardData["alerts"] }) {
  return (
    <GlassCard>
      <GlassCardHeader title="Alertes" description={alerts.length ? `${alerts.length} point${alerts.length > 1 ? "s" : ""} à traiter` : "Rien à signaler"} icon={AlertTriangle} accent="alert" />
      {alerts.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Tout est en ordre.</p>
      ) : (
        <ul className="space-y-2.5">
          {alerts.map((a) => (
            <li key={a.id}>
              <Link href={a.link} className="flex items-start gap-2 rounded-lg p-1.5 text-sm transition-colors hover:bg-muted/40">
                <StatusBadge tone={a.tone} label={a.label} pulse={a.tone === "alert"} className="shrink-0" />
                <span>{a.message}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-muted-foreground">DLC, températures HACCP, avis et effectifs s’ajouteront avec leurs modules.</p>
    </GlassCard>
  );
}

function FeedPanel({ feed }: { feed: DashboardData["feed"] }) {
  const [now, setNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return (
    <GlassCard>
      <GlassCardHeader title="En direct" description="Activité du restaurant" icon={Activity} accent="brand"
        action={<span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" /><span className="relative inline-flex size-2.5 rounded-full bg-ok" /></span>} />
      <ul className="max-h-[22rem] space-y-1 overflow-y-auto pr-1">
        {feed.map((f, i) => {
          const Icon = TYPE_ICON[f.type] ?? Bell;
          return (
            <motion.li key={f.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}>
              <Link href={f.link ?? "#"} className="flex items-start gap-2.5 rounded-lg p-1.5 text-sm transition-colors hover:bg-muted/40">
                <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg", f.severity === "success" ? "bg-ok/15 text-ok" : f.severity === "warning" ? "bg-warn/15 text-warn" : f.severity === "alert" ? "bg-alert/15 text-alert" : "bg-brand/15 text-brand")}>
                  <Icon className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug">{f.message}</span>
                  <span className="text-xs text-muted-foreground">{now ? formatRelative(f.at, new Date(now)) : " "}</span>
                </span>
              </Link>
            </motion.li>
          );
        })}
        {feed.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Pas encore d’activité.</li>}
      </ul>
    </GlassCard>
  );
}

// ================================================================== Fréquentation
function HeatmapCard({ heatmap }: { heatmap: DashboardData["heatmap"] }) {
  const [hover, setHover] = React.useState<{ d: number; h: number } | null>(null);
  return (
    <GlassCard className="min-w-0 md:col-span-2">
      <GlassCardHeader title="Fréquentation" description="Couverts moyens par jour et heure d'arrivée · 8 dernières semaines" icon={Grid3x3} accent="salle" />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th className="w-10" />
              {heatmap.hours.map((h) => <th key={h} className="font-normal text-muted-foreground">{h} h</th>)}
            </tr>
          </thead>
          <tbody>
            {heatmap.grid.map((row, di) => (
              <tr key={di}>
                <th className="pr-1 text-left font-normal text-muted-foreground">{WEEKDAYS[di]}</th>
                {row.map((v, hi) => {
                  const ratio = v / heatmap.max;
                  const on = hover?.d === di && hover?.h === hi;
                  return (
                    <td
                      key={hi}
                      onMouseEnter={() => setHover({ d: di, h: hi })}
                      onMouseLeave={() => setHover(null)}
                      className={cn("relative h-9 rounded-md text-center tabular transition-shadow", on && "ring-2 ring-foreground/60")}
                      style={{ background: v ? `color-mix(in oklab, var(--series-1) ${Math.round(12 + ratio * 80)}%, transparent)` : "var(--muted)" }}
                      aria-label={`${WEEKDAYS[di]} ${heatmap.hours[hi]} h : ${v} couverts en moyenne`}
                    >
                      <span className={cn(ratio > 0.55 ? "font-semibold text-white" : "text-muted-foreground", !v && "opacity-0")}>{Math.round(v)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        <span>Calme</span>
        <span className="h-2 w-32 rounded-full" style={{ background: "linear-gradient(90deg, color-mix(in oklab, var(--series-1) 12%, transparent), var(--series-1))" }} />
        <span>Rush</span>
        {hover && <span className="ml-auto text-foreground">{WEEKDAYS[hover.d]} {heatmap.hours[hover.h]} h : <strong className="tabular">{heatmap.grid[hover.d][hover.h]}</strong> couverts en moyenne</span>}
      </div>
    </GlassCard>
  );
}

// ================================================================== Moyens de paiement
const PAY_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];

function PaymentsCard({ payments }: { payments: DashboardData["payments"] }) {
  const total = payments.reduce((s, x) => s + x.cents, 0);
  const main = payments.slice(0, 4);
  const others = payments.slice(4).reduce((s, x) => s + x.cents, 0);
  const rows = [
    ...main.map((x, i) => ({ label: PAYMENT_LABELS[x.method as PaymentMethod] ?? x.method, cents: x.cents, color: PAY_COLORS[i] })),
    ...(others ? [{ label: "Autres", cents: others, color: "var(--muted-foreground)" }] : []),
  ];
  const [active, setActive] = React.useState<number | null>(null);
  return (
    <GlassCard>
      <GlassCardHeader title="Moyens de paiement" description="Sur la période · issus des Z de caisse" icon={CreditCard} accent="brand" />
      <div className="relative mx-auto h-44 w-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={rows} dataKey="cents" nameKey="label" innerRadius="64%" outerRadius="96%" paddingAngle={2} stroke="var(--background)" strokeWidth={2}
              onMouseEnter={(_, i) => setActive(i)} onMouseLeave={() => setActive(null)} isAnimationActive>
              {rows.map((r, i) => <Cell key={r.label} fill={r.color} opacity={active == null || active === i ? 1 : 0.4} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="font-serif text-lg font-semibold tabular">{active != null ? formatPercent(rows[active].cents / Math.max(1, total)) : eur(total)}</p>
            <p className="text-[11px] text-muted-foreground">{active != null ? rows[active].label : "encaissé"}</p>
          </div>
        </div>
      </div>
      <ul className="mt-3 space-y-1 text-xs">
        {rows.map((r, i) => (
          <li key={r.label} className="flex items-center justify-between gap-2" onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}>
            <span className="flex items-center gap-1.5 text-muted-foreground"><span className="size-2.5 rounded-sm" style={{ background: r.color }} />{r.label}</span>
            <span className="tabular">{formatCents(r.cents)} <span className="text-muted-foreground">· {formatPercent(r.cents / Math.max(1, total))}</span></span>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

// ================================================================== Ventes
function HBarList({ rows, max, color, valueLabel }: { rows: { label: string; quantity: number; revenueCents: number }[]; max: number; color: string; valueLabel?: (r: { quantity: number; revenueCents: number }) => string }) {
  return (
    <ol className="space-y-2">
      {rows.map((r, i) => (
        <li key={r.label} className="group text-sm" title={`${r.label} : ${formatNumber(r.quantity)} vendus · ${formatCents(r.revenueCents)}`}>
          <div className="mb-0.5 flex items-baseline justify-between gap-2">
            <span className="truncate"><span className="mr-1.5 text-xs text-muted-foreground tabular">{i + 1}.</span>{r.label}</span>
            <span className="shrink-0 text-xs tabular">{valueLabel ? valueLabel(r) : formatNumber(r.quantity)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted/60">
            <motion.div initial={{ width: 0 }} animate={{ width: `${(r.quantity / Math.max(1, max)) * 100}%` }} transition={{ duration: 0.6, delay: i * 0.03 }} className="h-full rounded-full group-hover:brightness-125" style={{ background: color }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function TopCard({ top }: { top: DashboardData["top"] }) {
  return (
    <GlassCard>
      <GlassCardHeader title="Top 10 des plats" description="À la carte, quantités vendues sur la période" icon={Trophy} accent="cuisine" />
      <HBarList rows={top} max={top[0]?.quantity ?? 1} color="var(--series-1)" valueLabel={(r) => `${formatNumber(r.quantity)} · ${eur(r.revenueCents)}`} />
    </GlassCard>
  );
}

function MenusCard({ menus, supplements }: { menus: DashboardData["menus"]; supplements: DashboardData["supplements"] }) {
  return (
    <GlassCard>
      <GlassCardHeader title="Menus et suppléments" description="Sur la période" icon={UtensilsCrossed} accent="brand" />
      <HBarList rows={menus} max={menus[0]?.quantity ?? 1} color="var(--series-2)" valueLabel={(r) => `${formatNumber(r.quantity)} · ${eur(r.revenueCents)}`} />
      <p className="mt-5 mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Suppléments vendus</p>
      <HBarList rows={supplements} max={supplements[0]?.quantity ?? 1} color="var(--series-3)" valueLabel={(r) => `${formatNumber(r.quantity)} · ${eur(r.revenueCents)}`} />
    </GlassCard>
  );
}

function SuggestionsCard({ suggestions }: { suggestions: DashboardData["suggestions"] }) {
  const max = Math.max(1, ...suggestions.map((s) => s.dishes + s.formules));
  return (
    <GlassCard>
      <GlassCardHeader title="Suggestions du chef" description="Semaine par semaine (mer. → ven. midi)" icon={Sparkles} accent="cuisine" />
      <Legend items={[{ label: "Plats à l'unité", color: "var(--series-1)" }, { label: "En formule", color: "var(--series-3)" }]} />
      <div className="mt-3 flex h-40 items-end gap-1.5">
        {suggestions.map((s) => (
          <div key={s.key} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className="flex w-full max-w-7 flex-col-reverse gap-px overflow-hidden rounded-t-[4px]" style={{ height: `${((s.dishes + s.formules) / max) * 100}%` }}>
              <span style={{ flex: s.dishes, background: "var(--series-1)" }} />
              <span style={{ flex: s.formules, background: "var(--series-3)" }} />
            </div>
            <span className={cn("text-[10px] tabular", s.current ? "font-semibold text-foreground" : "text-muted-foreground")}>{s.label}</span>
            <div className="glass-strong pointer-events-none absolute bottom-full z-10 mb-1 hidden w-52 rounded-xl px-3 py-2 text-xs shadow-xl group-hover:block">
              <p className="font-semibold">{s.title}</p>
              <p className="flex justify-between"><span className="text-muted-foreground">Plats à l’unité</span><span className="tabular">{s.dishes}</span></p>
              <p className="flex justify-between"><span className="text-muted-foreground">Formules</span><span className="tabular">{s.formules}</span></p>
              <p className="flex justify-between"><span className="text-muted-foreground">CA</span><span className="tabular">{formatCents(s.revenueCents)}</span></p>
              <p className="flex justify-between"><span className="text-muted-foreground">Taux de prise</span><span className="tabular">{formatPercent(s.takeRate)}</span></p>
              {s.best && <p className="mt-1 text-muted-foreground">Meilleure vente : <span className="text-foreground">{s.best}</span></p>}
            </div>
          </div>
        ))}
      </div>
      {suggestions.length > 0 && (() => {
        const last = suggestions.filter((s) => !s.current).at(-1);
        return last ? <p className="mt-3 text-xs text-muted-foreground">Semaine du {last.label} : {formatPercent(last.takeRate)} des couverts du midi ont pris une suggestion. Meilleure vente : {last.best.toLowerCase()}.</p> : null;
      })()}
    </GlassCard>
  );
}

// ================================================================== Menu engineering
function EngineeringCard({ engineering }: { engineering: DashboardData["engineering"] }) {
  const classes = Object.keys(ENGINEERING_META) as EngineeringClass[];
  const pts = engineering.rows.map((r) => ({ ...r, x: r.share * 100, y: r.unitMarginCents / 100 }));
  return (
    <GlassCard className="min-w-0 md:col-span-2 xl:col-span-3">
      <GlassCardHeader title="Menu engineering" description="Plats à la carte : popularité × marge unitaire HT (méthode Kasavana & Smith)" icon={BadgePercent} accent="ok" />
      <div className="grid gap-5 lg:grid-cols-[1fr_18rem]">
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
              <CartesianGrid stroke="var(--border)" />
              <XAxis type="number" dataKey="x" name="Part des ventes" unit=" %" domain={[0, (max: number) => Math.ceil(max + 2)]} tick={AXIS} tickLine={false} axisLine={false}
                label={{ value: "Popularité (part des ventes)", position: "insideBottom", offset: -8, fontSize: 11, fill: "var(--muted-foreground)" }} />
              <YAxis type="number" dataKey="y" name="Marge" unit=" €" domain={[(min: number) => Math.max(0, Math.floor(min - 2)), (max: number) => Math.ceil(max + 1)]} tick={AXIS} tickLine={false} axisLine={false} width={48} />
              <ZAxis range={[90, 90]} />
              <ReferenceLine x={engineering.popularityThreshold * 100} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
              <ReferenceLine y={engineering.marginThreshold / 100} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
              <Tooltip
                cursor={{ strokeDasharray: "3 3" }}
                content={({ active, payload }) => {
                  const r = active && payload?.[0]?.payload as (typeof pts)[number] | undefined;
                  if (!r) return null;
                  return (
                    <div className="glass-strong rounded-xl px-3 py-2 text-xs shadow-xl">
                      <p className="font-semibold">{r.label}</p>
                      <p className="text-muted-foreground">{ENGINEERING_META[r.cls].label}</p>
                      <p>{formatNumber(r.quantity)} vendus · {formatPercent(r.share)} des plats</p>
                      <p>Marge unitaire HT : {formatCents(r.unitMarginCents)}</p>
                    </div>
                  );
                }}
              />
              {classes.map((cls) => (
                <Scatter key={cls} name={ENGINEERING_META[cls].label} data={pts.filter((p) => p.cls === cls)} fill={ENGINEERING_META[cls].color} stroke="var(--background)" strokeWidth={2} />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <ul className="space-y-3">
          {classes.map((cls) => {
            const list = engineering.rows.filter((r) => r.cls === cls).sort((a, b) => b.quantity - a.quantity);
            return (
              <li key={cls} className="text-sm">
                <p className="flex items-center gap-2 font-medium">
                  <span className="size-2.5 rounded-full" style={{ background: ENGINEERING_META[cls].color }} />
                  {ENGINEERING_META[cls].label} <span className="text-xs text-muted-foreground tabular">{list.length}</span>
                </p>
                <p className="text-xs text-muted-foreground">{ENGINEERING_META[cls].advice}</p>
                {list.length > 0 && <p className="mt-0.5 text-xs">{list.slice(0, 3).map((r) => r.label).join(" · ")}{list.length > 3 ? "…" : ""}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    </GlassCard>
  );
}

