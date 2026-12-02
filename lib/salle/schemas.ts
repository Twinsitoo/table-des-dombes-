import { z } from "zod";
import { ALLERGENS } from "@/lib/constants/allergens";

/** Schémas zod partagés (prise de commande salle, emporter, click & collect). */
export const uuid = z.guid();
export const allergen = z.enum(ALLERGENS.map((a) => a.code) as [string, ...string[]]);
export const course = z.enum(["aperitif", "entree", "plat", "fromage", "dessert", "boisson"]);
export const size = z.enum(["unique", "petite", "grande", "enfant"]);
export const text = (max: number) => z.string().trim().max(max).optional();

export const lineSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("item"),
    menuItemId: uuid,
    sizeCode: size,
    optionId: uuid.nullable(),
    quantity: z.number().int().min(1).max(50),
    comment: text(200),
    cooking: text(30),
    seatNumber: z.number().int().min(1).max(30).nullable().optional(),
  }),
  z.object({
    kind: z.literal("menu"),
    setMenuId: uuid,
    variantId: uuid,
    quantity: z.number().int().min(1).max(50),
    comment: text(200),
    seatNumber: z.number().int().min(1).max(30).nullable().optional(),
    choices: z.array(z.object({
      stepId: uuid.nullable(),
      supplementId: uuid.nullable(),
      menuItemId: uuid,
      cooking: text(30),
      comment: text(200),
    })).max(10),
  }),
]);
