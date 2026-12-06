"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth/session";
import { ROLES } from "@/lib/auth/roles";
import { saveEstablishment } from "@/lib/data/establishment";
import {
  inviteUser, saveClosures, saveObjectives, savePreorderAndTakeaway, saveReservationSettings, saveServicePeriods, saveUser, saveVatRates,
} from "@/lib/data/settings";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function run(fn: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await fn();
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides." };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}

const txt = (max: number) => z.string().trim().max(max);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure invalide (HH:MM)");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");

const establishmentSchema = z.object({
  name: txt(120).min(2, "Nom requis"), legalName: txt(160), legalForm: txt(40), shareCapital: txt(40),
  siret: z.string().trim().regex(/^(\d{14})?$/, "Le SIRET compte 14 chiffres").transform((s) => s.replace(/\s/g, "")),
  vatNumber: z.string().trim().toUpperCase().regex(/^(FR[0-9A-Z]{2}\d{9})?$/, "N° de TVA attendu : FR + 11 caractères"),
  rcs: txt(80), naf: txt(10), address: txt(200), postalCode: z.string().trim().regex(/^(\d{5})?$/, "Code postal à 5 chiffres"), city: txt(80),
  phone: txt(30), email: z.string().trim().email("Email invalide").or(z.literal("")), website: txt(200),
  iban: z.string().trim().toUpperCase().transform((s) => s.replace(/\s/g, "")).pipe(z.string().regex(/^(FR\d{12}[0-9A-Z]{11}\d{2})?$/, "IBAN français attendu (27 caractères)")),
  bic: z.string().trim().toUpperCase().regex(/^([A-Z0-9]{8}([A-Z0-9]{3})?)?$/, "BIC invalide"), legalMentions: txt(1000),
  posProvider: z.enum(["manual_csv", "zelty", "laddition", "lightspeed", "sumup", "innovorder"]),
});
export async function establishmentAction(input: z.input<typeof establishmentSchema>) {
  return run(async () => saveEstablishment(establishmentSchema.parse(input), await assertRole("gerant")));
}

export async function reservationSettingsAction(input: unknown) {
  return run(async () => {
    await assertRole("gerant");
    const v = z.object({
      durationMinutes: z.number().int().min(45, "Durée minimale 45 min").max(300),
      onlineLeadMinutes: z.number().int().min(0).max(2880), onlineHorizonDays: z.number().int().min(1).max(365), onlineMaxParty: z.number().int().min(1).max(60),
      noShow: z.object({ enabled: z.boolean(), minPartySize: z.number().int().min(1).max(60), feePerPersonCents: z.number().int().min(0).max(20_000), cancelHours: z.number().int().min(0).max(168) }),
    }).parse(input);
    await saveReservationSettings(v);
  });
}

export async function preorderSettingsAction(input: unknown) {
  return run(async () => {
    await assertRole("gerant");
    const v = z.object({
      preorder: z.object({
        minLeadDays: z.number().int().min(0).max(60),
        deposit: z.discriminatedUnion("type", [
          z.object({ type: z.literal("percent"), value: z.number().min(0.05, "Acompte minimum 5 %").max(1) }),
          z.object({ type: z.literal("fixed_cents"), value: z.number().int().min(100).max(100_000) }),
          z.object({ type: z.literal("none"), value: z.literal(0) }),
        ]),
      }),
      takeawayRuleCents: z.number().int().min(0).max(1000),
    }).parse(input);
    await savePreorderAndTakeaway(v);
  });
}

export async function objectivesAction(input: unknown) {
  return run(async () => {
    await assertRole("gerant");
    await saveObjectives(z.object({
      foodCostTarget: z.number().min(0.1).max(0.6), wineCoefficient: z.number().min(1.5).max(6), labourRatioTarget: z.number().min(0.15).max(0.6),
      monthlyRevenueTargetCents: z.number().int().min(0).max(1_000_000_000),
    }).parse(input));
  });
}

export async function periodsAction(input: unknown) {
  return run(async () => {
    const user = await assertRole("gerant");
    const periods = z.array(z.object({
      service: z.enum(["midi", "soir"]), weekday: z.number().int().min(1).max(7), opensAt: hhmm, closesAt: hhmm, lastSeatingAt: hhmm,
      capacityCovers: z.number().int().min(1).max(500), slotIntervalMinutes: z.number().int().min(5).max(60), maxCoversPerSlot: z.number().int().min(1).max(200),
    }).refine((p) => p.lastSeatingAt >= p.opensAt, { message: "La dernière arrivée doit suivre l’ouverture." })).max(14).parse(input);
    await saveServicePeriods(periods, user);
  });
}

export async function closuresAction(input: unknown) {
  return run(async () => {
    const user = await assertRole("gerant");
    const closures = z.array(z.object({
      startsOn: date, endsOn: date, services: z.array(z.enum(["midi", "soir"])).min(1, "Choisissez au moins un service"), reason: txt(120).optional(),
    }).refine((c) => c.endsOn >= c.startsOn, { message: "La fin doit suivre le début." })).max(60).parse(input);
    await saveClosures(closures, user);
  });
}

export async function vatAction(input: unknown) {
  return run(async () => {
    const user = await assertRole("gerant");
    const profiles = z.array(z.object({
      id: z.string().min(1),
      rules: z.array(z.object({ mode: z.enum(["sur_place", "emporter", "au_kilo"]), rate: z.union([z.literal(0.055), z.literal(0.1), z.literal(0.2)]), share: z.number().gt(0).max(1), label: z.string().max(60).optional() })).min(1),
    })).parse(input);
    await saveVatRates(profiles, user);
  });
}

export async function userAction(input: unknown) {
  return run(async () => {
    const actor = await assertRole("gerant");
    const v = z.object({
      id: z.string().min(1), role: z.enum(ROLES), active: z.boolean(),
      pin: z.string().regex(/^\d{4,6}$/, "Le code PIN compte 4 à 6 chiffres").nullable().optional(),
    }).parse(input);
    await saveUser(v, actor);
  });
}

export async function inviteAction(input: unknown) {
  return run(async () => {
    const actor = await assertRole("gerant");
    await inviteUser(z.object({ email: z.string().trim().email("Email invalide"), fullName: txt(120).min(2, "Nom requis"), role: z.enum(ROLES) }).parse(input), actor);
  });
}
