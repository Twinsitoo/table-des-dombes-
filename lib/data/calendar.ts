import "server-only";
import { demoDb } from "./demo-store";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/auth/session";
import { SEED_CALENDAR } from "@/lib/seed/calendar-data";
import type { ServiceCalendar } from "@/lib/menu/service";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase */

/**
 * Horaires, fermetures et jours fériés. Lu avec le client service role car
 * utilisé aussi par les pages publiques (carte QR, réservation, click & collect) ;
 * ces données ne sont pas sensibles.
 */
export const getServiceCalendar = cache(async (): Promise<ServiceCalendar> => {
  if (!isSupabaseConfigured()) return (demoDb() as { calendar?: ServiceCalendar }).calendar ?? SEED_CALENDAR;
  const { createAdminClient } = await import("@/lib/supabase/server");
  const db = createAdminClient();
  const [periods, closures, holidays] = await Promise.all([
    db.from("service_periods").select("*").eq("active", true),
    db.from("closures").select("*"),
    db.from("public_holidays").select("*"),
  ]);
  for (const r of [periods, closures, holidays]) if (r.error) throw new Error(r.error.message);
  const hhmm = (t: string) => t.slice(0, 5);
  return {
    periods: (periods.data as any[]).map((p) => ({
      service: p.service, weekday: p.weekday, opensAt: hhmm(p.opens_at), closesAt: hhmm(p.closes_at),
      lastSeatingAt: hhmm(p.last_seating_at), capacityCovers: p.capacity_covers,
      slotIntervalMinutes: p.slot_interval_minutes, maxCoversPerSlot: p.max_covers_per_slot,
    })),
    closures: (closures.data as any[]).map((c) => ({ startsOn: c.starts_on, endsOn: c.ends_on, services: c.services, reason: c.reason ?? undefined })),
    holidays: (holidays.data as any[]).map((h) => ({ date: h.day, label: h.label, restaurantOpen: h.restaurant_open })),
  };
});
