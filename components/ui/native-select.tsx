import * as React from "react";
import { cn } from "@/lib/utils";

/** Classes d'un <select> natif aligné sur les champs shadcn (meilleur sur mobile que les listes custom). */
export const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn(SELECT_CLASS, className)} {...props} />;
}
