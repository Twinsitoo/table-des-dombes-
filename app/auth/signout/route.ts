import { NextResponse } from "next/server";
import { DEMO_ROLE_COOKIE } from "@/lib/auth/session";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(DEMO_ROLE_COOKIE);
  return res;
}
