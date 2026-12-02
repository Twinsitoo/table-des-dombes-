import { cn } from "@/lib/utils";
import { formatMenuPrice } from "@/lib/format";

/**
 * Prix façon carte de La Table des Dombes :
 * prix sur place en blanc (couleur de texte), prix à emporter en turquoise.
 * `takeawayCents = null` → « non proposé à emporter ».
 */
export function PriceTag({
  dineInCents,
  takeawayCents,
  perKg,
  size = "md",
  showLabels = false,
  className,
}: {
  dineInCents?: number | null;
  takeawayCents?: number | null;
  perKg?: boolean;
  size?: "sm" | "md" | "lg";
  showLabels?: boolean;
  className?: string;
}) {
  const text = { sm: "text-sm", md: "text-base", lg: "text-xl" }[size];
  const unit = perKg ? " €/kg" : " €";
  return (
    <span className={cn("inline-flex items-baseline gap-2 font-semibold tabular whitespace-nowrap", text, className)}>
      {dineInCents != null && (
        <span title="Sur place">
          {showLabels && <span className="mr-1 text-xs font-normal text-muted-foreground">Sur place</span>}
          {formatMenuPrice(dineInCents)}
          {unit}
        </span>
      )}
      {dineInCents != null && takeawayCents !== undefined && <span className="text-muted-foreground/60">/</span>}
      {takeawayCents !== undefined &&
        (takeawayCents === null ? (
          <span className="text-xs font-normal text-muted-foreground italic">non proposé à emporter</span>
        ) : (
          <span className="text-brand" title="À emporter">
            {showLabels && <span className="mr-1 text-xs font-normal text-brand/70">Emporter</span>}
            {formatMenuPrice(takeawayCents)}
            {unit}
          </span>
        ))}
    </span>
  );
}
