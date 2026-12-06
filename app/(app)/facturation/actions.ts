"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import {
  creditInvoice, importZ, issueInvoice, markInvoicePaid, readSupplierInvoice, reconcileClosing, remindInvoice, saveInvoice, saveSupplierInvoice, setSupplierInvoice,
} from "@/lib/data/billing";
import { uuid } from "@/lib/salle/schemas";

export type ActionResult<T = string> = { ok: true; id?: string; data?: T } | { ok: false; error: string };

async function run<T>(fn: () => Promise<string | void | { data: T }>): Promise<ActionResult<T>> {
  try {
    const out = await fn();
    revalidatePath("/facturation");
    revalidatePath("/dashboard");
    if (out && typeof out === "object") return { ok: true, data: out.data };
    return { ok: true, id: out ?? undefined };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");
const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);

const invoiceSchema = z.object({
  id: uuid.optional(),
  kind: z.enum(["facture", "acompte"]),
  customerId: uuid.nullable(),
  billTo: z.object({ name: z.string().trim().min(2, "Nom du client requis").max(120), company: opt(120), address: opt(300), vatNumber: opt(20), siret: opt(20) }),
  serviceDate: date.nullable(),
  dueDays: z.number().int().min(0).max(60, "Délai de paiement : 60 jours maximum"),
  lines: z.array(z.object({
    label: z.string().trim().min(1, "Libellé de ligne requis").max(200), quantity: z.number().positive("Quantité invalide").max(100_000),
    unitPriceHtCents: z.number().int().min(-10_000_000).max(10_000_000), vatRate: z.union([z.literal(0.055), z.literal(0.1), z.literal(0.2), z.literal(0)]),
  })).min(1, "Ajoutez au moins une ligne"),
  paymentTerms: z.string().trim().min(5).max(300),
  notes: opt(500),
});

export async function invoiceAction(input: z.input<typeof invoiceSchema>) {
  return run(async () => saveInvoice(invoiceSchema.parse(input), await assertRole("gerant")));
}

export async function issueAction(id: string) {
  return run<string>(async () => {
    await assertRole("gerant");
    return { data: await issueInvoice(uuid.parse(id)) };
  });
}

export async function paidAction(id: string) {
  return run(async () => {
    await assertRole("gerant");
    await markInvoicePaid(uuid.parse(id));
  });
}

export async function remindAction(id: string) {
  return run(async () => {
    await assertRole("gerant");
    await remindInvoice(uuid.parse(id));
  });
}

export async function creditAction(id: string) {
  return run(async () => creditInvoice(uuid.parse(id), await assertRole("gerant")));
}

export async function supplierInvoiceAction(input: { supplierId: string | null; number: string; issueDate: string; dueDate: string | null; htCents: number; vatCents: number; fileName?: string }) {
  return run(async () => {
    const user = await assertRole("gerant", "chef");
    const v = z.object({
      supplierId: uuid.nullable(), number: z.string().trim().min(1, "Numéro de facture requis").max(40), issueDate: date, dueDate: date.nullable(),
      htCents: z.number().int().min(0).max(100_000_000), vatCents: z.number().int().min(0).max(20_000_000), fileName: opt(120),
    }).parse(input);
    await saveSupplierInvoice(v, user);
  });
}

export async function readInvoiceAction(id: string) {
  return run(async () => {
    await assertRole("gerant", "chef");
    await readSupplierInvoice(uuid.parse(id));
  });
}

export async function supplierStatusAction(id: string, patch: { validate?: boolean; paid?: boolean }) {
  return run(async () => {
    await assertRole("gerant");
    await setSupplierInvoice(uuid.parse(id), patch);
  });
}

export async function importZAction(content: string, provider: string) {
  return run<number>(async () => {
    const user = await assertRole("gerant");
    const p = z.enum(["manual_csv", "zelty", "laddition", "lightspeed", "sumup", "innovorder"]).parse(provider);
    return { data: await importZ(z.string().min(10, "Fichier vide").max(2_000_000).parse(content), p, user) };
  });
}

export async function reconcileAction(day: string, reconciled: boolean, incidents?: string) {
  return run(async () => {
    await assertRole("gerant");
    await reconcileClosing(date.parse(day), reconciled, opt(300).parse(incidents));
  });
}
