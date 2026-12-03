import "server-only";
import { isSupabaseConfigured } from "@/lib/auth/session";
import { createCostEngine } from "@/lib/carte/costing";
import { addDaysIso, isClosed, isoWeekday, parisParts, periodFor } from "@/lib/menu/service";
import type { CarteData, MenuItem, Service, SetMenu } from "@/lib/carte/types";
import type { DailySales, ItemSale, PaymentMethod } from "@/lib/dashboard/engine";
import { demoDb } from "./demo-store";
import { getCarte, getCarteSettings } from "./carte";
import { getServiceCalendar } from "./calendar";
import { salleInternals } from "./salle";
import { getPreorders, getTakeawayOrders } from "./emporter";
import { listReservations } from "./reservations";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase */

export interface SalesHistory {
  days: DailySales[];
  sales: ItemSale[];
  /** Couverts par date et heure d'arrivée (fréquentation). */
  hourly: { date: string; hour: number; covers: number }[];
}

/**
 * Historique des ventes : clôtures journalières (Z de caisse) et ventes par article,
 * importées via le PosProvider. Le jour en cours est estimé depuis les commandes de l'app.
 */
export async function getSalesHistory(from: string, to: string): Promise<SalesHistory> {
  if (!isSupabaseConfigured()) {
    const h = await demoHistory();
    const inRange = (d: string) => d >= from && d <= to;
    return { days: h.days.filter((d) => inRange(d.date)), sales: h.sales.filter((s) => inRange(s.date)), hourly: h.hourly.filter((x) => inRange(x.date)) };
  }
  const db = await salleInternals.sb();
  const [closings, items, orders, carte, settings] = await Promise.all([
    db.from("daily_closings").select("*").gte("business_date", from).lte("business_date", to).order("business_date"),
    db.from("pos_item_sales").select("business_date, service, mode, menu_item_id, set_menu_id, external_label, quantity, revenue_ttc_cents").gte("business_date", from).lte("business_date", to),
    db.from("orders").select("business_date, opened_at, covers, mode, status, service, total_cents, offered_cents").gte("business_date", from).lte("business_date", to).neq("status", "annulee"),
    getCarte(),
    getCarteSettings(),
  ]);
  if (closings.error) throw new Error(closings.error.message);
  const sales: ItemSale[] = ((items.data ?? []) as any[]).map((r) => ({
    date: r.business_date, service: r.service, mode: r.mode, menuItemId: r.menu_item_id, setMenuId: r.set_menu_id,
    label: r.external_label, quantity: Number(r.quantity), revenueCents: r.revenue_ttc_cents,
  }));
  const cost = costOfSales(carte, settings.foodCostTarget);
  const byDate = new Map<string, DailySales>();
  for (const c of (closings.data ?? []) as any[]) {
    const daySales = sales.filter((s) => s.date === c.business_date);
    byDate.set(c.business_date, {
      date: c.business_date, surPlaceCents: c.sur_place_cents, emporterCents: c.emporter_cents, kiloCents: c.kilo_cents, epicerieCents: c.epicerie_cents,
      foodCents: c.food_cents, drinksCents: c.drinks_cents, revenueHtCents: c.revenue_ht_cents, coversMidi: c.covers_midi, coversSoir: c.covers_soir,
      tickets: c.tickets_count, offeredCents: c.offered_cents, payments: c.payments_breakdown ?? {},
      foodCostCents: daySales.length ? daySales.reduce((s, x) => s + cost(x), 0) : null,
      laborCents: null, // branché au module Personnel (planning et pointage)
    });
  }
  const ords = (orders.data ?? []) as any[];
  // Jour sans Z importé : estimation depuis les commandes saisies dans l'app
  for (let d = from; d <= to; d = addDaysIso(d, 1)) {
    if (byDate.has(d)) continue;
    const o = ords.filter((x) => x.business_date === d);
    const sp = o.filter((x) => x.mode === "sur_place");
    const em = o.filter((x) => x.mode === "emporter");
    const sum = (l: any[]) => l.reduce((s, x) => s + (x.total_cents ?? 0), 0);
    byDate.set(d, {
      date: d, surPlaceCents: sum(sp), emporterCents: sum(em), kiloCents: 0, epicerieCents: 0, foodCents: sum(sp), drinksCents: 0,
      revenueHtCents: Math.round((sum(sp) + sum(em)) / 1.1),
      coversMidi: sp.filter((x) => x.service === "midi").reduce((s, x) => s + (x.covers ?? 0), 0),
      coversSoir: sp.filter((x) => x.service === "soir").reduce((s, x) => s + (x.covers ?? 0), 0),
      tickets: o.length, offeredCents: o.reduce((s, x) => s + (x.offered_cents ?? 0), 0), payments: {}, foodCostCents: null, laborCents: null,
      partial: d === parisParts(new Date()).date,
    });
  }
  const hourly = ords.filter((x) => x.mode === "sur_place" && x.covers).map((x) => {
    const p = parisParts(new Date(x.opened_at));
    return { date: x.business_date, hour: Number(p.time.slice(0, 2)), covers: x.covers };
  });
  return { days: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)), sales, hourly };
}

