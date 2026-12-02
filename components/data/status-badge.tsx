import { cn } from "@/lib/utils";
import type { StatusDef, Tone } from "@/lib/constants/statuses";

export const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground border-border",
  brand: "bg-brand/12 text-brand border-brand/25",
  salle: "bg-salle/12 text-salle border-salle/25",
  cuisine: "bg-cuisine/12 text-cuisine border-cuisine/25",
  emporter: "bg-emporter/12 text-emporter border-emporter/25",
  cave: "bg-cave/15 text-cave border-cave/30",
  ok: "bg-ok/12 text-ok border-ok/25",
  warn: "bg-warn/12 text-warn border-warn/25",
  alert: "bg-alert/12 text-alert border-alert/25",
};

const DOT: Record<Tone, string> = {
  neutral: "bg-muted-foreground",
  brand: "bg-brand",
  salle: "bg-salle",
  cuisine: "bg-cuisine",
  emporter: "bg-emporter",
  cave: "bg-cave",
  ok: "bg-ok",
  warn: "bg-warn",
  alert: "bg-alert",
};

interface StatusBadgeProps {
  /** Soit un statut d'un registre (RESERVATION_STATUS…) + sa clé, soit un libellé + un ton. */
  status?: string;
  registry?: Record<string, StatusDef>;
  label?: React.ReactNode;
  tone?: Tone;
  dot?: boolean;
  pulse?: boolean;
  className?: string;
}

export function StatusBadge({ status, registry, label, tone, dot = true, pulse, className }: StatusBadgeProps) {
  const def = status && registry ? registry[status] : undefined;
  const t: Tone = tone ?? def?.tone ?? "neutral";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE_CLASSES[t],
        className,
      )}
    >
      {dot && (
        <span className="relative flex size-1.5">
          {pulse && <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-75", DOT[t])} />}
          <span className={cn("relative inline-flex size-1.5 rounded-full", DOT[t])} />
        </span>
      )}
      {label ?? def?.label ?? status}
    </span>
  );
}
