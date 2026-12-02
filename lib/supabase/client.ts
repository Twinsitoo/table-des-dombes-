"use client";

import { createBrowserClient } from "@supabase/ssr";

/** Client Supabase côté navigateur (Realtime, uploads). */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
