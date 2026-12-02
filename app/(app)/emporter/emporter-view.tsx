"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, CalendarDays, Check, ChefHat, Clock, CreditCard, Euro, Factory, Flame, HandCoins, MoreHorizontal, Package, Phone, Plus,
  Search, ShoppingBag, Store, Wifi, X,
} from "lucide-react";
import { GlassCard, KpiCard } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ALLERGENS, ALLERGEN_BY_CODE, type AllergenCode } from "@/lib/constants/allergens";
import {
  CHANNEL_LABELS, PREORDER_STATUS_META, TAKEAWAY_STATUS_META, depositFor, fireAt, preorderTotal, productionPlan,
  type Preorder, type PreorderSettings, type PreorderStatus,
} from "@/lib/emporter/engine";
import { formatCents, formatLongDate, formatTime, formatWeight } from "@/lib/format";
import type { Role } from "@/lib/auth/roles";
import type { Order, TakeawayStatus } from "@/lib/salle/types";
import { cn } from "@/lib/utils";
import { createPreorderAction, createTakeawayAction, handOverAction, takeawayStepAction, updatePreorderAction } from "./actions";

type Tab = "commandes" | "precommandes" | "production";

interface Product {
  id: string;
  name: string;
  pricePerKgCents: number;
  stepG: number;
  minG: number;
  is86: boolean;
}

const SELECT = "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
/** « Ballottine de foie gras maison » → « foie gras » (indicateurs compacts). */
const shortName = (name: string) => (/foie gras/i.test(name) ? "foie gras" : /saumon/i.test(name) ? "saumon" : name.toLowerCase());
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

export function EmporterView({ orders, preorders, products, settings, pickupDays, preorderDates, role, serverNow }: {
  serverNow: number;
  orders: Order[];
  preorders: Preorder[];
  products: Product[];
  settings: PreorderSettings;
  pickupDays: { date: string; slots: { at: string; time: string }[] }[];
  preorderDates: { date: string; slots: string[] }[];
  role: Role;
}) {
  const router = useRouter();
  const [tab, setTab] = React.useState<Tab>("commandes");
  const [dialog, setDialog] = React.useState<"order" | "preorder" | null>(null);
  const canFront = role === "gerant" || role === "manager" || role === "serveur";

  React.useEffect(() => {
    const id = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(id);
  }, [router]);

  const today = todayIso();
  const todays = orders.filter((o) => o.businessDate === today && o.takeawayStatus !== "annulee");
  const active = orders.filter((o) => o.status !== "cloturee" && o.status !== "annulee");
  const toPrepare = active.filter((o) => o.takeawayStatus !== "prete").length;
  const ready = active.filter((o) => o.takeawayStatus === "prete").length;
  const upcomingPre = preorders.filter((p) => p.status !== "annulee" && p.status !== "recuperee" && p.pickupDate >= today);
  const tabs: { key: Tab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: "commandes", label: "Commandes", count: active.length, icon: ShoppingBag },
    { key: "precommandes", label: "Précommandes au kilo", count: upcomingPre.length, icon: CalendarDays },
    { key: "production", label: "Production", count: productionPlan(upcomingPre).length, icon: Factory },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Commandes du jour" value={todays.length} format={(v) => String(Math.round(v))} icon={ShoppingBag} accent="emporter" hint={`${todays.filter((o) => o.channel === "en_ligne").length} en ligne`} />
        <KpiCard label="À préparer" value={toPrepare} format={(v) => String(Math.round(v))} icon={ChefHat} accent="cuisine" hint={`${ready} prête${ready > 1 ? "s" : ""} à remettre`} />
        <KpiCard label="CA emporter du jour" value={todays.reduce((s, o) => s + o.totalCents, 0) / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Euro} accent="ok" hint="TTC, avant encaissement" />
        <KpiCard
          label="Précommandes à venir"
          value={upcomingPre.length}
          format={(v) => String(Math.round(v))}
          icon={CalendarDays}
          accent="brand"
          hint={products.map((p) => `${formatWeight(upcomingPre.filter((x) => x.menuItemId === p.id).reduce((s, x) => s + x.quantityG, 0))} ${shortName(p.name)}`).join(" · ")}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="glass inline-flex flex-wrap rounded-xl p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn("relative rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {tab === t.key && <motion.span layoutId="emporter-tab" className="absolute inset-0 rounded-lg bg-emporter/15" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              <span className="relative inline-flex items-center gap-1.5"><t.icon className="size-4" />{t.label} <span className="text-xs text-muted-foreground tabular">{t.count}</span></span>
            </button>
          ))}
        </div>
        {canFront && (
          <div className="flex flex-wrap gap-2">
            <Link href="/commander" target="_blank" className={buttonVariants({ variant: "ghost", size: "sm" })}><Wifi /> Page de commande en ligne</Link>
            <Button variant="outline" onClick={() => setDialog("preorder")}><CalendarDays /> Précommande au kilo</Button>
            <Button onClick={() => setDialog("order")} className="bg-emporter text-black hover:bg-emporter/90"><Plus /> Commande à emporter</Button>
          </div>
        )}
      </div>

      {tab === "commandes" && <OrdersBoard orders={orders} today={today} canFront={canFront} serverNow={serverNow} />}
      {tab === "precommandes" && <PreordersList preorders={preorders} products={products} canFront={canFront} />}
      {tab === "production" && <ProductionView preorders={upcomingPre} products={products} />}

      {dialog === "order" && <NewOrderDialog days={pickupDays} onClose={() => setDialog(null)} />}
      {dialog === "preorder" && <NewPreorderDialog products={products} dates={preorderDates} settings={settings} onClose={() => setDialog(null)} />}
    </div>
  );
}

