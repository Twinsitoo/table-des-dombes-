import "server-only";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import { demoDb } from "./demo-store";
import { getCarte } from "./carte";
import { listReservations } from "./reservations";
import { getPreorders } from "./emporter";
import { parisParts } from "@/lib/menu/service";
import type { AllergenCode } from "@/lib/constants/allergens";
import {
  LOYALTY, detectTopics, giftCode, loyaltyPointsFor, sentimentOf, suggestReply,
  type Customer, type GiftCard, type LoyaltyTx, type Platform, type Review, type Visit,
} from "@/lib/clients/engine";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const today = () => parisParts(new Date()).date;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function sb() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

export interface Upcoming {
  customerId: string;
  at: string;
  label: string;
  kind: "reservation" | "precommande";
}

export interface ClientsData {
  customers: Customer[];
  visits: Visit[];
  loyalty: LoyaltyTx[];
  giftCards: GiftCard[];
  reviews: Review[];
  upcoming: Upcoming[];
  setMenus: { id: string; name: string; priceCents: number }[];
}

interface DemoClients {
  seeded: boolean;
  customers: Customer[];
  visits: Visit[];
  loyalty: LoyaltyTx[];
  giftCards: GiftCard[];
  reviews: Review[];
}

const key = (name: string) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

// ================================================================== Lecture
export async function getClients(): Promise<ClientsData> {
  const carte = await getCarte();
  const setMenus = carte.setMenus.map((m) => ({ id: m.id, name: m.name, priceCents: m.variants?.[0]?.priceSurPlaceCents ?? 0 }));
  if (!isSupabaseConfigured()) {
    const c = demoClients();
    const t = today();
    // Réservations et précommandes à venir rattachées aux fiches (par nom ou téléphone)
    const [resa, pre] = await Promise.all([listReservations(t, addDays(t, 60)), getPreorders()]);
    const byKey = new Map<string, Customer>();
    for (const cu of c.customers) {
      byKey.set(key(`${cu.firstName} ${cu.lastName}`), cu);
      if (cu.phone) byKey.set(cu.phone.replace(/\s/g, ""), cu);
    }
    const find = (name: string, phone?: string) => (phone && byKey.get(phone.replace(/\s/g, ""))) || byKey.get(key(name));
    const upcoming: Upcoming[] = [];
    for (const r of resa) {
      if (["annulee", "no_show", "terminee"].includes(r.status)) continue;
      const cu = find(r.guestName, r.guestPhone);
      if (cu) upcoming.push({ customerId: cu.id, at: r.startsAt, label: `Réservation pour ${r.partySize}${r.occasion ? ` · ${r.occasion}` : ""}`, kind: "reservation" });
    }
    for (const p of pre) {
      if (["annulee", "recuperee"].includes(p.status) || p.pickupDate < t) continue;
      const cu = find(p.guestName, p.guestPhone);
      if (cu) upcoming.push({ customerId: cu.id, at: `${p.pickupDate}T12:00:00+01:00`, label: `Retrait : ${p.itemName}, ${(p.quantityG / 1000).toLocaleString("fr-FR")} kg`, kind: "precommande" });
    }
    return structuredClone({ customers: c.customers, visits: c.visits, loyalty: c.loyalty, giftCards: c.giftCards, reviews: c.reviews, upcoming, setMenus });
  }

  const db = await sb();
  const since = new Date(Date.now() - 730 * 86_400_000).toISOString();
  const [cu, res, ord, pre, lt, gc, rv] = await Promise.all([
    db.from("customers").select("*").order("last_name"),
    db.from("reservations").select("id, customer_id, starts_at, party_size, status, occasion").not("customer_id", "is", null).gte("starts_at", since),
    db.from("orders").select("id, customer_id, opened_at, total_cents, covers, mode").not("customer_id", "is", null).eq("status", "cloturee").gte("opened_at", since),
    db.from("preorders").select("id, customer_id, pickup_date, total_cents, status, quantity_g, menu_items(name)").not("customer_id", "is", null).gte("created_at", since),
    db.from("loyalty_transactions").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("gift_cards").select("*, set_menus(name), customers:purchaser_customer_id(first_name, last_name)").order("issued_at", { ascending: false }),
    db.from("reviews").select("*").order("published_at", { ascending: false }).limit(300),
  ]);
  for (const r of [cu, res, ord, pre, lt, gc, rv]) if (r.error) throw new Error(r.error.message);
  const now = nowIso();
  const visits: Visit[] = [
    ...(ord.data as any[]).map((o): Visit => ({ id: o.id, customerId: o.customer_id, date: o.opened_at, kind: o.mode === "emporter" ? "emporter" : "sur_place", amountCents: o.total_cents, covers: o.covers, label: o.mode === "emporter" ? "Commande à emporter" : `Repas pour ${o.covers ?? "?"}` })),
    ...(pre.data as any[]).filter((p) => p.status !== "annulee").map((p): Visit => ({ id: p.id, customerId: p.customer_id, date: `${p.pickup_date}T12:00:00Z`, kind: "precommande", amountCents: p.total_cents, covers: null, label: `${p.menu_items?.name ?? "Précommande"} ${(p.quantity_g / 1000).toLocaleString("fr-FR")} kg` })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const upcoming: Upcoming[] = (res.data as any[]).filter((r) => r.starts_at >= now && !["annulee", "no_show", "terminee"].includes(r.status))
    .map((r) => ({ customerId: r.customer_id, at: r.starts_at, label: `Réservation pour ${r.party_size}${r.occasion ? ` · ${r.occasion}` : ""}`, kind: "reservation" as const }));
  return {
    customers: (cu.data as any[]).map(mapCustomer),
    visits,
    loyalty: (lt.data as any[]).map((r) => ({ id: r.id, customerId: r.customer_id, points: r.points, reason: r.reason, createdAt: r.created_at })),
    giftCards: (gc.data as any[]).map((g) => ({
      id: g.id, code: g.code, kind: g.kind, amountCents: g.amount_cents, balanceCents: g.balance_cents, setMenuId: g.set_menu_id, setMenuName: g.set_menus?.name, covers: g.covers,
      purchaserName: g.customers ? `${g.customers.first_name ?? ""} ${g.customers.last_name ?? ""}`.trim() : undefined, beneficiaryName: g.beneficiary_name ?? undefined,
      message: g.message ?? undefined, status: g.status, issuedAt: g.issued_at, expiresOn: g.expires_on,
    })),
    reviews: (rv.data as any[]).map((r) => ({
      id: r.id, platform: r.platform, authorName: r.author_name ?? "Anonyme", rating: Number(r.rating), title: r.title ?? undefined, content: r.content ?? "", publishedAt: r.published_at,
      customerId: r.customer_id, suggestedReply: r.ai_suggested_reply ?? undefined, reply: r.reply ?? undefined, repliedAt: r.replied_at,
      sentiment: r.sentiment ?? sentimentOf(Number(r.rating)), topics: r.topics?.length ? r.topics : detectTopics(r.content ?? ""),
    })),
    upcoming,
    setMenus,
  };
}

function mapCustomer(r: any): Customer {
  return {
    id: r.id, firstName: r.first_name ?? "", lastName: r.last_name ?? "", email: r.email ?? undefined, phone: r.phone ?? undefined, company: r.company ?? undefined,
    birthday: r.birthday, importantDates: r.important_dates ?? [], allergies: r.allergies ?? [], allergyNotes: r.allergy_notes ?? undefined, preferences: r.preferences ?? undefined,
    internalNotes: r.internal_notes ?? undefined, tags: r.tags ?? [], marketingOptIn: r.marketing_opt_in, smsOptIn: r.sms_opt_in, loyaltyPoints: r.loyalty_points,
    visitsCount: r.visits_count, noShowCount: r.no_show_count, totalSpentCents: Number(r.total_spent_cents), lastVisitAt: r.last_visit_at, firstVisitAt: r.first_visit_at, createdAt: r.created_at,
  };
}

// ================================================================== Écriture
export type CustomerInput = Pick<Customer, "firstName" | "lastName" | "email" | "phone" | "company" | "birthday" | "importantDates" | "allergies" | "allergyNotes" | "preferences" | "internalNotes" | "tags" | "marketingOptIn" | "smsOptIn"> & { id?: string };

export async function saveCustomer(input: CustomerInput, user: SessionUser): Promise<string> {
  if (!isSupabaseConfigured()) {
    const c = demoClients();
    const existing = input.id ? c.customers.find((x) => x.id === input.id) : undefined;
    if (existing) {
      Object.assign(existing, input);
      return existing.id;
    }
    const id = uid();
    c.customers.push({ ...input, id, loyaltyPoints: 0, visitsCount: 0, noShowCount: 0, totalSpentCents: 0, lastVisitAt: null, firstVisitAt: null, createdAt: nowIso() });
    return id;
  }
  const db = await sb();
  const row = {
    first_name: input.firstName, last_name: input.lastName, email: input.email ?? null, phone: input.phone ?? null, company: input.company ?? null, birthday: input.birthday,
    important_dates: input.importantDates, allergies: input.allergies, allergy_notes: input.allergyNotes ?? null, preferences: input.preferences ?? null,
    internal_notes: input.internalNotes ?? null, tags: input.tags, marketing_opt_in: input.marketingOptIn, sms_opt_in: input.smsOptIn,
  };
  if (input.id) {
    const { error } = await db.from("customers").update(row).eq("id", input.id);
    if (error) throw new Error(error.message);
    return input.id;
  }
  const { data, error } = await db.from("customers").insert({ ...row, restaurant_id: user.restaurantId }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function addLoyalty(customerId: string, points: number, reason: string, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const c = demoClients();
    const cu = c.customers.find((x) => x.id === customerId);
    if (!cu) throw new Error("Client introuvable.");
    if (cu.loyaltyPoints + points < 0) throw new Error("Solde de points insuffisant.");
    cu.loyaltyPoints += points;
    c.loyalty.unshift({ id: uid(), customerId, points, reason, createdAt: nowIso() });
    return;
  }
  const db = await sb();
  const { data: cu } = await db.from("customers").select("loyalty_points").eq("id", customerId).single();
  if (cu && cu.loyalty_points + points < 0) throw new Error("Solde de points insuffisant.");
  const { error } = await db.from("loyalty_transactions").insert({ restaurant_id: user.restaurantId, customer_id: customerId, points, reason });
  if (error) throw new Error(error.message);
}

export async function createGiftCard(input: { kind: "montant" | "menu"; amountCents: number | null; setMenuId: string | null; covers: number | null; purchaserName?: string; beneficiaryName?: string; message?: string; expiresOn: string }, user: SessionUser): Promise<GiftCard> {
  const card: GiftCard = {
    id: uid(), code: giftCode(), kind: input.kind, amountCents: input.kind === "montant" ? input.amountCents : null, balanceCents: input.kind === "montant" ? input.amountCents : null,
    setMenuId: input.kind === "menu" ? input.setMenuId : null, covers: input.kind === "menu" ? input.covers : null, purchaserName: input.purchaserName, beneficiaryName: input.beneficiaryName,
    message: input.message, status: "active", issuedAt: nowIso(), expiresOn: input.expiresOn,
  };
  if (!isSupabaseConfigured()) {
    card.setMenuName = (await getCarte()).setMenus.find((m) => m.id === card.setMenuId)?.name;
    demoClients().giftCards.unshift(card);
    return card;
  }
  const db = await sb();
  const { data, error } = await db.from("gift_cards").insert({
    restaurant_id: user.restaurantId, code: card.code, kind: card.kind, amount_cents: card.amountCents, balance_cents: card.balanceCents, set_menu_id: card.setMenuId,
    covers: card.covers, beneficiary_name: card.beneficiaryName ?? null, message: [card.purchaserName ? `De la part de ${card.purchaserName}` : null, card.message].filter(Boolean).join(" · ") || null,
    expires_on: card.expiresOn,
  }).select("id").single();
  if (error) throw new Error(error.message);
  return { ...card, id: data.id as string };
}

/** Utilisation d’une carte cadeau (débit partiel pour un montant, totale pour un menu). */
export async function redeemGiftCard(code: string, amountCents: number | null) {
  const c = isSupabaseConfigured() ? null : demoClients();
  const apply = (g: { kind: string; balance_cents: number | null; status: string; expires_on: string | null }) => {
    if (g.status !== "active") throw new Error("Cette carte cadeau n’est plus active.");
    if (g.expires_on && g.expires_on < today()) throw new Error("Cette carte cadeau a expiré.");
    if (g.kind === "menu") return { balance: null, status: "utilisee" };
    const amount = amountCents ?? g.balance_cents ?? 0;
    if (amount <= 0 || amount > (g.balance_cents ?? 0)) throw new Error("Montant supérieur au solde de la carte.");
    const balance = (g.balance_cents ?? 0) - amount;
    return { balance, status: balance === 0 ? "utilisee" : "active" };
  };
  const norm = code.trim().toUpperCase();
  if (c) {
    const g = c.giftCards.find((x) => x.code === norm);
    if (!g) throw new Error("Code inconnu.");
    const r = apply({ kind: g.kind, balance_cents: g.balanceCents, status: g.status, expires_on: g.expiresOn });
    g.balanceCents = r.balance;
    g.status = r.status as GiftCard["status"];
    return;
  }
  const db = await sb();
  const { data: g, error } = await db.from("gift_cards").select("*").eq("code", norm).maybeSingle();
  if (error) throw new Error(error.message);
  if (!g) throw new Error("Code inconnu.");
  const r = apply(g);
  const { error: e2 } = await db.from("gift_cards").update({ balance_cents: r.balance, status: r.status }).eq("id", g.id);
  if (e2) throw new Error(e2.message);
}

export async function replyReview(id: string, reply: string, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const r = demoClients().reviews.find((x) => x.id === id);
    if (!r) throw new Error("Avis introuvable.");
    Object.assign(r, { reply, repliedAt: nowIso() });
    return;
  }
  const db = await sb();
  const { error } = await db.from("reviews").update({ reply, replied_at: nowIso(), replied_by: user.id }).eq("id", id);
  if (error) throw new Error(error.message);
}

// ================================================================== Démo
function demoClients(): DemoClients {
  const db = demoDb() as ReturnType<typeof demoDb> & { clients?: DemoClients };
  if (!db.clients?.seeded) db.clients = seedClients();
  return db.clients;
}

const FIRST = ["Marc", "Isabelle", "Pierre", "Sylvie", "Jean-Luc", "Nathalie", "Olivier", "Catherine", "Philippe", "Valérie", "Thierry", "Sandrine", "Éric", "Céline", "Nicolas", "Aurélie", "Julien", "Émilie", "Bruno", "Agnès", "François", "Hélène", "Damien", "Laure", "Christophe", "Delphine", "Romain", "Claire", "Patrick", "Mathilde", "Guillaume", "Anne", "Sébastien", "Pauline", "Yves", "Martine", "Benoît", "Élodie", "Hervé", "Charlotte"];
const LAST = ["Dupont", "Bernard", "Morel", "Garnier", "Chevalier", "Rousseau", "Blanc", "Guerin", "Muller", "Henry", "Roussel", "Nicolas", "Perrin", "Morin", "Mathieu", "Clement", "Gauthier", "Dumont", "Lopez", "Fontaine", "Robin", "Masson", "Sanchez", "Noël", "Lefèvre", "Perret", "Roux", "Brun", "Faure", "André", "Mercier", "Boyer", "Girard", "Bonnet", "Vidal", "Fabre", "Lemoine", "Carré", "Dufour", "Colin"];
const PREFS = ["Table près de la fenêtre", "Aime les vins du Bugey", "Carpe des Dombes à chaque visite", "Préfère la salle du fond, au calme", "Toujours une coupe de Cerdon en apéritif", "Viande saignante", "Vient avec son chien", "Pas de coriandre", "Fan du soufflé au Grand Marnier", "Allergique aux fruits à coque : prévenir la cuisine"];
const COMPANIES = ["Cabinet Morel & associés", "Crédit Agricole Centre-Est", "Mairie de Villars-les-Dombes", "Groupe Boiron", "Notaires des Dombes"];

const REVIEW_TEXTS: [number, Platform, string, string][] = [
  [5, "google", "Une adresse incontournable", "Cuisine de saison remarquable, la carpe des Dombes était parfaite et le service attentionné. Belle carte de vins du Bugey."],
  [5, "tripadvisor", "Excellent", "Accueil chaleureux, assiettes généreuses et très bien présentées. Les grenouilles en persillade valent le détour !"],
  [4, "google", "", "Très bon repas en famille, cadre agréable. Un peu d’attente entre l’entrée et le plat mais rien de grave."],
  [5, "thefork", "Parfait pour un anniversaire", "L’équipe a prévu une bougie sur le dessert sans qu’on demande, adorable. Le foie gras maison est excellent."],
  [3, "google", "", "Plats bons mais service lent le samedi soir, 25 minutes d’attente pour le dessert. Prix un peu élevés pour le vin au verre."],
  [5, "google", "", "Menu du midi au top, rapport qualité-prix imbattable dans le coin. Le chef est venu saluer les tables."],
  [2, "tripadvisor", "Déçus cette fois", "Réservation perdue, on nous a installés près de la porte. La volaille était trop cuite. Dommage, nous étions des habitués."],
  [4, "thefork", "", "Belle découverte, cuisine fine et ambiance bistrot chic. Le sommelier nous a très bien conseillés."],
  [5, "facebook", "", "Le saumon fumé maison commandé pour Noël était exceptionnel, toute la famille a adoré. Merci !"],
  [4, "google", "", "Bonne cuisine, service souriant, terrasse agréable l’été. Petit bémol sur le bruit en salle quand c’est plein."],
  [1, "google", "", "Attente interminable, plus d’une heure pour être servis, serveuse débordée. Très déçu."],
  [5, "tripadvisor", "Un régal", "Tout était délicieux, de l’amuse-bouche au café. Les accords mets-vins sont pensés avec soin."],
  [5, "google", "", "Service impeccable et plats savoureux. On reviendra pour les suggestions de la semaine."],
  [4, "interne", "", "Très bon moment. Le dessert au chocolat un peu trop sucré à mon goût, mais l’accueil était parfait."],
  [3, "thefork", "", "Correct sans plus, la sauce manquait d’assaisonnement. Le cadre est joli."],
  [5, "google", "", "Notre adresse préférée de la Dombes. Toujours aussi bon, merci à toute l’équipe !"],
];

function seedClients(): DemoClients {
  const t = today();
  let x = 9091;
  const r = () => ((x = (x * 1664525 + 1013904223) >>> 0), x / 4294967296);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const dayIso = (daysAgo: number, hh = "20:00") => new Date(`${addDays(t, -daysAgo)}T${hh}:00+01:00`).toISOString();

  const customers: Customer[] = [];
  const visits: Visit[] = [];
  const loyalty: LoyaltyTx[] = [];
  const used = new Set<string>();
  const profiles: { kind: "habitue" | "perdu" | "ponctuel" | "nouveau" | "fetes" | "pro"; n: number }[] = [
    { kind: "habitue", n: 14 }, { kind: "perdu", n: 9 }, { kind: "ponctuel", n: 22 }, { kind: "nouveau", n: 6 }, { kind: "fetes", n: 8 }, { kind: "pro", n: 5 },
  ];
  // Clients cités dans les autres modules (réservations, accueil) pour des fiches cohérentes
  const named: [string, string][] = [["Marc", "Dupont"], ["Isabelle", "Bernard"], ["Pierre", "Morel"], ["Sylvie", "Garnier"]];
  for (const p of profiles) {
    for (let i = 0; i < p.n; i++) {
      let first: string, last: string;
      do {
        [first, last] = named.length ? named.shift()! : [pick(FIRST), pick(LAST)];
      } while (used.has(`${first} ${last}`));
      used.add(`${first} ${last}`);
      const id = uid();
      const nVisits = p.kind === "habitue" ? 6 + Math.floor(r() * 14) : p.kind === "perdu" ? 2 + Math.floor(r() * 5) : p.kind === "nouveau" ? 1 : p.kind === "pro" ? 4 + Math.floor(r() * 8) : 1 + Math.floor(r() * 3);
      const own: Visit[] = [];
      for (let k = 0; k < nVisits; k++) {
        const ago = p.kind === "nouveau" ? Math.floor(r() * 25) + 1
          : p.kind === "perdu" ? 100 + Math.floor(r() * 400)
          : p.kind === "habitue" ? Math.floor(r() * 360) + 1
          : Math.floor(r() * 500) + 1;
        const covers = p.kind === "pro" ? 2 + Math.floor(r() * 5) : 1 + Math.floor(r() * 4) + (r() < 0.6 ? 1 : 0);
        const perCover = p.kind === "pro" ? 4800 + r() * 3000 : 3200 + r() * 3800;
        const takeaway = r() < 0.12;
        own.push({
          id: uid(), customerId: id, date: dayIso(ago, takeaway ? "12:30" : r() < 0.5 ? "12:45" : "20:15"), kind: takeaway ? "emporter" : "sur_place",
          amountCents: takeaway ? Math.round((2200 + r() * 4000) / 10) * 10 : Math.round((perCover * covers) / 10) * 10, covers: takeaway ? null : covers,
          label: takeaway ? "Commande à emporter" : `Repas pour ${covers}`,
        });
      }
      if (p.kind === "fetes" || (p.kind === "habitue" && r() < 0.4)) {
        // Précommandes de fêtes de l’an dernier
        const y = Number(t.slice(0, 4)) - 1;
        own.push({ id: uid(), customerId: id, date: new Date(`${y}-12-${20 + Math.floor(r() * 4)}T11:00:00+01:00`).toISOString(), kind: "precommande", amountCents: pick([7500, 9000, 11250, 15000]), covers: null, label: pick(["Foie gras mi-cuit 0,6 kg", "Saumon fumé 1,2 kg", "Foie gras 0,5 kg + saumon 0,8 kg"]) });
      }
      if (p.kind === "pro" && r() < 0.5) own.push({ id: uid(), customerId: id, date: dayIso(30 + Math.floor(r() * 200), "19:30"), kind: "evenement", amountCents: 180_000 + Math.floor(r() * 150_000), covers: 25, label: "Repas de fin d’année (privatisation)" });
      own.sort((a, b) => b.date.localeCompare(a.date));
      visits.push(...own);
      const spent = own.reduce((s, v) => s + v.amountCents, 0);
      const earned = own.filter((v) => v.kind !== "evenement").reduce((s, v) => s + loyaltyPointsFor(v.amountCents), 0);
      // Les récompenses sont utilisées au fil des visites : il reste moins de 2 récompenses en solde
      const redeemed = Math.max(0, earned - (earned % LOYALTY.rewardThreshold) - (r() < 0.35 ? LOYALTY.rewardThreshold : 0));
      own.slice(0, 5).forEach((v) => loyalty.push({ id: uid(), customerId: id, points: loyaltyPointsFor(v.amountCents), reason: v.kind === "emporter" ? "Commande à emporter" : "Visite", createdAt: v.date }));
      if (redeemed) loyalty.push({ id: uid(), customerId: id, points: -redeemed, reason: `Récompenses utilisées (${redeemed / LOYALTY.rewardThreshold} × 10 €)`, createdAt: dayIso(Math.floor(r() * 60) + 5) });
      const allergies: AllergenCode[] = r() < 0.12 ? [pick(["gluten", "fruits_coque", "crustaces", "lait", "poissons", "oeufs"] as const)] : [];
      const birthdayMonthDay = r() < 0.15 ? addDays(t, Math.floor(r() * 28) + 1).slice(5) : `${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`;
      const email = `${first}.${last}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z.]/g, "") + "@exemple.fr";
      customers.push({
        id, firstName: first, lastName: last, email, phone: `06 ${Math.floor(10 + r() * 89)} ${Math.floor(10 + r() * 89)} ${Math.floor(10 + r() * 89)} ${Math.floor(10 + r() * 89)}`,
        company: p.kind === "pro" ? pick(COMPANIES) : undefined, birthday: r() < 0.6 ? `${1950 + Math.floor(r() * 50)}-${birthdayMonthDay}` : null,
        importantDates: r() < 0.15 ? [{ label: "Anniversaire de mariage", date: `${2000 + Math.floor(r() * 20)}-0${1 + Math.floor(r() * 9)}-1${Math.floor(r() * 9)}` }] : [],
        allergies, allergyNotes: allergies.length ? "Allergie confirmée, prévenir la cuisine à chaque visite" : undefined,
        preferences: r() < 0.45 ? pick(PREFS) : undefined, internalNotes: p.kind === "perdu" && r() < 0.4 ? "Dernière visite : remarque sur l’attente au dessert" : undefined,
        tags: [p.kind === "habitue" ? "habitué" : null, p.kind === "pro" ? "pro" : null, p.kind === "fetes" ? "fêtes" : null, r() < 0.06 ? "vip" : null].filter(Boolean) as string[],
        marketingOptIn: r() < 0.65, smsOptIn: r() < 0.4,
        loyaltyPoints: earned - redeemed, visitsCount: own.filter((v) => v.kind === "sur_place" || v.kind === "evenement").length, noShowCount: p.kind === "ponctuel" && r() < 0.1 ? 1 : 0,
        totalSpentCents: spent, lastVisitAt: own[0]?.date ?? null, firstVisitAt: own[own.length - 1]?.date ?? null, createdAt: own[own.length - 1]?.date ?? nowIso(),
      });
    }
  }
  loyalty.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Cartes cadeaux
  const carte = demoDb().carte;
  const menu = carte.setMenus.find((m) => /dégustation|découverte|terroir/i.test(m.name)) ?? carte.setMenus[0];
  const giftCards: GiftCard[] = [
    { amount: 10000, ago: 20, status: "active" as const, bal: 10000 },
    { amount: 15000, ago: 70, status: "active" as const, bal: 6200 },
    { amount: 5000, ago: 200, status: "utilisee" as const, bal: 0 },
    { amount: 8000, ago: 400, status: "active" as const, bal: 8000 },
    { amount: null, ago: 12, status: "active" as const, bal: null },
    { amount: null, ago: 150, status: "utilisee" as const, bal: null },
    { amount: 20000, ago: 3, status: "active" as const, bal: 20000 },
  ].map((g, i) => {
    const buyer = customers[(i * 7) % customers.length];
    return {
      id: uid(), code: giftCode(r), kind: g.amount ? "montant" : "menu", amountCents: g.amount, balanceCents: g.bal, setMenuId: g.amount ? null : menu?.id ?? null,
      setMenuName: g.amount ? undefined : menu?.name, covers: g.amount ? null : 2, purchaserName: `${buyer.firstName} ${buyer.lastName}`,
      beneficiaryName: pick(["Pour Hélène et Bruno", "Pour Papa", "Pour Chloé", "Pour nos voisins", "Pour Mamie Jeanne"]),
      message: pick(["Joyeux anniversaire !", "Bonne retraite, profitez bien !", "Merci pour tout", "Joyeux Noël"]), status: g.status,
      issuedAt: dayIso(g.ago, "15:00"), expiresOn: addDays(addDays(t, -g.ago), 365),
    } satisfies GiftCard;
  });

  // Avis
  const reviews: Review[] = REVIEW_TEXTS.map(([rating, platform, title, content], i) => {
    const ago = Math.floor(i * 11 + r() * 8) + 1;
    const cu = r() < 0.5 ? customers[Math.floor(r() * customers.length)] : null;
    const authorName = cu ? `${cu.firstName} ${cu.lastName[0]}.` : pick(["Julie M.", "Thomas", "Famille Rigaud", "Anonyme", "Karim B.", "Sophie D."]);
    const topics = detectTopics(`${title} ${content}`);
    const replied = ago > 6 && rating >= 3 && r() < 0.75;
    const base = { authorName, rating, topics, platform };
    return {
      id: uid(), platform, authorName, rating, title: title || undefined, content, publishedAt: dayIso(ago, "21:30"), customerId: cu?.id ?? null,
      suggestedReply: suggestReply(base), reply: replied ? suggestReply(base) : undefined, repliedAt: replied ? dayIso(ago - 1, "10:00") : null,
      sentiment: sentimentOf(rating), topics,
    };
  });

  return { seeded: true, customers, visits, loyalty, giftCards, reviews };
}
