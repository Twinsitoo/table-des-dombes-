import "server-only";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import type { PosProviderId } from "@/lib/pos/provider";
import { demoDb } from "./demo-store";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase */

/** Identité légale de l’établissement (factures, registre, mentions légales). Champs à remplir par le gérant. */
export interface Establishment {
  name: string;
  legalName: string;
  legalForm: string;
  shareCapital: string;
  siret: string;
  vatNumber: string;
  rcs: string;
  naf: string;
  address: string;
  postalCode: string;
  city: string;
  phone: string;
  email: string;
  website: string;
  iban: string;
  bic: string;
  legalMentions: string;
  posProvider: PosProviderId;
}

export const DEFAULT_ESTABLISHMENT: Establishment = {
  name: "La Table des Dombes",
  legalName: "",
  legalForm: "SARL",
  shareCapital: "",
  siret: "",
  vatNumber: "",
  rcs: "",
  naf: "5610A",
  address: "",
  postalCode: "",
  city: "",
  phone: "",
  email: "",
  website: "",
  iban: "",
  bic: "",
  legalMentions: "",
  posProvider: "manual_csv",
};

async function sb() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

export async function getEstablishment(): Promise<Establishment> {
  if (!isSupabaseConfigured()) {
    const db = demoDb() as ReturnType<typeof demoDb> & { establishment?: Establishment };
    // Démo : identité fictive (numéros factices) pour que les factures s’affichent complètes
    db.establishment ??= {
      ...DEFAULT_ESTABLISHMENT, legalName: "SARL La Table des Dombes (démo)", shareCapital: "10 000 €", siret: "000 000 000 00000", vatNumber: "FR00000000000",
      rcs: "RCS Bourg-en-Bresse (démo)", address: "Adresse de démonstration", postalCode: "01330", city: "Villars-les-Dombes",
    };
    return { ...db.establishment };
  }
  const db = await sb();
  const { data, error } = await db.from("restaurants").select("*").limit(1).single();
  if (error) throw new Error(error.message);
  const r = data as any;
  const s = r.settings ?? {};
  const legal = s.legal ?? {};
  return {
    ...DEFAULT_ESTABLISHMENT,
    name: r.name, legalName: r.legal_name ?? "", siret: r.siret ?? "", vatNumber: r.vat_number ?? "", address: r.address ?? "", postalCode: r.postal_code ?? "",
    city: r.city ?? "", phone: r.phone ?? "", email: r.email ?? "", website: r.website ?? "", iban: r.iban ?? "", legalMentions: r.legal_mentions ?? "",
    legalForm: legal.form ?? "SARL", shareCapital: legal.capital ?? "", rcs: legal.rcs ?? "", naf: legal.naf ?? "5610A", bic: legal.bic ?? "",
    posProvider: (s.pos_provider ?? "manual_csv") as PosProviderId,
  };
}

export async function saveEstablishment(input: Establishment, user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const db = demoDb() as ReturnType<typeof demoDb> & { establishment?: Establishment };
    db.establishment = { ...input };
    return;
  }
  const db = await sb();
  const { data: cur } = await db.from("restaurants").select("settings").eq("id", user.restaurantId).single();
  const settings = { ...((cur?.settings as any) ?? {}), pos_provider: input.posProvider, legal: { form: input.legalForm, capital: input.shareCapital, rcs: input.rcs, naf: input.naf, bic: input.bic } };
  const { error } = await db.from("restaurants").update({
    name: input.name, legal_name: input.legalName || null, siret: input.siret || null, vat_number: input.vatNumber || null, address: input.address || null,
    postal_code: input.postalCode || null, city: input.city || null, phone: input.phone || null, email: input.email || null, website: input.website || null,
    iban: input.iban || null, legal_mentions: input.legalMentions || null, settings,
  }).eq("id", user.restaurantId);
  if (error) throw new Error(error.message);
}

/** Champs obligatoires sur une facture (article L441-9 du Code de commerce) encore vides. */
export function missingLegalFields(e: Establishment) {
  const req: [keyof Establishment, string][] = [["legalName", "raison sociale"], ["siret", "SIRET"], ["vatNumber", "n° de TVA intracommunautaire"], ["address", "adresse"], ["city", "ville"], ["rcs", "RCS"]];
  return req.filter(([k]) => !String(e[k] ?? "").trim()).map(([, l]) => l);
}
