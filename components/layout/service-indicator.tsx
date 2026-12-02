"use client";

import { useEffect, useState } from "react";
import { Sun, Moon, Coffee } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatLongDate, formatTime } from "@/lib/format";

/** Service en cours (indicatif, les vrais horaires viennent des paramètres). */
function currentService(d: Date): { label: string; tone: string; Icon: typeof Sun } {
  const h = Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hour12: false, timeZone: "Europe/Paris" }).format(d));
  if (h >= 11 && h < 15) return { label: "Service du midi", tone: "text-cuisine", Icon: Sun };
  if (h >= 18 && h < 23) return { label: "Service du soir", tone: "text-brand", Icon: Moon };
  return { label: "Hors service", tone: "text-muted-foreground", Icon: Coffee };
}

export function ServiceIndicator({ className }: { className?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  if (!now) return <div className={cn("h-9 w-56", className)} />;
  const s = currentService(now);
  return (
    <div className={cn("flex items-center gap-2.5 text-sm", className)}>
      <s.Icon className={cn("size-4", s.tone)} />
      <span className="font-medium capitalize">{formatLongDate(now)}</span>
      <span className="tabular text-muted-foreground">{formatTime(now)}</span>
      <span className={cn("hidden rounded-full bg-foreground/[0.06] px-2 py-0.5 text-xs xl:inline", s.tone)}>{s.label}</span>
    </div>
  );
}
