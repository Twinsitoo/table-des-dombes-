/**
 * Carte publique (QR code) — miroir TypeScript de visible_menu / visible_set_menus
 * (supabase/migrations/…_fonctions_metier.sql). Produit un modèle de vue qui ne
 * contient QUE des données publiques : aucun coût, aucune note interne.
 */
import type { AllergenCode } from "@/lib/constants/allergens";
import { ALLERGENS } from "@/lib/constants/allergens";
import type { CarteData, MenuItem, Service, SetMenu } from "@/lib/carte/types";
import { holidayOn, type ServiceCalendar, type ServiceSlot } from "./service";

export type PublicLang = "fr" | "en";
export type PublicMode = "sur_place" | "emporter";

export interface PublicPrice {
  label?: string;
  cents: number;
}

export interface PublicDish {
  id: string;
  name: string;
  description?: string;
  sides: string[];
  options?: { group: string; labels: string[] };
  allergens: AllergenCode[];
  homemade: boolean;
  packaging?: string;
  producerNote?: string;
  prices: PublicPrice[];
  perKg?: boolean;
  leadDays?: number;
}

export interface PublicSection {
  id: string;
  name: string;
  dishes: PublicDish[];
}

export interface PublicSetMenu {
  id: string;
  name: string;
  description?: string;
  weekly: boolean;
  maxAge?: number;
  prices: PublicPrice[];
  steps: { label: string; onlyFor?: string[]; choices: { label: string; surchargeCents: number }[] }[];
  supplements: { label: string; surchargeCents: number; replaces?: string }[];
}

export interface PublicMenu {
  lang: PublicLang;
  mode: PublicMode;
  service: Service | null;
  date: string | null;
  holiday: string | null;
  specials: { validFrom: string; validTo: string; dishes: PublicDish[] } | null;
  setMenus: PublicSetMenu[];
  sections: PublicSection[];
  byWeight: PublicDish[];
  allergens: AllergenCode[];
}

const SIZE_EN: Record<string, string> = { petite: "small", petit: "small", grande: "large", grand: "large", enfant: "kids" };

