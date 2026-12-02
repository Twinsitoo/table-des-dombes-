"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { DEMO_ROLE_COOKIE, isSupabaseConfigured } from "@/lib/auth/session";
import { ROLE_HOME, isRole, type Role } from "@/lib/auth/roles";

export interface LoginState {
  error?: string;
}

const credentials = z.object({
  email: z.string().trim().email("Adresse email invalide"),
  password: z.string().min(6, "Mot de passe trop court"),
  next: z.string().optional(),
});

/** Chemin interne uniquement (évite les redirections ouvertes). */
function safeNext(next: string | undefined) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!isSupabaseConfigured()) return { error: "Supabase n'est pas configuré : utilisez le mode démo." };
  const parsed = credentials.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error || !data.user) return { error: "Email ou mot de passe incorrect." };

  const { data: profile } = await supabase.from("profiles").select("role, active").eq("id", data.user.id).single();
  if (!profile?.active) {
    await supabase.auth.signOut();
    return { error: "Ce compte n'est pas actif. Contactez le gérant." };
  }
  redirect(safeNext(parsed.data.next) ?? ROLE_HOME[profile.role as Role]);
}

export async function enterDemo(formData: FormData) {
  if (isSupabaseConfigured()) redirect("/login");
  const raw = formData.get("role");
  const role: Role = isRole(raw) ? raw : "gerant";
  const jar = await cookies();
  jar.set(DEMO_ROLE_COOKIE, role, { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax", httpOnly: false });
  redirect(safeNext(String(formData.get("next") ?? "")) ?? ROLE_HOME[role]);
}
