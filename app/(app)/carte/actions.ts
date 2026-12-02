"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import {
  createWeeklySpecial, setItem86, setWeeklySpecialStatus, updateItem, updateRecipe,
  type ItemPatch, type PriceInput, type RecipeLineInput, type WeeklySpecialInput,
} from "@/lib/data/carte";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const id = await fn();
    revalidatePath("/carte", "layout");
    revalidatePath("/menu", "layout");
    return { ok: true, id: id ?? undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const uuid = z.guid();
const cents = z.number().int().min(0).max(1_000_000);

/** Rupture (86) : gérant, manager et chef. Propagé à la carte digitale et aux menus. */
export async function toggle86(itemId: string, value: boolean) {
  return run(async () => {
    await assertRole("gerant", "manager", "chef");
    await setItem86(uuid.parse(itemId), value);
  });
}

const priceSchema = z.object({
  sizeId: uuid.nullable(),
  mode: z.enum(["sur_place", "emporter", "au_kilo"]),
  priceCents: cents.nullable(),
});

const patchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  dineInAvailable: z.boolean().optional(),
  takeawayAvailable: z.boolean().optional(),
  excludedFromSetMenus: z.boolean().optional(),
  services: z.array(z.enum(["midi", "soir"])).min(1).optional(),
  allergens: z.array(z.string()).optional(),
  priceToConfirm: z.boolean().optional(),
  active: z.boolean().optional(),
});

export async function saveItem(itemId: string, patch: ItemPatch, prices?: PriceInput[]) {
  return run(async () => {
    await assertRole("gerant", "chef");
    await updateItem(uuid.parse(itemId), patchSchema.parse(patch) as ItemPatch, prices ? z.array(priceSchema).parse(prices) : undefined);
  });
}

const course = z.enum(["aperitif", "entree", "plat", "fromage", "dessert", "boisson"]);
const weeklySchema = z.object({
  title: z.string().trim().min(3).max(120),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  services: z.array(z.enum(["midi", "soir"])).min(1),
  excludePublicHolidays: z.boolean(),
  items: z.array(z.object({
    menuItemId: uuid.optional(),
    newName: z.string().trim().min(2).max(120).optional(),
    course,
    priceSurPlaceCents: cents,
    priceEmporterCents: cents.nullable(),
  }).refine((x) => x.menuItemId || x.newName, "Nom du plat manquant")).min(1, "Ajoutez au moins une suggestion"),
  formulas: z.array(z.object({
    label: z.string().trim().min(2).max(80),
    courses: z.array(course).min(2),
    priceSurPlaceCents: cents,
    priceEmporterCents: cents.nullable(),
  })),
}).refine((x) => x.validTo >= x.validFrom, "La date de fin précède la date de début");

export async function saveWeeklySpecial(input: WeeklySpecialInput) {
  return run(async () => {
    await assertRole("gerant", "chef");
    return createWeeklySpecial(weeklySchema.parse(input) as WeeklySpecialInput);
  });
}

export async function changeWeeklyStatus(id: string, status: "brouillon" | "publiee" | "expiree") {
  return run(async () => {
    await assertRole("gerant", "chef");
    await setWeeklySpecialStatus(uuid.parse(id), status);
  });
}

const lineSchema = z.object({
  id: uuid.optional(),
  ingredientId: uuid.nullable(),
  subRecipeId: uuid.nullable(),
  quantity: z.number().positive().max(100_000),
  unit: z.enum(["g", "kg", "ml", "cl", "l", "piece", "portion"]),
  lossPct: z.number().min(0).max(0.95),
});

export async function saveRecipe(recipeId: string, lines: RecipeLineInput[], yieldQty?: number) {
  return run(async () => {
    await assertRole("gerant", "chef");
    await updateRecipe(uuid.parse(recipeId), z.array(lineSchema).parse(lines), yieldQty);
  });
}
