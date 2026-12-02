"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import { ALLERGENS } from "@/lib/constants/allergens";
import {
  addLines, cancelOrder, closeOrder, fireCourse, markServed, offerItem, openTable, saveLayout,
  setBillRequested, setTableState, transferOrder, updateOrder, voidItem,
} from "@/lib/data/salle";
import type { LineRequest } from "@/lib/salle/engine";

export type ActionResult = { ok: true; id?: string; count?: number } | { ok: false; error: string };

async function run(fn: () => Promise<string | number | void>): Promise<ActionResult> {
  try {
    const r = await fn();
    revalidatePath("/salle", "layout");
    revalidatePath("/cuisine", "layout");
    return { ok: true, id: typeof r === "string" ? r : undefined, count: typeof r === "number" ? r : undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const SALLE = ["gerant", "manager", "serveur"] as const;
const MANAGERS = ["gerant", "manager"] as const;
const uuid = z.guid();
const allergen = z.enum(ALLERGENS.map((a) => a.code) as [string, ...string[]]);
const course = z.enum(["aperitif", "entree", "plat", "fromage", "dessert", "boisson"]);
const size = z.enum(["unique", "petite", "grande", "enfant"]);
const text = (max: number) => z.string().trim().max(max).optional();

const lineSchema = z.discriminatedUnion("kind", [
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

export async function openTableAction(tableId: string, covers: number, allergies: string[]) {
  return run(async () => {
    const user = await assertRole(...SALLE);
    return openTable(uuid.parse(tableId), z.number().int().min(1).max(40).parse(covers), user, z.array(allergen).parse(allergies) as never);
  });
}

export async function addLinesAction(orderId: string, lines: LineRequest[]) {
  return run(async () => {
    const user = await assertRole(...SALLE);
    await addLines(uuid.parse(orderId), z.array(lineSchema).min(1).max(40).parse(lines) as LineRequest[], user);
  });
}

export async function fireAction(orderId: string, c: string) {
  return run(async () => {
    const user = await assertRole(...SALLE);
    return fireCourse(uuid.parse(orderId), c === "all" ? "all" : course.parse(c), user);
  });
}

export async function servedAction(orderId: string, c: string) {
  return run(async () => {
    await assertRole(...SALLE);
    await markServed(uuid.parse(orderId), c === "all" ? "all" : course.parse(c));
  });
}

export async function voidAction(orderId: string, itemId: string, reason: string) {
  return run(async () => {
    const user = await assertRole(...SALLE);
    await voidItem(uuid.parse(orderId), uuid.parse(itemId), z.string().trim().max(200).parse(reason) || "Annulé", user);
  });
}

export async function offerAction(orderId: string, itemId: string, reason: string | null) {
  return run(async () => {
    const user = await assertRole(...MANAGERS);
    await offerItem(uuid.parse(orderId), uuid.parse(itemId), reason ? z.string().trim().min(2).max(200).parse(reason) : null, user);
  });
}

export async function updateOrderAction(orderId: string, patch: { covers?: number; notes?: string; guestName?: string; allergies?: string[] }) {
  return run(async () => {
    await assertRole(...SALLE);
    const p = z.object({
      covers: z.number().int().min(1).max(40).optional(),
      notes: text(500),
      guestName: text(80),
      allergies: z.array(allergen).optional(),
    }).parse(patch);
    await updateOrder(uuid.parse(orderId), p as never);
  });
}

export async function billAction(orderId: string, requested: boolean) {
  return run(async () => {
    await assertRole(...SALLE);
    await setBillRequested(uuid.parse(orderId), requested);
  });
}

export async function closeOrderAction(orderId: string, posTicketRef: string) {
  return run(async () => {
    await assertRole(...SALLE);
    await closeOrder(uuid.parse(orderId), z.string().trim().max(60).parse(posTicketRef) || null);
  });
}

export async function cancelOrderAction(orderId: string) {
  return run(async () => {
    await assertRole(...SALLE);
    await cancelOrder(uuid.parse(orderId));
  });
}

export async function tableStateAction(tableId: string, state: "libre" | "a_debarrasser" | "reservee") {
  return run(async () => {
    await assertRole(...SALLE);
    await setTableState(uuid.parse(tableId), z.enum(["libre", "a_debarrasser", "reservee"]).parse(state));
  });
}

export async function transferAction(orderId: string, toTableId: string) {
  return run(async () => {
    await assertRole(...SALLE);
    await transferOrder(uuid.parse(orderId), uuid.parse(toTableId));
  });
}

const layoutSchema = z.array(z.object({
  id: uuid.nullable(),
  roomId: uuid,
  label: z.string().trim().min(1).max(8),
  shape: z.enum(["rond", "carre", "rectangle"]),
  seats: z.number().int().min(1).max(30),
  x: z.number().int().min(0).max(3000),
  y: z.number().int().min(0).max(3000),
  width: z.number().int().min(40).max(400),
  height: z.number().int().min(40).max(400),
  rotation: z.number().int().min(-180).max(180),
})).max(150);

export async function saveLayoutAction(roomId: string, tables: unknown) {
  return run(async () => {
    const user = await assertRole(...MANAGERS);
    await saveLayout(uuid.parse(roomId), layoutSchema.parse(tables), user.restaurantId);
  });
}
