import { after } from "next/server";
import { AnimatedBackground } from "@/components/glass";
import { AppShell } from "@/components/layout/app-shell";
import { SessionProvider } from "@/lib/auth/session-context";
import { currentModule, requireUser } from "@/lib/auth/session";
import { sendLastCalls } from "@/lib/data/reservations";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Session obligatoire + contrôle du rôle sur le module demandé
  const user = await requireUser(await currentModule());

  // SMS « vous venez toujours ? » 2 h avant l'arrivée : en plus de la tâche planifiée,
  // vérifié à chaque ouverture de l'application (au plus toutes les 5 min).
  after(() => sendLastCalls({ throttle: true }).catch((e) => console.error("[sms avant arrivée]", e)));

  return (
    <SessionProvider user={user}>
      <AnimatedBackground />
      <AppShell alertCount={0}>{children}</AppShell>
    </SessionProvider>
  );
}
