"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  BellRing, CalendarCheck, GlassWater, Wine, Check, FileWarning, Loader2, Megaphone, MessageSquareQuote, Receipt, RotateCcw, Scale, Send, ShoppingBag, Sparkles, Truck,
  UtensilsCrossed, Zap, type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TodayActions } from "@/lib/data/today-actions";
import type { QuickTask, QuickTaskKind } from "@/lib/data/quick-tasks";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  confirmReservationsAction, publishRepliesAction, quickTaskAction, reconcileClosingsAction, remindInvoicesAction,
} from "@/app/(app)/dashboard/actions";
import { OrdersDialog } from "./orders-dialog";

/**
 * Bandeau d'actions en 1 clic affiché en haut d'une page : ce que la page peut régler tout de suite.
 * Ne s'affiche pas quand il n'y a rien à faire.
 */
export type QuickData = Partial<Pick<TodayActions, "orders" | "reservations" | "reviews" | "invoices" | "closings">> & { ai?: boolean; tasks?: QuickTask[] };

const TASK_LOOK: Record<QuickTaskKind, { icon: LucideIcon; tone: string }> = {
  "salle.fire": { icon: Send, tone: "text-cuisine bg-cuisine/15" },
  "salle.served": { icon: UtensilsCrossed, tone: "text-salle bg-salle/15" },
  "salle.reset": { icon: Sparkles, tone: "text-ok bg-ok/15" },
  "emporter.accept": { icon: ShoppingBag, tone: "text-emporter bg-emporter/15" },
  "emporter.ready": { icon: BellRing, tone: "text-ok bg-ok/15" },
  "precommande.confirm": { icon: Scale, tone: "text-brand bg-brand/15" },
  "carte.publish": { icon: Megaphone, tone: "text-brand bg-brand/15" },
  "carte.restore": { icon: RotateCcw, tone: "text-cuisine bg-cuisine/15" },
  "cave.reorder": { icon: Wine, tone: "text-cave bg-cave/15" },
  "cave.close": { icon: GlassWater, tone: "text-brand bg-brand/15" },
  "equipe.absences": { icon: CalendarCheck, tone: "text-salle bg-salle/15" },
  "equipe.publish": { icon: Megaphone, tone: "text-brand bg-brand/15" },
  "auto.retry": { icon: RotateCcw, tone: "text-alert bg-alert/15" },
};

type Key = "orders" | "reservations" | "reviews" | "invoices" | "closings" | QuickTaskKind;

const plural = (n: number, s: string, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;

export function QuickBar({ data, className }: { data: QuickData; className?: string }) {
  const router = useRouter();
  const [done, setDone] = React.useState<Set<Key>>(new Set());
  const [busy, setBusy] = React.useState<Key | null>(null);
  const [ordersOpen, setOrdersOpen] = React.useState(false);

  const items: { key: Key; icon: LucideIcon; tone: string; title: string; sub: string; cta: string; run: () => Promise<{ ok: boolean; error?: string }> | void }[] = [];
  const o = data.orders ?? [];
  if (o.length) items.push({
    key: "orders", icon: Truck, tone: "text-cuisine bg-cuisine/15",
    title: `Commander chez ${plural(o.length, "fournisseur")}`,
    sub: `${plural(o.reduce((n, x) => n + x.lines.length, 0), "article")} · ${formatCents(o.reduce((n, x) => n + x.totalCents, 0))} HT · emails prêts`,
    cta: "Voir les emails", run: () => setOrdersOpen(true),
  });
  const r = data.reservations ?? [];
  if (r.length) items.push({
    key: "reservations", icon: CalendarCheck, tone: "text-salle bg-salle/15",
    title: `Confirmer ${plural(r.length, "réservation")}`, sub: `${r.reduce((n, x) => n + x.partySize, 0)} couverts en attente`,
    cta: "Confirmer tout", run: () => confirmReservationsAction(r.map((x) => x.id)),
  });
  const v = data.reviews ?? [];
  if (v.length) items.push({
    key: "reviews", icon: MessageSquareQuote, tone: "text-brand bg-brand/15",
    title: `Répondre à ${plural(v.length, "avis", "avis")}`, sub: "Réponses personnalisées déjà rédigées",
    cta: "Publier", run: () => publishRepliesAction(v.map((x) => ({ id: x.id, reply: x.reply }))),
  });
  const inv = data.invoices ?? [];
  if (inv.length) items.push({
    key: "invoices", icon: FileWarning, tone: "text-alert bg-alert/15",
    title: `Relancer ${plural(inv.length, "facture")}`, sub: `${formatCents(inv.reduce((n, x) => n + x.amountCents, 0))} TTC en retard`,
    cta: "Relancer", run: () => remindInvoicesAction(inv.map((x) => x.id)),
  });
  const c = data.closings ?? [];
  if (c.length) items.push({
    key: "closings", icon: Receipt, tone: "text-ok bg-ok/15",
    title: `Valider ${plural(c.length, "clôture")}`, sub: "Aucun écart de caisse",
    cta: "Valider", run: () => reconcileClosingsAction(c.map((x) => x.date)),
  });

  for (const t of data.tasks ?? []) items.push({ key: t.kind, ...TASK_LOOK[t.kind], title: t.title, sub: t.sub, cta: t.cta, run: () => quickTaskAction(t.kind, t.ids) });

  const markDone = React.useCallback((k: Key) => {
    setDone((s) => new Set(s).add(k));
    setTimeout(() => router.refresh(), 1800);
  }, [router]);

  if (!items.length) return null;

  async function click(it: (typeof items)[number]) {
    const p = it.run();
    if (!p) return;
    setBusy(it.key);
    const res = await p;
    setBusy(null);
    if (!res.ok) toast.error(res.error ?? "Erreur");
    else {
      toast.success("C’est fait", { description: it.title });
      markDone(it.key);
    }
  }

  return (
    <>
      <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
        className={cn("glass mb-6 flex flex-col gap-2 rounded-2xl p-2 sm:flex-row sm:flex-wrap sm:items-stretch", className)}>
        <div className="hidden items-center gap-2 px-3 text-xs font-medium tracking-widest text-brand uppercase sm:flex">
          <Zap className="size-3.5" /> En 1 clic
        </div>
        <AnimatePresence initial={false}>
          {items.map((it) => {
            const isDone = done.has(it.key);
            const Icon = it.icon;
            return (
              <motion.div key={it.key} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-xl bg-background/30 p-2.5 sm:min-w-[280px]">
                <AnimatePresence mode="wait" initial={false}>
                  {isDone ? (
                    <motion.span key="ok" initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 420, damping: 18 }}
                      className="grid size-9 shrink-0 place-items-center rounded-lg bg-ok text-background"><Check className="size-4" strokeWidth={3} /></motion.span>
                  ) : (
                    <motion.span key="ic" exit={{ scale: 0 }} className={cn("grid size-9 shrink-0 place-items-center rounded-lg", it.tone)}><Icon className="size-4" /></motion.span>
                  )}
                </AnimatePresence>
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-sm font-medium", isDone && "text-muted-foreground line-through decoration-ok/60")}>{it.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{isDone ? "Fait" : it.sub}</p>
                </div>
                {!isDone && (
                  <Button size="sm" onClick={() => click(it)} disabled={busy === it.key} className="shrink-0">
                    {busy === it.key && <Loader2 className="size-3.5 animate-spin" />} {it.cta}
                  </Button>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </motion.div>
      {o.length > 0 && <OrdersDialog open={ordersOpen} onOpenChange={setOrdersOpen} orders={o} ai={!!data.ai} onSent={() => markDone("orders")} />}
    </>
  );
}
