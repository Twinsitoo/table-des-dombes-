import "server-only";
import { fireAutomation } from "@/lib/automations/run";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/auth/session";
import { demoDb } from "./demo-store";
import { sid } from "@/lib/seed/ids";
import type {
  CarteData, ConsumptionMode, Course, MenuItem, Service, SizeCode, WeeklySpecial,
} from "@/lib/carte/types";
import type { AllergenCode } from "@/lib/constants/allergens";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase, mappées vers les types métier */

export interface CarteSettings {
  foodCostTarget: number;
  takeawayRuleCents: number;
}

async function sb() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

// ------------------------------------------------------------------ Lecture
export const getCarte = cache(async (): Promise<CarteData> => {
  if (!isSupabaseConfigured()) return demoDb().carte;
  return loadCarte(await sb());
});

/**
 * Carte lue avec le client « service role » pour les pages publiques (QR code,
 * click & collect) : les visiteurs ne sont pas authentifiés, la RLS bloquerait
 * la lecture. Ne JAMAIS transmettre ce résultat brut au navigateur : il contient
 * les prix d'achat. Passer par lib/menu/public.ts qui ne garde que le public.
 */
export const getPublicCarte = cache(async (): Promise<CarteData> => {
  if (!isSupabaseConfigured()) return demoDb().carte;
  const { createAdminClient } = await import("@/lib/supabase/server");
  return loadCarte(createAdminClient());
});

