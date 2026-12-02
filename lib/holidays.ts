/** Jours fériés français (métropole), calculés (Pâques par l'algorithme de Meeus). */
function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

export function frenchHolidays(year: number): { date: string; label: string }[] {
  const e = easter(year);
  return [
    { date: `${year}-01-01`, label: "Jour de l'an" },
    { date: iso(addDays(e, 1)), label: "Lundi de Pâques" },
    { date: `${year}-05-01`, label: "Fête du Travail" },
    { date: `${year}-05-08`, label: "Victoire 1945" },
    { date: iso(addDays(e, 39)), label: "Ascension" },
    { date: iso(addDays(e, 50)), label: "Lundi de Pentecôte" },
    { date: `${year}-07-14`, label: "Fête nationale" },
    { date: `${year}-08-15`, label: "Assomption" },
    { date: `${year}-11-01`, label: "Toussaint" },
    { date: `${year}-11-11`, label: "Armistice 1918" },
    { date: `${year}-12-25`, label: "Noël" },
  ].sort((a, b) => a.date.localeCompare(b.date));
}

export const FRENCH_HOLIDAYS = [2026, 2027, 2028].flatMap(frenchHolidays);

export function isFrenchHoliday(dateIso: string) {
  return FRENCH_HOLIDAYS.some((h) => h.date === dateIso);
}
