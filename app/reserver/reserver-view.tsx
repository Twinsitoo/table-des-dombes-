"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Baby, CalendarDays, Check, Clock, CreditCard, Loader2, Minus, Plus, Users } from "lucide-react";
import { GlassCard } from "@/components/glass";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ALLERGENS, type AllergenCode } from "@/lib/constants/allergens";
import { OCCASIONS, type AvailabilitySlot } from "@/lib/reservations/engine";
import type { Service } from "@/lib/carte/types";
import { cn } from "@/lib/utils";
import { reserveAction, slotsAction } from "./actions";

interface Day { date: string; services: Service[] }

const weekday = (d: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)).replace(".", "");
const dayNum = (d: string) => Number(d.slice(8));
const month = (d: string) => new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)).replace(".", "");
const longDate = (d: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

export function ReserverView({ embed, days, maxParty, hold }: {
  embed: boolean;
  days: Day[];
  maxParty: number;
  hold: { minParty: number; feeLabel: string; cancelHours: number; online: boolean } | null;
}) {
  const router = useRouter();
  const open = days.filter((d) => d.services.length > 0);
  const [adults, setAdults] = React.useState(2);
  const [children, setChildren] = React.useState(0);
  const [date, setDate] = React.useState(open[0]?.date ?? "");
  const [slots, setSlots] = React.useState<AvailabilitySlot[] | null>(null);
  const [slot, setSlot] = React.useState<AvailabilitySlot | null>(null);
  const [form, setForm] = React.useState({ guestName: "", guestPhone: "", guestEmail: "", occasion: "", notes: "", allergyNotes: "", website: "" });
  const [allergies, setAllergies] = React.useState<AllergenCode[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const party = adults + children;
  const tooMany = party > maxParty;

  React.useEffect(() => {
    if (!date || tooMany) return;
    let live = true;
    setSlots(null);
    setSlot(null);
    slotsAction(date, party).then((s) => live && setSlots(s)).catch(() => live && setSlots([]));
    return () => { live = false; };
  }, [date, party, tooMany]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!slot) return;
    setError(null);
    start(async () => {
      const res = await reserveAction({ ...form, startsAt: slot.startsAt, adults, children, allergies, embed });
      if (!res.ok) {
        setError(res.error);
        // Créneau pris entre-temps : on rafraîchit les disponibilités
        slotsAction(date, party).then(setSlots).catch(() => {});
        return;
      }
      if (res.redirect.startsWith("http")) window.location.href = res.redirect;
      else router.push(res.redirect + (embed ? "?embed=1" : ""));
    });
  };

  const needsHold = hold && party >= hold.minParty;

  return (
    <div className="space-y-5">
      <div className={cn("text-center", embed && "sr-only")}>
        <p className="text-sm tracking-[0.2em] text-brand uppercase">La Table des Dombes</p>
        <h1 className="mt-1 font-serif text-4xl font-semibold">Réserver une table</h1>
        <p className="mt-2 text-muted-foreground">Cuisine bistronomique du terroir des Dombes · midi et soir</p>
      </div>

      <GlassCard className="space-y-5">
        <section aria-labelledby="party" className="space-y-2">
          <h2 id="party" className="flex items-center gap-2 font-medium"><Users className="size-4 text-salle" /> Combien serez-vous ?</h2>
          <div className="grid grid-cols-2 gap-3">
            <Stepper label="Adultes" value={adults} min={1} max={maxParty} onChange={setAdults} />
            <Stepper label="Enfants (−12 ans)" icon value={children} min={0} max={maxParty} onChange={setChildren} />
          </div>
          {tooMany && (
            <p className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">
              Au-delà de {maxParty} personnes, appelez-nous : nous préparerons votre venue ensemble (menu de groupe, privatisation…).
            </p>
          )}
        </section>

        {!tooMany && (
          <section aria-labelledby="date" className="space-y-2">
            <h2 id="date" className="flex items-center gap-2 font-medium"><CalendarDays className="size-4 text-salle" /> Quel jour ?</h2>
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {days.slice(0, 21).map((d) => {
                const closed = d.services.length === 0;
                return (
                  <button
                    key={d.date}
                    type="button"
                    disabled={closed}
                    onClick={() => setDate(d.date)}
                    aria-pressed={date === d.date}
                    aria-label={`${longDate(d.date)}${closed ? " (fermé)" : ""}`}
                    className={cn(
                      "flex w-14 shrink-0 flex-col items-center rounded-xl border py-1.5 text-xs transition-colors",
                      date === d.date ? "border-salle bg-salle text-black" : closed ? "border-transparent text-muted-foreground/40" : "border-glass-border hover:border-salle/60",
                    )}
                  >
                    <span className="capitalize">{weekday(d.date)}</span>
                    <span className="text-lg font-semibold tabular">{dayNum(d.date)}</span>
                    <span>{month(d.date)}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Label htmlFor="other-date" className="font-normal">Autre date :</Label>
              <Input
                id="other-date" type="date" className="w-auto" value={date} min={days[0]?.date} max={days.at(-1)?.date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
              />
            </div>
          </section>
        )}

        {!tooMany && date && (
          <section aria-labelledby="time" className="space-y-2">
            <h2 id="time" className="flex items-center gap-2 font-medium first-letter:uppercase"><Clock className="size-4 text-salle" /> À quelle heure, {longDate(date)} ?</h2>
            {slots === null ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Recherche des tables disponibles…</p>
            ) : slots.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {days.find((d) => d.date === date)?.services.length === 0 ? "Le restaurant est fermé ce jour-là." : `Plus de table pour ${party} ce jour-là. Essayez une autre date, ou appelez-nous : une place se libère parfois.`}
              </p>
            ) : (
              (["midi", "soir"] as const).map((s) => {
                const list = slots.filter((x) => x.service === s);
                if (!list.length) return null;
                return (
                  <div key={s} className="space-y-1.5">
                    <p className="text-xs tracking-wide text-muted-foreground uppercase">{s === "midi" ? "Déjeuner" : "Dîner"}</p>
                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                      {list.map((x) => (
                        <button
                          key={x.time}
                          type="button"
                          aria-pressed={slot?.time === x.time}
                          onClick={() => setSlot(x)}
                          className={cn(
                            "rounded-lg border py-2 text-sm font-medium tabular transition-colors",
                            slot?.time === x.time ? "border-salle bg-salle text-black" : "border-glass-border hover:border-salle/60",
                          )}
                        >
                          {x.time}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}
      </GlassCard>

      <AnimatePresence>
        {slot && !tooMany && (
          <motion.form
            onSubmit={submit}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="glass space-y-4 rounded-2xl p-5"
          >
            <p className="font-serif text-xl font-semibold first-letter:uppercase">
              {longDate(date)} à {slot.time} · {party} personne{party > 1 ? "s" : ""}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="name">Nom</Label>
                <Input id="name" autoComplete="name" required value={form.guestName} onChange={(e) => setForm({ ...form, guestName: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Téléphone</Label>
                <Input id="phone" type="tel" autoComplete="tel" required value={form.guestPhone} onChange={(e) => setForm({ ...form, guestPhone: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email <span className="font-normal text-muted-foreground">(confirmation et rappel)</span></Label>
                <Input id="email" type="email" autoComplete="email" value={form.guestEmail} onChange={(e) => setForm({ ...form, guestEmail: e.target.value })} />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Allergies ou intolérances</legend>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((a) => {
                  const on = allergies.includes(a.code as AllergenCode);
                  return (
                    <button
                      key={a.code}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setAllergies((l) => (on ? l.filter((x) => x !== a.code) : [...l, a.code as AllergenCode]))}
                      className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-alert bg-alert/20 text-alert" : "border-glass-border text-muted-foreground hover:text-foreground")}
                    >
                      {on && <Check className="mr-1 inline size-3" />}{a.fr}
                    </button>
                  );
                })}
              </div>
              {allergies.length > 0 && (
                <Input value={form.allergyNotes} onChange={(e) => setForm({ ...form, allergyNotes: e.target.value })} placeholder="Précisions pour la cuisine (qui, traces…)" aria-label="Précisions sur les allergies" />
              )}
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="occasion">Une occasion particulière ?</Label>
                <select
                  id="occasion"
                  value={form.occasion}
                  onChange={(e) => setForm({ ...form, occasion: e.target.value })}
                  className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <option value="">Non</option>
                  {OCCASIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="notes">Une demande ?</Label>
                <Textarea id="notes" rows={1} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Chaise haute, terrasse…" />
              </div>
            </div>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />

            {needsHold && (
              <p className="flex items-start gap-2 rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">
                <CreditCard className="mt-0.5 size-4 shrink-0" />
                <span>
                  Pour les groupes de {hold.minParty} personnes et plus, une empreinte bancaire garantit la réservation{hold.online ? " (page sécurisée Stripe à l'étape suivante)" : " : nous vous recontacterons pour la confirmer"}.
                  Aucun débit ; {hold.feeLabel} en cas d’absence sans annulation au moins {hold.cancelHours} h avant.
                </span>
              </p>
            )}
            {error && <p role="alert" className="rounded-lg bg-alert/10 px-3 py-2 text-sm text-alert">{error}</p>}

            <Button type="submit" size="lg" disabled={pending} className="w-full bg-salle text-black hover:bg-salle/90">
              {pending ? <Loader2 className="animate-spin" /> : <Check />} {needsHold && hold.online ? "Continuer vers la garantie" : "Confirmer la réservation"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Vos coordonnées servent uniquement à gérer votre réservation (confirmation, rappel la veille).
            </p>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}

function Stepper({ label, value, min, max, onChange, icon }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; icon?: boolean }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-glass-border px-3 py-2">
      <span className="flex items-center gap-1.5 text-sm">{icon && <Baby className="size-4 text-muted-foreground" />}{label}</span>
      <span className="flex items-center gap-2">
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Moins de ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus /></Button>
        <span className="w-6 text-center text-lg font-semibold tabular" aria-live="polite">{value}</span>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Plus de ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus /></Button>
      </span>
    </div>
  );
}
