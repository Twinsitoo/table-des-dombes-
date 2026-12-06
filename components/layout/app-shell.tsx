"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Sidebar, SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_WIDTH } from "./sidebar";
import { Topbar } from "./topbar";
import { MobileTabbar } from "./mobile-tabbar";

const STORAGE_KEY = "ltd:sidebar-collapsed";

export function AppShell({ children, alertCount }: { children: React.ReactNode; alertCount?: number }) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      /* stockage indisponible : on garde la valeur par défaut */
    }
  }, []);

  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(STORAGE_KEY, c ? "0" : "1");
      } catch {
        /* ignoré */
      }
      return !c;
    });

  const offset = (collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH) + 24;

  return (
    <div className="min-h-dvh">
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <motion.div
        initial={false}
        animate={{ "--sidebar-offset": `${offset}px` } as Record<string, string>}
        transition={{ type: "spring", stiffness: 320, damping: 34 }}
        className="px-3 pb-28 lg:pr-4 lg:pb-10 lg:pl-[var(--sidebar-offset)]"
        style={{ "--sidebar-offset": `${offset}px` } as React.CSSProperties}
      >
        <Topbar alertCount={alertCount} />
        <AnimatePresence mode="wait" initial={false}>
          <motion.main
            key={pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="mx-auto max-w-[1600px] pt-6"
          >
            {children}
          </motion.main>
        </AnimatePresence>
      </motion.div>
      <MobileTabbar />
    </div>
  );
}
