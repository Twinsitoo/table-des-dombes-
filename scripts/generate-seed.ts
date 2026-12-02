/**
 * Génère supabase/seed/*.sql à partir des données TypeScript (source unique).
 *   npx tsx scripts/generate-seed.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CARTE } from "../lib/seed/carte-data";
import { RESTAURANT_ID, sid } from "../lib/seed/ids";
import { FRENCH_HOLIDAYS } from "../lib/holidays";

const R = RESTAURANT_ID;
const out = join(__dirname, "..", "supabase", "seed");
mkdirSync(out, { recursive: true });

// ---------- utilitaires SQL ----------
type V = string | number | boolean | null | undefined | string[] | number[] | { raw: string };
function lit(v: V): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (Array.isArray(v)) {
    const body = v.map((x) => (typeof x === "number" ? String(x) : `"${String(x).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)).join(",");
    return `'{${body.replace(/'/g, "''")}}'`;
  }
  if (typeof v === "object" && "raw" in v) return v.raw;
  return `'${String(v).replace(/'/g, "''")}'`;
}
function insert(table: string, rows: Record<string, V>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const values = rows.map((r) => `  (${cols.map((col) => lit(r[col])).join(", ")})`).join(",\n");
  return `insert into ${table} (${cols.join(", ")}) values\n${values};\n\n`;
}
const raw = (s: string) => ({ raw: s });

// ---------- 01 : établissement, services, calendrier ----------
let s1 = `-- Généré par scripts/generate-seed.ts — ne pas modifier à la main\n\n`;
s1 += insert("restaurants", [{
  id: R, name: "La Table des Dombes", legal_name: null, siret: null, vat_number: null,
  address: null, postal_code: null, city: "Dombes (Ain)", phone: null, email: null, website: null,
  legal_mentions: "Champs à compléter par le gérant (SIRET, TVA intracommunautaire, adresse, IBAN).",
}]);

// Horaires indicatifs (à ajuster dans Paramètres) : midi du mardi au dimanche, soir du jeudi au samedi
const periods: Record<string, V>[] = [];
for (let wd = 2; wd <= 7; wd++) {
  periods.push({
    id: sid(`sp:midi:${wd}`), restaurant_id: R, service: "midi", weekday: wd,
    opens_at: "12:00", closes_at: "14:30", last_seating_at: "13:45",
    slot_interval_minutes: 15, max_covers_per_slot: 20, capacity_covers: 65, takeaway_enabled: true, active: true,
  });
}
for (const wd of [4, 5, 6]) {
  periods.push({
    id: sid(`sp:soir:${wd}`), restaurant_id: R, service: "soir", weekday: wd,
    opens_at: "19:00", closes_at: "22:30", last_seating_at: "21:15",
    slot_interval_minutes: 15, max_covers_per_slot: 20, capacity_covers: 45, takeaway_enabled: true, active: true,
  });
}
s1 += insert("service_periods", periods);
s1 += insert("public_holidays", FRENCH_HOLIDAYS.filter((h) => h.date >= "2026-01-01" && h.date <= "2027-12-31").map((h) => ({
  id: sid(`ph:${h.date}`), restaurant_id: R, day: h.date, label: h.label, restaurant_open: true,
})));
s1 += insert("closures", [
  { id: sid("closure:2027-01"), restaurant_id: R, starts_on: "2027-01-04", ends_on: "2027-01-19", services: ["midi", "soir"], reason: "Congés annuels (exemple, à ajuster)" },
]);

// ---------- 02 : la carte ----------
let s2 = `-- Généré par scripts/generate-seed.ts — ne pas modifier à la main\n-- La vraie carte de La Table des Dombes (prix sur place / à emporter)\n\n`;
const C = CARTE;

s2 += insert("vat_profiles", C.vatProfiles.map((p) => ({ id: p.id, restaurant_id: R, name: p.name, description: p.description })));
s2 += insert("vat_profile_rules", C.vatProfiles.flatMap((p) => p.rules.map((r, i) => ({
  id: sid(`vr:${p.id}:${r.mode}:${i}`), restaurant_id: R, vat_profile_id: p.id, mode: r.mode, rate: r.rate, share: r.share, label: r.label,
}))));
s2 += insert("menu_categories", C.categories.map((cat) => ({
  id: cat.id, restaurant_id: R, name: cat.name, name_en: cat.nameEn, course: cat.course, position: cat.position,
  visible_public: cat.visiblePublic, food_cost_target: cat.foodCostTarget, vat_profile_id: cat.vatProfileId, default_station: cat.defaultStation,
})));
s2 += insert("suppliers", C.suppliers.map((s) => ({
  id: s.id, restaurant_id: R, name: s.name, type: s.type, is_local_producer: s.isLocalProducer, city: s.city,
  delivery_days: s.deliveryDays, market_days: s.marketDays, min_order_cents: s.minOrderCents, labels: s.labels, notes: s.notes,
})));
s2 += insert("ingredients", C.ingredients.map((i) => ({
  id: i.id, restaurant_id: R, name: i.name, category: i.category, unit: i.unit, price_cents_per_unit: i.priceCentsPerUnit,
  usable_yield: i.usableYield, supplier_id: i.supplierId, current_stock: 0, min_stock: i.minStock,
  storage_zone: i.storageZone, season_months: i.seasonMonths, allergens: i.allergens,
})));
s2 += insert("supplier_prices", C.ingredients.filter((i) => i.supplierId).map((i) => ({
  id: sid(`spr:${i.id}`), restaurant_id: R, supplier_id: i.supplierId, ingredient_id: i.id,
  price_cents_per_unit: i.priceCentsPerUnit, valid_from: "2026-09-01", source: "manuel",
})));
s2 += insert("retail_products", C.retailProducts.map((p) => ({
  id: p.id, restaurant_id: R, name: p.name, variant: p.variant, packaging: p.packaging, net_weight_g: p.netWeightG,
  supplier_id: p.supplierId, purchase_price_cents: p.purchasePriceCents, current_stock: 0, min_stock: p.minStock,
})));
// Stock initial via le journal (le trigger met à jour current_stock)
s2 += insert("stock_movements", [
  ...C.ingredients.map((i) => ({ id: sid(`sm:init:${i.id}`), restaurant_id: R, ingredient_id: i.id, retail_product_id: null, type: "inventaire", quantity: i.currentStock, unit_cost_cents: i.priceCentsPerUnit, note: "Stock initial" })),
  ...C.retailProducts.map((p) => ({ id: sid(`sm:init:${p.id}`), restaurant_id: R, ingredient_id: null, retail_product_id: p.id, type: "inventaire", quantity: p.currentStock, unit_cost_cents: p.purchasePriceCents, note: "Stock initial" })),
]);
s2 += insert("recipes", C.recipes.map((r) => ({
  id: r.id, restaurant_id: R, name: r.name, is_base: r.isBase, yield_qty: r.yieldQty, yield_unit: r.yieldUnit, loss_pct: r.lossPct,
  station: r.station, prep_minutes: r.prepMinutes, shelf_life_days: r.shelfLifeDays,
  steps: raw(`'${JSON.stringify(r.steps.map((text, i) => ({ order: i + 1, text }))).replace(/'/g, "''")}'::jsonb`),
})));
s2 += insert("recipe_ingredients", C.recipes.flatMap((r) => r.lines.map((l, i) => ({
  id: l.id, restaurant_id: R, recipe_id: r.id, ingredient_id: l.ingredientId, sub_recipe_id: l.subRecipeId,
  quantity: l.quantity, unit: l.unit, loss_pct: l.lossPct, position: i,
}))));
s2 += insert("menu_items", C.items.map((i) => ({
  id: i.id, restaurant_id: R, category_id: i.categoryId, kind: i.kind, name: i.name, name_en: i.nameEn,
  description: i.description, description_en: i.descriptionEn, is_homemade: i.isHomemade, producer_note: i.producerNote,
  excluded_from_set_menus: i.excludedFromSetMenus, dine_in_available: i.dineInAvailable, takeaway_available: i.takeawayAvailable,
  services: i.services, station: i.station, recipe_id: i.recipeId, retail_product_id: i.retailProductId, packaging: i.packaging,
  min_lead_days: i.minLeadDays, qty_step_g: i.qtyStepG, min_qty_g: i.minQtyG, vat_profile_id: i.vatProfileId,
  price_to_confirm: i.priceToConfirm, internal_note: i.internalNote, position: i.position, active: i.active,
})));
s2 += insert("menu_item_sizes", C.items.flatMap((i) => i.sizes.map((s) => ({
  id: s.id, restaurant_id: R, menu_item_id: i.id, code: s.code, label: s.label, portion_coef: s.portionCoef, position: s.position,
}))));
s2 += insert("menu_item_prices", C.items.flatMap((i) => i.prices.map((p) => ({
  id: p.id, restaurant_id: R, menu_item_id: i.id, size_id: p.sizeId, mode: p.mode, price_cents: p.priceCents,
  is_manual_override: true, valid_from: "2026-09-01",
}))));
s2 += insert("menu_item_options", C.items.flatMap((i) => i.options.map((o, idx) => ({
  id: o.id, restaurant_id: R, menu_item_id: i.id, group_label: o.groupLabel, label: o.label, label_en: o.labelEn,
  price_delta_cents: o.priceDeltaCents, retail_product_id: o.retailProductId, position: idx,
}))));
s2 += insert("menu_item_sides", C.items.flatMap((i) => i.sides.map((label, idx) => ({
  id: sid(`side:${i.id}:${idx}`), restaurant_id: R, menu_item_id: i.id, label, position: idx,
}))));
s2 += insert("menu_item_allergens", C.items.flatMap((i) => i.allergens.map((a) => ({ restaurant_id: R, menu_item_id: i.id, allergen: a, trace: false }))));

s2 += insert("weekly_specials", C.weeklySpecials.map((w) => ({
  id: w.id, restaurant_id: R, title: w.title, valid_from: w.validFrom, valid_to: w.validTo, services: w.services,
  exclude_public_holidays: w.excludePublicHolidays, status: w.status, published_at: w.publishedAt,
})));
s2 += insert("weekly_special_items", C.weeklySpecials.flatMap((w) => w.items.map((it) => ({
  id: it.id, restaurant_id: R, weekly_special_id: w.id, menu_item_id: it.menuItemId, course: it.course,
  price_sur_place_cents: it.priceSurPlaceCents, price_emporter_cents: it.priceEmporterCents, position: it.position,
}))));

s2 += insert("set_menus", C.setMenus.map((m) => ({
  id: m.id, restaurant_id: R, name: m.name, name_en: m.nameEn, kind: m.kind, description: m.description, max_age: m.maxAge,
  weekly_special_id: m.weeklySpecialId, dine_in_available: m.dineInAvailable, takeaway_available: m.takeawayAvailable,
  services: m.services, position: m.position, active: m.active,
})));
s2 += insert("set_menu_variants", C.setMenus.flatMap((m) => m.variants.map((v, i) => ({
  id: v.id, restaurant_id: R, set_menu_id: m.id, label: v.label, price_sur_place_cents: v.priceSurPlaceCents,
  price_emporter_cents: v.priceEmporterCents, position: i,
}))));
s2 += insert("set_menu_steps", C.setMenus.flatMap((m) => m.steps.map((s) => ({
  id: s.id, restaurant_id: R, set_menu_id: m.id, position: s.position, label: s.label, label_en: s.labelEn, course: s.course,
}))));
s2 += insert("set_menu_variant_steps", C.setMenus.flatMap((m) => m.variants.flatMap((v) => (v.stepIds ?? []).map((stepId) => ({
  restaurant_id: R, variant_id: v.id, step_id: stepId,
})))));
s2 += insert("set_menu_step_choices", C.setMenus.flatMap((m) => m.steps.flatMap((s) => s.choices.map((ch, i) => ({
  id: ch.id, restaurant_id: R, step_id: s.id, menu_item_id: ch.menuItemId, category_id: ch.categoryId, size_code: ch.sizeCode,
  surcharge_cents: ch.surchargeCents, is_default: ch.isDefault, label_override: ch.labelOverride, position: i,
})))));
s2 += insert("set_menu_supplements", C.setMenus.flatMap((m) => m.supplements.map((s, i) => ({
  id: s.id, restaurant_id: R, set_menu_id: m.id, replaces_step_id: s.replacesStepId, menu_item_id: s.menuItemId,
  surcharge_cents: s.surchargeCents, position: i,
}))));

writeFileSync(join(out, "01_restaurant.sql"), s1);
writeFileSync(join(out, "02_carte.sql"), s2);
console.log(`Seed généré : ${C.items.length} articles, ${C.recipes.length} fiches techniques, ${C.ingredients.length} ingrédients, ${C.setMenus.length} menus, ${C.weeklySpecials.length} semaines de suggestions.`);
