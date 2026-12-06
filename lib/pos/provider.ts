/**
 * PosProvider : passerelle vers la caisse enregistreuse certifiée NF525.
 *
 * L'application n'encaisse pas et ne se présente pas comme une caisse : elle importe les données
 * de la caisse (Z de clôture, ventes par article, paiements) pour le pilotage, la TVA et la comptabilité.
 * Par défaut l'import se fait par fichier CSV exporté de la caisse ; les connecteurs API
 * (Zelty, L'Addition, Lightspeed, SumUp, Innovorder…) s'ajoutent en implémentant cette interface.
 */
import type { PaymentMethod } from "@/lib/dashboard/engine";

export type PosProviderId = "manual_csv" | "zelty" | "laddition" | "lightspeed" | "sumup" | "innovorder";

export interface ZReport {
  businessDate: string; // AAAA-MM-JJ
  zNumber: string;
  revenueTtcCents: number;
  /** Bases HT et TVA par taux ("0.055", "0.1", "0.2"). */
  vat: Record<string, { htCents: number; tvaCents: number }>;
  payments: Partial<Record<PaymentMethod, number>>;
  coversMidi: number;
  coversSoir: number;
  tickets: number;
  offeredCents: number;
  tipsCents: number;
}

export interface PosProvider {
  id: PosProviderId;
  label: string;
  /** Import par fichier (CSV) ou connexion API. */
  mode: "fichier" | "api";
  /** Lit un export de clôtures (Z) et le convertit au format commun. */
  parseZ(content: string): ZReport[];
  /** Récupère les Z d'une période (connecteurs API uniquement). */
  fetchZ?(from: string, to: string): Promise<ZReport[]>;
}

export const POS_PROVIDERS: { id: PosProviderId; label: string; mode: "fichier" | "api"; available: boolean; note: string }[] = [
  { id: "manual_csv", label: "Import manuel (CSV)", mode: "fichier", available: true, note: "Export « Z de caisse » au format CSV, compatible avec la plupart des caisses." },
  { id: "zelty", label: "Zelty", mode: "api", available: false, note: "API REST (clé fournie par Zelty)." },
  { id: "laddition", label: "L’Addition", mode: "api", available: false, note: "Export comptable ou API partenaire." },
  { id: "lightspeed", label: "Lightspeed Restaurant (K-Series)", mode: "api", available: false, note: "API OAuth Lightspeed." },
  { id: "sumup", label: "SumUp (ex-Tiller)", mode: "api", available: false, note: "API SumUp POS Pro." },
  { id: "innovorder", label: "Innovorder", mode: "api", available: false, note: "Webhooks et API Innovorder." },
];

/** Colonnes attendues (séparateur « ; », montants en euros, virgule décimale acceptée). */
export const CSV_COLUMNS = [
  "date", "z", "ca_ttc", "ht_5_5", "tva_5_5", "ht_10", "tva_10", "ht_20", "tva_20",
  "cb", "especes", "titres_restaurant", "cheques", "cheques_vacances", "carte_cadeau", "en_ligne",
  "couverts_midi", "couverts_soir", "tickets", "offerts", "pourboires",
] as const;

export const CSV_EXAMPLE = `${CSV_COLUMNS.join(";")}\n05/12/2026;Z0342;3 812,40;96,00;5,28;2 610,50;261,05;704,64;140,93;2 905,10;312,30;402,00;0,00;0,00;0,00;193,00;58;74;61;24,50;38,00`;

const euros = (s: string | undefined) => {
  if (!s) return 0;
  const n = Number(s.replace(/\s| |€/g, "").replace(",", "."));
  if (Number.isNaN(n)) throw new Error(`Montant illisible : « ${s} »`);
  return Math.round(n * 100);
};
const int = (s: string | undefined) => Number.parseInt((s ?? "0").replace(/\s/g, ""), 10) || 0;
const isoDate = (s: string) => {
  const m = s.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s.trim())) return s.trim();
  throw new Error(`Date illisible : « ${s} » (attendu JJ/MM/AAAA)`);
};

export const manualCsvProvider: PosProvider = {
  id: "manual_csv",
  label: "Import manuel (CSV)",
  mode: "fichier",
  parseZ(content) {
    const lines = content.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) throw new Error("Fichier vide : une ligne d’en-tête et au moins une clôture sont attendues.");
    const head = lines[0].toLowerCase().split(";").map((h) => h.trim());
    const missing = ["date", "z", "ca_ttc"].filter((c) => !head.includes(c));
    if (missing.length) throw new Error(`Colonnes manquantes : ${missing.join(", ")}`);
    return lines.slice(1).map((line, i) => {
      const cells = line.split(";");
      const get = (c: string) => cells[head.indexOf(c)]?.trim();
      try {
        const vat: ZReport["vat"] = {};
        for (const [rate, ht, tva] of [["0.055", "ht_5_5", "tva_5_5"], ["0.1", "ht_10", "tva_10"], ["0.2", "ht_20", "tva_20"]] as const) {
          const h = euros(get(ht));
          if (h) vat[rate] = { htCents: h, tvaCents: euros(get(tva)) };
        }
        const payments: ZReport["payments"] = {};
        for (const [m, c] of [["cb", "cb"], ["especes", "especes"], ["ticket_restaurant", "titres_restaurant"], ["cheque", "cheques"], ["cheque_vacances", "cheques_vacances"], ["carte_cadeau", "carte_cadeau"], ["stripe", "en_ligne"]] as const) {
          const v = euros(get(c));
          if (v) payments[m] = v;
        }
        return {
          businessDate: isoDate(get("date") ?? ""), zNumber: get("z") ?? "", revenueTtcCents: euros(get("ca_ttc")), vat, payments,
          coversMidi: int(get("couverts_midi")), coversSoir: int(get("couverts_soir")), tickets: int(get("tickets")), offeredCents: euros(get("offerts")), tipsCents: euros(get("pourboires")),
        };
      } catch (e) {
        throw new Error(`Ligne ${i + 2} : ${e instanceof Error ? e.message : "erreur"}`);
      }
    });
  },
};

export function getPosProvider(id: PosProviderId = "manual_csv"): PosProvider {
  if (id === "manual_csv") return manualCsvProvider;
  const p = POS_PROVIDERS.find((x) => x.id === id);
  return {
    id, label: p?.label ?? id, mode: "api",
    parseZ: (c) => manualCsvProvider.parseZ(c), // export CSV accepté en attendant le connecteur
    fetchZ: async () => { throw new Error(`Le connecteur ${p?.label ?? id} n’est pas encore activé : utilisez l’import CSV.`); },
  };
}

/** Écart entre le CA TTC du Z et la somme des règlements (hors pourboires). */
export const reconciliationDiff = (z: Pick<ZReport, "revenueTtcCents" | "payments">) =>
  Object.values(z.payments).reduce((s, v) => s + (v ?? 0), 0) - z.revenueTtcCents;
