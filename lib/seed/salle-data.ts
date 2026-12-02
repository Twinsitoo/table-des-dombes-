import { sid } from "./ids";
import type { DiningTable, Room, TableShape } from "@/lib/salle/types";

/**
 * Plan de salle de démonstration : salle de 45 couverts, terrasse de 20.
 * Source unique du seed SQL (03_salle.sql) et du mode démo. À ajuster
 * dans Salle → Modifier le plan.
 */
export const ROOM_IDS = { salle: sid("room:salle"), terrasse: sid("room:terrasse") };

export const SEED_ROOMS: Room[] = [
  { id: ROOM_IDS.salle, name: "Salle", isOutdoor: false, width: 1000, height: 640, seasonal: false, active: true, position: 0 },
  { id: ROOM_IDS.terrasse, name: "Terrasse", isOutdoor: true, width: 1000, height: 640, seasonal: true, active: true, position: 1 },
];

type T = [label: string, shape: TableShape, seats: number, x: number, y: number, w?: number, h?: number];

// Salle : banquette côté fenêtre (tables de 2), carrés de 4 au centre, deux rondes près du bar
const SALLE: T[] = [
  ["1", "carre", 2, 60, 60], ["2", "carre", 2, 60, 190], ["3", "carre", 2, 60, 320], ["4", "carre", 2, 60, 450],
  ["5", "carre", 2, 220, 60], ["6", "carre", 2, 380, 60],
  ["7", "rectangle", 4, 240, 220, 130, 85], ["8", "rectangle", 4, 440, 220, 130, 85], ["9", "rectangle", 4, 640, 220, 130, 85],
  ["10", "rectangle", 4, 240, 400, 130, 85], ["11", "rectangle", 4, 440, 400, 130, 85], ["12", "rectangle", 4, 640, 400, 130, 85],
  ["13", "rond", 4, 840, 90, 100, 100], ["14", "rond", 5, 840, 420, 110, 110],
];

// Terrasse : rangée de 2 le long de la façade, 3 tables de 4 côté jardin
const TERRASSE: T[] = [
  ["T1", "rond", 2, 80, 80, 80, 80], ["T2", "rond", 2, 260, 80, 80, 80], ["T3", "rond", 2, 440, 80, 80, 80], ["T4", "rond", 2, 620, 80, 80, 80],
  ["T5", "rectangle", 4, 120, 340, 130, 85], ["T6", "rectangle", 4, 400, 340, 130, 85], ["T7", "rectangle", 4, 680, 340, 130, 85],
];

const build = (roomId: string, rows: T[]): DiningTable[] =>
  rows.map(([label, shape, seats, x, y, w, h]) => ({
    id: sid(`table:${label}`),
    roomId,
    label,
    shape,
    seats,
    minSeats: 1,
    x,
    y,
    width: w ?? 80,
    height: h ?? 80,
    rotation: 0,
    state: "libre",
    stateSince: "2026-12-01T00:00:00.000Z",
    bookableOnline: true,
    active: true,
  }));

export const SEED_TABLES: DiningTable[] = [...build(ROOM_IDS.salle, SALLE), ...build(ROOM_IDS.terrasse, TERRASSE)];
