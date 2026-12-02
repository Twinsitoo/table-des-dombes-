export const ROLES = ["gerant", "manager", "serveur", "chef", "commis"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  gerant: "Gérant",
  manager: "Manager de salle",
  serveur: "Serveur",
  chef: "Chef / cuisine",
  commis: "Commis / plonge",
};

/** Modules de l'application (= premier segment d'URL). */
export type ModuleKey =
  | "dashboard"
  | "reservations"
  | "salle"
  | "cuisine"
  | "carte"
  | "emporter"
  | "cave"
  | "stocks"
  | "personnel"
  | "hygiene"
  | "clients"
  | "facturation"
  | "evenements"
  | "automatisations"
  | "parametres";

const ALL: ModuleKey[] = [
  "dashboard", "reservations", "salle", "cuisine", "carte", "emporter", "cave", "stocks",
  "personnel", "hygiene", "clients", "facturation", "evenements", "automatisations", "parametres",
];

export const ROLE_MODULES: Record<Role, ModuleKey[]> = {
  gerant: ALL,
  manager: ["dashboard", "reservations", "salle", "cuisine", "carte", "emporter", "cave", "personnel", "clients", "evenements", "hygiene"],
  serveur: ["salle", "reservations", "emporter", "carte"],
  chef: ["cuisine", "carte", "emporter", "stocks", "hygiene", "cave", "personnel"],
  commis: ["hygiene", "stocks"],
};

/** Données financières sensibles (marges, masse salariale, paie) : gérant uniquement. */
export function canSeeFinancials(role: Role) {
  return role === "gerant";
}

/** Module correspondant à un chemin (« /carte/menus » → « carte »). Les URL des modules = /<clé>. */
export function moduleFromPath(pathname: string): ModuleKey | null {
  const seg = pathname.split("/")[1] as ModuleKey;
  return (ALL as string[]).includes(seg) ? seg : null;
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function canAccess(role: Role, module: ModuleKey) {
  return ROLE_MODULES[role].includes(module);
}

/** Page d'accueil par rôle. */
export const ROLE_HOME: Record<Role, string> = {
  gerant: "/dashboard",
  manager: "/dashboard",
  serveur: "/salle",
  chef: "/cuisine",
  commis: "/hygiene",
};
