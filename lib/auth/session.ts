import "server-only";
import { cookies } from "next/headers";
import { ROLES, type Role } from "./roles";
import type { SessionUser } from "./session-context";

export const DEMO_ROLE_COOKIE = "ltd_demo_role";

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * Utilisateur courant.
 * Sans Supabase configuré, l'app tourne en mode démo (gérant par défaut,
 * rôle modifiable via le menu utilisateur) pour pouvoir tout parcourir.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (!isSupabaseConfigured()) {
    const jar = await cookies();
    const raw = jar.get(DEMO_ROLE_COOKIE)?.value as Role | undefined;
    const role: Role = raw && (ROLES as readonly string[]).includes(raw) ? raw : "gerant";
    return {
      id: "demo",
      fullName: role === "gerant" ? "Gérant (démo)" : `Équipe (démo)`,
      email: null,
      role,
      restaurantId: "demo",
      restaurantName: "La Table des Dombes",
      demo: true,
    };
  }
  return null;
}
