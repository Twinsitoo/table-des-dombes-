import { cn } from "@/lib/utils";
import { ALLERGEN_BY_CODE, type AllergenCode } from "@/lib/constants/allergens";

export function AllergenBadge({
  code,
  trace = false,
  lang = "fr",
  compact = false,
  highlight = false,
  className,
}: {
  code: AllergenCode;
  trace?: boolean;
  lang?: "fr" | "en";
  /** Abréviation seule (KDS, tickets). */
  compact?: boolean;
  /** Allergie signalée par le client : rouge vif. */
  highlight?: boolean;
  className?: string;
}) {
  const a = ALLERGEN_BY_CODE[code];
  const label = lang === "en" ? a.en : a.fr;
  return (
    <span
      title={`${label}${trace ? (lang === "en" ? " (traces)" : " (traces)") : ""}`}
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
        highlight
          ? "border-alert/50 bg-alert/20 text-alert"
          : trace
            ? "border-dashed border-warn/40 text-warn"
            : "border-warn/30 bg-warn/10 text-warn",
        className,
      )}
    >
      <span className="font-bold">{a.short}</span>
      {!compact && <span>{label}</span>}
    </span>
  );
}

export function AllergenList({
  codes,
  ...rest
}: { codes: AllergenCode[] } & Omit<React.ComponentProps<typeof AllergenBadge>, "code">) {
  if (!codes.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {codes.map((c) => (
        <AllergenBadge key={c} code={c} {...rest} />
      ))}
    </span>
  );
}
