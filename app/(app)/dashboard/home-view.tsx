"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { toast } from "sonner";
import {
  ArrowRight, BarChart3, CalendarCheck, Check, ChevronDown, Euro, FileWarning, Loader2, Mail, MessageSquareQuote, Percent, Send,
  ShoppingBag, Sparkles, Star, Truck, Users, Wand2, Zap, type LucideIcon,
} from "lucide-react";
import { GlassCard, KpiCard } from "@/components/glass";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { TodayActions } from "@/lib/data/today-actions";
import { formatCents, formatDate, formatEuros, formatNumber, formatPercent, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  confirmReservationsAction, draftSupplierEmailAction, publishRepliesAction, reconcileClosingsAction, remindInvoicesAction, sendSupplierOrdersAction,
} from "./actions";

export interface HomeData {
  firstName: string;
  role: string;
  today: string;
  kpis: {
    dayCents: number; dayPartial: boolean; dayDelta: number | null;
    tonightCovers: number; tonightResas: number;
    monthCents: number; monthDelta: number | null;
    foodCost: number | null; foodCostTarget: number;
    takeaway: number; takeawayCents: number;
  };
  daily: { key: string; total: number }[];
  top: { label: string; quantity: number; revenueCents: number }[];
  actions: TodayActions;
}

type Key = "orders" | "reservations" | "invoices" | "reviews" | "closings";

