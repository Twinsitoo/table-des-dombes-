/**
 * Moteur de prise de commande — pur et isomorphe (serveur + client) :
 * catalogue du service, prix figés, TVA, totaux, bons cuisine, état des tables.
 * Aucun encaissement ici : l'addition est une note, l'encaissement se fait
 * sur la caisse certifiée NF525 (voir lib/pos).
 */
import type { AllergenCode } from "@/lib/constants/allergens";
import type { CarteData, Course, MenuItem, Service, SizeCode, Station } from "@/lib/carte/types";
import type { KitchenTicket, Order, OrderItem, OrderItemChoice, TableState, VatLine } from "./types";

export type Mode = "sur_place" | "emporter";

// ------------------------------------------------------------------ Catalogue
export interface PadSize {
  code: SizeCode;
  label: string;
  priceCents: number;
}

export interface PadItem {
  id: string;
  name: string;
  categoryId: string;
  course: Course;
  station: Station;
  kind: MenuItem["kind"];
  sizes: PadSize[];
  options: { id: string; group: string; label: string; deltaCents: number }[];
  allergens: AllergenCode[];
  cookings: string[] | null;
  is86: boolean;
  weekly: boolean;
}

export interface PadSetMenu {
  id: string;
  name: string;
  kind: "menu" | "enfant" | "formule_suggestion";
  variants: { id: string; label: string; priceCents: number; stepIds: string[] | null }[];
  steps: {
    id: string;
    label: string;
    course: Course;
    choices: { itemId: string; label: string; sizeCode: SizeCode; surchargeCents: number; is86: boolean; isDefault: boolean }[];
  }[];
  supplements: { id: string; itemId: string; label: string; surchargeCents: number; replacesStepId: string | null; is86: boolean }[];
}

export interface PadCatalogue {
  service: Service | null;
  date: string;
  categories: { id: string; name: string; course: Course | null }[];
  items: PadItem[];
  setMenus: PadSetMenu[];
}

export const COOKINGS = ["Bleu", "Saignant", "À point", "Bien cuit"];
const NEEDS_COOKING = /onglet|bœuf|boeuf|burger|entrecôte|côte de|rognon|magret|agneau confit/i;

const COURSE_BY_KIND: Partial<Record<MenuItem["kind"], Course>> = { boisson: "boisson" };

