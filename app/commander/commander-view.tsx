"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { CalendarDays, Check, Clock, CreditCard, Loader2, Minus, Plus, ShoppingBag, Sparkles, Store, Trash2, Utensils, X } from "lucide-react";
import { AnimatedBackground, GlassCard } from "@/components/glass";
import { Logo } from "@/components/layout/logo";
import { AllergenBadge } from "@/components/carte/allergen-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ItemDialog, MenuDialog, type Draft } from "@/app/(app)/salle/commande/[id]/pad-dialogs";
import { ALLERGENS, type AllergenCode } from "@/lib/constants/allergens";
import { depositFor, preorderTotal, type PreorderSettings } from "@/lib/emporter/engine";
import type { ItemRequest, MenuRequest, PadCatalogue, PadItem, PadSetMenu } from "@/lib/salle/engine";
import type { Service } from "@/lib/carte/types";
import { formatCents, formatLongDate, formatMenuPrice, formatWeight } from "@/lib/format";
import { cn } from "@/lib/utils";
import { catalogueAction, placeOrderAction, placePreorderAction } from "./actions";

interface Slot { at: string; time: string; service: Service }
interface Day { date: string; slots: Slot[] }
interface Product {
  id: string;
  name: string;
  description: string;
  pricePerKgCents: number;
  stepG: number;
  minG: number;
  leadDays: number;
  allergens: AllergenCode[];
}

