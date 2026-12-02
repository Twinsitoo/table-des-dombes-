import { cn } from "@/lib/utils";

export function Shimmer({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-foreground/[0.07]", className)} />;
}

export function KpiSkeleton() {
  return (
    <div className="glass flex flex-col gap-4 rounded-2xl p-5">
      <div className="flex justify-between">
        <Shimmer className="h-3 w-24" />
        <Shimmer className="size-8" />
      </div>
      <Shimmer className="h-8 w-32" />
      <Shimmer className="h-3 w-20" />
    </div>
  );
}

export function CardSkeleton({ lines = 4, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("glass flex flex-col gap-3 rounded-2xl p-5", className)}>
      <Shimmer className="h-4 w-40" />
      {Array.from({ length: lines }).map((_, i) => (
        <Shimmer key={i} className="h-3" />
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Shimmer className="h-3 w-24" />
        <Shimmer className="h-9 w-72" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <KpiSkeleton key={i} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <CardSkeleton lines={8} className="lg:col-span-2" />
        <CardSkeleton lines={8} />
      </div>
    </div>
  );
}
