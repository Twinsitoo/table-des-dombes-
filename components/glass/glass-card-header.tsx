import { cn } from "@/lib/utils";
import { ACCENT_CLASSES, type Accent } from "@/lib/navigation";

/** En-tête de carte (composant serveur/partagé : accepte une icône sans frontière client). */
export function GlassCardHeader({
  title,
  description,
  icon: Icon,
  accent = "brand",
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  accent?: Accent;
  action?: React.ReactNode;
  className?: string;
}) {
  const a = ACCENT_CLASSES[accent];
  return (
    <div className={cn("mb-4 flex items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", a.bg, a.text)}>
            <Icon className="size-[18px]" />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold">{title}</h3>
          {description && <p className="truncate text-xs text-muted-foreground">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}
