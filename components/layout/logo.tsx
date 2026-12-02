import { cn } from "@/lib/utils";

/** Monogramme + nom en Playfair Display. */
export function Logo({ collapsed = false, className }: { collapsed?: boolean; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <span className="relative grid size-9 shrink-0 place-items-center rounded-xl border border-brand/30 bg-brand/10 font-serif text-lg font-semibold text-brand shadow-[0_0_24px_-6px_var(--brand)]">
        T
        <span className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full bg-cuisine" />
      </span>
      {!collapsed && (
        <span className="flex min-w-0 flex-col leading-none">
          <span className="truncate font-serif text-[17px] font-semibold text-brand">La Table des Dombes</span>
          <span className="mt-1 text-[10px] tracking-[0.2em] text-muted-foreground uppercase">Bistronomie · Ain</span>
        </span>
      )}
    </span>
  );
}
