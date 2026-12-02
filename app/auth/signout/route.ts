import { NextResponse } from "next/server";
import { DEMO_ROLE_COOKIE, isSupabaseConfigured } from "@/lib/auth/session";

export async function POST() {
  if (isSupabaseConfigured()) {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(DEMO_ROLE_COOKIE);
  return res;
}
