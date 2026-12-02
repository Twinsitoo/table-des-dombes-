import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ROLES, ROLE_HOME, canAccess, moduleFromPath, type ModuleKey, type Role } from "./roles";
import type { SessionUser } from "./session-context";

export const DEMO_ROLE_COOKIE = "ltd_demo_role";

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

const DEMO_NAMES: Record<Role, string> = {
  gerant: "Gérant (démo)",
  manager: "Manager (démo)",
  serveur: "Serveur (démo)",
  chef: "Chef (démo)",
  commis: "Commis (démo)",
};

/**
 * Utilisateur courant (mis en cache pour la requête).
 * Sans Supabase configuré, l'app tourne en mode démo : session simulée par cookie,
 * rôle modifiable depuis le menu utilisateur.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  if (!isSupabaseConfigured()) {
    const jar = await cookies();
    const raw = jar.get(DEMO_ROLE_COOKIE)?.value;
    if (!raw) return null;
    const role: Role = (ROLES as readonly string[]).includes(raw) ? (raw as Role) : "gerant";
    return {
      id: "demo",
      fullName: DEMO_NAMES[role],
      email: null,
      role,
      restaurantId: "demo",
      restaurantName: "La Table des Dombes",
      demo: true,
    };
  }

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, restaurant_id, active, restaurants(name)")
    .eq("id", user.id)
    .single();
  if (!profile || !profile.active) return null;

  const restaurant = profile.restaurants as unknown as { name: string } | null;
  return {
    id: profile.id,
    fullName: profile.full_name,
    email: user.email ?? null,
    role: profile.role as Role,
    restaurantId: profile.restaurant_id,
    restaurantName: restaurant?.name ?? "La Table des Dombes",
    demo: false,
  };
});

/** Module correspondant au chemin courant (transmis par le middleware). */
export async function currentModule(): Promise<ModuleKey | null> {
  const h = await headers();
  return moduleFromPath(h.get("x-pathname") ?? "");
}

/** À appeler en tête de layout / page : session obligatoire + rôle autorisé. */
export async function requireUser(module?: ModuleKey | null): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (module && !canAccess(user.role, module)) redirect(ROLE_HOME[user.role]);
  return user;
}

/** Pour les Server Actions : lève une erreur au lieu de rediriger. */
export async function assertRole(...roles: Role[]): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new Error("Session expirée, reconnectez-vous.");
  if (roles.length && !roles.includes(user.role)) throw new Error("Action non autorisée pour votre rôle.");
  return user;
}
