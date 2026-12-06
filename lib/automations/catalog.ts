/**
 * Catalogue des automatisations (§14) : chaque entrée correspond à un workflow n8n
 * appelé par un webhook dont l'URL est lue dans une variable d'environnement.
 * Module pur, utilisable côté client.
 */

export type AutomationKey =
  | "reservation.created" | "reservation.reminder" | "reservation.last_call" | "reservation.no_show" | "visit.thanks" | "review.negative"
  | "specials.published" | "specials.expired" | "preorder.created" | "preorder.reminder" | "holiday_preorders.open"
  | "takeaway.created" | "takeaway.ready" | "stock.low" | "supplier.order" | "haccp.alert" | "supplier.price_increase"
  | "schedule.published" | "customer.birthday" | "customer.reactivation" | "menu.seasonal" | "invoice.overdue"
  | "report.service" | "report.weekly" | "supplier_invoice.ocr";

export type AutomationGroup = "reservations" | "clients" | "carte" | "emporter" | "cuisine" | "equipe" | "gestion";
export type TriggerType = "event" | "schedule" | "manual";

export interface AutomationDef {
  key: AutomationKey;
  num: number;
  name: string;
  description: string;
  trigger: string;
  type: TriggerType;
  /** Planification lisible et expression cron (heure de Paris). */
  schedule?: { label: string; cron: string };
  group: AutomationGroup;
  env: string;
  channels: string[];
  /** Exemple de charge utile envoyée à n8n (affiché et utilisé pour le test). */
  sample: Record<string, unknown>;
  defaultEnabled: boolean;
}

export const AUTOMATION_GROUPS: Record<AutomationGroup, string> = {
  reservations: "Réservations",
  clients: "Clients & avis",
  carte: "Carte & suggestions",
  emporter: "Vente à emporter",
  cuisine: "Stocks & fournisseurs",
  equipe: "Équipe",
  gestion: "Gestion & rapports",
};