const longDate = (iso: string) => {
  const s = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const hello = () => {
  const h = new Date().getHours();
  return h < 5 || h >= 18 ? "Bonsoir" : "Bonjour";
};

export function HomeView({ data }: { data: HomeData }) {
  const router = useRouter();
  const a = data.actions;
  const isGerant = data.role === "gerant";
  const [done, setDone] = React.useState<Set<Key>>(new Set());
  const [busy, setBusy] = React.useState<Key | "all" | null>(null);
  const [ordersOpen, setOrdersOpen] = React.useState(false);
  const [greeting, setGreeting] = React.useState("Bonjour");
  React.useEffect(() => setGreeting(hello()), []);

  const rows: { key: Key; count: number; visible: boolean }[] = [
    { key: "orders", count: a.orders.length, visible: true },
    { key: "reservations", count: a.reservations.length, visible: true },
    { key: "reviews", count: a.reviews.length, visible: true },
    { key: "invoices", count: a.invoices.length, visible: isGerant },
    { key: "closings", count: a.closings.length, visible: isGerant },
  ];
  const active = rows.filter((r) => r.visible && r.count > 0);
  // Les actions déjà faites disparaissent des données après rafraîchissement : on les garde dans le compteur
  const gone = [...done].filter((k) => !active.some((r) => r.key === k)).length;
  const total = active.length + gone;
  const completed = active.filter((r) => done.has(r.key)).length + gone;
  const remaining = total - completed;

  const markDone = (k: Key) => setDone((s) => new Set(s).add(k));

  async function run(k: Key, silent = false): Promise<boolean> {
    let res: { ok: boolean; error?: string; data?: number };
    if (k === "orders") res = await sendSupplierOrdersAction(a.orders.map((o) => ({ supplierId: o.supplierId, subject: o.draft.subject, body: o.draft.body, source: "modele" as const })));
    else if (k === "reservations") res = await confirmReservationsAction(a.reservations.map((r) => r.id));
    else if (k === "invoices") res = await remindInvoicesAction(a.invoices.map((i) => i.id));
    else if (k === "reviews") res = await publishRepliesAction(a.reviews.map((r) => ({ id: r.id, reply: r.reply })));
    else res = await reconcileClosingsAction(a.closings.map((c) => c.date));
    if (!res.ok) {
      toast.error(res.error ?? "Erreur");
      return false;
    }
    markDone(k);
    if (!silent) toast.success(SUCCESS[k](res.data ?? 0));
    return true;
  }

  async function runOne(k: Key) {
    setBusy(k);
    await run(k);
    setBusy(null);
  }

  async function runAll() {
    setBusy("all");
    let n = 0;
    for (const r of active) if (!done.has(r.key) && (await run(r.key, true))) n++;
    setBusy(null);
    if (n) toast.success("Tout est validé", { description: `${n} action${n > 1 ? "s" : ""} traitée${n > 1 ? "s" : ""} en un clic.` });
  }

  // Rafraîchit les données une fois les animations jouées
  React.useEffect(() => {
    if (!done.size || busy) return;
    const t = setTimeout(() => router.refresh(), 2500);
    return () => clearTimeout(t);
  }, [done, busy, router]);

  const k = data.kpis;

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-widest text-brand uppercase">{longDate(data.today)}</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold sm:text-4xl">{greeting} {data.firstName}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {total === 0 || remaining === 0 ? "Tout est à jour. Bon service !" : `${remaining} point${remaining > 1 ? "s" : ""} à valider aujourd’hui — un clic suffit.`}
          </p>
        </div>
        <Button variant="outline" nativeButton={false} render={<Link href="/dashboard?vue=analyse" />}>
          <BarChart3 className="size-4" /> Analyse détaillée
        </Button>
      </motion.div>

      {/* Les 4 chiffres clés */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard label={k.dayPartial ? "CA aujourd’hui" : "CA du jour"} value={k.dayCents / 100} format={(v) => formatEuros(v)} icon={Euro} accent="brand" delta={k.dayDelta}
          hint={k.dayPartial ? "Journée en cours" : "vs même jour la semaine dernière"} />
        <KpiCard label="Couverts réservés" value={k.tonightCovers} format={(v) => formatNumber(Math.round(v))} icon={Users} accent="salle"
          hint={`${k.tonightResas} réservation${k.tonightResas > 1 ? "s" : ""} aujourd’hui`} onClick={() => router.push("/reservations")} />
        <KpiCard label="CA du mois" value={k.monthCents / 100} format={(v) => formatEuros(v, { compact: v >= 10_000 })} icon={BarChart3} accent="emporter" delta={k.monthDelta}
          hint="vs 4 semaines plus tôt" />
        <KpiCard label="Food cost" value={k.foodCost ?? 0} format={(v) => formatPercent(v)} icon={Percent} accent="cuisine" higherIsBetter={false}
          target={{ value: k.foodCostTarget, label: "Objectif" }} />
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        {/* Centre d'actions */}
        <GlassCard strong padding="none" className="overflow-hidden xl:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/50 p-5">
            <div className="flex items-center gap-4">
              <ProgressRing value={total ? completed / total : 1} />
              <div>
                <h2 className="font-serif text-xl font-semibold">À faire en 1 clic</h2>
                <p className="text-sm text-muted-foreground">
                  {total === 0 ? "Aucune action en attente" : `${completed} / ${total} validé${completed > 1 ? "s" : ""}`}
                  {a.ai && <span className="ml-2 inline-flex items-center gap-1 text-brand"><Sparkles className="size-3" /> IA active</span>}
                </p>
              </div>
            </div>
            {remaining > 0 && (
              <Button onClick={runAll} disabled={!!busy} className="gap-2 shadow-[0_0_30px_-8px_var(--brand)]">
                {busy === "all" ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />} Tout valider
              </Button>
            )}
          </div>

          {active.length === 0 ? (
            <AllClear />
          ) : (
            <ul className="divide-y divide-border/40">
              {a.orders.length > 0 && (
                <ActionRow icon={Truck} accent="text-cuisine bg-cuisine/15" done={done.has("orders")} busy={busy === "orders" || busy === "all"}
                  title={`Commander chez ${a.orders.length} fournisseur${a.orders.length > 1 ? "s" : ""}`}
                  subtitle={`${a.orders.reduce((n, o) => n + o.lines.length, 0)} articles sous le seuil · ${formatCents(a.orders.reduce((n, o) => n + o.totalCents, 0))} HT · emails pré-rédigés`}
                  cta="Voir et envoyer" ctaIcon={Mail} onCta={() => setOrdersOpen(true)}
                  details={a.orders.map((o) => (
                    <div key={o.supplierId} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate"><span className="font-medium">{o.supplierName}</span> <span className="text-muted-foreground">· {o.lines.map((l) => l.label).slice(0, 3).join(", ")}{o.lines.length > 3 ? "…" : ""}</span></span>
                      <span className="shrink-0 tabular text-muted-foreground">{formatCents(o.totalCents)}</span>
                    </div>
                  ))} />
              )}
              {a.reservations.length > 0 && (
                <ActionRow icon={CalendarCheck} accent="text-salle bg-salle/15" done={done.has("reservations")} busy={busy === "reservations" || busy === "all"}
                  title={`Confirmer ${a.reservations.length} réservation${a.reservations.length > 1 ? "s" : ""}`}
                  subtitle={`${a.reservations.reduce((n, r) => n + r.partySize, 0)} couverts en attente de confirmation`}
                  cta="Confirmer tout" ctaIcon={Check} onCta={() => runOne("reservations")}
                  details={a.reservations.map((r) => (
                    <div key={r.id} className="flex justify-between gap-3 text-sm">
                      <span className="truncate font-medium">{r.guestName}</span>
                      <span className="shrink-0 tabular text-muted-foreground">{formatDate(r.startsAt)} · {formatTime(r.startsAt)} · {r.partySize} pers.</span>
                    </div>
                  ))} />
              )}
              {a.reviews.length > 0 && (
                <ActionRow icon={MessageSquareQuote} accent="text-brand bg-brand/15" done={done.has("reviews")} busy={busy === "reviews" || busy === "all"}
                  title={`Répondre à ${a.reviews.length} avis client${a.reviews.length > 1 ? "s" : ""}`}
                  subtitle="Réponses personnalisées déjà rédigées"
                  cta="Publier les réponses" ctaIcon={Send} onCta={() => runOne("reviews")}
                  details={a.reviews.map((r) => (
                    <div key={r.id} className="space-y-1.5 rounded-lg bg-muted/30 p-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{r.author} <span className="font-normal text-muted-foreground">· {r.platform}</span></span>
                        <Stars n={r.rating} />
                      </div>
                      <p className="line-clamp-2 text-muted-foreground italic">« {r.content} »</p>
                      <p className="border-l-2 border-brand/50 pl-2.5 text-foreground/90">{r.reply}</p>
                    </div>
                  ))} />
              )}
              {isGerant && a.invoices.length > 0 && (
                <ActionRow icon={FileWarning} accent="text-alert bg-alert/15" done={done.has("invoices")} busy={busy === "invoices" || busy === "all"}
                  title={`Relancer ${a.invoices.length} facture${a.invoices.length > 1 ? "s" : ""} impayée${a.invoices.length > 1 ? "s" : ""}`}
                  subtitle={`${formatCents(a.invoices.reduce((n, i) => n + i.amountCents, 0))} TTC en retard de paiement`}
                  cta="Relancer" ctaIcon={Send} onCta={() => runOne("invoices")}
                  details={a.invoices.map((i) => (
                    <div key={i.id} className="flex justify-between gap-3 text-sm">
                      <span className="truncate"><span className="font-medium">{i.customer}</span> <span className="text-muted-foreground">· {i.number}</span></span>
                      <span className="shrink-0 tabular text-muted-foreground">{formatCents(i.amountCents)} · échue le {i.dueDate ? formatDate(i.dueDate) : "—"}</span>
                    </div>
                  ))} />
              )}
              {isGerant && a.closings.length > 0 && (
                <ActionRow icon={ShoppingBag} accent="text-ok bg-ok/15" done={done.has("closings")} busy={busy === "closings" || busy === "all"}
                  title={`Valider ${a.closings.length} clôture${a.closings.length > 1 ? "s" : ""} de caisse`}
                  subtitle="Aucun écart détecté entre le Z et les encaissements"
                  cta="Valider" ctaIcon={Check} onCta={() => runOne("closings")}
                  details={a.closings.map((c) => (
                    <div key={c.date} className="flex justify-between gap-3 text-sm">
                      <span><span className="font-medium">{formatDate(c.date)}</span> <span className="text-muted-foreground">· {c.zNumber}</span></span>
                      <span className="tabular text-muted-foreground">{formatCents(c.ttcCents)} · écart 0,00 €</span>
                    </div>
                  ))} />
              )}
            </ul>
          )}
        </GlassCard>

        {/* Tendance & meilleures ventes */}
        <div className="space-y-6 xl:col-span-2">
          <GlassCard>
            <div className="mb-3 flex items-baseline justify-between">
              <h3 className="font-semibold">Chiffre d’affaires · 30 jours</h3>
              <span className="text-sm tabular text-muted-foreground">{formatCents(data.daily.reduce((n, x) => n + x.total, 0))}</span>
            </div>
            <div className="h-40">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.daily} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="home-ca" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="var(--brand)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="key" hide />
                  <Tooltip
                    cursor={{ stroke: "var(--brand)", strokeOpacity: 0.4 }}
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                    labelFormatter={(l) => formatDate(String(l))}
                    formatter={(v) => [formatCents(Number(v)), "CA"]}
                  />
                  <Area type="monotone" dataKey="total" stroke="var(--brand)" strokeWidth={2} fill="url(#home-ca)" animationDuration={1200} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </GlassCard>

          <GlassCard>
            <h3 className="mb-3 font-semibold">Plats les plus vendus · 30 jours</h3>
            <ol className="space-y-2.5">
              {data.top.map((t, i) => {
                const max = data.top[0]?.quantity || 1;
                return (
                  <li key={t.label} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate"><span className="mr-2 tabular text-muted-foreground">{i + 1}</span>{t.label}</span>
                      <span className="shrink-0 tabular text-muted-foreground">{formatNumber(t.quantity)}</span>
                    </div>
                    <div className="h-1 overflow-hidden rounded-full bg-muted">
                      <motion.div className="h-full rounded-full bg-brand/70" initial={{ width: 0 }} animate={{ width: `${(t.quantity / max) * 100}%` }} transition={{ duration: 0.9, delay: 0.1 * i }} />
                    </div>
                  </li>
                );
              })}
            </ol>
            <Link href="/dashboard?vue=analyse" className="mt-4 inline-flex items-center gap-1 text-sm text-brand hover:underline">
              Toute l’analyse <ArrowRight className="size-3.5" />
            </Link>
          </GlassCard>
        </div>
      </div>

      <OrdersDialog open={ordersOpen} onOpenChange={setOrdersOpen} orders={a.orders} ai={a.ai} onSent={() => markDone("orders")} />
    </div>
  );
}

