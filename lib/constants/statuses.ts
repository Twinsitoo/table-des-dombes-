/** Libellés et tons des statuts métier (réutilisés par StatusBadge, filtres, KDS…). */
export type Tone = "neutral" | "brand" | "salle" | "cuisine" | "emporter" | "cave" | "ok" | "warn" | "alert";

export interface StatusDef {
  label: string;
  tone: Tone;
}

export const RESERVATION_STATUS = {
  en_attente: { label: "En attente", tone: "warn" },
  confirmee: { label: "Confirmée", tone: "brand" },
  arrivee: { label: "Arrivée", tone: "salle" },
  installee: { label: "Installée", tone: "emporter" },
  terminee: { label: "Terminée", tone: "ok" },
  no_show: { label: "No-show", tone: "alert" },
  annulee: { label: "Annulée", tone: "neutral" },
} as const satisfies Record<string, StatusDef>;

export const TABLE_STATUS = {
  libre: { label: "Libre", tone: "neutral" },
  reservee: { label: "Réservée", tone: "brand" },
  installee: { label: "Installée", tone: "salle" },
  commandee: { label: "Commandée", tone: "cuisine" },
  servie: { label: "Plat servi", tone: "ok" },
  addition: { label: "Addition demandée", tone: "emporter" },
  a_debarrasser: { label: "À débarrasser", tone: "alert" },
} as const satisfies Record<string, StatusDef>;

export const KITCHEN_STATUS = {
  recu: { label: "Reçu", tone: "neutral" },
  en_preparation: { label: "En préparation", tone: "cuisine" },
  pret: { label: "Prêt", tone: "ok" },
  servi: { label: "Servi", tone: "brand" },
  remis: { label: "Remis", tone: "emporter" },
} as const satisfies Record<string, StatusDef>;

export const TAKEAWAY_STATUS = {
  recue: { label: "Reçue", tone: "warn" },
  acceptee: { label: "Acceptée", tone: "brand" },
  en_preparation: { label: "En préparation", tone: "cuisine" },
  prete: { label: "Prête", tone: "ok" },
  recuperee: { label: "Récupérée", tone: "neutral" },
  annulee: { label: "Annulée", tone: "alert" },
} as const satisfies Record<string, StatusDef>;

export const INVOICE_STATUS = {
  brouillon: { label: "Brouillon", tone: "neutral" },
  envoyee: { label: "Envoyée", tone: "brand" },
  payee: { label: "Payée", tone: "ok" },
  en_retard: { label: "En retard", tone: "alert" },
} as const satisfies Record<string, StatusDef>;

export const EVENT_STATUS = {
  demande: { label: "Demande", tone: "warn" },
  devis_envoye: { label: "Devis envoyé", tone: "brand" },
  accepte: { label: "Accepté", tone: "salle" },
  acompte_paye: { label: "Acompte payé", tone: "emporter" },
  realise: { label: "Réalisé", tone: "ok" },
  facture: { label: "Facturé", tone: "neutral" },
} as const satisfies Record<string, StatusDef>;

export const WEEKLY_SPECIAL_STATUS = {
  brouillon: { label: "Brouillon", tone: "neutral" },
  publiee: { label: "Publiée", tone: "ok" },
  expiree: { label: "Expirée", tone: "warn" },
} as const satisfies Record<string, StatusDef>;
