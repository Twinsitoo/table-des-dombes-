/**
 * Clients, fidélité et avis : règles métier pures.
 */
import type { Tone } from "@/lib/constants/statuses";
import type { AllergenCode } from "@/lib/constants/allergens";

export interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  company?: string;
  birthday: string | null; // AAAA-MM-JJ
  importantDates: { label: string; date: string }[];
  allergies: AllergenCode[];
  allergyNotes?: string;
  preferences?: string;
  internalNotes?: string;
  tags: string[];
  marketingOptIn: boolean;
  smsOptIn: boolean;
  loyaltyPoints: number;
  visitsCount: number;
  noShowCount: number;
  totalSpentCents: number;
  lastVisitAt: string | null;
  firstVisitAt: string | null;
  createdAt: string;
}

export type VisitKind = "sur_place" | "emporter" | "precommande" | "evenement";

export interface Visit {
  id: string;
  customerId: string;
  date: string; // ISO
  kind: VisitKind;
  amountCents: number;
  covers: number | null;
  label: string;
}

export interface LoyaltyTx {
  id: string;
  customerId: string;
  points: number;
  reason: string;
  createdAt: string;
}

export type GiftCardStatus = "active" | "utilisee" | "expiree" | "annulee";

export interface GiftCard {
  id: string;
  code: string;
  kind: "montant" | "menu";
  amountCents: number | null;
  balanceCents: number | null;
  setMenuId: string | null;
  setMenuName?: string;
  covers: number | null;
  purchaserName?: string;
  beneficiaryName?: string;
  message?: string;
  status: GiftCardStatus;
  issuedAt: string;
  expiresOn: string | null;
}

export type Platform = "google" | "tripadvisor" | "thefork" | "facebook" | "interne";

export interface Review {
  id: string;
  platform: Platform;
  authorName: string;
  rating: number;
  title?: string;
  content: string;
  publishedAt: string;
  customerId: string | null;
  suggestedReply?: string;
  reply?: string;
  repliedAt: string | null;
  sentiment: "positif" | "neutre" | "negatif";
  topics: string[];
}

// ------------------------------------------------------------------ Libellés
export const VISIT_LABELS: Record<VisitKind, string> = { sur_place: "Repas sur place", emporter: "À emporter", precommande: "Précommande", evenement: "Événement" };
export const PLATFORM_META: Record<Platform, { label: string; color: string }> = {
  google: { label: "Google", color: "#4285f4" },
  tripadvisor: { label: "TripAdvisor", color: "#34e0a1" },
  thefork: { label: "TheFork", color: "#00a77f" },
  facebook: { label: "Facebook", color: "#1877f2" },
  interne: { label: "Questionnaire interne", color: "#e9b872" },
};
export const GIFT_STATUS: Record<GiftCardStatus, { label: string; tone: Tone }> = {
  active: { label: "Active", tone: "ok" }, utilisee: { label: "Utilisée", tone: "neutral" }, expiree: { label: "Expirée", tone: "warn" }, annulee: { label: "Annulée", tone: "alert" },
};
export const TAG_SUGGESTIONS = ["habitué", "vip", "pro", "fêtes", "végétarien", "anniversaire", "presse", "voisin"];

// ------------------------------------------------------------------ Fidélité
/** 1 point par euro dépensé ; 100 points = 10 € offerts (ou un dessert maison). */
export const LOYALTY = { pointsPerEuro: 1, rewardThreshold: 100, rewardValueCents: 1000, rewardLabel: "10 € offerts ou un dessert maison" } as const;
export const loyaltyPointsFor = (amountCents: number) => Math.floor((amountCents / 100) * LOYALTY.pointsPerEuro);
export function loyaltyLevel(visits: number, spentCents: number): { label: string; tone: Tone } {
  if (visits >= 12 || spentCents >= 150_000) return { label: "Ambassadeur", tone: "brand" };
  if (visits >= 5) return { label: "Habitué", tone: "ok" };
  if (visits >= 2) return { label: "Revenu", tone: "salle" };
  return { label: "Découverte", tone: "neutral" };
}

