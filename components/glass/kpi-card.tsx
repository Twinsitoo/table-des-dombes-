"use client";

import * as React from "react";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT_CLASSES, type Accent } from "@/lib/navigation";
import { formatPercent } from "@/lib/format";
import { GlassCard } from "./glass-card";
import { CountUp } from "./count-up";

export interface KpiCardProps {
  label: string;
  value: number;
  format?: (v: number) => string;
  icon?: React.ComponentType<{ className?: string }>;
  accent?: Accent;
  /** Variation relative vs période précédente (0.12 = +12 %). */
  delta?: number | null;
  /** Une hausse est-elle une bonne nouvelle ? (false pour le food cost, la masse salariale…) */
  higherIsBetter?: boolean;
  hint?: React.ReactNode;
  /** Objectif : affiche une jauge (ex. food cost 30 %). */
  target?: { value: number; label: string; format?: (v: number) => string };
  footer?: React.ReactNode;
  className?: string;
  onClick?: () => void;
}

export function KpiCard({
  label,
  value,
  format,
  icon: Icon,
  accent = "brand",
  delta,
  higherIsBetter = true,
  hint,
  target,
  footer,
  className,
  onClick,
}: KpiCardProps) {
  const a = ACCENT_CLASSES[accent];
  const positive = delta != null && delta !== 0 ? (delta > 0) === higherIsBetter : null;
  const DeltaIcon = delta == null || delta === 0 ? Minus : delta > 0 ? TrendingUp : TrendingDown;
  const overTarget = target ? (higherIsBetter ? value < target.value : value > target.value) : false;

  return (
    <GlassCard interactive accent={accent} className={cn("flex flex-col gap-3", className)} onClick={onClick}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
        {Icon && (
          <span className={cn("grid size-8 place-items-center rounded-lg", a.bg, a.text)}>
            <Icon className="size-4" />
          </span>
        )}
      </div>

      <div className="flex items-end justify-between gap-2">
        <CountUp value={value} format={format} className="tabular text-3xl leading-none font-bold tracking-tight" />
        {delta !== undefined && (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular",
              positive === null && "bg-muted text-muted-foreground",
              positive === true && "bg-ok/15 text-ok",
              positive === false && "bg-alert/15 text-alert",
            )}
          >
            <DeltaIcon className="size-3" />
            {delta == null ? "—" : `${delta > 0 ? "+" : ""}${formatPercent(delta)}`}
          </span>
        )}
      </div>

      {target && (
        <div className="space-y-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full transition-all duration-700", overTarget ? "bg-alert" : "bg-ok")}
              style={{ width: `${Math.min(100, (value / (target.value * 1.5)) * 100)}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {target.label} :{" "}
            <span className={cn("font-medium", overTarget ? "text-alert" : "text-ok")}>
              {(target.format ?? format ?? String)(target.value)}
            </span>
          </p>
        </div>
      )}

      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {footer}
    </GlassCard>
  );
}
