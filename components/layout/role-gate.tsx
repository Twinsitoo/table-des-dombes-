"use client";

import { useSession } from "@/lib/auth/session-context";
import type { Role } from "@/lib/auth/roles";

/** Affiche le contenu uniquement pour les rôles autorisés (l'accès aux données reste protégé par la RLS). */
export function RoleGate({
  roles,
  children,
  fallback = null,
}: {
  roles: Role[];
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { role } = useSession();
  return roles.includes(role) ? <>{children}</> : <>{fallback}</>;
}

/** Montants sensibles (marges, masse salariale) : gérant uniquement. */
export function FinancialsGate({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  return (
    <RoleGate roles={["gerant"]} fallback={fallback}>
      {children}
    </RoleGate>
  );
}
