"use client";

import { Euro, Users, Receipt, Percent, ShoppingBag, CalendarCheck, Scale, Wine, AlertTriangle, Sparkles } from "lucide-react";
import { KpiCard, GlassCard, GlassCardHeader } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { PriceTag } from "@/components/carte/price-tag";
import { AllergenList } from "@/components/carte/allergen-badge";
import { RESERVATION_STATUS, TABLE_STATUS, KITCHEN_STATUS } from "@/lib/constants/statuses";
import { formatEuros, formatPercent, formatNumber } from "@/lib/format";

const eur = (v: number) => formatEuros(v, { compact: true });
const pct = (v: number) => formatPercent(v);
const int = (v: number) => formatNumber(Math.round(v));

/**
 * Aperçu du design system (données fictives).
 * Remplacé par le vrai tableau de bord à l'étape « Dashboard ».
 */
export function DesignPreview() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="CA du jour" value={2840} format={eur} icon={Euro} accent="brand" delta={0.124} hint="Sur place 2 310 € · Emporter 380 € · Épicerie 150 €" />
        <KpiCard label="Couverts" value={86} format={int} icon={Users} accent="salle" delta={0.06} hint="Midi 52 · Soir 34" />
        <KpiCard label="Ticket moyen" value={33.1} format={(v) => formatEuros(v)} icon={Receipt} accent="emporter" delta={-0.021} hint="Nourriture 26,40 € · Boissons 6,70 €" />
        <KpiCard
          label="Food cost"
          value={0.296}
          format={pct}
          icon={Percent}
          accent="cuisine"
          delta={-0.012}
          higherIsBetter={false}
          target={{ value: 0.3, label: "Objectif" }}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <GlassCard className="lg:col-span-2">
          <GlassCardHeader title="La carte (extrait)" description="Prix sur place en blanc, à emporter en turquoise" icon={Sparkles} accent="cuisine" />
          <ul className="divide-y divide-border">
            {[
              { name: "Salade d'Automne", sub: "petite / grande", prices: [[1500, 1400], [1950, 1850]], all: ["fruits_coque", "lait"] as const },
              { name: "Grenouilles en persillade préparées comme en Dombes", sub: "Gratin dauphinois", prices: [[2900, 2800]], all: ["lait", "gluten"] as const },
              { name: "Onglet de bœuf à l'échalote", sub: "Frites fraîches et salade", prices: [[2700, null]], all: [] as const },
              { name: "Rillettes du Fumet des Dombes", sub: "Pot de 90 g · carpe au citron, truite à la Chartreuse, grenouille", prices: [[800, 650]], all: ["poissons"] as const },
            ].map((it) => (
              <li key={it.name} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-serif text-[15px] font-medium">{it.name}</p>
                  <p className="text-xs text-muted-foreground italic">{it.sub}</p>
                  <div className="mt-1.5">
                    <AllergenList codes={[...it.all]} compact />
                  </div>
                </div>
                <div className="flex flex-col items-start gap-1 sm:items-end">
                  {it.prices.map(([d, t], i) => (
                    <PriceTag key={i} dineInCents={d} takeawayCents={t} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </GlassCard>

        <GlassCard>
          <GlassCardHeader title="Alertes" description="Exemples de signaux" icon={AlertTriangle} accent="alert" />
          <ul className="space-y-3 text-sm">
            <li className="flex items-start gap-2"><StatusBadge tone="alert" label="Rupture" pulse /> Morilles sous le seuil minimum</li>
            <li className="flex items-start gap-2"><StatusBadge tone="warn" label="DLC" /> Crème 35 % : DLC demain</li>
            <li className="flex items-start gap-2"><StatusBadge tone="cuisine" label="Production" /> 3,4 kg de foie gras pour le 24/12</li>
            <li className="flex items-start gap-2"><StatusBadge tone="brand" label="Résa" /> 2 réservations non confirmées ce soir</li>
          </ul>
        </GlassCard>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Emporter du jour" value={14} format={int} icon={ShoppingBag} accent="emporter" />
        <KpiCard label="Réservations" value={23} format={int} icon={CalendarCheck} accent="salle" hint="dont 4 non confirmées" />
        <KpiCard label="Précommandes au kilo" value={12.6} format={(v) => `${formatNumber(v, 1)} kg`} icon={Scale} accent="cuisine" hint="Foie gras 7,2 kg · Saumon 5,4 kg" />
        <KpiCard label="Valeur de la cave" value={18450} format={eur} icon={Wine} accent="cave" />
      </div>

      <GlassCard>
        <GlassCardHeader title="Statuts" description="Réservations · tables · cuisine" />
        <div className="space-y-3">
          {[RESERVATION_STATUS, TABLE_STATUS, KITCHEN_STATUS].map((reg, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              {Object.keys(reg).map((k) => (
                <StatusBadge key={k} status={k} registry={reg} />
              ))}
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}