async function loadCarte(db: any): Promise<CarteData> {
  const q = async (table: string, select = "*", order?: string) => {
    let req = db.from(table).select(select);
    if (order) req = req.order(order);
    const { data, error } = await req;
    if (error) throw new Error(`${table} : ${error.message}`);
    return (data ?? []) as any[];
  };
  const today = new Date().toISOString().slice(0, 10);
  const [
    vatProfiles, vatRules, categories, suppliers, ingredients, retail, recipes, lines, items, sizes, prices,
    options, sides, allergens, setMenus, variants, steps, variantSteps, choices, supplements, specials, specialItems,
  ] = await Promise.all([
    q("vat_profiles"), q("vat_profile_rules"), q("menu_categories", "*", "position"), q("suppliers", "*", "name"),
    q("ingredients", "*", "name"), q("retail_products", "*", "name"), q("recipes", "*", "name"), q("recipe_ingredients", "*", "position"),
    q("menu_items", "*", "position"), q("menu_item_sizes", "*", "position"), q("menu_item_prices"), q("menu_item_options", "*", "position"),
    q("menu_item_sides", "*", "position"), q("menu_item_allergens"), q("set_menus", "*", "position"), q("set_menu_variants", "*", "position"),
    q("set_menu_steps", "*", "position"), q("set_menu_variant_steps"), q("set_menu_step_choices", "*", "position"),
    q("set_menu_supplements", "*", "position"), q("weekly_specials", "*", "valid_from"), q("weekly_special_items", "*", "position"),
  ]);
  const by = <T,>(rows: any[], key: string) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(r[key], [...(m.get(r[key]) ?? []), r]);
    return m;
  };
  const sizesBy = by<any>(sizes, "menu_item_id");
  const pricesBy = by<any>(prices.filter((p) => p.valid_from <= today && (!p.valid_to || p.valid_to > today)), "menu_item_id");
  const optionsBy = by<any>(options, "menu_item_id");
  const sidesBy = by<any>(sides, "menu_item_id");
  const allergensBy = by<any>(allergens, "menu_item_id");
  const linesBy = by<any>(lines, "recipe_id");
  const rulesBy = by<any>(vatRules, "vat_profile_id");
  const variantsBy = by<any>(variants, "set_menu_id");
  const stepsBy = by<any>(steps, "set_menu_id");
  const vStepsBy = by<any>(variantSteps, "variant_id");
  const choicesBy = by<any>(choices, "step_id");
  const supBy = by<any>(supplements, "set_menu_id");
  const wsiBy = by<any>(specialItems, "weekly_special_id");

  return {
    vatProfiles: vatProfiles.map((p) => ({
      id: p.id, name: p.name, description: p.description ?? undefined,
      rules: (rulesBy.get(p.id) ?? []).map((r: any) => ({ mode: r.mode, rate: Number(r.rate), share: Number(r.share), label: r.label ?? undefined })),
    })),
    categories: categories.map((c) => ({
      id: c.id, name: c.name, nameEn: c.name_en ?? c.name, course: c.course, position: c.position, visiblePublic: c.visible_public,
      foodCostTarget: c.food_cost_target == null ? null : Number(c.food_cost_target), vatProfileId: c.vat_profile_id, defaultStation: c.default_station,
    })),
    suppliers: suppliers.map((s) => ({
      id: s.id, name: s.name, type: s.type, isLocalProducer: s.is_local_producer, contactName: s.contact_name ?? undefined,
      phone: s.phone ?? undefined, email: s.email ?? undefined, city: s.city ?? undefined, deliveryDays: s.delivery_days ?? [],
      marketDays: s.market_days ?? undefined, minOrderCents: s.min_order_cents ?? undefined, labels: s.labels ?? [], notes: s.notes ?? undefined,
    })),
    ingredients: ingredients.map((i) => ({
      id: i.id, name: i.name, category: i.category ?? "", unit: i.unit, priceCentsPerUnit: Number(i.price_cents_per_unit),
      usableYield: Number(i.usable_yield), supplierId: i.supplier_id, currentStock: Number(i.current_stock), minStock: Number(i.min_stock),
      storageZone: i.storage_zone ?? "", seasonMonths: i.season_months ?? [], allergens: i.allergens ?? [],
    })),
    retailProducts: retail.map((p) => ({
      id: p.id, name: p.name, variant: p.variant ?? undefined, packaging: p.packaging ?? "", netWeightG: p.net_weight_g ?? undefined,
      supplierId: p.supplier_id, purchasePriceCents: p.purchase_price_cents, currentStock: p.current_stock, minStock: p.min_stock,
    })),
    recipes: recipes.map((r) => ({
      id: r.id, name: r.name, isBase: r.is_base, yieldQty: Number(r.yield_qty), yieldUnit: r.yield_unit, lossPct: Number(r.loss_pct),
      station: r.station, prepMinutes: r.prep_minutes ?? undefined, shelfLifeDays: r.shelf_life_days ?? undefined, notes: r.notes ?? undefined,
      steps: (r.steps ?? []).map((s: any) => s.text),
      lines: (linesBy.get(r.id) ?? []).map((l: any) => ({
        id: l.id, ingredientId: l.ingredient_id, subRecipeId: l.sub_recipe_id, quantity: Number(l.quantity), unit: l.unit, lossPct: Number(l.loss_pct), note: l.note ?? undefined,
      })),
    })),
    items: items.filter((i) => !i.archived_at).map((i): MenuItem => ({
      id: i.id, categoryId: i.category_id, kind: i.kind, name: i.name, nameEn: i.name_en ?? undefined, description: i.description ?? undefined,
      descriptionEn: i.description_en ?? undefined, sides: (sidesBy.get(i.id) ?? []).map((s: any) => s.label), isHomemade: i.is_homemade,
      producerNote: i.producer_note ?? undefined, excludedFromSetMenus: i.excluded_from_set_menus, dineInAvailable: i.dine_in_available,
      takeawayAvailable: i.takeaway_available, services: i.services, station: i.station, recipeId: i.recipe_id, retailProductId: i.retail_product_id,
      packaging: i.packaging ?? undefined, minLeadDays: i.min_lead_days ?? undefined, qtyStepG: i.qty_step_g ?? undefined, minQtyG: i.min_qty_g ?? undefined,
      vatProfileId: i.vat_profile_id, is86: i.is_86, priceToConfirm: i.price_to_confirm, internalNote: i.internal_note ?? undefined,
      position: i.position, active: i.active,
      sizes: (sizesBy.get(i.id) ?? []).map((s: any) => ({ id: s.id, code: s.code, label: s.label, portionCoef: Number(s.portion_coef), position: s.position })),
      prices: (pricesBy.get(i.id) ?? []).map((p: any) => ({ id: p.id, sizeId: p.size_id, mode: p.mode, priceCents: p.price_cents })),
      options: (optionsBy.get(i.id) ?? []).map((o: any) => ({
        id: o.id, groupLabel: o.group_label, label: o.label, labelEn: o.label_en ?? undefined, priceDeltaCents: o.price_delta_cents,
        retailProductId: o.retail_product_id, is86: o.is_86,
      })),
      allergens: (allergensBy.get(i.id) ?? []).map((a: any) => a.allergen as AllergenCode),
    })),
    setMenus: setMenus.map((m) => ({
      id: m.id, name: m.name, nameEn: m.name_en ?? undefined, kind: m.kind, description: m.description ?? undefined, maxAge: m.max_age ?? undefined,
      weeklySpecialId: m.weekly_special_id, dineInAvailable: m.dine_in_available, takeawayAvailable: m.takeaway_available, services: m.services,
      position: m.position, active: m.active,
      variants: (variantsBy.get(m.id) ?? []).map((v: any) => {
        const ids = (vStepsBy.get(v.id) ?? []).map((x: any) => x.step_id);
        return { id: v.id, label: v.label, priceSurPlaceCents: v.price_sur_place_cents, priceEmporterCents: v.price_emporter_cents, stepIds: ids.length ? ids : null };
      }),
      steps: (stepsBy.get(m.id) ?? []).map((s: any) => ({
        id: s.id, position: s.position, label: s.label, labelEn: s.label_en ?? undefined, course: s.course,
        choices: (choicesBy.get(s.id) ?? []).map((ch: any) => ({
          id: ch.id, menuItemId: ch.menu_item_id, categoryId: ch.category_id, sizeCode: ch.size_code, surchargeCents: ch.surcharge_cents,
          isDefault: ch.is_default, labelOverride: ch.label_override ?? undefined,
        })),
      })),
      supplements: (supBy.get(m.id) ?? []).map((s: any) => ({ id: s.id, replacesStepId: s.replaces_step_id, menuItemId: s.menu_item_id, surchargeCents: s.surcharge_cents })),
    })),
    weeklySpecials: specials.map((w) => ({
      id: w.id, title: w.title, validFrom: w.valid_from, validTo: w.valid_to, services: w.services, excludePublicHolidays: w.exclude_public_holidays,
      status: w.status, publishedAt: w.published_at,
      items: (wsiBy.get(w.id) ?? []).map((it: any) => ({
        id: it.id, menuItemId: it.menu_item_id, course: it.course, priceSurPlaceCents: it.price_sur_place_cents,
        priceEmporterCents: it.price_emporter_cents, position: it.position,
      })),
    })),
  };
}

