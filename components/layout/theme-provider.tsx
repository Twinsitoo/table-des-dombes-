"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/** Sombre par défaut ; le clair est une variante « verre givré ». */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  );
}
