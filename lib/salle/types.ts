import type { AllergenCode } from "@/lib/constants/allergens";
import type { Course, Service, SizeCode, Station } from "@/lib/carte/types";

export type TableShape = "rond" | "carre" | "rectangle";
export type TableState = "libre" | "reservee" | "installee" | "commandee" | "servie" | "addition" | "a_debarrasser";
export type OrderStatus = "ouverte" | "en_cours" | "addition" | "cloturee" | "annulee";
export type FireStatus = "en_attente" | "envoye" | "servi";
export type KitchenStatus = "en_attente" | "recu" | "en_preparation" | "pret" | "servi" | "remis" | "annule";

export interface Room {
  id: string;
  name: string;
  isOutdoor: boolean;
  width: number;
  height: number;
  seasonal: boolean;
  active: boolean;
  position: number;
}

export interface DiningTable {
  id: string;
  roomId: string;
  label: string;
  shape: TableShape;
  seats: number;
  minSeats: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  state: TableState;
  stateSince: string; // ISO
  bookableOnline: boolean;
  active: boolean;
}

export interface OrderItemChoice {
  id: string;
  stepId: string | null;
  supplementId: string | null;
  menuItemId: string;
  label: string;
  sizeCode: SizeCode;
  optionId: string | null;
  course: Course;
  surchargeCents: number;
  comment?: string;
  cooking?: string;
  position: number;
}

export interface VatLine {
  rate: number;
  share: number;
  htCents: number;
  tvaCents: number;
}

export interface OrderItem {
  id: string;
  menuItemId: string | null;
  setMenuId: string | null;
  setMenuVariantId: string | null;
  sizeCode: SizeCode;
  optionId: string | null;
  label: string;
  quantity: number;
  unitPriceCents: number;
  extrasCents: number;
  totalCents: number;
  course: Course;
  seatNumber: number | null;
  comment?: string;
  cooking?: string;
  allergensFlagged: AllergenCode[];
  fireStatus: FireStatus;
  sentAt: string | null;
  offered: boolean;
  offeredReason?: string;
  voidedAt: string | null;
  voidReason?: string;
  createdBy: string | null;
  createdAt: string;
  vatLines: VatLine[];
  choices: OrderItemChoice[];
  /** État par service (entrée, plat…) déduit des bons cuisine — utile pour les menus envoyés en plusieurs fois. */
  courseStatus?: Partial<Record<Course, FireStatus>>;
  /** Services dont tous les plats sont prêts au passe (à servir). */
  courseReady?: Partial<Record<Course, boolean>>;
}

export type TakeawayStatus = "recue" | "acceptee" | "en_preparation" | "prete" | "recuperee" | "annulee";
export type OrderChannel = "salle" | "telephone" | "en_ligne" | "uber_eats" | "deliveroo" | "autre";

export interface Order {
  id: string;
  number: number;
  businessDate: string; // AAAA-MM-JJ
  mode: "sur_place" | "emporter";
  restaurantId?: string;
  channel?: OrderChannel;
  /** Vente à emporter : Reçue → Acceptée → En préparation → Prête → Récupérée. */
  takeawayStatus?: TakeawayStatus;
  pickupAt?: string; // ISO, créneau de retrait
  guestPhone?: string;
  guestEmail?: string;
  paidOnline?: boolean;
  status: OrderStatus;
  service: Service | null;
  tableId: string | null;
  covers: number | null;
  serverId: string | null;
  serverName: string | null;
  guestName?: string;
  notes?: string;
  allergies: AllergenCode[]; // allergies déclarées par la table
  subtotalCents: number;
  offeredCents: number;
  totalCents: number;
  vatBreakdown: Record<string, { htCents: number; tvaCents: number }>;
  posTicketRef?: string;
  openedAt: string;
  closedAt: string | null;
  items: OrderItem[];
}

export interface KitchenTicket {
  id: string;
  orderId: string;
  orderItemId: string;
  orderItemChoiceId: string | null;
  menuItemId: string | null;
  label: string;
  sizeCode: SizeCode;
  quantity: number;
  station: Station;
  course: Course;
  status: KitchenStatus;
  isTakeaway: boolean;
  tableLabel: string | null;
  orderNumber: number;
  comment?: string;
  cooking?: string;
  allergens: AllergenCode[];
  firedAt: string;
  startedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  targetMinutes: number;
}

export interface FloorData {
  rooms: Room[];
  tables: DiningTable[];
  orders: Order[]; // commandes non clôturées
}