export const getCarteSettings = cache(async (): Promise<CarteSettings> => {
  if (!isSupabaseConfigured()) return demoDb().settings;
  const db = await sb();
  const { data } = await db.from("restaurants").select("settings").single();
  const s = (data?.settings ?? {}) as any;
  return {
    foodCostTarget: Number(s.food_cost_target ?? 0.3),
    takeawayRuleCents: Number(s.takeaway_price_rule?.value ?? 100),
  };
});

// ------------------------------------------------------------------ Écriture
export async function setItem86(itemId: string, value: boolean) {
  if (!isSupabaseConfigured()) {
    const it = demoDb().carte.items.find((i) => i.id === itemId);
    if (it) it.is86 = value;
    return;
  }
  const db = await sb();
  const { error } = await db.from("menu_items").update({ is_86: value }).eq("id", itemId);
  if (error) throw new Error(error.message);
}

export interface PriceInput {
  sizeId: string | null;
  mode: ConsumptionMode;
  priceCents: number | null; // null = supprimer (ex. non proposé à emporter)
}

export interface ItemPatch {
  name?: string;
  description?: string | null;
  dineInAvailable?: boolean;
  takeawayAvailable?: boolean;
  excludedFromSetMenus?: boolean;
  services?: Service[];
  allergens?: AllergenCode[];
  priceToConfirm?: boolean;
  active?: boolean;
}