export const AUTOMATIONS: AutomationDef[] = [
  {
    key: "reservation.created", num: 1, name: "Confirmation de réservation", group: "reservations", type: "event", env: "N8N_WEBHOOK_RESERVATION_CREATED", channels: ["Email", "SMS"], defaultEnabled: true,
    trigger: "Nouvelle réservation", description: "Envoie au client la confirmation avec la date, l’heure, le nombre de couverts et le lien pour modifier ou annuler.",
    sample: { reservationId: "…", guestName: "Marc Dupont", phone: "+33612345678", email: "client@example.fr", date: "2026-12-12", time: "20:00", partySize: 4, occasion: "Anniversaire", manageUrl: "https://…/r/…" },
  },
  {
    key: "reservation.reminder", num: 2, name: "Rappel J-1", group: "reservations", type: "schedule", env: "N8N_WEBHOOK_RESERVATION_REMINDER", channels: ["SMS"], defaultEnabled: true,
    schedule: { label: "Tous les jours à 10 h", cron: "0 10 * * *" },
    trigger: "Réservations du lendemain", description: "Rappel la veille avec deux liens : confirmer ou annuler. Les réponses mettent à jour le plan de salle.",
    sample: { date: "2026-12-12", reservations: [{ reservationId: "…", guestName: "Marc Dupont", phone: "+33612345678", time: "20:00", partySize: 4, confirmUrl: "…", cancelUrl: "…" }] },
  },
  {
    key: "reservation.last_call", num: 2, name: "SMS 2 h avant l’arrivée", group: "reservations", type: "schedule", env: "N8N_WEBHOOK_RESERVATION_LAST_CALL", channels: ["SMS"], defaultEnabled: true,
    schedule: { label: "Toutes les 15 min, de 10 h à 21 h", cron: "*/15 10-21 * * *" },
    trigger: "Arrivée dans moins de 2 h", description: "Les réservations sont confirmées d’office. 2 h avant l’arrivée, les clients qui n’ont pas confirmé reçoivent un SMS « vous venez toujours ? » ; une annulation libère la table toute seule.",
    sample: { reservationId: "…", guestName: "Marc Dupont", phone: "+33612345678", time: "20h00", partySize: 4, sms: "Bonjour Marc, nous vous attendons ce soir à 20h00…", confirmUrl: "…", cancelUrl: "…" },
  },
  {
    key: "reservation.no_show", num: 3, name: "No-show", group: "reservations", type: "event", env: "N8N_WEBHOOK_RESERVATION_NO_SHOW", channels: ["Fiche client", "Stripe"], defaultEnabled: true,
    trigger: "Réservation marquée « no-show »", description: "Marque le client et, si une empreinte bancaire a été prise et que la politique s’applique, déclenche le débit prévu.",
    sample: { reservationId: "…", guestName: "Marc Dupont", partySize: 8, cardHold: true, penaltyCents: 16000 },
  },
  {
    key: "visit.thanks", num: 4, name: "Remerciement et demande d’avis", group: "clients", type: "schedule", env: "N8N_WEBHOOK_VISIT_THANKS", channels: ["Email"], defaultEnabled: true,
    schedule: { label: "Tous les jours à 11 h", cron: "0 11 * * *" },
    trigger: "Lendemain de la visite", description: "Email de remerciement avec un lien vers la fiche Google, envoyé aux clients venus la veille ayant accepté les emails.",
    sample: { date: "2026-12-05", guests: [{ name: "Claire Rousseau", email: "client@example.fr", reviewUrl: "https://g.page/r/…" }] },
  },
  {
    key: "review.negative", num: 5, name: "Alerte avis négatif", group: "clients", type: "event", env: "N8N_WEBHOOK_REVIEW_NEGATIVE", channels: ["SMS gérant", "IA"], defaultEnabled: true,
    trigger: "Nouvel avis ≤ 3 étoiles", description: "Prévient le gérant immédiatement et prépare un brouillon de réponse rédigé par l’IA, à relire avant publication.",
    sample: { reviewId: "…", platform: "google", rating: 2, author: "Julien B.", text: "Attente trop longue entre les plats…", topics: ["attente"] },
  },
  {
    key: "specials.published", num: 6, name: "Publication des suggestions", group: "carte", type: "event", env: "N8N_WEBHOOK_SPECIALS_PUBLISHED", channels: ["Site", "Instagram", "Facebook", "IA"], defaultEnabled: true,
    trigger: "Suggestions du chef publiées", description: "Met à jour la carte digitale et le site, puis publie un post Instagram / Facebook avec un texte généré par l’IA.",
    sample: { specialId: "…", week: "2026-W50", validFrom: "2026-12-08", validTo: "2026-12-13", items: [{ name: "Grenouilles persillées", priceCents: 2650 }] },
  },
  {
    key: "specials.expired", num: 7, name: "Fin des suggestions", group: "carte", type: "schedule", env: "N8N_WEBHOOK_SPECIALS_EXPIRED", channels: ["Carte", "Rappel chef"], defaultEnabled: true,
    schedule: { label: "Le samedi à 15 h", cron: "0 15 * * 6" },
    trigger: "Fin de validité des suggestions", description: "Retire les suggestions expirées de la carte et rappelle au chef de préparer celles de la semaine suivante.",
    sample: { expired: [{ specialId: "…", title: "Suggestions semaine 50" }], nextWeek: "2026-W51" },
  },
  {
    key: "preorder.created", num: 8, name: "Confirmation de précommande", group: "emporter", type: "event", env: "N8N_WEBHOOK_PREORDER_CREATED", channels: ["Email", "Plan de production"], defaultEnabled: true,
    trigger: "Nouvelle précommande au kilo", description: "Confirme la précommande au client (quantité, date de retrait, acompte) et l’ajoute au plan de production.",
    sample: { preorderId: "…", customer: "Sylvie Garnier", item: "Foie gras mi-cuit", quantityG: 1000, pickupDate: "2026-12-23", depositCents: 3000 },
  },
  {
    key: "preorder.reminder", num: 8, name: "Rappel de retrait (J-1)", group: "emporter", type: "schedule", env: "N8N_WEBHOOK_PREORDER_REMINDER", channels: ["SMS"], defaultEnabled: true,
    schedule: { label: "Tous les jours à 16 h", cron: "0 16 * * *" },
    trigger: "Retraits du lendemain", description: "Rappelle aux clients la veille du retrait : horaire, montant restant à régler.",
    sample: { date: "2026-12-23", preorders: [{ preorderId: "…", customer: "Sylvie Garnier", phone: "+33…", item: "Foie gras mi-cuit", remainingCents: 6900 }] },
  },
  {
    key: "holiday_preorders.open", num: 9, name: "Ouverture des précommandes de fêtes", group: "clients", type: "manual", env: "N8N_WEBHOOK_HOLIDAY_PREORDERS_OPEN", channels: ["Email", "SMS"], defaultEnabled: false,
    trigger: "Lancement manuel (fin novembre)", description: "Campagne envoyée aux clients ayant précommandé les années précédentes, avec le lien de précommande en ligne.",
    sample: { season: "Noël 2026", closingDate: "2026-12-20", audienceSize: 142, url: "https://…/precommande" },
  },
  {
    key: "takeaway.created", num: 10, name: "Confirmation de commande à emporter", group: "emporter", type: "event", env: "N8N_WEBHOOK_TAKEAWAY_CREATED", channels: ["SMS"], defaultEnabled: true,
    trigger: "Nouvelle commande à emporter", description: "Confirme la commande au client avec l’heure de retrait.",
    sample: { orderId: "…", number: 42, customer: "Thomas", phone: "+33…", pickupAt: "12:30", totalCents: 4850, paidOnline: true },
  },
  {
    key: "takeaway.ready", num: 10, name: "Commande prête", group: "emporter", type: "event", env: "N8N_WEBHOOK_TAKEAWAY_READY", channels: ["SMS"], defaultEnabled: true,
    trigger: "Commande à emporter prête", description: "SMS « votre commande est prête » dès que la cuisine la passe au statut prête.",
    sample: { orderId: "…", number: 42, customer: "Thomas", phone: "+33…" },
  },
  {
    key: "stock.low", num: 11, name: "Stock sous le seuil", group: "cuisine", type: "schedule", env: "N8N_WEBHOOK_STOCK_LOW", channels: ["Email chef"], defaultEnabled: true,
    schedule: { label: "Tous les jours à 22 h 30", cron: "30 22 * * *" },
    trigger: "Stock sous le seuil minimum", description: "Prépare un bon de commande pré-rempli par fournisseur et l’envoie au chef pour validation.",
    sample: { items: [{ name: "Beurre AOP Bresse", stock: 1.5, min: 4, unit: "kg", supplier: "Épicerie & crèmerie pro Lyon" }] },
  },
  {
    key: "supplier.order", num: 12, name: "Envoi des commandes fournisseurs", group: "cuisine", type: "event", env: "N8N_WEBHOOK_SUPPLIER_ORDER", channels: ["Email fournisseur", "IA"], defaultEnabled: true,
    trigger: "Commande validée en 1 clic depuis l’accueil", description: "Envoie au fournisseur l’email de commande rédigé par l’IA (Claude), avec le bon de commande en pièce jointe.",
    sample: { reference: "BC-2026-0042", supplier: "Épicerie & crèmerie pro Lyon", to: "commandes@fournisseur.fr", subject: "Commande pour livraison mardi", body: "Bonjour…", totalCents: 18450, expectedOn: "2026-12-08", draftedBy: "ia" },
  },
  {
    key: "supplier.price_increase", num: 13, name: "Hausse de prix fournisseur", group: "cuisine", type: "event", env: "N8N_WEBHOOK_SUPPLIER_PRICE_INCREASE", channels: ["Email gérant"], defaultEnabled: true,
    trigger: "Prix d’achat en hausse à la réception", description: "Recalcule les fiches techniques et signale les plats qui dépassent le food cost cible.",
    sample: { ingredient: "Grenouilles fraîches", oldCents: 2400, newCents: 2750, unit: "kg", dishesOverTarget: [{ name: "Grenouilles persillées", foodCost: 0.34 }] },
  },
  {
    key: "schedule.published", num: 14, name: "Envoi du planning", group: "equipe", type: "event", env: "N8N_WEBHOOK_SCHEDULE_PUBLISHED", channels: ["SMS", "WhatsApp"], defaultEnabled: true,
    trigger: "Planning de la semaine publié", description: "Envoie à chaque employé ses horaires de la semaine.",
    sample: { week: "2026-12-07", employees: [{ name: "Camille", phone: "+33…", shifts: ["mar. 11:00-15:00", "mer. 18:00-23:30"] }] },
  },
  {
    key: "customer.birthday", num: 15, name: "Anniversaire client", group: "clients", type: "schedule", env: "N8N_WEBHOOK_CUSTOMER_BIRTHDAY", channels: ["Email"], defaultEnabled: true,
    schedule: { label: "Tous les jours à 9 h", cron: "0 9 * * *" },
    trigger: "Anniversaire dans 7 jours", description: "Offre personnalisée (dessert ou coupe offerte) envoyée une semaine avant l’anniversaire, aux clients ayant accepté les emails.",
    sample: { customers: [{ name: "Marc Dupont", email: "client@example.fr", birthday: "12/12", offer: "Coupe de crémant offerte" }] },
  },
  {
    key: "customer.reactivation", num: 16, name: "Réactivation des inactifs", group: "clients", type: "schedule", env: "N8N_WEBHOOK_CUSTOMER_REACTIVATION", channels: ["Email"], defaultEnabled: false,
    schedule: { label: "Le mardi à 10 h", cron: "0 10 * * 2" },
    trigger: "Aucune visite depuis 90 jours", description: "Campagne de réactivation présentant la nouvelle carte de saison.",
    sample: { audienceSize: 37, segment: "inactifs_90j", subject: "La carte d’hiver est arrivée" },
  },
  {
    key: "menu.seasonal", num: 17, name: "Newsletter nouvelle carte", group: "carte", type: "manual", env: "N8N_WEBHOOK_SEASONAL_MENU", channels: ["Email"], defaultEnabled: false,
    trigger: "Changement de carte de saison", description: "Newsletter « la nouvelle carte est arrivée » avec les plats phares et le lien de réservation.",
    sample: { season: "Hiver 2026", highlights: ["Volaille de Bresse aux morilles", "Grenouilles persillées"], audienceSize: 410 },
  },
  {
    key: "invoice.overdue", num: 18, name: "Relance des factures impayées", group: "gestion", type: "schedule", env: "N8N_WEBHOOK_INVOICE_OVERDUE", channels: ["Email"], defaultEnabled: true,
    schedule: { label: "Tous les jours à 8 h", cron: "0 8 * * *" },
    trigger: "Facture échue depuis 7, 15 ou 30 jours", description: "Relance le client avec la facture en pièce jointe ; chaque relance est tracée sur la facture.",
    sample: { invoiceId: "…", number: "F2026-00005", customer: "Sylvie Garnier", amountCents: 107994, daysLate: 15, step: "J+15" },
  },
  {
    key: "report.service", num: 19, name: "Rapport de fin de service", group: "gestion", type: "schedule", env: "N8N_WEBHOOK_SERVICE_REPORT", channels: ["Email gérant"], defaultEnabled: true,
    schedule: { label: "Tous les soirs à 23 h 30", cron: "30 23 * * *" },
    trigger: "Fin du service du soir", description: "CA, couverts, ticket moyen, ventes à emporter, offerts et incidents de la journée.",
    sample: { date: "2026-12-05", caTtcCents: 495284, covers: 102, avgTicketCents: 4856, takeawayCents: 38500, offertsCents: 2400, incidents: 1 },
  },
  {
    key: "report.weekly", num: 20, name: "Rapport hebdomadaire", group: "gestion", type: "schedule", env: "N8N_WEBHOOK_WEEKLY_REPORT", channels: ["Email gérant"], defaultEnabled: true,
    schedule: { label: "Le lundi à 8 h", cron: "0 8 * * 1" },
    trigger: "Chaque lundi", description: "KPI de la semaine, food cost, masse salariale, top et flop des plats, résultats des suggestions.",
    sample: { week: "2026-W49", caTtcCents: 2186400, foodCost: 0.29, labourRatio: 0.39, top: ["Volaille de Bresse"], flop: ["Velouté"] },
  },
  {
    key: "supplier_invoice.ocr", num: 21, name: "Lecture IA des factures fournisseurs", group: "gestion", type: "event", env: "N8N_WEBHOOK_SUPPLIER_INVOICE_OCR", channels: ["IA", "Stocks"], defaultEnabled: true,
    trigger: "Facture fournisseur scannée", description: "Extrait les lignes de la photo, met à jour les prix des ingrédients et rapproche la réception de marchandise.",
    sample: { supplierInvoiceId: "…", supplier: "Marée Rhône-Alpes", fileUrl: "https://…/factures/….jpg" },
  },
];