/** Articles et menus proposés à la commande pour un service et un mode. */
export function buildCatalogue(
  carte: CarteData,
  opts: { service: Service | null; date: string; mode: Mode; holiday?: boolean },
): PadCatalogue {
  const { service, date, mode } = opts;
  const cat = new Map(carte.categories.map((c) => [c.id, c]));
  const itemById = new Map(carte.items.map((i) => [i.id, i]));
  const served = (s: Service[]) => !service || s.includes(service);
  const week = carte.weeklySpecials.find(
    (w) => w.status === "publiee" && date >= w.validFrom && date <= w.validTo && served(w.services) && !(w.excludePublicHolidays && opts.holiday),
  );

  const items: PadItem[] = [];
  for (const it of carte.items) {
    if (!it.active || it.kind === "vente_poids" || it.kind === "suggestion") continue;
    if (mode === "sur_place" ? !it.dineInAvailable : !it.takeawayAvailable) continue;
    if (!served(it.services)) continue;
    const sizes = sizesFor(it, mode);
    if (!sizes.length) continue;
    items.push(padItem(it, sizes, false));
  }
  for (const wi of week?.items ?? []) {
    const it = itemById.get(wi.menuItemId);
    const cents = mode === "sur_place" ? wi.priceSurPlaceCents : wi.priceEmporterCents;
    if (!it || !it.active || cents == null) continue;
    items.push({ ...padItem(it, [{ code: "unique", label: "", priceCents: cents }], true), course: wi.course });
  }

  function padItem(it: MenuItem, sizes: PadSize[], weekly: boolean): PadItem {
    const c = cat.get(it.categoryId);
    return {
      id: it.id,
      name: it.name,
      categoryId: it.categoryId,
      course: COURSE_BY_KIND[it.kind] ?? c?.course ?? "plat",
      station: it.station ?? c?.defaultStation ?? "chaud",
      kind: it.kind,
      sizes,
      options: it.options.filter((o) => !o.is86).map((o) => ({ id: o.id, group: o.groupLabel, label: o.label, deltaCents: o.priceDeltaCents })),
      allergens: it.allergens,
      cookings: NEEDS_COOKING.test(it.name) ? COOKINGS : null,
      is86: it.is86,
      weekly,
    };
  }

  const setMenus: PadSetMenu[] = carte.setMenus
    .filter((m) => m.active && served(m.services) && (mode === "sur_place" ? m.dineInAvailable : m.takeawayAvailable))
    .filter((m) => m.kind !== "formule_suggestion" || (week && m.weeklySpecialId === week.id))
    .sort((a, b) => a.position - b.position)
    .flatMap((m) => {
      const variants = m.variants.flatMap((v) => {
        const cents = mode === "sur_place" ? v.priceSurPlaceCents : v.priceEmporterCents;
        return cents != null ? [{ id: v.id, label: v.label, priceCents: cents, stepIds: v.stepIds }] : [];
      });
      if (!variants.length) return [];
      return [{
        id: m.id,
        name: m.name,
        kind: m.kind,
        variants,
        steps: [...m.steps].sort((a, b) => a.position - b.position).map((st) => ({
          id: st.id,
          label: st.label,
          course: st.course,
          choices: st.choices.flatMap((ch) => {
            // Choix « catégorie » : articles de la catégorie, hors « hors menus » et hors suppléments payants du menu
            const supplementIds = new Set(m.supplements.map((s) => s.menuItemId));
            const ids = ch.menuItemId
              ? [ch.menuItemId]
              : carte.items.filter((i) => i.categoryId === ch.categoryId && i.active && !i.excludedFromSetMenus && !supplementIds.has(i.id) && served(i.services)).map((i) => i.id);
            return ids.flatMap((id) => {
              const it = itemById.get(id);
              if (!it || !it.active) return [];
              const size = ch.sizeCode !== "unique" ? ` (${ch.sizeCode})` : "";
              return [{
                itemId: id,
                label: ch.menuItemId && ch.labelOverride ? ch.labelOverride.replace(/\s*\(\+.*€\)\s*$/, "") : it.name + size,
                sizeCode: ch.sizeCode,
                surchargeCents: ch.surchargeCents,
                is86: it.is86,
                isDefault: ch.isDefault,
              }];
            });
          }),
        })),
        supplements: m.supplements.flatMap((s) => {
          const it = itemById.get(s.menuItemId);
          return it ? [{ id: s.id, itemId: it.id, label: it.name, surchargeCents: s.surchargeCents, replacesStepId: s.replacesStepId, is86: it.is86 }] : [];
        }),
      }];
    });

  return {
    service,
    date,
    categories: [...carte.categories]
      .filter((c) => items.some((i) => i.categoryId === c.id))
      .sort((a, b) => a.position - b.position)
      .map((c) => ({ id: c.id, name: c.name, course: c.course })),
    items,
    setMenus,
  };
}

function sizesFor(it: MenuItem, mode: Mode): PadSize[] {
  const sizes = [{ id: null as string | null, code: "unique" as SizeCode, label: "", position: -1 }, ...[...it.sizes].sort((a, b) => a.position - b.position)];
  return sizes.flatMap((s) => {
    const p = it.prices.find((x) => x.mode === mode && x.sizeId === s.id);
    return p ? [{ code: s.code, label: s.label, priceCents: p.priceCents }] : [];
  });
}

// ------------------------------------------------------------------ Lignes
export interface NewItemLine {
  kind: "item";
  menuItemId: string;
  sizeCode: SizeCode;
  optionId: string | null;
  quantity: number;
  comment?: string;
  cooking?: string;
  seatNumber?: number | null;
  /** Prix unitaire figé au moment de l'ajout (suggestion de la semaine comprise). */
  unitPriceCents: number;
  label: string;
  course: Course;
}

export interface NewMenuLine {
  kind: "menu";
  setMenuId: string;
  variantId: string;
  quantity: number;
  seatNumber?: number | null;
  comment?: string;
  label: string;
  unitPriceCents: number;
  choices: Omit<OrderItemChoice, "id" | "position">[];
}

export type NewLine = NewItemLine | NewMenuLine;

/** Ventilation TVA d'un montant TTC selon le profil de l'article et le mode. */
export function vatLinesFor(carte: CarteData, itemId: string | null, mode: Mode, ttcCents: number): VatLine[] {
  const it = itemId ? carte.items.find((i) => i.id === itemId) : undefined;
  const cat = it ? carte.categories.find((c) => c.id === it.categoryId) : undefined;
  const profileId = it?.vatProfileId ?? cat?.vatProfileId ?? carte.vatProfiles[0]?.id;
  const rules = carte.vatProfiles.find((p) => p.id === profileId)?.rules.filter((r) => r.mode === mode) ?? [];
  const list = rules.length ? rules : [{ rate: 0.1, share: 1 }];
  let rest = ttcCents;
  return list.map((r, i) => {
    const part = i === list.length - 1 ? rest : Math.round(ttcCents * r.share);
    rest -= part;
    const ht = Math.round(part / (1 + r.rate));
    return { rate: r.rate, share: r.share, htCents: ht, tvaCents: part - ht };
  });
}