const SELECT = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const parisDate = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(d));
const todayIso = () => parisDate(new Date());
const dayLabel = (date: string) => {
  const t = todayIso();
  const tomorrow = new Date(new Date(`${t}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
  if (date === t) return "Aujourd'hui";
  if (date === tomorrow) return "Demain";
  return formatLongDate(`${date}T12:00:00Z`).replace(/^\w/, (c) => c.toUpperCase());
};

export function CommanderView({ initialTab, days, initialCatalogue, products, preorderDates, settings, online }: {
  initialTab: "emporter" | "kilo";
  days: Day[];
  initialCatalogue: PadCatalogue | null;
  products: Product[];
  preorderDates: { date: string; slots: string[] }[];
  settings: PreorderSettings;
  online: boolean;
}) {
  const [tab, setTab] = React.useState(initialTab);
  return (
    <div className="relative min-h-dvh">
      <AnimatedBackground />
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-5 sm:px-6">
        <Link href="/menu" aria-label="La carte"><Logo /></Link>
        <Link href="/menu?mode=emporter" className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium">
          <Utensils className="size-4 text-brand" /> Voir la carte
        </Link>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-28 sm:px-6">
        <section className="pt-8 pb-5 text-center">
          <p className="text-xs tracking-[0.25em] text-muted-foreground uppercase">Cuisine maison · à emporter</p>
          <h1 className="mt-2 font-serif text-4xl font-semibold sm:text-5xl">Commander</h1>
          <div className="glass mt-5 inline-flex rounded-full p-1">
            {([["emporter", "Click & collect", ShoppingBag], ["kilo", "Foie gras & saumon au poids", CalendarDays]] as const).map(([k, l, I]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                aria-pressed={tab === k}
                className={cn("relative rounded-full px-4 py-2 text-sm font-medium transition-colors", tab === k ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {tab === k && <motion.span layoutId="cmd-tab" className="absolute inset-0 rounded-full bg-emporter/20" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
                <span className="relative inline-flex items-center gap-1.5"><I className="size-4" />{l}</span>
              </button>
            ))}
          </div>
        </section>

        {tab === "emporter" ? (
          <ClickAndCollect days={days} initialCatalogue={initialCatalogue} online={online} />
        ) : (
          <KiloOrder products={products} dates={preorderDates} settings={settings} online={online} />
        )}

        <p className="mt-10 text-center text-xs text-muted-foreground">
          La Table des Dombes · cuisine maison et de saison. Les allergènes sont indiqués pour chaque plat ; en cas de doute, appelez-nous.
        </p>
      </main>
    </div>
  );
}

// ================================================================== Click & collect
function ClickAndCollect({ days, initialCatalogue, online }: { days: Day[]; initialCatalogue: PadCatalogue | null; online: boolean }) {
  const [date, setDate] = React.useState(days[0]?.date ?? "");
  const [slot, setSlot] = React.useState<Slot | null>(days[0]?.slots[0] ?? null);
  const [catalogue, setCatalogue] = React.useState(initialCatalogue);
  const [loading, setLoading] = React.useState(false);
  const [cart, setCart] = React.useState<Draft[]>([]);
  const [tab, setTab] = React.useState<string>("");
  const [itemDialog, setItemDialog] = React.useState<PadItem | null>(null);
  const [menuDialog, setMenuDialog] = React.useState<PadSetMenu | null>(null);
  const [checkout, setCheckout] = React.useState(false);
  const [cartOpen, setCartOpen] = React.useState(false);

  const day = days.find((d) => d.date === date);

  async function pickSlot(s: Slot) {
    setSlot(s);
    if (catalogue && catalogue.date === parisDate(s.at) && catalogue.service === s.service) return;
    setLoading(true);
    try {
      const next = await catalogueAction(s.at);
      if (!next) return;
      // Le panier ne garde que ce qui reste disponible pour ce créneau
      const ok = (d: Draft) =>
        d.kind === "item" ? next.items.some((i) => i.id === d.menuItemId && !i.is86) : next.setMenus.some((m) => m.id === d.setMenuId);
      const dropped = cart.filter((d) => !ok(d));
      if (dropped.length) {
        setCart((c) => c.filter(ok));
        toast.warning(`${dropped.map((d) => d.label).join(", ")} : non disponible pour ce créneau, retiré du panier.`);
      }
      setCatalogue(next);
    } finally {
      setLoading(false);
    }
  }

  if (!days.length || !catalogue) {
    return (
      <GlassCard className="mx-auto max-w-lg py-12 text-center">
        <Store className="mx-auto mb-3 size-10 text-muted-foreground" />
        <p className="font-serif text-xl">Pas de créneau de retrait disponible</p>
        <p className="mt-1 text-sm text-muted-foreground">Le restaurant est fermé les prochains jours. Revenez bientôt !</p>
      </GlassCard>
    );
  }

  const weekly = catalogue.items.filter((i) => i.weekly);
  const cats = catalogue.categories.filter((c) => catalogue.items.some((i) => i.categoryId === c.id && !i.weekly));
  const sections: { id: string; title: string; items?: PadItem[]; menus?: PadSetMenu[] }[] = [
    ...(weekly.length ? [{ id: "suggestions", title: "Suggestions de la semaine", items: weekly }] : []),
    ...(catalogue.setMenus.length ? [{ id: "menus", title: "Menus & formules", menus: catalogue.setMenus }] : []),
    ...cats.map((c) => ({ id: c.id, title: c.name, items: catalogue.items.filter((i) => i.categoryId === c.id && !i.weekly) })),
  ];
  const total = cart.reduce((s, d) => s + d.previewCents, 0);
  const count = cart.reduce((s, d) => s + d.quantity, 0);

  function tapItem(it: PadItem) {
    if (it.is86) return;
    const simple = it.sizes.length === 1 && it.options.length === 0 && !it.cookings;
    if (!simple) return setItemDialog(it);
    setCart((c) => {
      const same = c.find((d) => d.kind === "item" && d.menuItemId === it.id && !d.comment);
      if (same) return c.map((d) => (d === same ? { ...d, quantity: d.quantity + 1, previewCents: (d.previewCents / d.quantity) * (d.quantity + 1) } : d));
      return [...c, { kind: "item", key: crypto.randomUUID(), menuItemId: it.id, sizeCode: it.sizes[0].code, optionId: null, quantity: 1, label: it.name, previewCents: it.sizes[0].priceCents, course: it.course, conflicts: [] }];
    });
    toast.success(`${it.name} ajouté au panier`, { duration: 1500 });
  }

  const changeQty = (key: string, delta: number) =>
    setCart((c) => c.flatMap((d) => (d.key !== key ? [d] : d.quantity + delta <= 0 ? [] : [{ ...d, quantity: d.quantity + delta, previewCents: (d.previewCents / d.quantity) * (d.quantity + delta) }])));

  const cartPanel = (
    <CartPanel cart={cart} total={total} slot={slot} onQty={changeQty} onCheckout={() => { setCartOpen(false); setCheckout(true); }} />
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        {/* Créneau de retrait */}
        <GlassCard padding="sm" className="space-y-3 px-4 py-4">
          <p className="flex items-center gap-2 text-sm font-medium"><Clock className="size-4 text-emporter" /> Retrait au restaurant</p>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
            {days.map((d) => (
              <button
                key={d.date}
                onClick={() => { setDate(d.date); void pickSlot(d.slots[0]); }}
                aria-pressed={date === d.date}
                className={cn("shrink-0 rounded-xl border px-3 py-2 text-sm transition-colors", date === d.date ? "border-emporter/60 bg-emporter/15 font-medium" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground")}
              >
                {dayLabel(d.date)}
              </button>
            ))}
          </div>
          {(["midi", "soir"] as const).map((svc) => {
            const list = day?.slots.filter((s) => s.service === svc) ?? [];
            if (!list.length) return null;
            return (
              <div key={svc}>
                <p className="mb-1.5 text-xs text-muted-foreground">{svc === "midi" ? "Midi" : "Soir"}</p>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((s) => (
                    <button
                      key={s.at}
                      onClick={() => void pickSlot(s)}
                      aria-pressed={slot?.at === s.at}
                      className={cn("rounded-lg border px-2.5 py-1 text-sm tabular transition-colors", slot?.at === s.at ? "border-emporter bg-emporter text-black" : "border-glass-border bg-glass hover:border-emporter/50")}
                    >
                      {s.time}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </GlassCard>

        {/* Navigation */}
        <nav className="sticky top-0 z-20 -mx-4 flex gap-1.5 overflow-x-auto bg-background/70 px-4 py-2 backdrop-blur-md [scrollbar-width:none] sm:mx-0 sm:rounded-xl sm:px-2">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              onClick={() => setTab(s.id)}
              className={cn("shrink-0 rounded-full border px-3 py-1 text-sm transition-colors", tab === s.id ? "border-emporter/60 bg-emporter/15" : "border-glass-border text-muted-foreground hover:text-foreground")}
            >
              {s.title}
            </a>
          ))}
          {loading && <Loader2 className="ml-auto size-4 shrink-0 animate-spin self-center text-muted-foreground" />}
        </nav>

        {sections.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-16">
            <h2 className="mb-3 flex items-center gap-2 font-serif text-2xl font-semibold">
              {s.id === "suggestions" && <Sparkles className="size-5 text-brand" />}{s.title}
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {s.menus?.map((m) => (
                <button key={m.id} onClick={() => setMenuDialog(m)} className="glass rounded-2xl p-4 text-left transition-colors hover:border-emporter/50">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-serif text-lg font-semibold">{m.name}</span>
                    <span className="font-semibold text-emporter tabular">{m.variants.map((v) => `${formatMenuPrice(v.priceCents)} €`).join(" · ")}</span>
                  </span>
                  <span className="mt-1 block text-sm text-muted-foreground">{m.steps.map((st) => st.label).join(" + ")}</span>
                </button>
              ))}
              {s.items?.map((it) => (
                <button
                  key={it.id}
                  onClick={() => tapItem(it)}
                  disabled={it.is86}
                  className="glass group flex flex-col gap-2 rounded-2xl p-4 text-left transition-colors hover:border-emporter/50 disabled:opacity-50"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className={cn("font-medium leading-snug", it.is86 && "line-through")}>{it.name}</span>
                    <span className="shrink-0 font-semibold text-emporter tabular">{it.sizes.map((z) => formatMenuPrice(z.priceCents)).join(" / ")} €</span>
                  </span>
                  <span className="flex items-end justify-between gap-2">
                    <span className="flex flex-wrap gap-1">{it.allergens.map((a) => <AllergenBadge key={a} code={a} compact />)}</span>
                    {it.is86 ? (
                      <span className="text-xs text-alert">épuisé</span>
                    ) : (
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emporter/15 text-emporter transition-colors group-hover:bg-emporter group-hover:text-black"><Plus className="size-4" /></span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Panier : colonne sur ordinateur, barre + panneau sur mobile */}
      <aside className="hidden lg:block">
        <div className="sticky top-4">{cartPanel}</div>
      </aside>
      <AnimatePresence>
        {count > 0 && (
          <motion.button
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            onClick={() => setCartOpen(true)}
            className="fixed inset-x-4 bottom-4 z-30 flex items-center justify-between rounded-2xl bg-emporter px-5 py-3.5 font-medium text-black shadow-xl lg:hidden"
          >
            <span className="inline-flex items-center gap-2"><ShoppingBag className="size-5" /> Panier · {count} article{count > 1 ? "s" : ""}</span>
            <span className="tabular">{formatCents(total)}</span>
          </motion.button>
        )}
      </AnimatePresence>
      <Dialog open={cartOpen} onOpenChange={setCartOpen}>
        <DialogContent className="glass-strong max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader><DialogTitle className="font-serif text-xl">Votre panier</DialogTitle></DialogHeader>
          {cartPanel}
        </DialogContent>
      </Dialog>

      {itemDialog && <ItemDialog item={itemDialog} tableAllergies={[]} covers={1} onAdd={(d) => { setCart((c) => [...c, d]); toast.success(`${d.label} ajouté au panier`, { duration: 1500 }); }} onClose={() => setItemDialog(null)} />}
      {menuDialog && <MenuDialog menu={menuDialog} catalogue={catalogue} tableAllergies={[]} onAdd={(d) => { setCart((c) => [...c, d]); toast.success(`${d.label} ajouté au panier`, { duration: 1500 }); }} onClose={() => setMenuDialog(null)} />}
      {checkout && slot && <CheckoutDialog cart={cart} total={total} slot={slot} online={online} onClose={() => setCheckout(false)} />}
    </div>
  );
}

function CartPanel({ cart, total, slot, onQty, onCheckout }: { cart: Draft[]; total: number; slot: Slot | null; onQty: (key: string, delta: number) => void; onCheckout: () => void }) {
  return (
    <GlassCard className="space-y-3">
      <p className="flex items-center gap-2 font-serif text-xl font-semibold"><ShoppingBag className="size-5 text-emporter" /> Panier</p>
      {slot && <p className="text-sm text-muted-foreground">Retrait {dayLabel(parisDate(slot.at)).toLowerCase()} à <strong className="text-foreground">{slot.time}</strong></p>}
      {!cart.length ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Votre panier est vide.<br />Touchez un plat pour l&apos;ajouter.</p>
      ) : (
        <ul className="divide-y divide-glass-border">
          {cart.map((d) => (
            <li key={d.key} className="flex items-start gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{d.label}</span>
                {d.detail && <span className="block text-xs text-muted-foreground">{d.detail}</span>}
              </span>
              <span className="inline-flex items-center gap-1">
                <Button variant="ghost" size="icon-xs" onClick={() => onQty(d.key, -1)} aria-label={`Retirer un ${d.label}`}>{d.quantity === 1 ? <Trash2 /> : <Minus />}</Button>
                <span className="w-5 text-center font-semibold tabular">{d.quantity}</span>
                <Button variant="ghost" size="icon-xs" onClick={() => onQty(d.key, 1)} aria-label={`Ajouter un ${d.label}`}><Plus /></Button>
              </span>
              <span className="w-16 text-right tabular">{formatCents(d.previewCents)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-baseline justify-between border-t border-glass-border pt-3">
        <span className="text-sm text-muted-foreground">Total TTC</span>
        <span className="font-serif text-2xl font-semibold tabular">{formatCents(total)}</span>
      </div>
      <Button size="lg" className="w-full bg-emporter text-black hover:bg-emporter/90" disabled={!cart.length || !slot} onClick={onCheckout}>
        Commander <Check />
      </Button>
    </GlassCard>
  );
}

function ContactFields({ value, onChange }: {
  value: { name: string; phone: string; email: string; notes: string; website: string };
  onChange: (v: Partial<{ name: string; phone: string; email: string; notes: string; website: string }>) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="c-name">Nom</Label>
        <Input id="c-name" autoComplete="name" value={value.name} onChange={(e) => onChange({ name: e.target.value })} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="c-phone">Téléphone</Label>
        <Input id="c-phone" type="tel" autoComplete="tel" value={value.phone} onChange={(e) => onChange({ phone: e.target.value })} required />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="c-email">Email <span className="text-muted-foreground">(pour la confirmation)</span></Label>
        <Input id="c-email" type="email" autoComplete="email" value={value.email} onChange={(e) => onChange({ email: e.target.value })} />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="c-notes">Précisions <span className="text-muted-foreground">(facultatif)</span></Label>
        <Textarea id="c-notes" rows={2} value={value.notes} onChange={(e) => onChange({ notes: e.target.value })} placeholder="ex. couverts à prévoir, sans sauce…" />
      </div>
      {/* Piège à robots, invisible pour les personnes */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={value.website} onChange={(e) => onChange({ website: e.target.value })} />
    </div>
  );
}

function PayChoice({ online, value, onChange, amountLabel }: { online: boolean; value: "online" | "pickup"; onChange: (v: "online" | "pickup") => void; amountLabel: string }) {
  if (!online) {
    return <p className="flex items-center gap-2 rounded-xl border border-glass-border bg-glass px-3 py-2 text-sm"><Store className="size-4 text-emporter" /> Paiement au retrait, au restaurant.</p>;
  }
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {([["online", `Payer en ligne ${amountLabel}`, CreditCard], ["pickup", "Payer au retrait", Store]] as const).map(([k, l, I]) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          aria-pressed={value === k}
          className={cn("flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors", value === k ? "border-emporter/60 bg-emporter/15" : "border-glass-border bg-glass")}
        >
          <I className="size-4 text-emporter" />{l}
        </button>
      ))}
    </div>
  );
}

function toRequest(d: Draft): ItemRequest | MenuRequest {
  if (d.kind === "item") {
    return { kind: "item", menuItemId: d.menuItemId, sizeCode: d.sizeCode, optionId: d.optionId, quantity: d.quantity, comment: d.comment, cooking: d.cooking };
  }
  return { kind: "menu", setMenuId: d.setMenuId, variantId: d.variantId, quantity: d.quantity, comment: d.comment, choices: d.choices };
}

function CheckoutDialog({ cart, total, slot, online, onClose }: { cart: Draft[]; total: number; slot: Slot; online: boolean; onClose: () => void }) {
  const [contact, setContact] = React.useState({ name: "", phone: "", email: "", notes: "", website: "" });
  const [allergies, setAllergies] = React.useState<AllergenCode[]>([]);
  const [pay, setPay] = React.useState<"online" | "pickup">(online ? "online" : "pickup");
  const [pending, start] = React.useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await placeOrderAction({
        guestName: contact.name, guestPhone: contact.phone, guestEmail: contact.email, notes: contact.notes || undefined, website: contact.website,
        pickupAt: slot.at, allergies, lines: cart.map(toRequest), pay,
      });
      if (!res.ok) return void toast.error(res.error);
      window.location.assign(res.redirect);
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">Finaliser la commande</DialogTitle>
            <DialogDescription>
              Retrait {dayLabel(parisDate(slot.at)).toLowerCase()} à {slot.time} · {formatCents(total)}
            </DialogDescription>
          </DialogHeader>
          <ContactFields value={contact} onChange={(v) => setContact((c) => ({ ...c, ...v }))} />
          <div>
            <Label className="mb-1.5 block">Allergies à signaler</Label>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const on = allergies.includes(a.code);
                return (
                  <button
                    key={a.code}
                    type="button"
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
          <PayChoice online={online} value={pay} onChange={setPay} amountLabel={`(${formatCents(total)})`} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}><X /> Retour</Button>
            <Button type="submit" size="lg" disabled={pending} className="bg-emporter text-black hover:bg-emporter/90">
              {pending ? <Loader2 className="animate-spin" /> : <Check />} {pay === "online" && online ? "Payer et commander" : "Valider la commande"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Au poids, sur commande
function KiloOrder({ products, dates, settings, online }: { products: Product[]; dates: { date: string; slots: string[] }[]; settings: PreorderSettings; online: boolean }) {
  const [productId, setProductId] = React.useState(products[0]?.id ?? "");
  const product = products.find((p) => p.id === productId);
  const [grams, setGrams] = React.useState(products[0] ? Math.max(products[0].minG, 500) : 500);
  const [date, setDate] = React.useState(dates[0]?.date ?? "");
  const slots = dates.find((d) => d.date === date)?.slots ?? [];
  const [slot, setSlot] = React.useState(dates[0]?.slots[0] ?? "");
  const [contact, setContact] = React.useState({ name: "", phone: "", email: "", notes: "", website: "" });
  const [pay, setPay] = React.useState<"online" | "pickup">(online ? "online" : "pickup");
  const [pending, start] = React.useTransition();

  if (!products.length) {
    return <GlassCard className="mx-auto max-w-lg py-12 text-center text-sm text-muted-foreground">Les ventes au poids ne sont pas ouvertes pour le moment.</GlassCard>;
  }
  const step = product?.stepG ?? 100;
  const total = product ? preorderTotal(grams, product.pricePerKgCents) : 0;
  const deposit = depositFor(total, settings);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await placePreorderAction({
        guestName: contact.name, guestPhone: contact.phone, guestEmail: contact.email, notes: contact.notes || undefined, website: contact.website,
        menuItemId: productId, quantityG: grams, pickupDate: date, pickupSlot: slot || undefined, pay,
      });
      if (!res.ok) return void toast.error(res.error);
      window.location.assign(res.redirect);
    });
  }

  return (
    <form onSubmit={submit} className="mx-auto grid max-w-4xl gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-5">
        <GlassCard className="space-y-3">
          <p className="text-sm text-muted-foreground">Préparés par nos soins et vendus au poids, selon vos besoins. À commander au moins {settings.minLeadDays} jours à l&apos;avance.</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {products.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => { setProductId(p.id); setGrams((g) => Math.max(g, p.minG)); }}
                aria-pressed={productId === p.id}
                className={cn("rounded-2xl border p-4 text-left transition-colors", productId === p.id ? "border-emporter/60 bg-emporter/15" : "border-glass-border bg-glass hover:border-emporter/40")}
              >
                <span className="block font-serif text-lg font-semibold">{p.name}</span>
                <span className="block text-sm font-semibold text-emporter tabular">{formatCents(p.pricePerKgCents)} / kg</span>
                <span className="mt-2 flex flex-wrap gap-1">{p.allergens.map((a) => <AllergenBadge key={a} code={a} compact />)}</span>
              </button>
            ))}
          </div>
          <div>
            <Label className="mb-2 block">Quantité <span className="text-muted-foreground">(par {step} g, minimum {formatWeight(product?.minG ?? step)})</span></Label>
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" size="icon-lg" onClick={() => setGrams((g) => Math.max(product?.minG ?? step, g - step))} aria-label={`${step} g de moins`}><Minus /></Button>
              <span className="w-28 text-center font-serif text-3xl font-semibold tabular">{formatWeight(grams)}</span>
              <Button type="button" variant="outline" size="icon-lg" onClick={() => setGrams((g) => Math.min(20_000, g + step))} aria-label={`${step} g de plus`}><Plus /></Button>
              <span className="text-sm text-muted-foreground">≈ {Math.max(1, Math.round(grams / 60))} part{grams >= 120 ? "s" : ""}</span>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="k-date">Date de retrait</Label>
              <select id="k-date" className={SELECT} value={date} onChange={(e) => { setDate(e.target.value); setSlot(dates.find((d) => d.date === e.target.value)?.slots[0] ?? ""); }}>
                {dates.map((d) => <option key={d.date} value={d.date}>{formatLongDate(`${d.date}T12:00:00Z`, true)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="k-slot">Créneau</Label>
              <select id="k-slot" className={SELECT} value={slot} onChange={(e) => setSlot(e.target.value)}>
                {slots.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
        </GlassCard>
        <GlassCard>
          <ContactFields value={contact} onChange={(v) => setContact((c) => ({ ...c, ...v }))} />
        </GlassCard>
      </div>

      <GlassCard className="h-fit space-y-3 lg:sticky lg:top-4">
        <p className="font-serif text-xl font-semibold">Récapitulatif</p>
        <p className="text-sm">{product?.name} · <strong className="tabular">{formatWeight(grams)}</strong></p>
        <p className="text-sm text-muted-foreground">Retrait le {date.split("-").reverse().join("/")}{slot ? `, ${slot}` : ""}</p>
        <div className="flex items-baseline justify-between border-t border-glass-border pt-3">
          <span className="text-sm text-muted-foreground">Total TTC</span>
          <span className="font-serif text-2xl font-semibold tabular">{formatCents(total)}</span>
        </div>
        {deposit > 0 && <p className="flex justify-between text-sm"><span className="text-muted-foreground">Acompte à la commande</span><span className="font-semibold tabular">{formatCents(deposit)}</span></p>}
        <PayChoice online={online && deposit > 0} value={pay} onChange={setPay} amountLabel={`l'acompte (${formatCents(deposit)})`} />
        {!online && deposit > 0 && <p className="text-xs text-muted-foreground">L&apos;acompte se règle au restaurant ; votre commande est confirmée à réception.</p>}
        <Button type="submit" size="lg" disabled={pending || !date} className="w-full bg-emporter text-black hover:bg-emporter/90">
          {pending ? <Loader2 className="animate-spin" /> : <Check />} Réserver
        </Button>
      </GlassCard>
    </form>
  );
}