const SUCCESS: Record<Key, (n: number) => string> = {
  orders: (n) => `${n} commande${n > 1 ? "s" : ""} envoyée${n > 1 ? "s" : ""} aux fournisseurs`,
  reservations: (n) => `${n} réservation${n > 1 ? "s" : ""} confirmée${n > 1 ? "s" : ""} — les clients sont prévenus`,
  invoices: (n) => `${n} relance${n > 1 ? "s" : ""} envoyée${n > 1 ? "s" : ""}`,
  reviews: (n) => `${n} réponse${n > 1 ? "s" : ""} publiée${n > 1 ? "s" : ""}`,
  closings: (n) => `${n} clôture${n > 1 ? "s" : ""} validée${n > 1 ? "s" : ""}`,
};

// ------------------------------------------------------------------ Ligne d'action
function ActionRow({
  icon: Icon, accent, title, subtitle, cta, ctaIcon: CtaIcon, onCta, details, done, busy,
}: {
  icon: LucideIcon; accent: string; title: string; subtitle: string; cta: string; ctaIcon: LucideIcon; onCta: () => void; details: React.ReactNode[]; done: boolean; busy: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <li className="relative">
      <div className="flex items-center gap-4 p-4 sm:px-5">
        <div className="relative grid size-11 shrink-0 place-items-center">
          <AnimatePresence mode="wait" initial={false}>
            {done ? (
              <motion.span key="ok" initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 420, damping: 18 }}
                className="grid size-11 place-items-center rounded-xl bg-ok text-background">
                <Check className="size-5" strokeWidth={3} />
              </motion.span>
            ) : (
              <motion.span key="ic" exit={{ scale: 0 }} className={cn("grid size-11 place-items-center rounded-xl", accent)}>
                <Icon className="size-5" />
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <button type="button" onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 text-left">
          <p className={cn("font-medium transition-colors", done && "text-muted-foreground line-through decoration-ok/60")}>{title}</p>
          <p className="truncate text-sm text-muted-foreground">{done ? "Fait" : subtitle}</p>
        </button>
        <button type="button" aria-label="Détails" onClick={() => setOpen((o) => !o)} className="hidden rounded-lg p-1.5 text-muted-foreground hover:bg-muted/50 sm:block">
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
        {!done && (
          <Button size="sm" onClick={onCta} disabled={busy} className="shrink-0 gap-1.5">
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <CtaIcon className="size-3.5" />}
            <span className="hidden sm:inline">{cta}</span>
          </Button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="space-y-2 px-5 pb-4 sm:pl-20">{details}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function ProgressRing({ value }: { value: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-14 place-items-center">
      <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90">
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--muted)" strokeWidth="5" />
        <motion.circle cx="28" cy="28" r={r} fill="none" stroke={value >= 1 ? "var(--ok)" : "var(--brand)"} strokeWidth="5" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value) }} transition={{ duration: 0.8, ease: "easeOut" }} />
      </svg>
      <span className="text-xs font-semibold tabular">{Math.round(value * 100)}%</span>
    </div>
  );
}

