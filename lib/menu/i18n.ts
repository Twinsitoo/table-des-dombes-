import type { PublicLang } from "./public";

export const PUBLIC_STRINGS = {
  fr: {
    title: "La carte",
    tagline: "Bistronomie au cœur de la Dombes",
    serviceNow: { midi: "Service du midi en cours", soir: "Service du soir en cours" },
    serviceNext: { midi: "Prochain service : midi", soir: "Prochain service : soir" },
    lunch: "Midi",
    dinner: "Soir",
    dineIn: "Sur place",
    takeaway: "À emporter",
    takeawayHint: "Prix à emporter : à commander au comptoir ou par téléphone.",
    closedLong: "Aucun service prévu prochainement : la carte ci-dessous est indicative.",
    holiday: "Jour férié",
    specials: "Suggestions de la semaine",
    specialsHint: (from: string, to: string) => `Du ${from} au ${to}, uniquement le midi.`,
    menus: "Menus & formules",
    supplements: "Suppléments",
    replaces: "à la place de",
    only: "Uniquement",
    upTo: (age: number) => `jusqu'à ${age} ans`,
    byWeight: "Sur commande, au poids",
    byWeightHint: (days: number) => `À commander au moins ${days} jours à l'avance.`,
    perKg: "€/kg",
    sides: "Accompagnement",
    homemade: "Fait maison",
    allergens: "Allergènes",
    allergenFilter: "Filtrer les allergènes",
    allergenPrompt: "Je ne peux pas manger :",
    hideDishes: "Masquer les plats concernés",
    contains: "Contient",
    clear: "Effacer",
    nothing: "Aucun plat ne correspond.",
    noTakeaway: "Aucun plat à emporter pour ce service.",
    legal:
      "Prix nets en euros, service compris. Les allergènes indiqués concernent les 14 allergènes à déclaration obligatoire ; des traces peuvent être présentes. En cas d'allergie, signalez-le à l'équipe avant de commander.",
    homemadeLegend: "Plat élaboré sur place à partir de produits bruts.",
    language: "English",
  },
  en: {
    title: "Our menu",
    tagline: "Bistronomy in the heart of the Dombes",
    serviceNow: { midi: "Lunch service now", soir: "Dinner service now" },
    serviceNext: { midi: "Next service: lunch", soir: "Next service: dinner" },
    lunch: "Lunch",
    dinner: "Dinner",
    dineIn: "Dine in",
    takeaway: "Takeaway",
    takeawayHint: "Takeaway prices: order at the counter or by phone.",
    closedLong: "No service planned soon: the menu below is for information only.",
    holiday: "Bank holiday",
    specials: "This week's specials",
    specialsHint: (from: string, to: string) => `From ${from} to ${to}, lunchtime only.`,
    menus: "Set menus",
    supplements: "Supplements",
    replaces: "instead of",
    only: "Only",
    upTo: (age: number) => `up to ${age} years old`,
    byWeight: "To order, by weight",
    byWeightHint: (days: number) => `Please order at least ${days} days in advance.`,
    perKg: "€/kg",
    sides: "Served with",
    homemade: "Homemade",
    allergens: "Allergens",
    allergenFilter: "Filter allergens",
    allergenPrompt: "I can't eat:",
    hideDishes: "Hide matching dishes",
    contains: "Contains",
    clear: "Clear",
    nothing: "No dish matches.",
    noTakeaway: "No takeaway dishes for this service.",
    legal:
      "Net prices in euros, service included. Allergens shown cover the 14 major allergens; traces may be present. If you have an allergy, please tell our team before ordering.",
    homemadeLegend: "Made on site from raw ingredients.",
    language: "Français",
  },
} as const;

export type PublicStrings = (typeof PUBLIC_STRINGS)[PublicLang];

export function formatPublicDate(date: string, lang: PublicLang, withWeekday = true) {
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "fr-FR", {
    weekday: withWeekday ? "long" : undefined, day: "2-digit", month: "2-digit", year: withWeekday ? undefined : "numeric", timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

export function formatPublicPrice(cents: number, lang: PublicLang) {
  const v = cents / 100;
  const s = v.toLocaleString(lang === "en" ? "en-GB" : "fr-FR", {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2,
  });
  return lang === "en" ? `€${s}` : `${s} €`;
}
