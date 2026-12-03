/**
 * Calendrier des services — miroir TypeScript des fonctions SQL
 * service_at / is_closed / is_public_holiday (supabase/migrations/…_core.sql).
 * Pur et isomorphe : utilisable côté serveur comme côté client.
 */
import type { Service } from "@/lib/carte/types";
import { TZ } from "@/lib/format";

export interface ServicePeriod {
  service: Service;
  weekday: number; // 1 = lundi (ISO)
  opensAt: string; // HH:MM
  closesAt: string;
  lastSeatingAt: string;
  capacityCovers?: number;
  /** Pas des créneaux de réservation (15 min par défaut). */
  slotIntervalMinutes?: number;
  /** Couverts maximum arrivant sur un même créneau (20 par défaut). */
  maxCoversPerSlot?: number;
}

export interface ServiceCalendar {
  periods: ServicePeriod[];
  closures: { startsOn: string; endsOn: string; services: Service[]; reason?: string }[];
  holidays: { date: string; label: string; restaurantOpen: boolean }[];
}

/** Date (AAAA-MM-JJ), jour ISO et heure (HH:MM) à Paris pour un instant donné. */
export function parisParts(at: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short",
    }).formatToParts(at).map((x) => [x.type, x.value]),
  );
  const wd = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday) + 1;
  const hour = p.hour === "24" ? "00" : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: wd, time: `${hour}:${p.minute}` };
}

export function isoWeekday(date: string) {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export function addDaysIso(date: string, n: number) {
  return new Date(new Date(`${date}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
}

export function holidayOn(cal: ServiceCalendar, date: string) {
  return cal.holidays.find((h) => h.date === date) ?? null;
}

export function periodFor(cal: ServiceCalendar, date: string, service: Service) {
  return cal.periods.find((p) => p.service === service && p.weekday === isoWeekday(date)) ?? null;
}

export function isClosed(cal: ServiceCalendar, date: string, service: Service) {
  if (cal.closures.some((c) => date >= c.startsOn && date <= c.endsOn && c.services.includes(service))) return true;
  const h = holidayOn(cal, date);
  if (h && !h.restaurantOpen) return true;
  return !periodFor(cal, date, service);
}

/** Service en cours à cet instant (null hors service ou fermé). */
export function serviceAt(cal: ServiceCalendar, at: Date): Service | null {
  const { date, weekday, time } = parisParts(at);
  const p = cal.periods.find((x) => x.weekday === weekday && time >= x.opensAt && time <= x.closesAt);
  if (!p || isClosed(cal, date, p.service)) return null;
  return p.service;
}

export interface ServiceSlot {
  date: string;
  service: Service;
  period: ServicePeriod;
  /** true si ce service est en cours à l'instant `at`. */
  now: boolean;
}

/**
 * Prochain service ouvert à partir de `at` (en cours compris), éventuellement
 * limité à un type de service. Cherche jusqu'à 60 jours (congés annuels).
 */
export function nextService(cal: ServiceCalendar, at: Date, only?: Service): ServiceSlot | null {
  const { date: today, time } = parisParts(at);
  for (let i = 0; i < 60; i++) {
    const date = addDaysIso(today, i);
    for (const service of ["midi", "soir"] as const) {
      if (only && service !== only) continue;
      const period = periodFor(cal, date, service);
      if (!period || isClosed(cal, date, service)) continue;
      if (i === 0 && time > period.closesAt) continue;
      return { date, service, period, now: i === 0 && time >= period.opensAt };
    }
  }
  return null;
}
