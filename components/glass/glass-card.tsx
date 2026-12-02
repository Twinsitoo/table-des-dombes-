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

