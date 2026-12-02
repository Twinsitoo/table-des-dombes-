import "server-only";
import { CARTE } from "@/lib/seed/carte-data";
import type { CarteData } from "@/lib/carte/types";

/**
 * Base de données en mémoire du mode démo (sans Supabase).
 * Initialisée depuis le seed, conservée entre les rechargements à chaud,
 * réinitialisée au redémarrage du serveur.
 */
interface DemoDb {
  carte: CarteData;
  settings: { foodCostTarget: number; takeawayRuleCents: number };
}

const g = globalThis as unknown as { __ltdDemoDb?: DemoDb };

export function demoDb(): DemoDb {
  if (!g.__ltdDemoDb) {
    g.__ltdDemoDb = {
      carte: structuredClone(CARTE),
      settings: { foodCostTarget: 0.3, takeawayRuleCents: 100 },
    };
  }
  return g.__ltdDemoDb;
}