export const AUTOMATION_BY_KEY = Object.fromEntries(AUTOMATIONS.map((a) => [a.key, a])) as Partial<Record<AutomationKey, AutomationDef>> as Record<AutomationKey, AutomationDef>;

export type RunStatus = "success" | "error" | "skipped";

export interface AutomationState {
  key: AutomationKey;
  enabled: boolean;
  configured: boolean;
  lastRunAt: string | null;
  lastStatus: RunStatus | null;
  runs: number;
  errors: number;
}

export interface AutomationLog {
  id: string;
  key: AutomationKey;
  direction: "out" | "in";
  status: RunStatus;
  httpStatus: number | null;
  durationMs: number | null;
  payload: Record<string, unknown> | null;
  error: string | null;
  simulated?: boolean;
  createdAt: string;
}

export const RUN_STATUS: Record<RunStatus, { label: string; tone: "ok" | "alert" | "neutral" }> = {
  success: { label: "Succès", tone: "ok" },
  error: { label: "Erreur", tone: "alert" },
  skipped: { label: "Ignorée", tone: "neutral" },
};

/** Tâches planifiées dues à une heure donnée (heure de Paris), pour le cron horaire. */
export function dueAt(cron: string, d: { hour: number; minute: number; weekday: number }) {
  const [m, h, , , dow] = cron.split(" ");
  const matches = (field: string, v: number) => field === "*" || field.split(",").map(Number).includes(v);
  return matches(h, d.hour) && (m === "*" || Math.abs(Number(m) - d.minute) < 30) && matches(dow, d.weekday);
}