/** Met à jour un article et ses prix (historisation des prix côté Supabase). */
export async function updateItem(itemId: string, patch: ItemPatch, prices?: PriceInput[]) {
  if (!isSupabaseConfigured()) {
    const it = demoDb().carte.items.find((i) => i.id === itemId);
    if (!it) throw new Error("Article introuvable");
    const { allergens, ...rest } = patch;
    Object.assign(it, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)));
    if (patch.description === null) it.description = undefined;
    if (allergens) it.allergens = allergens;
    if (prices) {
      for (const p of prices) {
        const idx = it.prices.findIndex((x) => x.sizeId === p.sizeId && x.mode === p.mode);
        if (p.priceCents == null) {
          if (idx >= 0) it.prices.splice(idx, 1);
        } else if (idx >= 0) it.prices[idx].priceCents = p.priceCents;
        else it.prices.push({ id: sid(`price:${itemId}:${p.sizeId}:${p.mode}:${Date.now()}`), sizeId: p.sizeId, mode: p.mode, priceCents: p.priceCents });
      }
      it.takeawayAvailable = it.prices.some((x) => x.mode === "emporter") || it.kind === "vente_poids";
    }
    return;
  }

  const db = await sb();
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.dineInAvailable !== undefined) row.dine_in_available = patch.dineInAvailable;
  if (patch.takeawayAvailable !== undefined) row.takeaway_available = patch.takeawayAvailable;
  if (patch.excludedFromSetMenus !== undefined) row.excluded_from_set_menus = patch.excludedFromSetMenus;
  if (patch.services !== undefined) row.services = patch.services;
  if (patch.priceToConfirm !== undefined) row.price_to_confirm = patch.priceToConfirm;
  if (patch.active !== undefined) row.active = patch.active;
  if (Object.keys(row).length) {
    const { error } = await db.from("menu_items").update(row).eq("id", itemId);
    if (error) throw new Error(error.message);
  }
  const { data: item } = await db.from("menu_items").select("restaurant_id").eq("id", itemId).single();
  if (patch.allergens) {
    await db.from("menu_item_allergens").delete().eq("menu_item_id", itemId);
    if (patch.allergens.length) {
      await db.from("menu_item_allergens").insert(patch.allergens.map((a) => ({ restaurant_id: item!.restaurant_id, menu_item_id: itemId, allergen: a })));
    }
  }
  if (prices) {
    const today = new Date().toISOString().slice(0, 10);
    for (const p of prices) {
      let current = db.from("menu_item_prices").select("id, price_cents, valid_from").eq("menu_item_id", itemId).eq("mode", p.mode).is("valid_to", null);
      current = p.sizeId ? current.eq("size_id", p.sizeId) : current.is("size_id", null);
      const { data: cur } = await current.maybeSingle();
      if (cur && cur.price_cents === p.priceCents) continue;
      if (cur) {
        // ancien prix clos (historique) ; si créé aujourd'hui, on le remplace simplement
        if (cur.valid_from === today) await db.from("menu_item_prices").delete().eq("id", cur.id);
        else await db.from("menu_item_prices").update({ valid_to: today }).eq("id", cur.id);
      }
      if (p.priceCents != null) {
        const { error } = await db.from("menu_item_prices").insert({
          restaurant_id: item!.restaurant_id, menu_item_id: itemId, size_id: p.sizeId, mode: p.mode, price_cents: p.priceCents, valid_from: today,
        });
        if (error) throw new Error(error.message);
      }
    }
  }
}

// ------------------------------------------------------------------ Suggestions de la semaine
export interface WeeklySpecialInput {
  title: string;
  validFrom: string;
  validTo: string;
  services: Service[];
  excludePublicHolidays: boolean;
  items: { menuItemId?: string; newName?: string; course: Course; priceSurPlaceCents: number; priceEmporterCents: number | null }[];
  formulas: { label: string; courses: Course[]; priceSurPlaceCents: number; priceEmporterCents: number | null }[];
}