// ================================================================== Commandes
const COLUMNS: { status: TakeawayStatus[]; title: string; hint: string }[] = [
  { status: ["recue"], title: "À valider", hint: "commandes en ligne" },
  { status: ["acceptee"], title: "Acceptées", hint: "à lancer en cuisine" },
  { status: ["en_preparation"], title: "En préparation", hint: "en cuisine" },
  { status: ["prete"], title: "Prêtes", hint: "à remettre au client" },
];

function useMinute(start: number) {
  const [now, setNow] = React.useState(start);
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function OrdersBoard({ orders, today, canFront, serverNow }: { orders: Order[]; today: string; canFront: boolean; serverNow: number }) {
  const now = useMinute(serverNow);
  const [handing, setHanding] = React.useState<Order | null>(null);
  const active = orders.filter((o) => o.status !== "cloturee" && o.status !== "annulee");
  const done = orders.filter((o) => o.businessDate === today && (o.status === "cloturee" || o.status === "annulee"));

  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const list = active.filter((o) => col.status.includes(o.takeawayStatus ?? "recue"));
          return (
            <div key={col.title} className="min-w-0">
              <div className="mb-2 flex items-baseline justify-between px-1">
                <p className="text-sm font-medium">{col.title} <span className="text-muted-foreground tabular">{list.length}</span></p>
                <p className="text-xs text-muted-foreground">{col.hint}</p>
              </div>
              <div className="space-y-2.5">
                {list.map((o) => <OrderCard key={o.id} order={o} now={now} today={today} canFront={canFront} onHandOver={() => setHanding(o)} />)}
                {!list.length && <div className="rounded-2xl border border-dashed border-glass-border py-8 text-center text-xs text-muted-foreground">Aucune commande</div>}
              </div>
            </div>
          );
        })}
      </div>

      {done.length > 0 && (
        <details className="glass rounded-2xl px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Terminées aujourd&apos;hui <span className="text-muted-foreground">({done.length})</span></summary>
          <ul className="mt-2 divide-y divide-glass-border text-sm">
            {done.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="font-semibold tabular">n° {o.number}</span>
                <span className="min-w-0 flex-1 truncate">{o.guestName}</span>
                <span className="text-muted-foreground">{o.pickupAt ? formatTime(o.pickupAt) : ""}</span>
                <StatusBadge label={TAKEAWAY_STATUS_META[o.takeawayStatus ?? "recuperee"].label} tone={TAKEAWAY_STATUS_META[o.takeawayStatus ?? "recuperee"].tone} />
                <span className="w-20 text-right tabular">{formatCents(o.totalCents)}</span>
                <Link href={`/emporter/commande/${o.id}`} className="text-xs text-muted-foreground underline-offset-2 hover:underline">détail</Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      {handing && <HandOverDialog order={handing} onClose={() => setHanding(null)} />}
    </div>
  );
}

function OrderCard({ order: o, now, today, canFront, onHandOver }: { order: Order; now: number; today: string; canFront: boolean; onHandOver: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const status = o.takeawayStatus ?? "recue";
  const pickup = o.pickupAt ? new Date(o.pickupAt).getTime() : null;
  const mins = pickup ? Math.round((pickup - now) / 60_000) : null;
  const late = mins !== null && mins < 0 && status !== "prete";
  const dueToFire = o.pickupAt && status === "acceptee" && now >= new Date(fireAt(o.pickupAt)).getTime();
  const live = o.items.filter((i) => !i.voidedAt);
  const ChannelIcon = o.channel === "en_ligne" ? Wifi : o.channel === "telephone" ? Phone : Store;

  const step = (action: "accepter" | "lancer" | "prete" | "annuler", msg: string) =>
    start(async () => {
      const res = await takeawayStepAction(o.id, action);
      if (!res.ok) return void toast.error(res.error);
      toast.success(msg);
      router.refresh();
    });

  return (
    <motion.article layout className={cn("glass rounded-2xl p-3.5", late && "border-alert/50", dueToFire && "border-cuisine/60", status === "prete" && "border-ok/50")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-serif text-lg leading-tight font-semibold">
            <span className="text-emporter tabular">n° {o.number}</span>
            <span className="truncate">{o.guestName ?? "Client"}</span>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><ChannelIcon className="size-3" />{CHANNEL_LABELS[o.channel ?? "autre"]}</span>
            {o.guestPhone && <a href={`tel:${o.guestPhone.replace(/\s/g, "")}`} className="hover:text-foreground">{o.guestPhone}</a>}
          </p>
        </div>
        <div className="text-right">
          <p className={cn("font-serif text-2xl leading-none font-semibold tabular", late && "text-alert")}>{o.pickupAt ? formatTime(o.pickupAt) : "—"}</p>
          <p className={cn("mt-1 text-[11px]", late ? "font-semibold text-alert" : "text-muted-foreground")}>
            {o.businessDate !== today ? formatLongDate(`${o.businessDate}T12:00:00Z`) : mins === null ? "" : mins >= 0 ? `dans ${mins} min` : `retard ${-mins} min`}
          </p>
        </div>
      </div>

      {dueToFire && (
        <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-cuisine/15 px-2 py-1 text-xs font-medium text-cuisine"><Flame className="size-3.5" /> À lancer en cuisine maintenant</p>
      )}
      {o.allergies.length > 0 && (
        <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-alert/15 px-2 py-1 text-xs font-semibold text-alert">
          <AlertTriangle className="size-3.5" /> {o.allergies.map((a) => ALLERGEN_BY_CODE[a].fr).join(", ")}
        </p>
      )}

      <ul className="mt-2 space-y-0.5 text-sm">
        {live.slice(0, 6).map((i) => (
          <li key={i.id} className="flex gap-2">
            <span className="w-5 shrink-0 font-semibold tabular">{i.quantity}×</span>
            <span className="min-w-0 flex-1 truncate">{i.label}{i.cooking ? <span className="text-muted-foreground"> · {i.cooking.toLowerCase()}</span> : null}</span>
          </li>
        ))}
        {live.length > 6 && <li className="pl-7 text-xs text-muted-foreground">+ {live.length - 6} autre{live.length - 6 > 1 ? "s" : ""}</li>}
        {!live.length && <li className="text-xs text-warn">Commande vide — ouvrez-la pour saisir les articles.</li>}
      </ul>
      {o.notes && <p className="mt-1.5 text-xs text-warn italic">« {o.notes} »</p>}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-glass-border pt-2.5">
        <span className="flex items-center gap-2">
          <span className="font-semibold tabular">{formatCents(o.totalCents)}</span>
          {o.paidOnline ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-ok/15 px-1.5 py-0.5 text-[11px] font-medium text-ok"><CreditCard className="size-3" />payé</span>
          ) : (
            <span className="text-[11px] text-muted-foreground">au retrait</span>
          )}
        </span>
        <div className="flex items-center gap-1">
          {status === "recue" && canFront && <Button size="sm" disabled={pending} onClick={() => step("accepter", `Commande n° ${o.number} acceptée`)}><Check /> Accepter</Button>}
          {status === "acceptee" && <Button size="sm" disabled={pending || !live.length} onClick={() => step("lancer", "Envoyée en cuisine")} className={cn(dueToFire && "bg-cuisine text-black hover:bg-cuisine/90")}><ChefHat /> Lancer</Button>}
          {status === "en_preparation" && <Button size="sm" variant="outline" disabled={pending} onClick={() => step("prete", `Commande n° ${o.number} prête`)}><Package /> Prête</Button>}
          {status === "prete" && canFront && <Button size="sm" disabled={pending} onClick={onHandOver} className="bg-ok text-black hover:bg-ok/90"><HandCoins /> Remettre</Button>}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions commande ${o.number}`} />}><MoreHorizontal /></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem render={<Link href={`/emporter/commande/${o.id}`} />}><ShoppingBag /> Ouvrir / modifier</DropdownMenuItem>
              {status !== "prete" && <DropdownMenuItem onClick={() => step("prete", `Commande n° ${o.number} prête`)}><Package /> Marquer prête</DropdownMenuItem>}
              {canFront && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-alert" onClick={() => confirm(`Annuler la commande n° ${o.number} de ${o.guestName ?? "ce client"} ?`) && step("annuler", "Commande annulée")}>
                    <X /> Annuler la commande
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </motion.article>
  );
}

function HandOverDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const router = useRouter();
  const [ref, setRef] = React.useState("");
  const [pending, start] = React.useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Remise — n° {order.number}</DialogTitle>
          <DialogDescription>
            {order.guestName} · {formatCents(order.totalCents)}{" "}
            {order.paidOnline ? "déjà payé en ligne." : "à encaisser sur la caisse (l'application n'encaisse pas)."}
          </DialogDescription>
        </DialogHeader>
        {!order.paidOnline && (
          <div className="space-y-1.5">
            <Label htmlFor="pos-ref">N° du ticket de caisse <span className="text-muted-foreground">(facultatif)</span></Label>
            <Input id="pos-ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="ex. 0153" inputMode="numeric" />
            <p className="text-xs text-muted-foreground">Sert au rapprochement avec le Z de caisse importé.</p>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending}
            className="bg-ok text-black hover:bg-ok/90"
            onClick={() =>
              start(async () => {
                const res = await handOverAction(order.id, ref || null);
                if (!res.ok) return void toast.error(res.error);
                toast.success(`Commande n° ${order.number} récupérée`);
                onClose();
                router.refresh();
              })
            }
          >
            <Check /> Remise au client
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NewOrderDialog({ days, onClose }: { days: { date: string; slots: { at: string; time: string }[] }[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [date, setDate] = React.useState(days[0]?.date ?? "");
  const day = days.find((d) => d.date === date);
  const [at, setAt] = React.useState(days[0]?.slots[1]?.at ?? days[0]?.slots[0]?.at ?? "");
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [channel, setChannel] = React.useState<"telephone" | "salle">("telephone");
  const [notes, setNotes] = React.useState("");
  const [allergies, setAllergies] = React.useState<AllergenCode[]>([]);

  function submit() {
    start(async () => {
      const res = await createTakeawayAction({ guestName: name, guestPhone: phone || undefined, pickupAt: at, notes: notes || undefined, allergies, channel });
      if (!res.ok || !res.id) return void toast.error(res.ok ? "Erreur" : res.error);
      toast.success("Commande créée — saisissez les articles");
      router.push(`/emporter/commande/${res.id}`);
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Nouvelle commande à emporter</DialogTitle>
          <DialogDescription>Prise au téléphone ou au comptoir. Les articles se saisissent à l&apos;étape suivante, aux prix à emporter.</DialogDescription>
        </DialogHeader>
        {!days.length ? (
          <p className="text-sm text-warn">Aucun créneau de retrait disponible dans les 7 prochains jours.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="to-name">Nom du client</Label>
              <Input id="to-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="ex. Mme Girard" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="to-phone">Téléphone</Label>
              <Input id="to-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="06 12 34 56 78" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="to-date">Jour de retrait</Label>
              <select id="to-date" className={SELECT} value={date} onChange={(e) => { setDate(e.target.value); setAt(days.find((d) => d.date === e.target.value)?.slots[0]?.at ?? ""); }}>
                {days.map((d) => <option key={d.date} value={d.date}>{d.date === todayIso() ? "Aujourd'hui" : formatLongDate(`${d.date}T12:00:00Z`)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="to-time">Heure de retrait</Label>
              <select id="to-time" className={SELECT} value={at} onChange={(e) => setAt(e.target.value)}>
                {day?.slots.map((s) => <option key={s.at} value={s.at}>{s.time}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Label className="mb-1.5 block">Prise de commande</Label>
              <div className="glass inline-flex rounded-xl p-1">
                {([["telephone", "Téléphone", Phone], ["salle", "Comptoir", Store]] as const).map(([k, l, I]) => (
                  <button key={k} onClick={() => setChannel(k)} aria-pressed={channel === k} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm", channel === k ? "bg-emporter/20 text-foreground" : "text-muted-foreground")}>
                    <I className="size-4" />{l}
                  </button>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <Label className="mb-1.5 block">Allergies</Label>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((a) => {
                  const on = allergies.includes(a.code);
                  return (
                    <button
                      key={a.code}
                      onClick={() => setAllergies((l) => (on ? l.filter((x) => x !== a.code) : [...l, a.code]))}
                      aria-pressed={on}
                      className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "border-alert/50 bg-alert/20 text-alert" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground")}
                    >
                      {a.fr}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="to-notes">Note</Label>
              <Textarea id="to-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="ex. sans sauce, couverts à prévoir…" />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button disabled={pending || name.trim().length < 2 || !at} onClick={submit} className="bg-emporter text-black hover:bg-emporter/90"><ShoppingBag /> Saisir les articles</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Précommandes au kilo
const NEXT_PREORDER: Partial<Record<PreorderStatus, { to: PreorderStatus; label: string }>> = {
  recue: { to: "confirmee", label: "Confirmer" },
  confirmee: { to: "en_production", label: "En production" },
  en_production: { to: "prete", label: "Prête" },
  prete: { to: "recuperee", label: "Récupérée" },
};

function PreordersList({ preorders, products, canFront }: { preorders: Preorder[]; products: Product[]; canFront: boolean }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [query, setQuery] = React.useState("");
  const [showPast, setShowPast] = React.useState(false);
  const [product, setProduct] = React.useState<string>("all");
  const today = todayIso();
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

  const list = preorders.filter(
    (p) =>
      (showPast || (p.pickupDate >= today && p.status !== "recuperee" && p.status !== "annulee")) &&
      (product === "all" || p.menuItemId === product) &&
      (!query || norm(`${p.guestName} ${p.guestPhone ?? ""}`).includes(norm(query))),
  );
  const byDate = new Map<string, Preorder[]>();
  for (const p of list) byDate.set(p.pickupDate, [...(byDate.get(p.pickupDate) ?? []), p]);

  const patch = (p: Preorder, v: { status?: PreorderStatus; depositPaid?: boolean }, msg: string) =>
    start(async () => {
      const res = await updatePreorderAction(p.id, v);
      if (!res.ok) return void toast.error(res.error);
      toast.success(msg);
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nom ou téléphone…" className="pl-8" />
        </div>
        <select className={cn(SELECT, "w-auto")} value={product} onChange={(e) => setProduct(e.target.value)} aria-label="Produit">
          <option value="all">Tous les produits</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <label className="ml-auto inline-flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} className="accent-[var(--emporter)]" /> Afficher récupérées et annulées
        </label>
      </div>

      {byDate.size === 0 && <GlassCard className="py-12 text-center text-sm text-muted-foreground">Aucune précommande.</GlassCard>}

      {[...byDate.entries()].map(([date, ps]) => {
        const live = ps.filter((p) => p.status !== "annulee");
        return (
          <GlassCard key={date} padding="sm" className="overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-2 pt-1 pb-2">
              <p className="font-serif text-lg font-semibold first-letter:uppercase">{formatLongDate(`${date}T12:00:00Z`, true)}</p>
              <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                {products.map((pr) => {
                  const g = live.filter((p) => p.menuItemId === pr.id).reduce((s, p) => s + p.quantityG, 0);
                  return g ? <span key={pr.id}><strong className="text-foreground tabular">{formatWeight(g)}</strong> {pr.name.toLowerCase()}</span> : null;
                })}
                <span className="tabular">{formatCents(live.reduce((s, p) => s + p.totalCents, 0))}</span>
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[46rem] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-y border-glass-border">
                    <th className="px-2 py-1.5 font-medium">Client</th>
                    <th className="px-2 py-1.5 font-medium">Produit</th>
                    <th className="px-2 py-1.5 text-right font-medium">Quantité</th>
                    <th className="px-2 py-1.5 text-right font-medium">Total</th>
                    <th className="px-2 py-1.5 font-medium">Acompte</th>
                    <th className="px-2 py-1.5 font-medium">Créneau</th>
                    <th className="px-2 py-1.5 font-medium">Statut</th>
                    <th className="px-2 py-1.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-glass-border">
                  {ps.map((p) => {
                    const next = NEXT_PREORDER[p.status];
                    return (
                      <tr key={p.id} className={cn(p.status === "annulee" && "opacity-50")}>
                        <td className="px-2 py-2">
                          <p className="font-medium">{p.guestName}</p>
                          <p className="text-xs text-muted-foreground">
                            {p.guestPhone ?? p.guestEmail ?? "—"} {p.channel === "en_ligne" && <Wifi className="inline size-3" aria-label="en ligne" />}
                          </p>
                          {p.notes && <p className="text-xs text-warn italic">« {p.notes} »</p>}
                        </td>
                        <td className="px-2 py-2">{p.itemName}</td>
                        <td className="px-2 py-2 text-right font-semibold tabular">{formatWeight(p.quantityG)}</td>
                        <td className="px-2 py-2 text-right tabular">{formatCents(p.totalCents)}</td>
                        <td className="px-2 py-2">
                          {p.depositCents > 0 ? (
                            <button
                              disabled={pending || !canFront}
                              onClick={() => patch(p, { depositPaid: !p.depositPaidAt }, p.depositPaidAt ? "Acompte marqué non réglé" : "Acompte réglé")}
                              className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium tabular", p.depositPaidAt ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn")}
                              title={p.depositPaidAt ? "Réglé — cliquer pour annuler" : "Non réglé — cliquer quand l'acompte est encaissé sur la caisse"}
                            >
                              {p.depositPaidAt ? <Check className="size-3" /> : <Clock className="size-3" />}{formatCents(p.depositCents)}
                            </button>
                          ) : <span className="text-xs text-muted-foreground">—</span>}
                        </td>
                        <td className="px-2 py-2 text-xs text-muted-foreground tabular">{p.pickupSlot ?? "—"}</td>
                        <td className="px-2 py-2"><StatusBadge label={PREORDER_STATUS_META[p.status].label} tone={PREORDER_STATUS_META[p.status].tone} /></td>
                        <td className="px-2 py-2 text-right whitespace-nowrap">
                          {next && <Button size="xs" variant="outline" disabled={pending} onClick={() => patch(p, { status: next.to }, `${p.guestName} : ${PREORDER_STATUS_META[next.to].label.toLowerCase()}`)}>{next.label}</Button>}
                          {canFront && p.status !== "annulee" && p.status !== "recuperee" && (
                            <Button size="icon-xs" variant="ghost" aria-label={`Annuler la précommande de ${p.guestName}`} disabled={pending} onClick={() => confirm(`Annuler la précommande de ${p.guestName} ?`) && patch(p, { status: "annulee" }, "Précommande annulée")}>
                              <X />
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </GlassCard>
        );
      })}
    </div>
  );
}

function NewPreorderDialog({ products, dates, settings, onClose }: { products: Product[]; dates: { date: string; slots: string[] }[]; settings: PreorderSettings; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const available = products.filter((p) => !p.is86);
  const [productId, setProductId] = React.useState(available[0]?.id ?? "");
  const product = products.find((p) => p.id === productId);
  const [grams, setGrams] = React.useState(product?.minG ?? 500);
  const [date, setDate] = React.useState(dates[0]?.date ?? "");
  const slots = dates.find((d) => d.date === date)?.slots ?? [];
  const [slot, setSlot] = React.useState(dates[0]?.slots[0] ?? "");
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [depositPaid, setDepositPaid] = React.useState(false);
  const total = product ? preorderTotal(grams, product.pricePerKgCents) : 0;
  const deposit = depositFor(total, settings);
  const step = product?.stepG ?? 100;

  function submit() {
    start(async () => {
      const res = await createPreorderAction({
        guestName: name, guestPhone: phone || undefined, guestEmail: email || undefined, menuItemId: productId, quantityG: grams,
        pickupDate: date, pickupSlot: slot || undefined, notes: notes || undefined, depositPaid,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Précommande enregistrée : ${formatWeight(grams)} pour le ${date.split("-").reverse().join("/")}`);
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Précommande au kilo</DialogTitle>
          <DialogDescription>Par tranches de {step} g, retrait au plus tôt dans {settings.minLeadDays} jours.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Produit</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {products.map((p) => (
                <button
                  key={p.id}
                  disabled={p.is86}
                  onClick={() => { setProductId(p.id); setGrams((g) => Math.max(g, p.minG)); }}
                  aria-pressed={productId === p.id}
                  className={cn("rounded-xl border p-3 text-left text-sm transition-colors disabled:opacity-40", productId === p.id ? "border-emporter/60 bg-emporter/15" : "border-glass-border bg-glass hover:border-emporter/40")}
                >
                  <span className="block font-medium">{p.name}</span>
                  <span className="text-xs text-muted-foreground tabular">{formatCents(p.pricePerKgCents)} / kg{p.is86 ? " · indisponible" : ""}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Quantité</Label>
            <div className="flex items-center gap-3">
              <Button variant="outline" size="icon-lg" onClick={() => setGrams((g) => Math.max(product?.minG ?? step, g - step))} aria-label={`${step} g de moins`}>−</Button>
              <span className="w-28 text-center font-serif text-3xl font-semibold tabular">{formatWeight(grams)}</span>
              <Button variant="outline" size="icon-lg" onClick={() => setGrams((g) => Math.min(20_000, g + step))} aria-label={`${step} g de plus`}>+</Button>
              <span className="ml-auto text-right">
                <span className="block font-serif text-2xl font-semibold tabular">{formatCents(total)}</span>
                {deposit > 0 && <span className="text-xs text-muted-foreground">acompte {formatCents(deposit)}</span>}
              </span>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="po-date">Date de retrait</Label>
            <select id="po-date" className={SELECT} value={date} onChange={(e) => { setDate(e.target.value); setSlot(dates.find((d) => d.date === e.target.value)?.slots[0] ?? ""); }}>
              {dates.map((d) => <option key={d.date} value={d.date}>{formatLongDate(`${d.date}T12:00:00Z`)}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="po-slot">Créneau</Label>
            <select id="po-slot" className={SELECT} value={slot} onChange={(e) => setSlot(e.target.value)}>
              {slots.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="po-name">Nom du client</Label>
            <Input id="po-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="po-phone">Téléphone</Label>
            <Input id="po-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="po-email">Email <span className="text-muted-foreground">(confirmation et rappel J-1)</span></Label>
            <Input id="po-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="po-notes">Note</Label>
            <Input id="po-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ex. tranché fin, emballage cadeau…" />
          </div>
          {deposit > 0 && (
            <label className="inline-flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={depositPaid} onChange={(e) => setDepositPaid(e.target.checked)} className="accent-[var(--emporter)]" />
              Acompte de {formatCents(deposit)} déjà encaissé sur la caisse
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button disabled={pending || name.trim().length < 2 || !date || !productId} onClick={submit} className="bg-emporter text-black hover:bg-emporter/90"><Check /> Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Production
function ProductionView({ preorders, products }: { preorders: Preorder[]; products: Product[] }) {
  const plan = productionPlan(preorders);
  const totals = products.map((p) => ({ ...p, g: preorders.filter((x) => x.menuItemId === p.id).reduce((s, x) => s + x.quantityG, 0) }));
  const max = Math.max(1, ...plan.flatMap((d) => d.items.map((i) => i.totalG)));
  const today = todayIso();
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {totals.map((t) => (
          <GlassCard key={t.id} padding="sm" className="flex items-center justify-between gap-3 px-4">
            <span className="text-sm">{t.name}<span className="block text-xs text-muted-foreground">total à produire, toutes dates</span></span>
            <span className="font-serif text-3xl font-semibold text-emporter tabular">{formatWeight(t.g)}</span>
          </GlassCard>
        ))}
      </div>
      {!plan.length && <GlassCard className="py-12 text-center text-sm text-muted-foreground">Rien à produire pour le moment.</GlassCard>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {plan.map((d) => {
          const days = Math.round((new Date(`${d.date}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000);
          return (
            <GlassCard key={d.date} padding="sm" className={cn("px-4", days <= 3 && "border-cuisine/50")}>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <p className="font-serif text-lg font-semibold first-letter:uppercase">{formatLongDate(`${d.date}T12:00:00Z`)}</p>
                <span className={cn("text-xs", days <= 3 ? "font-semibold text-cuisine" : "text-muted-foreground")}>J-{days}</span>
              </div>
              <ul className="space-y-2">
                {d.items.map((i) => (
                  <li key={i.menuItemId}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span>{i.name} <span className="text-xs text-muted-foreground">({i.count} cde{i.count > 1 ? "s" : ""})</span></span>
                      <span className="font-semibold tabular">{formatWeight(i.totalG)}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-foreground/10">
                      <div className="h-full rounded-full bg-emporter" style={{ width: `${(i.totalG / max) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">
                {d.count} client{d.count > 1 ? "s" : ""} · {formatCents(d.totalCents)}
                {days <= 3 && <span className="ml-1 font-medium text-cuisine">· production à lancer</span>}
              </p>
            </GlassCard>
          );
        })}
      </div>
    </div>
  );
}
