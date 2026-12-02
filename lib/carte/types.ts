import type { AllergenCode } from "@/lib/constants/allergens";

export type Unit = "g" | "kg" | "ml" | "cl" | "l" | "piece" | "portion";
export type ConsumptionMode = "sur_place" | "emporter" | "au_kilo";
export type Service = "midi" | "soir";
export type ItemKind = "plat" | "epicerie" | "vente_poids" | "boisson" | "gourmand" | "suggestion";
export type Course = "aperitif" | "entree" | "plat" | "fromage" | "dessert" | "boisson";
export type Station = "chaud" | "froid" | "patisserie" | "bar";
export type SizeCode = "unique" | "petite" | "grande" | "enfant";
export type SetMenuKind = "menu" | "enfant" | "formule_suggestion";

export interface Supplier {
  id: string;
  name: string;
  type: string;
  isLocalProducer: boolean;
  contactName?: string;
  phone?: string;
  email?: string;
  city?: string;
  deliveryDays: number[];
  marketDays?: string;
  minOrderCents?: number;
  labels: string[];
  notes?: string;
}

export interface Ingredient {
  id: string;
  name: string;
  category: string;
  unit: Unit;
  priceCentsPerUnit: number;
  usableYield: number;
  supplierId: string | null;
  currentStock: number;
  minStock: number;
  storageZone: string;
  seasonMonths: number[];
  allergens: AllergenCode[];
}

export interface RetailProduct {
  id: string;
  name: string;
  variant?: string;
  packaging: string;
  netWeightG?: number;
  supplierId: string | null;
  purchasePriceCents: number;
  currentStock: number;
  minStock: number;
}

export interface RecipeLine {
  id: string;
  ingredientId: string | null;
  subRecipeId: string | null;
  quantity: number;
  unit: Unit;
  lossPct: number;
  note?: string;
}

export interface Recipe {
  id: string;
  name: string;
  isBase: boolean;
  yieldQty: number;
  yieldUnit: Unit;
  lossPct: number;
  station: Station;
  prepMinutes?: number;
  shelfLifeDays?: number;
  steps: string[];
  lines: RecipeLine[];
  notes?: string;
}

export interface MenuCategory {
  id: string;
  name: string;
  nameEn: string;
  course: Course | null;
  position: number;
  visiblePublic: boolean;
  foodCostTarget: number | null;
  vatProfileId: string;
  defaultStation: Station;
}

export interface MenuItemSize {
  id: string;
  code: SizeCode;
  label: string;
  portionCoef: number;
  position: number;
}

export interface MenuItemPrice {
  id: string;
  sizeId: string | null;
  mode: ConsumptionMode;
  priceCents: number;
}

export interface MenuItemOption {
  id: string;
  groupLabel: string;
  label: string;
  labelEn?: string;
  priceDeltaCents: number;
  retailProductId: string | null;
  is86: boolean;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  kind: ItemKind;
  name: string;
  nameEn?: string;
  description?: string;
  descriptionEn?: string;
  sides: string[];
  isHomemade: boolean;
  producerNote?: string;
  excludedFromSetMenus: boolean;
  dineInAvailable: boolean;
  takeawayAvailable: boolean;
  services: Service[];
  station: Station | null;
  recipeId: string | null;
  retailProductId: string | null;
  packaging?: string;
  minLeadDays?: number;
  qtyStepG?: number;
  minQtyG?: number;
  vatProfileId: string | null;
  is86: boolean;
  priceToConfirm: boolean;
  internalNote?: string;
  position: number;
  active: boolean;
  sizes: MenuItemSize[];
  prices: MenuItemPrice[];
  options: MenuItemOption[];
  allergens: AllergenCode[];
}

export interface SetMenuStepChoice {
  id: string;
  menuItemId: string | null;
  categoryId: string | null;
  sizeCode: SizeCode;
  surchargeCents: number;
  isDefault: boolean;
  labelOverride?: string;
}

export interface SetMenuStep {
  id: string;
  position: number;
  label: string;
  labelEn?: string;
  course: Course;
  choices: SetMenuStepChoice[];
}

export interface SetMenuVariant {
  id: string;
  label: string;
  priceSurPlaceCents: number;
  priceEmporterCents: number | null;
  stepIds: string[] | null; // null = toutes les étapes
}

export interface SetMenuSupplement {
  id: string;
  replacesStepId: string | null;
  menuItemId: string;
  surchargeCents: number;
}

export interface SetMenu {
  id: string;
  name: string;
  nameEn?: string;
  kind: SetMenuKind;
  description?: string;
  maxAge?: number;
  weeklySpecialId: string | null;
  dineInAvailable: boolean;
  takeawayAvailable: boolean;
  services: Service[];
  position: number;
  active: boolean;
  variants: SetMenuVariant[];
  steps: SetMenuStep[];
  supplements: SetMenuSupplement[];
}

export interface WeeklySpecialItem {
  id: string;
  menuItemId: string;
  course: Course;
  priceSurPlaceCents: number;
  priceEmporterCents: number | null;
  position: number;
}

export interface WeeklySpecial {
  id: string;
  title: string;
  validFrom: string; // AAAA-MM-JJ
  validTo: string;
  services: Service[];
  excludePublicHolidays: boolean;
  status: "brouillon" | "publiee" | "expiree";
  publishedAt: string | null;
  items: WeeklySpecialItem[];
}

export interface VatRule {
  mode: ConsumptionMode;
  rate: number;
  share: number;
  label?: string;
}

export interface VatProfile {
  id: string;
  name: string;
  description?: string;
  rules: VatRule[];
}

export interface CarteData {
  vatProfiles: VatProfile[];
  categories: MenuCategory[];
  suppliers: Supplier[];
  ingredients: Ingredient[];
  retailProducts: RetailProduct[];
  recipes: Recipe[];
  items: MenuItem[];
  setMenus: SetMenu[];
  weeklySpecials: WeeklySpecial[];
}