// ------------------------------------------------------------------ Segmentation
export type SegmentKey = "habitues" | "perdus" | "fetes" | "gros_paniers" | "anniversaires" | "nouveaux" | "allergies";
export const SEGMENTS: Record<SegmentKey, { label: string; description: string; tone: Tone }> = {
  habitues: { label: "Habitués", description: "5 visites ou plus sur les 12 derniers mois", tone: "ok" },
  perdus: { label: "Clients perdus", description: "Revenus au moins 2 fois, plus vus depuis 90 jours", tone: "alert" },
  fetes: { label: "Précommandes de fêtes", description: "Foie gras ou saumon commandé en novembre ou décembre", tone: "brand" },
  gros_paniers: { label: "Gros paniers", description: "Ticket moyen de 60 € ou plus par couvert", tone: "cave" },
  anniversaires: { label: "Anniversaires du mois", description: "Anniversaire dans les 30 prochains jours", tone: "salle" },
  nouveaux: { label: "Nouveaux clients", description: "Première visite il y a moins de 30 jours", tone: "emporter" },
  allergies: { label: "Allergies déclarées", description: "Au moins un allergène noté sur la fiche", tone: "warn" },
};

const dayMs = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / dayMs);

export function customerSegments(c: Customer, visits: Visit[], today: string): SegmentKey[] {
  const own = visits.filter((v) => v.customerId === c.id);
  const out: SegmentKey[] = [];
  const yearAgo = new Date(Date.parse(today) - 365 * dayMs).toISOString();
  if (own.filter((v) => v.date >= yearAgo).length >= 5 || c.tags.includes("habitué")) out.push("habitues");
  if (c.visitsCount >= 2 && c.lastVisitAt && daysBetween(c.lastVisitAt.slice(0, 10), today) > 90) out.push("perdus");
  if (own.some((v) => v.kind === "precommande" && ["11", "12"].includes(v.date.slice(5, 7)))) out.push("fetes");
  const dine = own.filter((v) => v.kind === "sur_place" && v.covers);
  const covers = dine.reduce((s, v) => s + (v.covers ?? 0), 0);
  if (covers > 0 && dine.reduce((s, v) => s + v.amountCents, 0) / covers >= 6000) out.push("gros_paniers");
  if (c.birthday) {
    const y = Number(today.slice(0, 4));
    const next = [`${y}${c.birthday.slice(4)}`, `${y + 1}${c.birthday.slice(4)}`].find((d) => d >= today)!;
    if (daysBetween(today, next) <= 30) out.push("anniversaires");
  }
  if (c.firstVisitAt && daysBetween(c.firstVisitAt.slice(0, 10), today) <= 30) out.push("nouveaux");
  if (c.allergies.length) out.push("allergies");
  return out;
}