/** Crée une semaine de suggestions (brouillon) avec ses articles et ses formules. */
export async function createWeeklySpecial(input: WeeklySpecialInput): Promise<string> {
  const stamp = `${input.validFrom}:${Date.now()}`;
  const wsId = sid(`ws:${stamp}`);

  if (!isSupabaseConfigured()) {
    const carte = demoDb().carte;
    const suggCat = carte.categories.find((c) => c.name.startsWith("Suggestions"))!;
    const wsItems: WeeklySpecial["items"] = input.items.map((it, i) => {
      let menuItemId = it.menuItemId;
      if (!menuItemId) {
        menuItemId = sid(`item:sugg:${stamp}:${i}`);
        carte.items.push({
          id: menuItemId, categoryId: suggCat.id, kind: "suggestion", name: it.newName!.trim(), sides: [], isHomemade: true,
          excludedFromSetMenus: false, dineInAvailable: true, takeawayAvailable: it.priceEmporterCents != null, services: input.services,
          station: null, recipeId: null, retailProductId: null, vatProfileId: null, is86: false, priceToConfirm: false,
          position: carte.items.length + 1, active: true, sizes: [], prices: [], options: [], allergens: [],
        });
      }
      return { id: sid(`wsi:${stamp}:${i}`), menuItemId, course: it.course, priceSurPlaceCents: it.priceSurPlaceCents, priceEmporterCents: it.priceEmporterCents, position: i + 1 };
    });
    carte.weeklySpecials.push({
      id: wsId, title: input.title, validFrom: input.validFrom, validTo: input.validTo, services: input.services,
      excludePublicHolidays: input.excludePublicHolidays, status: "brouillon", publishedAt: null, items: wsItems,
    });
    input.formulas.forEach((f, fi) => {
      const steps = f.courses.map((course, si) => ({
        id: sid(`sms:${stamp}:${fi}:${si}`), position: si + 1, label: course === "entree" ? "Entrée" : course === "plat" ? "Plat" : "Dessert", course,
        choices: wsItems.filter((x) => x.course === course).map((x, ci) => ({
          id: sid(`smc:${stamp}:${fi}:${si}:${ci}`), menuItemId: x.menuItemId, categoryId: null, sizeCode: "unique" as SizeCode, surchargeCents: 0, isDefault: false,
        })),
      }));
      carte.setMenus.push({
        id: sid(`menu:${stamp}:${fi}`), name: f.label, kind: "formule_suggestion", weeklySpecialId: wsId, dineInAvailable: true,
        takeawayAvailable: f.priceEmporterCents != null, services: input.services, position: 10 + fi, active: true,
        variants: [{ id: sid(`smv:${stamp}:${fi}`), label: "Formule", priceSurPlaceCents: f.priceSurPlaceCents, priceEmporterCents: f.priceEmporterCents, stepIds: null }],
        steps, supplements: [],
      });
    });
    return wsId;
  }

  const db = await sb();
  const { data: r } = await db.from("restaurants").select("id").single();
  const restaurantId = r!.id as string;
  const { data: cat } = await db.from("menu_categories").select("id").ilike("name", "Suggestions%").limit(1).single();
  const { data: ws, error } = await db.from("weekly_specials").insert({
    restaurant_id: restaurantId, title: input.title, valid_from: input.validFrom, valid_to: input.validTo,
    services: input.services, exclude_public_holidays: input.excludePublicHolidays, status: "brouillon",
  }).select("id").single();
  if (error) throw new Error(error.message);

  const wsItems: { menu_item_id: string; course: Course }[] = [];
  for (const [i, it] of input.items.entries()) {
    let menuItemId = it.menuItemId;
    if (!menuItemId) {
      const { data: created, error: e } = await db.from("menu_items").insert({
        restaurant_id: restaurantId, category_id: cat?.id, kind: "suggestion", name: it.newName!.trim(), services: input.services,
        takeaway_available: it.priceEmporterCents != null,
      }).select("id").single();
      if (e) throw new Error(e.message);
      menuItemId = created.id;
    }
    wsItems.push({ menu_item_id: menuItemId!, course: it.course });
    await db.from("weekly_special_items").insert({
      restaurant_id: restaurantId, weekly_special_id: ws.id, menu_item_id: menuItemId, course: it.course,
      price_sur_place_cents: it.priceSurPlaceCents, price_emporter_cents: it.priceEmporterCents, position: i + 1,
    });
  }
  for (const [fi, f] of input.formulas.entries()) {
    const { data: m } = await db.from("set_menus").insert({
      restaurant_id: restaurantId, name: f.label, kind: "formule_suggestion", weekly_special_id: ws.id, services: input.services,
      takeaway_available: f.priceEmporterCents != null, position: 10 + fi,
    }).select("id").single();
    await db.from("set_menu_variants").insert({
      restaurant_id: restaurantId, set_menu_id: m!.id, label: "Formule", price_sur_place_cents: f.priceSurPlaceCents, price_emporter_cents: f.priceEmporterCents,
    });
    for (const [si, course] of f.courses.entries()) {
      const { data: st } = await db.from("set_menu_steps").insert({
        restaurant_id: restaurantId, set_menu_id: m!.id, position: si + 1,
        label: course === "entree" ? "Entrée" : course === "plat" ? "Plat" : "Dessert", course,
      }).select("id").single();
      const choices = wsItems.filter((x) => x.course === course).map((x, ci) => ({
        restaurant_id: restaurantId, step_id: st!.id, menu_item_id: x.menu_item_id, position: ci,
      }));
      if (choices.length) await db.from("set_menu_step_choices").insert(choices);
    }
  }
  return ws.id;
}