/** Coût matière théorique d'une ligne de vente (fiche technique, sinon 30 % du HT). */
function costOfSales(carte: CarteData, target: number) {
  const engine = createCostEngine(carte, { globalFoodCostTarget: target });
  const menuCost = new Map(carte.setMenus.map((m) => [m.id, engine.setMenuCost(m)[0]?.avgCostCents ?? null]));
  return (s: ItemSale) => {
    const fallback = Math.round((s.revenueCents / (s.mode === "au_kilo" ? 1.055 : 1.1)) * target);
    if (s.setMenuId) return Math.round((menuCost.get(s.setMenuId) ?? fallback / Math.max(1, s.quantity)) * s.quantity);
    if (s.menuItemId) {
      const c = engine.itemUnitCost(s.menuItemId);
      return c != null ? Math.round(c * s.quantity) : fallback;
    }
    return fallback;
  };
}

// ================================================================== Fil d'activité & alertes
export interface ActivityItem { id: string; at: string; type: string; severity: "info" | "success" | "warning" | "alert"; message: string; link?: string }

const euros = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const kg = (g: number) => `${(g / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg`;
const shortDate = (iso: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date(iso)).replace(":", " h ");

export async function getActivityFeed(limit = 14): Promise<ActivityItem[]> {
  if (isSupabaseConfigured()) {
    const db = await salleInternals.sb();
    const { data } = await db.from("activity_feed").select("id, type, severity, message, link, created_at").order("created_at", { ascending: false }).limit(limit);
    return ((data ?? []) as any[]).map((r) => ({ id: r.id, at: r.created_at, type: r.type, severity: r.severity, message: r.message, link: r.link ?? undefined }));
  }
  // Démo : reconstruit depuis les données du magasin en mémoire
  const today = parisParts(new Date()).date;
  const [resas, takeaway, preorders] = await Promise.all([listReservations(addDaysIso(today, -3), addDaysIso(today, 30)), getTakeawayOrders(), getPreorders()]);
  const out: ActivityItem[] = [];
  for (const r of resas) {
    out.push({
      id: `r-${r.id}`, at: r.createdAt, type: "reservation", severity: r.status === "annulee" ? "warning" : "info",
      message: r.status === "annulee"
        ? `Annulation : ${r.guestName}, ${r.partySize} pers. ${shortDate(r.startsAt)}`
        : `Nouvelle réservation : ${r.partySize} pers. ${shortDate(r.startsAt)} — ${r.guestName}`,
      link: `/reservations?date=${parisParts(new Date(r.startsAt)).date}`,
    });
  }
  for (const o of takeaway) {
    out.push({
      id: `t-${o.id}`, at: o.openedAt, type: "emporter", severity: "info",
      message: `Commande à emporter n° ${o.number} — ${euros(o.totalCents)}${o.channel === "en_ligne" ? " (en ligne)" : ""}`, link: "/emporter",
    });
  }
  for (const p of preorders) {
    out.push({
      id: `p-${p.id}`, at: p.createdAt, type: "precommande", severity: "success",
      message: `Précommande : ${kg(p.quantityG)} de ${p.itemName.toLowerCase()} pour le ${p.pickupDate.slice(8)}/${p.pickupDate.slice(5, 7)}`, link: "/emporter",
    });
  }
  for (const o of demoDb().salle.orders.filter((x) => x.mode === "sur_place" && x.closedAt)) {
    out.push({ id: `o-${o.id}`, at: o.closedAt!, type: "encaissement", severity: "success", message: `Table encaissée (n° ${o.number}) — ${euros(o.totalCents)}`, link: "/salle" });
  }
  const now = Date.now();
  return out.filter((x) => new Date(x.at).getTime() <= now).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

export interface DashboardAlert { id: string; tone: "alert" | "warn" | "cuisine" | "brand"; label: string; message: string; link: string }

export async function getAlerts(): Promise<DashboardAlert[]> {
  const today = parisParts(new Date()).date;
  const [carte, settings, resas, preorders] = await Promise.all([getCarte(), getCarteSettings(), listReservations(today, addDaysIso(today, 2)), getPreorders()]);
  const out: DashboardAlert[] = [];
  for (const i of carte.items.filter((x) => x.is86 && x.active)) {
    out.push({ id: `86-${i.id}`, tone: "alert", label: "Rupture", message: `${i.name} n’est plus disponible`, link: "/carte" });
  }
  const low = carte.ingredients.filter((i) => i.minStock > 0 && i.currentStock < i.minStock);
  if (low.length) {
    out.push({
      id: "stock-min", tone: "alert", label: "Stock", link: "/stocks",
      message: `${low.length} produit${low.length > 1 ? "s" : ""} sous le seuil minimum : ${low.slice(0, 3).map((i) => i.name.toLowerCase()).join(", ")}${low.length > 3 ? "…" : ""}`,
    });
  }
  const pending = resas.filter((r) => r.status === "en_attente");
  if (pending.length) {
    out.push({ id: "resa-pending", tone: "brand", label: "Réservations", message: `${pending.length} réservation${pending.length > 1 ? "s" : ""} non confirmée${pending.length > 1 ? "s" : ""} d’ici 48 h`, link: "/reservations" });
  }
  const soon = preorders.filter((p) => (p.status === "recue" || p.status === "confirmee") && p.pickupDate >= today && p.pickupDate <= addDaysIso(today, 3));
  if (soon.length) {
    const g = soon.reduce((s, p) => s + p.quantityG, 0);
    out.push({ id: "prod", tone: "cuisine", label: "Production", message: `${kg(g)} de précommandes à lancer d’ici 3 jours (${soon.length} commandes)`, link: "/emporter" });
  }
  const engine = createCostEngine(carte, { globalFoodCostTarget: settings.foodCostTarget });
  const over = carte.items
    .filter((i) => i.active && i.kind === "plat")
    .flatMap((i) => engine.itemCosting(i))
    .filter((r) => r.overTarget);
  if (over.length) {
    const worst = over.sort((a, b) => (b.foodCostPct ?? 0) - (a.foodCostPct ?? 0))[0];
    out.push({
      id: "fc", tone: "warn", label: "Food cost", link: "/carte/fiches-techniques",
      message: `${over.length} plat${over.length > 1 ? "s" : ""} au-dessus de la cible, dont ${worst.item.name.toLowerCase()} (${Math.round((worst.foodCostPct ?? 0) * 100)} %)`,
    });
  }
  return out;
}

/** Valeur du stock matières (quantité × dernier prix d'achat). */
export async function getStockValue() {
  const carte = await getCarte();
  return Math.round(carte.ingredients.reduce((s, i) => s + Math.max(0, i.currentStock) * i.priceCentsPerUnit, 0));
}

// ================================================================== Démo : 13 mois de ventes
const g = globalThis as unknown as { __ltdSales?: { key: string; promise: Promise<SalesHistory> } };

function demoHistory() {
  const now = new Date();
  // Régénéré chaque quart d'heure pour faire avancer la journée en cours
  const key = `${parisParts(now).date}:${Math.floor(now.getTime() / 900_000)}`;
  if (g.__ltdSales?.key !== key) g.__ltdSales = { key, promise: generate(now) };
  return g.__ltdSales.promise;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rngFor(seed: string) {
  let x = hash(seed) || 1;
  return () => ((x = Math.imul(x ^ (x >>> 15), 2246822507) ^ Math.imul(x ^ (x >>> 13), 3266489909)), (x >>>= 0), x / 4294967296);
}

const SEASON = [0.82, 0.86, 0.92, 1, 1.06, 1.1, 1.12, 0.95, 1, 0.97, 0.92, 1.08];
const WD_MIDI = [0, 0, 0.72, 0.82, 0.86, 0.95, 1, 1.18];
const WD_SOIR = [0, 0, 0, 0, 0.7, 0.95, 1.1, 0];
const HOURS: Record<Service, [number, number][]> = { midi: [[12, 0.38], [13, 0.48], [14, 0.14]], soir: [[19, 0.22], [20, 0.5], [21, 0.28]] };

async function generate(now: Date): Promise<SalesHistory> {
  const [cal, carte, settings] = await Promise.all([getServiceCalendar(), getCarte(), getCarteSettings()]);
  const cost = costOfSales(carte, settings.foodCostTarget);
  const today = parisParts(now).date;
  const nowTime = parisParts(now).time;
  const start = addDaysIso(today, -400);

  const priceOf = (i: MenuItem) => i.prices.find((p) => p.mode === "sur_place")?.priceCents ?? null;
  const catCourse = new Map(carte.categories.map((c) => [c.id, c.course]));
  const alaCarte = carte.items.filter((i) => i.active && i.kind === "plat" && i.dineInAvailable && priceOf(i) != null && ["entree", "plat", "fromage", "dessert"].includes(catCourse.get(i.categoryId) ?? ""));
  const weight = new Map(alaCarte.map((i) => [i.id, 0.35 + (hash(i.id) % 1000) / 800]));
  const byCourse = (c: string) => alaCarte.filter((i) => catCourse.get(i.categoryId) === c);
  const menus = {
    dombiste: carte.setMenus.find((m) => /dombiste/i.test(m.name)),
    incontournable: carte.setMenus.find((m) => /incontournable/i.test(m.name)),
    enfant: carte.setMenus.find((m) => m.kind === "enfant"),
  };
  const itemName = new Map(carte.items.map((i) => [i.id, i.name]));

  const days: DailySales[] = [];
  const sales: ItemSale[] = [];
  const hourly: SalesHistory["hourly"] = [];

  for (let date = start, idx = 0; date <= today; date = addDaysIso(date, 1), idx++) {
    const r = rngFor(`ventes:${date}`);
    const noise = (a: number) => 1 + (r() * 2 - 1) * a;
    const wd = isoWeekday(date);
    const month = Number(date.slice(5, 7)) - 1;
    const trend = 0.94 + 0.06 * (idx / 400);
    const partialDay = date === today;
    const special = carte.weeklySpecials.find((w) => date >= w.validFrom && date <= w.validTo);
    const day: DailySales = {
      date, surPlaceCents: 0, emporterCents: 0, kiloCents: 0, epicerieCents: 0, foodCents: 0, drinksCents: 0, revenueHtCents: 0,
      coversMidi: 0, coversSoir: 0, tickets: 0, offeredCents: 0, payments: {}, foodCostCents: 0, laborCents: 0, partial: partialDay,
    };
    const push = (s: Omit<ItemSale, "date">) => {
      if (s.quantity <= 0) return;
      const sale = { date, ...s };
      sales.push(sale);
      day.foodCents += sale.revenueCents;
      day.foodCostCents! += cost(sale);
    };
    const qty = (x: number) => Math.floor(x + r());

    let anyOpen = false;
    for (const service of ["midi", "soir"] as const) {
      const p = periodFor(cal, date, service);
      if (!p || isClosed(cal, date, service)) continue;
      anyOpen = true;
      // Journée en cours : seule la part écoulée du service est comptée
      let progress = 1;
      if (partialDay) {
        const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
        progress = Math.max(0, Math.min(1, (toMin(nowTime) - toMin(p.opensAt)) / (toMin(p.closesAt) - toMin(p.opensAt))));
      }
      if (progress === 0) continue;
      const base = service === "midi" ? 50 * WD_MIDI[wd] : 38 * WD_SOIR[wd];
      const cap = (p.capacityCovers ?? 45) * 0.98;
      const full = Math.round(Math.min(cap, base * SEASON[month] * trend * noise(0.14)));
      const covers = Math.round(full * progress);
      if (!covers) continue;
      day.laborCents! += Math.round((service === "midi" ? 44_000 : 38_000) * noise(0.08));
      if (service === "midi") day.coversMidi = covers; else day.coversSoir = covers;
      for (const [h, share] of HOURS[service]) hourly.push({ date, hour: h, covers: Math.round(covers * share) });

      const children = qty(covers * 0.06);
      const adults = covers - children;
      const nDombiste = qty(adults * (service === "midi" ? 0.2 : 0.17));
      const nIncont = qty(adults * (service === "midi" ? 0.12 : 0.24));
      const sugg = service === "midi" && special ? special : null;
      const nFormule = sugg ? qty(adults * 0.2 * (0.7 + (hash(sugg.id + "f") % 600) / 1000)) : 0;
      const nCarte = Math.max(0, adults - nDombiste - nIncont - nFormule);

      const menuSale = (m: SetMenu | undefined, n: number, variantPick = 0) => {
        if (!m || !n) return;
        const v = m.variants[Math.min(variantPick, m.variants.length - 1)];
        push({ service, mode: "sur_place", menuItemId: null, setMenuId: m.id, label: m.name, quantity: n, revenueCents: n * v.priceSurPlaceCents });
        for (const sup of m.supplements) {
          const k = qty(n * (0.05 + (hash(sup.id + date) % 100) / 1000));
          if (k) push({ service, mode: "sur_place", menuItemId: sup.menuItemId, setMenuId: m.id, label: `Supplément ${itemName.get(sup.menuItemId) ?? ""}`.trim(), quantity: k, revenueCents: k * sup.surchargeCents });
        }
      };
      menuSale(menus.dombiste, nDombiste);
      menuSale(menus.incontournable, nIncont);
      if (menus.enfant && children) {
        const avec = qty(children * 0.4);
        menuSale(menus.enfant, avec, 0);
        menuSale(menus.enfant, children - avec, 1);
      }
      if (sugg) {
        const formules = carte.setMenus.filter((m) => m.weeklySpecialId === special?.id);
        for (const [i, f] of formules.entries()) menuSale(f, i === 0 ? qty(nFormule * 0.65) : nFormule - qty(nFormule * 0.65));
      }
      // À la carte : entrées, plats, fromages, desserts répartis selon la popularité
      const course = (c: string, per: number, suggShare = 0) => {
        const list = byCourse(c);
        const total = nCarte * per;
        const suggItems = sugg?.items.filter((x) => x.course === c) ?? [];
        // Chaque semaine de suggestions a son propre succès (0,7 à 1,3)
        const weekFactor = sugg ? 0.7 + (hash(sugg.id) % 600) / 1000 : 1;
        const suggTotal = suggItems.length ? Math.min(total * 0.8, total * suggShare * weekFactor) : 0;
        for (const s of suggItems) {
          const n = qty(suggTotal / suggItems.length);
          push({ service, mode: "sur_place", menuItemId: s.menuItemId, setMenuId: null, label: itemName.get(s.menuItemId) ?? "Suggestion", quantity: n, revenueCents: n * s.priceSurPlaceCents });
        }
        const sumW = list.reduce((s, i) => s + weight.get(i.id)!, 0);
        for (const i of list) {
          const n = qty(((total - suggTotal) * weight.get(i.id)!) / sumW);
          push({ service, mode: "sur_place", menuItemId: i.id, setMenuId: null, label: i.name, quantity: n, revenueCents: n * priceOf(i)! });
        }
      };
      course("entree", 0.5, 0.35);
      course("plat", 0.97, 0.4);
      course("fromage", 0.12);
      course("dessert", 0.58, 0.3);

      const drinks = Math.round(covers * (service === "midi" ? 520 : 880) * noise(0.15));
      day.drinksCents += drinks;
      day.foodCostCents! += Math.round((drinks / 1.15) * 0.24);
    }

    if (anyOpen) {
      const dec = month === 11;
      const factor = partialDay ? Math.min(1, Math.max(0, (Number(nowTime.slice(0, 2)) - 10) / 12)) : 1;
      day.emporterCents = Math.round(r() * 16_000 + 4_000) * (dec ? 1.5 : 1) * SEASON[month] * factor;
      const dd = Number(date.slice(8));
      day.kiloCents = Math.round(
        (dec && dd >= 18 ? 30_000 + r() * 80_000 : dec && dd >= 8 ? 8_000 + r() * 22_000 : r() < 0.2 ? 4_000 + r() * 8_000 : 0) * factor,
      );
      day.epicerieCents = Math.round((1_000 + r() * 7_000) * (dec ? 2 : 1) * factor);
      day.emporterCents = Math.round(day.emporterCents);
    }
    day.surPlaceCents = day.foodCents + day.drinksCents;
    day.offeredCents = Math.round(day.surPlaceCents * (0.006 + r() * 0.006));
    day.revenueHtCents = Math.round(day.foodCents / 1.1 + (day.drinksCents * 0.55) / 1.2 + (day.drinksCents * 0.45) / 1.1 + day.emporterCents / 1.1 + (day.kiloCents + day.epicerieCents) / 1.055);
    day.foodCostCents! += Math.round((day.emporterCents / 1.1) * 0.3 + (day.kiloCents / 1.055) * 0.38 + (day.epicerieCents / 1.055) * 0.55);
    if (day.laborCents && !partialDay) day.laborCents += Math.round(12_000 * noise(0.05)); // encadrement, plonge
    if (!anyOpen) day.laborCents = 0;
    day.tickets = Math.round((day.coversMidi + day.coversSoir) / 2.4 + day.emporterCents / 2_800 + (day.kiloCents ? day.kiloCents / 6_000 : 0));

    const total = day.surPlaceCents + day.emporterCents + day.kiloCents + day.epicerieCents;
    if (total) {
      const stripe = Math.round((day.emporterCents + day.kiloCents) * 0.35);
      const rest = total - stripe;
      const split: [PaymentMethod, number][] = [["ticket_restaurant", day.coversMidi ? 0.13 : 0.03], ["especes", 0.08], ["cheque", 0.02], ["cheque_vacances", 0.015], ["carte_cadeau", 0.02]];
      let used = stripe;
      day.payments.stripe = stripe;
      for (const [k, share] of split) {
        const v = Math.round(rest * share * noise(0.3));
        day.payments[k] = v;
        used += v;
      }
      day.payments.cb = total - used;
    }
    days.push(day);
  }
  return { days, sales, hourly };
}
