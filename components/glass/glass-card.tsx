"use client";

import * as React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";
import { ACCENT_CLASSES, type Accent } from "@/lib/navigation";

export interface GlassCardProps extends HTMLMotionProps<"div"> {
  /** Lift + halo coloré au survol. */
  interactive?: boolean;
  accent?: Accent;
  /** Fond un peu plus opaque (panneaux principaux, modales). */
  strong?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
}

const PADDING = { none: "", sm: "p-3", md: "p-5", lg: "p-6" } as const;

export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(function GlassCard(
  { className, interactive = false, accent = "brand", strong = false, padding = "md", children, ...props },
  ref,
) {
  return (
    <motion.div
      ref={ref}
      className={cn(
        "glass rounded-2xl transition-shadow duration-300",
        strong && "glass-strong",
        PADDING[padding],
        interactive && ["cursor-pointer", ACCENT_CLASSES[accent].glow],
        className,
      )}
      whileHover={interactive ? { y: -3 } : undefined}
      transition={{ type: "spring", stiffness: 300, damping: 24 }}
      {...props}
    >
      {children}
    </motion.div>
  );
});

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