async function setWeeklySpecialStatusImpl(id: string, status: WeeklySpecial["status"]) {
  if (!isSupabaseConfigured()) {
    const ws = demoDb().carte.weeklySpecials.find((w) => w.id === id);
    if (ws) {
      ws.status = status;
      if (status === "publiee") ws.publishedAt = new Date().toISOString();
    }
    return;
  }
  const db = await sb();
  const { error } = await db.from("weekly_specials")
    .update({ status, ...(status === "publiee" ? { published_at: new Date().toISOString() } : {}) })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------------ Fiches techniques
export interface RecipeLineInput {
  id?: string;
  ingredientId: string | null;
  subRecipeId: string | null;
  quantity: number;
  unit: import("@/lib/carte/types").Unit;
  lossPct: number;
}

/** Remplace les lignes d'une fiche technique (et éventuellement son rendement). */
export async function updateRecipe(recipeId: string, lines: RecipeLineInput[], yieldQty?: number) {
  if (lines.some((l) => (l.ingredientId ? 1 : 0) + (l.subRecipeId ? 1 : 0) !== 1 || !(l.quantity > 0))) {
    throw new Error("Ligne invalide : un ingrédient OU une préparation, quantité > 0.");
  }
  if (lines.some((l) => l.subRecipeId === recipeId)) throw new Error("Une fiche ne peut pas s'utiliser elle-même.");
  if (!isSupabaseConfigured()) {
    const r = demoDb().carte.recipes.find((x) => x.id === recipeId);
    if (!r) throw new Error("Fiche introuvable");
    r.lines = lines.map((l, i) => ({ ...l, id: l.id ?? sid(`rl:${recipeId}:${Date.now()}:${i}`) }));
    if (yieldQty && yieldQty > 0) r.yieldQty = yieldQty;
    return;
  }
  const db = await sb();
  const { data: rec } = await db.from("recipes").select("restaurant_id").eq("id", recipeId).single();
  if (!rec) throw new Error("Fiche introuvable");
  if (yieldQty && yieldQty > 0) await db.from("recipes").update({ yield_qty: yieldQty }).eq("id", recipeId);
  await db.from("recipe_ingredients").delete().eq("recipe_id", recipeId);
  if (lines.length) {
    const { error } = await db.from("recipe_ingredients").insert(lines.map((l, i) => ({
      restaurant_id: rec.restaurant_id, recipe_id: recipeId, ingredient_id: l.ingredientId, sub_recipe_id: l.subRecipeId,
      quantity: l.quantity, unit: l.unit, loss_pct: l.lossPct, position: i,
    })));
    if (error) throw new Error(error.message);
  }
}

/** setWeeklySpecialStatus + déclenchement de l'automatisation n8n correspondante. */
export async function setWeeklySpecialStatus(id: string, status: WeeklySpecial["status"]) {
  const res = await setWeeklySpecialStatusImpl(id, status);
  if (status === "publiee") fireAutomation("specials.published", { specialId: id, publishedAt: new Date().toISOString(), menuUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/menu` });
  return res;
}
