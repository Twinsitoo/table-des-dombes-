"use client";

import * as React from "react";
import { CalendarClock, CalendarOff, Percent, Plus, ShoppingBag, Target, Trash2, Users } from "lucide-react";
import { GlassCard, GlassCardHeader } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { formatCents, formatDate } from "@/lib/format";
import type { ServicePeriod } from "@/lib/menu/service";
import type { VatProfile } from "@/lib/carte/types";
import { cn } from "@/lib/utils";
import { closuresAction, objectivesAction, periodsAction, preorderSettingsAction, reservationSettingsAction, vatAction } from "./actions";
import { Field, useSave, type Props } from "./parametres-view";

const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const SERVICES = [{ key: "midi", label: "Midi", def: { opensAt: "12:00", closesAt: "14:30", lastSeatingAt: "13:45" } }, { key: "soir", label: "Soir", def: { opensAt: "19:00", closesAt: "22:30", lastSeatingAt: "21:15" } }] as const;
const num = (s: string) => Number(s.replace(",", ".")) || 0;
const euros = (c: number) => (c / 100).toFixed(2).replace(".", ",").replace(",00", "");

// ================================================================== Services & réservations
export function ServicesTab({ calendar, reservation }: Props) {
  const { pending, save } = useSave();
  const [periods, setPeriods] = React.useState<ServicePeriod[]>(calendar.periods);
  const [closures, setClosures] = React.useState(calendar.closures);
  const [r, setR] = React.useState(reservation);
  const find = (wd: number, s: "midi" | "soir") => periods.find((p) => p.weekday === wd && p.service === s);
  function toggle(wd: number, s: (typeof SERVICES)[number]) {
    const cur = find(wd, s.key);
    if (cur) setPeriods(periods.filter((p) => p !== cur));
    else {
      const model = periods.find((p) => p.service === s.key);
      setPeriods([...periods, { service: s.key, weekday: wd, ...s.def, capacityCovers: 45, slotIntervalMinutes: 15, maxCoversPerSlot: 20, ...(model ? { opensAt: model.opensAt, closesAt: model.closesAt, lastSeatingAt: model.lastSeatingAt, capacityCovers: model.capacityCovers } : {}) }]);
    }
  }
  const patch = (p: ServicePeriod, v: Partial<ServicePeriod>) => setPeriods(periods.map((x) => (x === p ? { ...x, ...v } : x)));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <GlassCard padding="none">
        <GlassCardHeader title="Horaires des services" description="Ouverture, dernière arrivée et capacité ; un service décoché = fermé ce jour-là" icon={CalendarClock} accent="salle"
          action={<Button size="sm" disabled={pending} onClick={() => save(() => periodsAction(periods.map((p) => ({ ...p, capacityCovers: p.capacityCovers ?? 45, slotIntervalMinutes: p.slotIntervalMinutes ?? 15, maxCoversPerSlot: p.maxCoversPerSlot ?? 20 }))), "Horaires enregistrés")}>Enregistrer</Button>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b border-glass-border text-xs text-muted-foreground"><th className="px-5 py-2 text-left font-medium">Jour</th>{SERVICES.map((s) => <th key={s.key} className="px-3 py-2 text-left font-medium">{s.label} : ouverture · dernière arrivée · fermeture · couverts</th>)}</tr></thead>
            <tbody>
              {DAYS.map((d, i) => (
                <tr key={d} className="border-b border-glass-border/50">
                  <td className="px-5 py-2 font-medium">{d}</td>
                  {SERVICES.map((s) => {
                    const p = find(i + 1, s.key);
                    return (
                      <td key={s.key} className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <Switch size="sm" checked={!!p} onCheckedChange={() => toggle(i + 1, s)} aria-label={`${d} ${s.label} ouvert`} />
                          {p ? (
                            <>
                              <Input aria-label="Ouverture" type="time" className="h-8 w-[92px]" value={p.opensAt} onChange={(e) => patch(p, { opensAt: e.target.value })} />
                              <Input aria-label="Dernière arrivée" type="time" className="h-8 w-[92px]" value={p.lastSeatingAt} onChange={(e) => patch(p, { lastSeatingAt: e.target.value })} />
                              <Input aria-label="Fermeture" type="time" className="h-8 w-[92px]" value={p.closesAt} onChange={(e) => patch(p, { closesAt: e.target.value })} />
                              <Input aria-label="Couverts" inputMode="numeric" className="h-8 w-14" value={p.capacityCovers ?? 45} onChange={(e) => patch(p, { capacityCovers: Math.round(num(e.target.value)) })} />
                            </>
                          ) : <span className="text-muted-foreground">Fermé</span>}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <GlassCard padding="none">
          <GlassCardHeader title="Réservations et no-show" description="Règles appliquées en ligne et au téléphone" icon={Users} accent="salle" />
          <div className="grid gap-3 p-5 pt-0 sm:grid-cols-2">
            <Field id="r-d" label="Durée d’une table (min)"><Input id="r-d" inputMode="numeric" value={r.durationMinutes} onChange={(e) => setR({ ...r, durationMinutes: Math.round(num(e.target.value)) })} /></Field>
            <Field id="r-l" label="Délai minimum en ligne (min)"><Input id="r-l" inputMode="numeric" value={r.onlineLeadMinutes} onChange={(e) => setR({ ...r, onlineLeadMinutes: Math.round(num(e.target.value)) })} /></Field>
            <Field id="r-h" label="Réservable jusqu’à (jours)"><Input id="r-h" inputMode="numeric" value={r.onlineHorizonDays} onChange={(e) => setR({ ...r, onlineHorizonDays: Math.round(num(e.target.value)) })} /></Field>
            <Field id="r-m" label="Groupe maximum en ligne"><Input id="r-m" inputMode="numeric" value={r.onlineMaxParty} onChange={(e) => setR({ ...r, onlineMaxParty: Math.round(num(e.target.value)) })} /></Field>
            <label className="flex items-center justify-between gap-3 text-sm sm:col-span-2"><span>Empreinte bancaire pour les groupes (Stripe)</span><Switch checked={r.noShow.enabled} onCheckedChange={(v) => setR({ ...r, noShow: { ...r.noShow, enabled: v } })} /></label>
            {r.noShow.enabled && (
              <>
                <Field id="r-g" label="À partir de (personnes)"><Input id="r-g" inputMode="numeric" value={r.noShow.minPartySize} onChange={(e) => setR({ ...r, noShow: { ...r.noShow, minPartySize: Math.round(num(e.target.value)) } })} /></Field>
                <Field id="r-f" label="Montant par personne (€)"><Input id="r-f" inputMode="decimal" value={euros(r.noShow.feePerPersonCents)} onChange={(e) => setR({ ...r, noShow: { ...r.noShow, feePerPersonCents: Math.round(num(e.target.value) * 100) } })} /></Field>
                <Field id="r-c" label="Annulation gratuite jusqu’à (h avant)" className="sm:col-span-2"><Input id="r-c" inputMode="numeric" value={r.noShow.cancelHours} onChange={(e) => setR({ ...r, noShow: { ...r.noShow, cancelHours: Math.round(num(e.target.value)) } })} /></Field>
              </>
            )}
            <div className="flex justify-end sm:col-span-2"><Button disabled={pending} onClick={() => save(() => reservationSettingsAction(r), "Règles de réservation enregistrées")}>Enregistrer</Button></div>
          </div>
        </GlassCard>

        <GlassCard padding="none">
          <GlassCardHeader title="Fermetures exceptionnelles" description="Congés, travaux, privatisations ; les jours fériés sont gérés automatiquement" icon={CalendarOff} accent="alert"
            action={<Button size="sm" variant="outline" onClick={() => setClosures([...closures, { startsOn: today, endsOn: today, services: ["midi", "soir"], reason: "" }])}><Plus /> Ajouter</Button>} />
          <div className="space-y-2 p-5 pt-0">
            {closures.length === 0 && <p className="text-sm text-muted-foreground">Aucune fermeture prévue.</p>}
            {closures.map((c, i) => {
              const upd = (v: Partial<typeof c>) => setClosures(closures.map((x, k) => (k === i ? { ...x, ...v } : x)));
              const past = c.endsOn < today;
              return (
                <div key={i} className={cn("grid grid-cols-2 gap-2 rounded-xl border border-glass-border p-2.5 sm:grid-cols-[130px_130px_1fr_auto]", past && "opacity-55")}>
                  <Input aria-label="Du" type="date" value={c.startsOn} onChange={(e) => upd({ startsOn: e.target.value })} />
                  <Input aria-label="Au" type="date" value={c.endsOn} onChange={(e) => upd({ endsOn: e.target.value })} />
                  <Input aria-label="Motif" className="col-span-2 sm:col-span-1" value={c.reason ?? ""} placeholder="Motif (congés annuels…)" onChange={(e) => upd({ reason: e.target.value })} />
                  <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1">
                    <NativeSelect aria-label="Services" value={c.services.join(",")} onChange={(e) => upd({ services: e.target.value.split(",") as ("midi" | "soir")[] })} className="w-36">
                      <option value="midi,soir">Journée</option><option value="midi">Midi</option><option value="soir">Soir</option>
                    </NativeSelect>
                    <Button size="icon-sm" variant="ghost" aria-label="Supprimer la fermeture" onClick={() => setClosures(closures.filter((_, k) => k !== i))}><Trash2 /></Button>
                  </div>
                  {past && <p className="col-span-full text-xs text-muted-foreground">Passée ({formatDate(c.endsOn)})</p>}
                </div>
              );
            })}
            <div className="flex justify-end pt-1"><Button disabled={pending} onClick={() => save(() => closuresAction(closures.map((c) => ({ ...c, reason: c.reason || undefined }))), "Fermetures enregistrées")}>Enregistrer</Button></div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}

// ================================================================== Emporter & précommandes
export function EmporterTab({ preorder, takeawayRuleCents }: Props) {
  const { pending, save } = useSave();
  const [rule, setRule] = React.useState(euros(takeawayRuleCents));
  const [lead, setLead] = React.useState(String(preorder.minLeadDays));
  const [depType, setDepType] = React.useState(preorder.deposit.type);
  const [depVal, setDepVal] = React.useState(preorder.deposit.type === "percent" ? String(Math.round(preorder.deposit.value * 100)) : preorder.deposit.type === "fixed_cents" ? euros(preorder.deposit.value) : "0");
  const ruleCents = Math.round(num(rule) * 100);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <GlassCard padding="none">
        <GlassCardHeader title="Prix à emporter" description="Règle par défaut ; chaque article reste modifiable dans la carte" icon={ShoppingBag} accent="emporter" />
        <div className="space-y-3 p-5 pt-0">
          <Field id="t-r" label="Réduction par rapport au prix sur place (€)" hint={`Exemple : un plat à 24 € sur place sera proposé à ${formatCents(Math.max(0, 2400 - ruleCents))} à emporter.`}>
            <Input id="t-r" inputMode="decimal" value={rule} onChange={(e) => setRule(e.target.value)} />
          </Field>
        </div>
      </GlassCard>
      <GlassCard padding="none">
        <GlassCardHeader title="Précommandes au kilo" description="Foie gras, saumon fumé… pour les fêtes et sur commande" icon={ShoppingBag} accent="emporter" />
        <div className="grid gap-3 p-5 pt-0 sm:grid-cols-2">
          <Field id="p-l" label="Délai minimum (jours)" className="sm:col-span-2"><Input id="p-l" inputMode="numeric" value={lead} onChange={(e) => setLead(e.target.value)} /></Field>
          <Field id="p-t" label="Acompte">
            <NativeSelect id="p-t" value={depType} onChange={(e) => setDepType(e.target.value as typeof depType)}>
              <option value="percent">Pourcentage</option><option value="fixed_cents">Montant fixe</option><option value="none">Aucun</option>
            </NativeSelect>
          </Field>
          {depType !== "none" && <Field id="p-v" label={depType === "percent" ? "Pourcentage (%)" : "Montant (€)"}><Input id="p-v" inputMode="decimal" value={depVal} onChange={(e) => setDepVal(e.target.value)} /></Field>}
          <p className="text-xs text-muted-foreground sm:col-span-2">L’acompte est réglé en ligne par Stripe ; le solde est encaissé sur la caisse au retrait.</p>
        </div>
      </GlassCard>
      <div className="flex justify-end lg:col-span-2">
        <Button
          disabled={pending}
          onClick={() => save(() => preorderSettingsAction({
            takeawayRuleCents: ruleCents,
            preorder: {
              minLeadDays: Math.round(num(lead)),
              deposit: depType === "percent" ? { type: "percent", value: num(depVal) / 100 } : depType === "fixed_cents" ? { type: "fixed_cents", value: Math.round(num(depVal) * 100) } : { type: "none", value: 0 },
            },
          }), "Règles emporter enregistrées")}
        >
          Enregistrer
        </Button>
      </div>
    </div>
  );
}

// ================================================================== TVA
const MODE_LABELS = { sur_place: "Sur place", emporter: "À emporter", au_kilo: "Au kilo" } as const;

export function TvaTab({ vatProfiles }: Props) {
  const { pending, save } = useSave();
  const [profiles, setProfiles] = React.useState<VatProfile[]>(vatProfiles);
  const setRule = (pi: number, ri: number, v: Partial<VatProfile["rules"][number]>) =>
    setProfiles(profiles.map((p, i) => (i === pi ? { ...p, rules: p.rules.map((r, k) => (k === ri ? { ...r, ...v } : r)) } : p)));
  return (
    <div className="space-y-4">
      <GlassCard padding="none">
        <GlassCardHeader title="Profils de TVA" description="Taux par catégorie et par mode de consommation ; ventilation possible pour les articles mixtes" icon={Percent} accent="brand"
          action={<Button size="sm" disabled={pending} onClick={() => save(() => vatAction(profiles.map((p) => ({ id: p.id, rules: p.rules }))), "Taux de TVA enregistrés")}>Enregistrer</Button>} />
        <div className="grid gap-3 p-5 pt-0 md:grid-cols-2">
          {profiles.map((p, pi) => (
            <div key={p.id} className="rounded-xl border border-glass-border p-3">
              <p className="font-medium">{p.name}</p>
              {p.description && <p className="mb-2 text-xs text-muted-foreground">{p.description}</p>}
              <div className="space-y-1.5">
                {p.rules.map((r, ri) => (
                  <div key={ri} className="grid grid-cols-[1fr_96px_80px] items-center gap-2 text-sm">
                    <span>{MODE_LABELS[r.mode as keyof typeof MODE_LABELS] ?? r.mode}{r.label ? <span className="text-muted-foreground"> · {r.label}</span> : null}</span>
                    <NativeSelect aria-label="Taux" value={String(r.rate)} onChange={(e) => setRule(pi, ri, { rate: Number(e.target.value) })}>
                      <option value="0.055">5,5 %</option><option value="0.1">10 %</option><option value="0.2">20 %</option>
                    </NativeSelect>
                    <div className="flex items-center gap-1"><Input aria-label="Part" inputMode="numeric" className="h-8" value={Math.round(r.share * 100)} onChange={(e) => setRule(pi, ri, { share: Math.min(100, Math.max(1, Math.round(num(e.target.value)))) / 100 })} /><span className="text-xs text-muted-foreground">%</span></div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </GlassCard>
      <p className="text-xs text-muted-foreground">Rappel : 10 % pour la restauration sur place et les plats à consommer immédiatement, 5,5 % pour les produits alimentaires emportés non consommés immédiatement, 20 % pour les boissons alcoolisées. Les ventilations des articles mixtes (formule avec champagne) sont à valider avec l’expert-comptable.</p>
    </div>
  );
}

// ================================================================== Objectifs
export function ObjectifsTab({ objectives }: Props) {
  const { pending, save } = useSave();
  const [v, setV] = React.useState({
    foodCost: String(Math.round(objectives.foodCostTarget * 100)), wine: String(objectives.wineCoefficient).replace(".", ","),
    labour: String(Math.round(objectives.labourRatioTarget * 100)), ca: String(Math.round(objectives.monthlyRevenueTargetCents / 100)),
  });
  return (
    <GlassCard padding="none" className="max-w-3xl">
      <GlassCardHeader title="Objectifs de gestion" description="Utilisés par le tableau de bord, les fiches techniques, la cave et le planning" icon={Target} accent="brand" />
      <div className="grid gap-4 p-5 pt-0 sm:grid-cols-2">
        <Field id="o-fc" label="Food cost cible (%)" hint="Coût matière / prix de vente HT. Alerte sur les plats au-dessus."><Input id="o-fc" inputMode="numeric" value={v.foodCost} onChange={(e) => setV({ ...v, foodCost: e.target.value })} /></Field>
        <Field id="o-w" label="Coefficient vins" hint="Prix de vente TTC / prix d’achat HT conseillé."><Input id="o-w" inputMode="decimal" value={v.wine} onChange={(e) => setV({ ...v, wine: e.target.value })} /></Field>
        <Field id="o-l" label="Ratio masse salariale (%)" hint="Coût chargé / CA HT. Affiché sur le planning."><Input id="o-l" inputMode="numeric" value={v.labour} onChange={(e) => setV({ ...v, labour: e.target.value })} /></Field>
        <Field id="o-ca" label="Objectif de CA mensuel HT (€)"><Input id="o-ca" inputMode="numeric" value={v.ca} onChange={(e) => setV({ ...v, ca: e.target.value })} /></Field>
        <div className="flex items-center justify-between gap-3 sm:col-span-2">
          <StatusBadge label={`Objectif journalier ≈ ${formatCents(Math.round((num(v.ca) * 100) / 22))} sur 22 jours d’ouverture`} tone="neutral" />
          <Button
            disabled={pending}
            onClick={() => save(() => objectivesAction({ foodCostTarget: num(v.foodCost) / 100, wineCoefficient: num(v.wine), labourRatioTarget: num(v.labour) / 100, monthlyRevenueTargetCents: Math.round(num(v.ca) * 100) }), "Objectifs enregistrés")}
          >
            Enregistrer
          </Button>
        </div>
      </div>
    </GlassCard>
  );
}