export function buildPublicMenu(
  carte: CarteData,
  cal: ServiceCalendar,
  opts: { slot: ServiceSlot | null; mode: PublicMode; lang: PublicLang },
): PublicMenu {
  const { slot, mode, lang } = opts;
  const en = lang === "en";
  const service = slot?.service ?? null;
  const date = slot?.date ?? null;
  const holiday = date ? holidayOn(cal, date) : null;
  const tr = (fr: string, enText?: string) => (en && enText ? enText : fr);
  const itemById = new Map(carte.items.map((i) => [i.id, i]));
  const catById = new Map(carte.categories.map((c) => [c.id, c]));
  const servedNow = (services: Service[]) => !service || services.includes(service);
  const available = (it: MenuItem | undefined): it is MenuItem => !!it && it.active && !it.is86;

  const dish = (it: MenuItem, prices: PublicPrice[], extra?: Partial<PublicDish>): PublicDish => {
    const opts = it.options.filter((o) => !o.is86);
    return {
      id: it.id,
      name: tr(it.name, it.nameEn),
      description: tr(it.description ?? "", it.descriptionEn) || undefined,
      sides: it.sides,
      options: opts.length ? { group: opts[0].groupLabel, labels: opts.map((o) => tr(o.label, o.labelEn)) } : undefined,
      allergens: it.allergens,
      homemade: it.isHomemade,
      producerNote: it.producerNote,
      packaging: it.kind === "epicerie" ? it.packaging : undefined,
      prices,
      ...extra,
    };
  };

  const itemPrices = (it: MenuItem, m: "sur_place" | "emporter" | "au_kilo"): PublicPrice[] => {
    const sizes = [{ id: null as string | null, label: "", position: -1 }, ...[...it.sizes].sort((a, b) => a.position - b.position)];
    return sizes.flatMap((s) => {
      const p = it.prices.find((x) => x.mode === m && x.sizeId === s.id);
      return p ? [{ label: s.label ? tr(s.label, SIZE_EN[s.label.toLowerCase()]) : undefined, cents: p.priceCents }] : [];
    });
  };

  // ---- Suggestions de la semaine (publiées, dates, service, jours fériés)
  const weekOk = (wsId: string | null) => {
    const ws = wsId ? carte.weeklySpecials.find((w) => w.id === wsId) : undefined;
    return !!ws && !!date && ws.status === "publiee" && date >= ws.validFrom && date <= ws.validTo
      && servedNow(ws.services) && !(ws.excludePublicHolidays && holiday);
  };
  const week = carte.weeklySpecials.find((w) => weekOk(w.id));
  const specials = week
    ? {
        validFrom: week.validFrom,
        validTo: week.validTo,
        dishes: [...week.items]
          .sort((a, b) => a.position - b.position)
          .flatMap((wi) => {
            const it = itemById.get(wi.menuItemId);
            const cents = mode === "sur_place" ? wi.priceSurPlaceCents : wi.priceEmporterCents;
            return available(it) && cents != null ? [dish(it, [{ cents }])] : [];
          }),
      }
    : null;

  // ---- Menus et formules
  const setMenus: PublicSetMenu[] = carte.setMenus
    .filter((m) => m.active && servedNow(m.services) && (mode === "sur_place" ? m.dineInAvailable : m.takeawayAvailable))
    .filter((m) => m.kind !== "formule_suggestion" || weekOk(m.weeklySpecialId))
    .sort((a, b) => a.position - b.position)
    .flatMap((m) => {
      const prices = m.variants.flatMap((v) => {
        const cents = mode === "sur_place" ? v.priceSurPlaceCents : v.priceEmporterCents;
        return cents != null ? [{ label: v.label, cents }] : [];
      });
      return prices.length ? [publicSetMenu(m, prices)] : [];
    });

  function publicSetMenu(m: SetMenu, prices: PublicPrice[]): PublicSetMenu {
    const steps = [...m.steps].sort((a, b) => a.position - b.position).map((st) => {
      const only = m.variants.filter((v) => !v.stepIds || v.stepIds.includes(st.id));
      const choices = st.choices.flatMap((ch) => {
        if (ch.menuItemId) {
          const it = itemById.get(ch.menuItemId);
          if (!available(it)) return [];
          const size = ch.sizeCode === "petite" ? tr(" (petite)", " (small)") : ch.sizeCode === "grande" ? tr(" (grande)", " (large)") : "";
          return [{ label: stripSurcharge(ch.labelOverride) ?? tr(it.name, it.nameEn) + size, surchargeCents: ch.surchargeCents }];
        }
        const cat = ch.categoryId ? catById.get(ch.categoryId) : undefined;
        return [{ label: stripSurcharge(ch.labelOverride) ?? (en ? `Choice of ${(cat?.nameEn ?? "dish").toLowerCase()}` : `Au choix : ${(cat?.name ?? "carte").toLowerCase()}`), surchargeCents: ch.surchargeCents }];
      });
      return {
        label: tr(st.label, st.labelEn),
        onlyFor: only.length < m.variants.length ? only.map((v) => v.label) : undefined,
        choices,
      };
    }).filter((s) => s.choices.length);
    return {
      id: m.id,
      name: tr(m.name, m.nameEn),
      description: m.description,
      weekly: m.kind === "formule_suggestion",
      maxAge: m.maxAge,
      prices,
      steps,
      supplements: m.supplements.flatMap((s) => {
        const it = itemById.get(s.menuItemId);
        if (!available(it)) return [];
        const step = m.steps.find((x) => x.id === s.replacesStepId);
        return [{ label: tr(it.name, it.nameEn), surchargeCents: s.surchargeCents, replaces: step ? tr(step.label, step.labelEn) : undefined }];
      }),
    };
  }

  // ---- Carte (hors suggestions et vente au poids)
  const sections: PublicSection[] = [...carte.categories]
    .filter((c) => c.visiblePublic)
    .sort((a, b) => a.position - b.position)
    .map((c) => ({
      id: c.id,
      name: tr(c.name, c.nameEn),
      dishes: carte.items
        .filter((it) => it.categoryId === c.id && available(it) && it.kind !== "suggestion" && it.kind !== "vente_poids")
        .filter((it) => (mode === "sur_place" ? it.dineInAvailable : it.takeawayAvailable) && servedNow(it.services))
        .sort((a, b) => a.position - b.position)
        .flatMap((it) => {
          const prices = itemPrices(it, mode);
          return prices.length ? [dish(it, prices)] : [];
        }),
    }))
    .filter((s) => s.dishes.length);

  // ---- Vente au poids sur commande (indépendante du service)
  const byWeight = carte.items
    .filter((it) => available(it) && it.kind === "vente_poids")
    .sort((a, b) => a.position - b.position)
    .flatMap((it) => {
      const prices = itemPrices(it, "au_kilo");
      return prices.length ? [dish(it, prices, { perKg: true, leadDays: it.minLeadDays ?? 7 })] : [];
    });

  const present = new Set<AllergenCode>();
  for (const d of [...sections.flatMap((s) => s.dishes), ...(specials?.dishes ?? []), ...byWeight]) d.allergens.forEach((a) => present.add(a));

  return {
    lang,
    mode,
    service,
    date,
    holiday: holiday?.label ?? null,
    specials: specials && specials.dishes.length ? specials : null,
    setMenus,
    sections,
    byWeight,
    allergens: ALLERGENS.map((a) => a.code).filter((c) => present.has(c)),
  };
}

/** « Dessert au choix (+3 €) » → « Dessert au choix » : le supplément est affiché à part. */
function stripSurcharge(label?: string) {
  return label?.replace(/\s*\(\s*\+\s*[\d.,]+\s*€\s*\)\s*$/, "") || undefined;
}
