"use client";

import * as React from "react";
import type { Role } from "./roles";

export interface SessionUser {
  id: string;
  fullName: string;
  email: string | null;
  role: Role;
  restaurantId: string;
  restaurantName: string;
  /** Mode démo (pas de Supabase configuré) : rôle modifiable à la volée. */
  demo: boolean;
}

const SessionContext = React.createContext<SessionUser | null>(null);

export function SessionProvider({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  return <SessionContext.Provider value={user}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = React.useContext(SessionContext);
  if (!ctx) throw new Error("useSession doit être utilisé dans <SessionProvider>");
  return ctx;
}
