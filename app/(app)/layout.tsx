import { AnimatedBackground } from "@/components/glass";
import { AppShell } from "@/components/layout/app-shell";
import { SessionProvider } from "@/lib/auth/session-context";
import { currentModule, requireUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Session obligatoire + contrôle du rôle sur le module demandé
  const user = await requireUser(await currentModule());

  return (
    <SessionProvider user={user}>
      <AnimatedBackground />
      <AppShell alertCount={0}>{children}</AppShell>
    </SessionProvider>
  );
}