export function campaignCsv(list: Customer[]) {
  const head = ["Prénom", "Nom", "Email", "Téléphone", "Consentement email", "Consentement SMS", "Visites", "Dernière visite", "Points"];
  const rows = list.map((c) => [c.firstName, c.lastName, c.email ?? "", c.phone ?? "", c.marketingOptIn ? "oui" : "non", c.smsOptIn ? "oui" : "non", String(c.visitsCount), c.lastVisitAt?.slice(0, 10) ?? "", String(c.loyaltyPoints)]);
  return [head, ...rows].map((r) => r.map((x) => (/[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(";")).join("\r\n");
}

// ------------------------------------------------------------------ Cartes cadeaux
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans 0/O ni 1/I
export function giftCode(rand: () => number = Math.random) {
  const part = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join("");
  return `LTD-${part()}-${part()}`;
}
export function giftCardState(g: GiftCard, today: string): GiftCardStatus {
  if (g.status !== "active") return g.status;
  if (g.expiresOn && g.expiresOn < today) return "expiree";
  return "active";
}

// ------------------------------------------------------------------ Avis
const TOPIC_WORDS: Record<string, RegExp> = {
  cuisine: /plat|cuisine|cuisson|saveur|goût|assiette|dessert|entrée|poisson|carpe|grenouille|volaille|foie gras|sauce/i,
  service: /service|serveu|équipe|personnel|souriant|attentionn|aimable/i,
  attente: /attente|attendu|long|lent|retard/i,
  vins: /vin|cave|sommelier|accord|bouteille|verre/i,
  prix: /prix|cher|rapport qualité|addition|tarif/i,
  cadre: /cadre|décor|salle|terrasse|ambiance|bruit|bruyant/i,
  accueil: /accueil|réservation|téléphone/i,
};
export const TOPIC_LABELS: Record<string, string> = { cuisine: "Cuisine", service: "Service", attente: "Attente", vins: "Vins", prix: "Prix", cadre: "Cadre", accueil: "Accueil" };

export function detectTopics(text: string) {
  return Object.entries(TOPIC_WORDS).filter(([, re]) => re.test(text)).map(([k]) => k);
}
export function sentimentOf(rating: number): Review["sentiment"] {
  return rating >= 4 ? "positif" : rating >= 3 ? "neutre" : "negatif";
}

/**
 * Brouillon de réponse : modèle rédigé selon la note et les thèmes détectés.
 * En production, l'automatisation n8n « Avis négatif » peut le remplacer par une réponse générée par l'IA.
 */
export function suggestReply(r: Pick<Review, "authorName" | "rating" | "topics" | "platform">) {
  const first = r.authorName.split(/\s+/)[0] || "";
  const hello = first && !/anonyme|client/i.test(first) ? `Bonjour ${first},` : "Bonjour,";
  const t = new Set(r.topics);
  if (r.rating >= 4) {
    const bits = [
      t.has("cuisine") ? "Toute la brigade sera ravie de savoir que les assiettes vous ont plu" : "Merci pour ce très joli retour",
      t.has("vins") ? "et que nos accords avec les vins des vignerons voisins vous ont séduit" : "",
      t.has("service") ? "; nous transmettons vos compliments à l’équipe de salle" : "",
    ].filter(Boolean).join(" ");
    return `${hello}\n\n${bits}. Votre fidélité compte beaucoup pour une maison comme la nôtre.\n\nAu plaisir de vous accueillir à nouveau à La Table des Dombes, peut-être pour découvrir les suggestions de la semaine.\n\nLaurent Mercier, gérant`;
  }
  if (r.rating >= 3) {
    const sorry = t.has("attente") ? "Nous sommes désolés pour l’attente que vous avez subie" : t.has("prix") ? "Nous entendons votre remarque sur les prix" : "Merci d’avoir pris le temps de nous écrire";
    return `${hello}\n\n${sorry}. Vos remarques sont partagées avec l’équipe pour progresser${t.has("cuisine") ? ", et nous sommes heureux que la cuisine vous ait plu malgré tout" : ""}.\n\nN’hésitez pas à nous dire lors de votre prochaine réservation que vous nous aviez laissé cet avis : nous tenons à vous offrir une meilleure expérience.\n\nLaurent Mercier, gérant`;
  }
  const issue = t.has("attente") ? "l’attente que vous avez vécue" : t.has("service") ? "le service que vous avez reçu" : t.has("cuisine") ? "les plats qui ne vous ont pas satisfait" : "votre expérience";
  return `${hello}\n\nNous sommes sincèrement désolés pour ${issue}. Ce n’est pas l’accueil que nous souhaitons offrir et nous avons repris ce point avec l’équipe dès réception de votre avis.\n\nNous aimerions en parler de vive voix : vous pouvez nous joindre directement au restaurant, nous serons heureux de vous inviter à revenir pour vous faire changer d’avis.\n\nLaurent Mercier, gérant`;
}

export function reviewStats(reviews: Review[], today: string) {
  const avg = (l: Review[]) => (l.length ? l.reduce((s, r) => s + r.rating, 0) / l.length : 0);
  const d90 = new Date(Date.parse(today) - 90 * dayMs).toISOString();
  const d180 = new Date(Date.parse(today) - 180 * dayMs).toISOString();
  const last = reviews.filter((r) => r.publishedAt >= d90);
  const prev = reviews.filter((r) => r.publishedAt >= d180 && r.publishedAt < d90);
  const byPlatform = (Object.keys(PLATFORM_META) as Platform[]).map((p) => {
    const l = reviews.filter((r) => r.platform === p);
    return { platform: p, count: l.length, average: avg(l) };
  }).filter((p) => p.count > 0);
  const distribution = [5, 4, 3, 2, 1].map((n) => ({ stars: n, count: reviews.filter((r) => Math.round(r.rating) === n).length }));
  const topics = Object.keys(TOPIC_LABELS).map((k) => {
    const l = reviews.filter((r) => r.topics.includes(k));
    return { topic: k, count: l.length, average: avg(l) };
  }).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
  return {
    average: avg(reviews), count: reviews.length, last90: avg(last), prev90: avg(prev), last90Count: last.length,
    unanswered: reviews.filter((r) => !r.reply).length, negativeUnanswered: reviews.filter((r) => !r.reply && r.rating <= 3).length,
    byPlatform, distribution, topics,
  };
}
