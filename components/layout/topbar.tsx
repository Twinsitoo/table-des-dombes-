"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Bell, Menu, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { findNavItem } from "@/lib/navigation";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";
import { ServiceIndicator } from "./service-indicator";
import { NavLinks } from "./nav-links";
import { Logo } from "./logo";

export function Topbar({ alertCount = 0 }: { alertCount?: number }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const current = findNavItem(pathname);

  return (
    <header className="glass sticky top-3 z-20 flex h-14 items-center gap-3 rounded-2xl px-3 sm:px-4">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="grid size-9 place-items-center rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground lg:hidden"
        aria-label="Ouvrir le menu"
      >
        <Menu className="size-5" />
      </button>

      <div className="min-w-0 flex-1">
        <span className="truncate text-sm font-semibold lg:hidden">{current?.label ?? "La Table des Dombes"}</span>
        <ServiceIndicator className="hidden lg:flex" />
      </div>

      <button
        type="button"
        className="hidden h-9 w-64 items-center gap-2 rounded-xl border border-glass-border bg-glass px-3 text-sm text-muted-foreground transition-colors hover:text-foreground md:flex"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Rechercher un plat, un client…</span>
        <kbd className="rounded border border-border px-1.5 text-[10px]">Ctrl K</kbd>
      </button>

      <button
        type="button"
        className="relative grid size-9 place-items-center rounded-xl border border-glass-border bg-glass text-muted-foreground hover:text-foreground"
        aria-label={`Alertes${alertCount ? ` (${alertCount})` : ""}`}
      >
        <Bell className="size-4" />
        {alertCount > 0 && (
          <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-alert px-1 text-[10px] font-bold text-white tabular">
            {alertCount}
          </span>
        )}
      </button>
      <ThemeToggle />
      <UserMenu />

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className={cn("glass w-[280px] gap-0 p-0")}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <div className="flex h-16 items-center px-4">
            <Logo />
          </div>
          <div className="flex-1 overflow-y-auto px-3 pb-6">
            <NavLinks onNavigate={() => setOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