function AllClear() {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 15 }}
        className="grid size-16 place-items-center rounded-full bg-ok/15 text-ok shadow-[0_0_50px_-10px_var(--ok)]">
        <Check className="size-8" strokeWidth={2.5} />
      </motion.span>
      <p className="font-serif text-lg font-semibold">Tout est à jour</p>
      <p className="max-w-sm text-sm text-muted-foreground">Commandes, réservations, avis et factures : rien n’attend votre validation.</p>
    </div>
  );
}

function Stars({ n }: { n: number }) {
  return (
    <span className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn("size-3.5", i <= n ? "fill-brand text-brand" : "text-muted-foreground/40")} />)}
    </span>
  );
}

// ------------------------------------------------------------------ Emails fournisseurs
type MailDraft = { subject: string; body: string; source: "ia" | "modele" };

function OrdersDialog({
  open, onOpenChange, orders, ai, onSent,
}: { open: boolean; onOpenChange: (o: boolean) => void; orders: TodayActions["orders"]; ai: boolean; onSent: () => void }) {
  const [sel, setSel] = React.useState(0);
  const [mails, setMails] = React.useState<Record<string, MailDraft>>({});
  const [included, setIncluded] = React.useState<Set<string>>(new Set());
  const [writing, setWriting] = React.useState<string | null>(null);
  const [typed, setTyped] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const order = orders[sel];

  React.useEffect(() => {
    if (open) setIncluded(new Set(orders.map((o) => o.supplierId)));
  }, [open, orders]);

  const write = React.useCallback(async (supplierId: string) => {
    setWriting(supplierId);
    const res = await draftSupplierEmailAction(supplierId);
    setWriting(null);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Rédaction impossible" : res.error);
      return;
    }
    const m = res.data;
    setMails((x) => ({ ...x, [supplierId]: m }));
    // Effet machine à écrire
    setTyped("");
    const step = Math.max(3, Math.round(m.body.length / 60));
    for (let i = step; i < m.body.length + step; i += step) {
      await new Promise((r) => setTimeout(r, 16));
      setTyped(m.body.slice(0, i));
    }
    setTyped(null);
  }, []);

  // Rédaction automatique à l'ouverture de chaque fournisseur
  React.useEffect(() => {
    if (open && order && !mails[order.supplierId] && writing !== order.supplierId) void write(order.supplierId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uniquement au changement de fournisseur
  }, [open, order?.supplierId]);

  const current = order ? mails[order.supplierId] : undefined;
  const setCurrent = (patch: Partial<MailDraft>) => order && setMails((x) => ({ ...x, [order.supplierId]: { ...(x[order.supplierId] ?? { ...order.draft, source: "modele" }), ...patch } }));

  async function send() {
    const list = orders.filter((o) => included.has(o.supplierId)).map((o) => {
      const m = mails[o.supplierId] ?? { ...o.draft, source: "modele" as const };
      return { supplierId: o.supplierId, subject: m.subject, body: m.body, source: m.source };
    });
    if (!list.length) return;
    setSending(true);
    const res = await sendSupplierOrdersAction(list);
    setSending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(SUCCESS.orders(res.data ?? 0), { description: "Bons de commande créés dans Stocks & achats." });
    onSent();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif text-xl"><Wand2 className="size-5 text-brand" /> Commandes fournisseurs</DialogTitle>
          <DialogDescription>
            {ai ? "Emails rédigés par Claude à partir de vos stocks." : "Emails pré-rédigés à partir de vos stocks."} Relisez, modifiez si besoin, puis envoyez tout d’un coup.
          </DialogDescription>
        </DialogHeader>

        {order && (
          <div className="grid gap-4 md:grid-cols-[220px_1fr]">
            <ul className="space-y-1.5">
              {orders.map((o, i) => (
                <li key={o.supplierId}>
                  <button type="button" onClick={() => setSel(i)}
                    className={cn("relative w-full rounded-xl border p-3 text-left transition-colors", i === sel ? "border-brand/50 bg-brand/10" : "border-border/50 hover:bg-muted/40", !included.has(o.supplierId) && "opacity-50")}>
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-sm leading-tight font-medium">{o.supplierName}</span>
                      <input type="checkbox" aria-label={`Inclure ${o.supplierName}`} className="mt-0.5 accent-[var(--brand)]" checked={included.has(o.supplierId)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setIncluded((s) => { const n = new Set(s); if (e.target.checked) n.add(o.supplierId); else n.delete(o.supplierId); return n; })} />
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground tabular">{o.lines.length} article{o.lines.length > 1 ? "s" : ""} · {formatCents(o.totalCents)}</span>
                    {mails[o.supplierId] && <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-ok"><Check className="size-3" /> Prêt</span>}
                  </button>
                </li>
              ))}
            </ul>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-muted-foreground">À : <span className="text-foreground">{order.email ?? "email non renseigné"}</span></span>
                <Button size="sm" variant="outline" onClick={() => write(order.supplierId)} disabled={writing === order.supplierId} className="gap-1.5">
                  {writing === order.supplierId ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} Réécrire
                </Button>
              </div>
              {writing === order.supplierId ? (
                <div className="space-y-2.5 rounded-xl border border-border/50 p-4">
                  <p className="flex items-center gap-2 text-sm text-brand"><Sparkles className="size-4 animate-pulse" /> {ai ? "Claude rédige l’email…" : "Rédaction de l’email…"}</p>
                  {[90, 70, 95, 60, 80].map((w, i) => <div key={i} className="h-3 animate-pulse rounded bg-muted" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} />)}
                </div>
              ) : (
                <>
                  <Input value={current?.subject ?? order.draft.subject} onChange={(e) => setCurrent({ subject: e.target.value })} aria-label="Objet" className="font-medium" />
                  <Textarea value={typed ?? current?.body ?? order.draft.body} onChange={(e) => setCurrent({ body: e.target.value })} readOnly={typed != null} rows={13} aria-label="Message" className="text-sm leading-relaxed" />
                  {current && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      {current.source === "ia" ? <><Sparkles className="size-3 text-brand" /> Rédigé par Claude</> : <>Modèle intégré{!ai && " · ajoutez ANTHROPIC_API_KEY pour la rédaction par IA"}</>}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Plus tard</Button>
          <Button onClick={send} disabled={sending || !included.size || !!writing} className="gap-2">
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Envoyer {included.size} commande{included.size > 1 ? "s" : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
