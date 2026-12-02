import type { Metadata } from "next";
import { ChefHat, Crown, HandPlatter, Sparkles, UserCog, Utensils } from "lucide-react";
import { AnimatedBackground } from "@/components/glass";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { isSupabaseConfigured } from "@/lib/auth/session";
import { ROLE_LABELS, type Role } from "@/lib/auth/roles";
import { LoginForm } from "./login-form";
import { enterDemo } from "./actions";

export const metadata: Metadata = { title: "Connexion" };

const DEMO_ROLES: { role: Role; icon: typeof Crown; hint: string }[] = [
  { role: "gerant", icon: Crown, hint: "Accès total, chiffres et marges" },
  { role: "manager", icon: UserCog, hint: "Réservations, salle, cave, planning" },
  { role: "serveur", icon: HandPlatter, hint: "Prise de commande mobile" },
  { role: "chef", icon: ChefHat, hint: "Écran cuisine, carte, stocks, HACCP" },
  { role: "commis", icon: Utensils, hint: "Tâches HACCP, réceptions" },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const configured = isSupabaseConfigured();

  return (
    <main className="relative grid min-h-dvh place-items-center px-4 py-10">
      <AnimatedBackground />
      <ThemeToggle className="absolute top-4 right-4" />

      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Logo className="scale-125" collapsed />
          <h1 className="font-serif text-3xl font-semibold text-brand">La Table des Dombes</h1>
          <p className="text-sm text-muted-foreground">Cuisine maison et de saison · espace équipe</p>
        </div>

        <div className="glass glass-strong space-y-6 rounded-3xl p-6 sm:p-8">
          <LoginForm next={next} disabled={!configured} />

          {!configured && (
            <div className="space-y-3 border-t border-border pt-5">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Sparkles className="size-4 text-cuisine" />
                Mode démo
              </p>
              <p className="text-xs text-muted-foreground">
                Supabase n&apos;est pas encore configuré. Explorez l&apos;application avec un rôle :
              </p>
              <form action={enterDemo} className="grid gap-2">
                <input type="hidden" name="next" value={next ?? ""} />
                {DEMO_ROLES.map(({ role, icon: Icon, hint }) => (
                  <button
                    key={role}
                    type="submit"
                    name="role"
                    value={role}
                    className="group flex items-center gap-3 rounded-xl border border-glass-border bg-foreground/[0.03] px-3 py-2.5 text-left transition hover:border-brand/40 hover:bg-brand/10"
                  >
                    <span className="grid size-8 place-items-center rounded-lg bg-brand/10 text-brand">
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{ROLE_LABELS[role]}</span>
                      <span className="block truncate text-xs text-muted-foreground">{hint}</span>
                    </span>
                  </button>
                ))}
              </form>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