/** TVA d'un menu : répartie au prorata des plats choisis (prix carte de référence). */
export function menuVatLines(carte: CarteData, choices: { menuItemId: string }[], mode: Mode, ttcCents: number): VatLine[] {
  if (!choices.length) return vatLinesFor(carte, null, mode, ttcCents);
  const weights = choices.map((c) => {
    const it = carte.items.find((i) => i.id === c.menuItemId);
    return Math.max(1, it?.prices.find((p) => p.mode === mode)?.priceCents ?? 1);
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  const byRate = new Map<number, VatLine>();
  let rest = ttcCents;
  choices.forEach((c, i) => {
    const part = i === choices.length - 1 ? rest : Math.round((ttcCents * weights[i]) / sum);
    rest -= part;
    for (const l of vatLinesFor(carte, c.menuItemId, mode, part)) {
      const cur = byRate.get(l.rate) ?? { rate: l.rate, share: 0, htCents: 0, tvaCents: 0 };
      cur.htCents += l.htCents;
      cur.tvaCents += l.tvaCents;
      cur.share += (l.share * part) / Math.max(1, ttcCents);
      byRate.set(l.rate, cur);
    }
  });
  return [...byRate.values()];
}

export function lineTotal(i: Pick<OrderItem, "unitPriceCents" | "extrasCents" | "quantity">) {
  return Math.round((i.unitPriceCents + i.extrasCents) * i.quantity);
}

/** Recalcule les totaux d'une commande (lignes annulées exclues, offertes à 0). */
export function computeTotals(order: Order): Pick<Order, "subtotalCents" | "offeredCents" | "totalCents" | "vatBreakdown"> {
  let subtotal = 0;
  let offered = 0;
  const vat: Order["vatBreakdown"] = {};
  for (const it of order.items) {
    if (it.voidedAt) continue;
    subtotal += it.totalCents;
    if (it.offered) {
      offered += it.totalCents;
      continue;
    }
    for (const l of it.vatLines) {
      const k = l.rate.toFixed(3);
      vat[k] ??= { htCents: 0, tvaCents: 0 };
      vat[k].htCents += l.htCents;
      vat[k].tvaCents += l.tvaCents;
    }
  }
  return { subtotalCents: subtotal, offeredCents: offered, totalCents: subtotal - offered, vatBreakdown: vat };
}

// ------------------------------------------------------------------ Cuisine
const COURSE_ORDER: Course[] = ["aperitif", "boisson", "entree", "plat", "fromage", "dessert"];
export const courseRank = (c: Course) => COURSE_ORDER.indexOf(c);

/** Bons cuisine générés à l'envoi d'une ligne (un par plat, y compris chaque choix de menu). */
export function ticketsForItem(
  carte: CarteData,
  order: Pick<Order, "id" | "number" | "mode">,
  item: OrderItem,
  tableLabel: string | null,
  now: string,
  makeId: (key: string) => string,
  course?: Course,
): KitchenTicket[] {
  const itemById = new Map(carte.items.map((i) => [i.id, i]));
  const catById = new Map(carte.categories.map((c) => [c.id, c]));
  const stationOf = (id: string | null): Station => {
    const it = id ? itemById.get(id) : undefined;
    return it?.station ?? (it ? catById.get(it.categoryId)?.defaultStation : undefined) ?? "chaud";
  };
  const base = {
    orderId: order.id,
    orderNumber: order.number,
    orderItemId: item.id,
    quantity: item.quantity,
    status: "recu" as const,
    isTakeaway: order.mode === "emporter",
    tableLabel,
    firedAt: now,
    startedAt: null,
    readyAt: null,
    servedAt: null,
    targetMinutes: 15,
  };
  if (item.menuItemId) {
    return [{
      ...base,
      id: makeId(`kt:${item.id}`),
      orderItemChoiceId: null,
      menuItemId: item.menuItemId,
      label: item.label,
      sizeCode: item.sizeCode,
      station: stationOf(item.menuItemId),
      course: item.course,
      comment: item.comment,
      cooking: item.cooking,
      allergens: item.allergensFlagged,
    }];
  }
  return item.choices
    .filter((c) => !course || c.course === course)
    .map((c) => ({
      ...base,
      id: makeId(`kt:${item.id}:${c.id}`),
      orderItemChoiceId: c.id,
      menuItemId: c.menuItemId,
      label: c.label,
      sizeCode: c.sizeCode,
      station: stationOf(c.menuItemId),
      course: c.course,
      comment: [c.comment, item.comment].filter(Boolean).join(" · ") || undefined,
      cooking: c.cooking,
      allergens: item.allergensFlagged.filter((a) => itemById.get(c.menuItemId)?.allergens.includes(a)),
    }));
}

/** Plats d'une ligne (les choix d'un menu ont chacun leur service). */
export function coursesOf(item: OrderItem): Course[] {
  return item.menuItemId ? [item.course] : [...new Set(item.choices.map((c) => c.course))];
}

// ------------------------------------------------------------------ Tables
/** État de la table déduit de la commande en cours. */
export function tableStateFor(order: Order | undefined): TableState {
  if (!order || order.status === "cloturee" || order.status === "annulee") return "libre";
  if (order.status === "addition") return "addition";
  const live = order.items.filter((i) => !i.voidedAt);
  if (!live.length) return "installee";
  if (live.every((i) => i.fireStatus === "servi")) return "servie";
  return "commandee";
}

export const TABLE_STATE_META: Record<TableState, { label: string; tone: "neutral" | "brand" | "salle" | "cuisine" | "emporter" | "ok" | "warn" | "alert" | "cave" }> = {
  libre: { label: "Libre", tone: "neutral" },
  reservee: { label: "Réservée", tone: "cave" },
  installee: { label: "Installée", tone: "brand" },
  commandee: { label: "Commandée", tone: "cuisine" },
  servie: { label: "Servie", tone: "ok" },
  addition: { label: "Addition", tone: "emporter" },
  a_debarrasser: { label: "À débarrasser", tone: "alert" },
};

// ------------------------------------------------------------------ Demandes d'ajout (validées côté serveur)
export interface ItemRequest {
  kind: "item";
  menuItemId: string;
  sizeCode: SizeCode;
  optionId: string | null;
  quantity: number;
  comment?: string;
  cooking?: string;
  seatNumber?: number | null;
}

export interface MenuRequest {
  kind: "menu";
  setMenuId: string;
  variantId: string;
  quantity: number;
  comment?: string;
  seatNumber?: number | null;
  /** Un choix par étape incluse dans la variante ; un supplément remplace l'étape qu'il vise. */
  choices: { stepId: string | null; supplementId: string | null; menuItemId: string; cooking?: string; comment?: string }[];
}

export type LineRequest = ItemRequest | MenuRequest;

export type ItemDraft = Omit<OrderItem, "id" | "createdAt" | "createdBy" | "fireStatus" | "sentAt" | "offered" | "voidedAt" | "choices"> & {
  choices: Omit<OrderItemChoice, "id">[];
};

/**
 * Transforme une demande en ligne de commande au prix du catalogue.
 * Le prix n'est jamais pris au client : il est recalculé ici.
 */
export function resolveRequest(
  carte: CarteData,
  cat: PadCatalogue,
  req: LineRequest,
  mode: Mode,
  tableAllergies: AllergenCode[],
): ItemDraft {
  const qty = Math.max(1, Math.min(50, Math.round(req.quantity)));
  if (req.kind === "item") {
    const it = cat.items.find((i) => i.id === req.menuItemId);
    if (!it) throw new Error("Article indisponible pour ce service.");
    if (it.is86) throw new Error(`« ${it.name} » est en rupture.`);
    const size = it.sizes.find((s) => s.code === req.sizeCode) ?? it.sizes[0];
    const opt = req.optionId ? it.options.find((o) => o.id === req.optionId) : undefined;
    if (req.optionId && !opt) throw new Error("Option indisponible.");
    if (req.cooking && !it.cookings?.includes(req.cooking)) throw new Error("Cuisson inconnue.");
    const sizeLabel = size.label ? ` (${size.label.toLowerCase()})` : "";
    const label = `${it.name}${sizeLabel}${opt ? ` — ${opt.label}` : ""}`;
    const unit = size.priceCents;
    const extras = opt?.deltaCents ?? 0;
    const total = (unit + extras) * qty;
    return {
      menuItemId: it.id, setMenuId: null, setMenuVariantId: null, sizeCode: size.code, optionId: opt?.id ?? null,
      label, quantity: qty, unitPriceCents: unit, extrasCents: extras, totalCents: total, course: it.course,
      seatNumber: req.seatNumber ?? null, comment: req.comment?.trim() || undefined, cooking: req.cooking || undefined,
      allergensFlagged: it.allergens.filter((a) => tableAllergies.includes(a)),
      vatLines: vatLinesFor(carte, it.id, mode, total), choices: [],
    };
  }

  const m = cat.setMenus.find((x) => x.id === req.setMenuId);
  if (!m) throw new Error("Menu indisponible pour ce service.");
  const v = m.variants.find((x) => x.id === req.variantId);
  if (!v) throw new Error("Formule inconnue.");
  const steps = m.steps.filter((s) => !v.stepIds || v.stepIds.includes(s.id));
  const choices: Omit<OrderItemChoice, "id">[] = [];
  let extras = 0;
  steps.forEach((st, i) => {
    const supReq = req.choices.find((c) => c.supplementId && m.supplements.find((s) => s.id === c.supplementId)?.replacesStepId === st.id);
    if (supReq) {
      const sup = m.supplements.find((s) => s.id === supReq.supplementId)!;
      if (sup.is86) throw new Error(`« ${sup.label} » est en rupture.`);
      extras += sup.surchargeCents;
      const course = cat.items.find((x) => x.id === sup.itemId)?.course ?? st.course;
      choices.push({ stepId: st.id, supplementId: sup.id, menuItemId: sup.itemId, label: sup.label, sizeCode: "unique", optionId: null, course, surchargeCents: sup.surchargeCents, comment: supReq.comment, position: i });
      return;
    }
    const c = req.choices.find((x) => x.stepId === st.id);
    if (!c) throw new Error(`Choix manquant : ${st.label}.`);
    const ch = st.choices.find((x) => x.itemId === c.menuItemId);
    if (!ch) throw new Error(`Choix invalide pour « ${st.label} ».`);
    if (ch.is86) throw new Error(`« ${ch.label} » est en rupture.`);
    extras += ch.surchargeCents;
    const pad = cat.items.find((x) => x.id === ch.itemId);
    if (c.cooking && !pad?.cookings?.includes(c.cooking)) throw new Error("Cuisson inconnue.");
    choices.push({ stepId: st.id, supplementId: null, menuItemId: ch.itemId, label: ch.label, sizeCode: ch.sizeCode, optionId: null, course: st.course, surchargeCents: ch.surchargeCents, cooking: c.cooking || undefined, comment: c.comment?.trim() || undefined, position: i });
  });
  const total = (v.priceCents + extras) * qty;
  const allergens = new Set<AllergenCode>();
  for (const c of choices) carte.items.find((x) => x.id === c.menuItemId)?.allergens.forEach((a) => tableAllergies.includes(a) && allergens.add(a));
  return {
    menuItemId: null, setMenuId: m.id, setMenuVariantId: v.id, sizeCode: "unique", optionId: null,
    label: m.variants.length > 1 ? `${m.name} — ${v.label}` : m.name, quantity: qty, unitPriceCents: v.priceCents, extrasCents: extras,
    totalCents: total, course: choices[0]?.course ?? "plat", seatNumber: req.seatNumber ?? null, comment: req.comment?.trim() || undefined,
    allergensFlagged: [...allergens], vatLines: menuVatLines(carte, choices, mode, total), choices,
  };
}

/** Ajoute à chaque ligne l'état de chacun de ses services à partir des bons cuisine. */
export function withCourseStatus(order: Order, tickets: Pick<KitchenTicket, "orderItemId" | "course" | "status">[]): Order {
  return {
    ...order,
    items: order.items.map((i) => {
      const status: Partial<Record<Course, OrderItem["fireStatus"]>> = {};
      for (const c of coursesOf(i)) {
        const ks = tickets.filter((k) => k.orderItemId === i.id && k.course === c && k.status !== "annule");
        status[c] = i.fireStatus === "servi" ? "servi" : !ks.length ? (i.fireStatus === "envoye" ? "envoye" : "en_attente") : ks.every((k) => k.status === "servi" || k.status === "remis") ? "servi" : "envoye";
      }
      const ready: Partial<Record<Course, boolean>> = {};
      for (const c of coursesOf(i)) {
        const ks = tickets.filter((k) => k.orderItemId === i.id && k.course === c && k.status !== "annule" && k.status !== "servi" && k.status !== "remis");
        ready[c] = ks.length > 0 && ks.every((k) => k.status === "pret");
      }
      return { ...i, courseStatus: status, courseReady: ready };
    }),
  };
}

export const courseStatusOf = (i: OrderItem, c: Course) => i.courseStatus?.[c] ?? i.fireStatus;
