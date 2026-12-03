import "server-only";
import { CARTE } from "@/lib/seed/carte-data";
import { SEED_ROOMS, SEED_TABLES } from "@/lib/seed/salle-data";
import type { CarteData } from "@/lib/carte/types";
import type { DiningTable, KitchenTicket, Order, Room } from "@/lib/salle/types";
import type { Preorder } from "@/lib/emporter/engine";
import type { Reservation, WaitlistEntry } from "@/lib/reservations/engine";

/**
 * Base de données en mémoire du mode démo (sans Supabase).
 * Initialisée depuis le seed, conservée entre les rechargements à chaud,
 * réinitialisée au redémarrage du serveur.
 */
export interface DemoSalle {
  seeded: boolean;
  rooms: Room[];
  tables: DiningTable[];
  orders: Order[];
  tickets: KitchenTicket[];
}

interface DemoDb {
  carte: CarteData;
  settings: { foodCostTarget: number; takeawayRuleCents: number };
  salle: DemoSalle;
  emporter: { seeded: boolean; preorders: Preorder[] };
  reservations: { seeded: boolean; list: Reservation[]; waitlist: WaitlistEntry[] };
}

const g = globalThis as unknown as { __ltdDemoDb?: DemoDb };

export function demoDb(): DemoDb {
  if (!g.__ltdDemoDb) {
    g.__ltdDemoDb = {
      carte: structuredClone(CARTE),
      settings: { foodCostTarget: 0.3, takeawayRuleCents: 100 },
      salle: { seeded: false, rooms: structuredClone(SEED_ROOMS), tables: structuredClone(SEED_TABLES), orders: [], tickets: [] },
      emporter: { seeded: false, preorders: [] },
      reservations: { seeded: false, list: [], waitlist: [] },
    };
  }
  // Rechargement à chaud après l'ajout du module salle : on complète l'objet existant.
  g.__ltdDemoDb.salle ??= { seeded: false, rooms: structuredClone(SEED_ROOMS), tables: structuredClone(SEED_TABLES), orders: [], tickets: [] };
  g.__ltdDemoDb.emporter ??= { seeded: false, preorders: [] };
  g.__ltdDemoDb.reservations ??= { seeded: false, list: [], waitlist: [] };
  return g.__ltdDemoDb;
}
