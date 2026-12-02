import { redirect } from "next/navigation";
import { AnimatedBackground } from "@/components/glass";
import { AppShell } from "@/components/layout/app-shell";
import { SessionProvider } from "@/lib/auth/session-context";
import { getSessionUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <SessionProvider user={user}>
      <AnimatedBackground />
      <AppShell alertCount={0}>{children}</AppShell>
    </SessionProvider>
  );
}
