/** Formatage français : €, JJ/MM/AAAA, 24 h, fuseau Europe/Paris. */
export const TZ = "Europe/Paris";

const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const eur0 = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const pct = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });

/** Montant en centimes → « 19,50 € ». */
export function formatCents(cents: number | null | undefined, opts?: { compact?: boolean }) {
  if (cents == null) return "—";
  const v = cents / 100;
  return opts?.compact ? eur0.format(v) : eur.format(v);
}

/** Montant en euros → « 19,50 € ». */
export function formatEuros(value: number | null | undefined, opts?: { compact?: boolean }) {
  if (value == null) return "—";
  return opts?.compact ? eur0.format(value) : eur.format(value);
}

/** Prix façon carte : « 19,50 » ou « 15 » (sans symbole). */
export function formatMenuPrice(cents: number) {
  const v = cents / 100;
  return Number.isInteger(v)
    ? v.toLocaleString("fr-FR")
    : v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatNumber(value: number, digits = 0) {
  return value.toLocaleString("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** 0.296 → « 29,6 % ». */
export function formatPercent(ratio: number | null | undefined) {
  if (ratio == null || Number.isNaN(ratio)) return "—";
  return pct.format(ratio);
}

/** Poids en grammes → « 1,2 kg » ou « 300 g ». */
export function formatWeight(grams: number) {
  return grams >= 1000 ? `${formatNumber(grams / 1000, 2)} kg` : `${formatNumber(grams)} g`;
}

type DateInput = Date | string | number;
const toDate = (d: DateInput) => (d instanceof Date ? d : new Date(d));

/** « 02/12/2026 » */
export function formatDate(d: DateInput) {
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ }).format(toDate(d));
}

/** « 20:30 » */
export function formatTime(d: DateInput) {
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }).format(toDate(d));
}

/** « 02/12/2026 20:30 » */
export function formatDateTime(d: DateInput) {
  return `${formatDate(d)} ${formatTime(d)}`;
}

/** « mercredi 02 décembre » */
export function formatLongDate(d: DateInput, withYear = false) {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    ...(withYear ? { year: "numeric" as const } : {}),
    timeZone: TZ,
  }).format(toDate(d));
}

/** « il y a 5 minutes » */
export function formatRelative(d: DateInput, now: Date = new Date()) {
  const diff = Math.round((toDate(d).getTime() - now.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(diff, "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

/** Durée en secondes → « 12:05 » (minuteurs KDS et tables). */
export function formatDuration(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
