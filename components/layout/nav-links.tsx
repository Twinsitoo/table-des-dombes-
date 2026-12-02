"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { NAV_GROUPS, ACCENT_CLASSES } from "@/lib/navigation";
import { canAccess } from "@/lib/auth/roles";
import { useSession } from "@/lib/auth/session-context";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function NavLinks({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { role } = useSession();

  return (
    <nav className="flex flex-col gap-5">
      {NAV_GROUPS.map((group) => {
        const items = group.items.filter((i) => canAccess(role, i.key));
        if (!items.length) return null;
        return (
          <div key={group.label} className="flex flex-col gap-0.5">
            {!collapsed ? (
              <p className="mb-1 px-3 text-[10px] font-semibold tracking-[0.16em] text-muted-foreground/70 uppercase">
                {group.label}
              </p>
            ) : (
              <div className="mx-auto mb-1 h-px w-6 bg-border" />
            )}
            {items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const a = ACCENT_CLASSES[item.accent];
              const link = (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "group relative flex h-9 items-center gap-3 rounded-xl px-3 text-sm transition-colors",
                    collapsed && "justify-center px-0",
                    active ? "text-foreground" : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId={collapsed ? "nav-active-collapsed" : "nav-active"}
                      className="absolute inset-0 rounded-xl border border-glass-border bg-foreground/[0.07]"
                      transition={{ type: "spring", stiffness: 400, damping: 34 }}
                    />
                  )}
                  {active && <span className={cn("absolute top-2 bottom-2 left-0 w-[3px] rounded-full", a.dot)} />}
                  <item.icon className={cn("relative size-[18px] shrink-0", active && a.text)} />
                  {!collapsed && <span className="relative truncate">{item.label}</span>}
                  {!collapsed && item.badge && (
                    <span className="relative ml-auto rounded-md bg-emporter/15 px-1.5 py-0.5 text-[10px] font-semibold text-emporter">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
              return collapsed ? (
                <Tooltip key={item.href}>
                  <TooltipTrigger render={link} />
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              ) : (
                link
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
