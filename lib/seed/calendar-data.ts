import type { ServiceCalendar } from "@/lib/menu/service";
import { FRENCH_HOLIDAYS } from "@/lib/holidays";

/**
 * Horaires INDICATIFS (à ajuster dans Paramètres) : midi du mardi au dimanche,
 * soir du jeudi au samedi. Source unique du seed SQL et du mode démo.
 */
export const SEED_SERVICE_PERIODS: ServiceCalendar["periods"] = [
  ...[2, 3, 4, 5, 6, 7].map((weekday) => ({
    service: "midi" as const, weekday, opensAt: "12:00", closesAt: "14:30", lastSeatingAt: "13:45", capacityCovers: 65,
  })),
  ...[4, 5, 6].map((weekday) => ({
    service: "soir" as const, weekday, opensAt: "19:00", closesAt: "22:30", lastSeatingAt: "21:15", capacityCovers: 45,
  })),
];

export const SEED_CLOSURES: ServiceCalendar["closures"] = [
  { startsOn: "2027-01-04", endsOn: "2027-01-19", services: ["midi", "soir"], reason: "Congés annuels (exemple, à ajuster)" },
];

export const SEED_CALENDAR: ServiceCalendar = {
  periods: SEED_SERVICE_PERIODS,
  closures: SEED_CLOSURES,
  holidays: FRENCH_HOLIDAYS.filter((h) => h.date >= "2026-01-01" && h.date <= "2027-12-31").map((h) => ({
    date: h.date, label: h.label, restaurantOpen: true,
  })),
};
