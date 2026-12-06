import type { WineColor, WineKind } from "@/lib/cave/engine";

/**
 * Cave de démonstration : 30 vins des vignobles voisins (Bugey, Beaujolais, Bourgogne, Jura…)
 * et quelques boissons. Domaines fictifs, prix réalistes, à remplacer par la vraie cave.
 */
export interface WineDef {
  key: string;
  kind: WineKind;
  name: string;
  domain: string;
  appellation: string;
  region: string;
  vintage: number | null;
  color: WineColor | null;
  grapes: string[];
  purchase: number;
  bottle: number | null;
  glass?: number;
  takeaway?: number;
  stock: number;
  min: number;
  location: string;
  notes: string;
  /** Mots-clés des plats de la carte pour les accords. */
  pairs: string[];
  supplier: "bugey" | "beaujolais" | "grossiste";
  bottleCl?: number;
  glassCl?: number;
  gourmand?: boolean;
}

export const CAVE_SUPPLIERS = [
  { key: "bugey", name: "Les Vignerons des Coteaux du Bugey", type: "vigneron", isLocalProducer: true, city: "Cerdon", deliveryDays: [3], minOrderCents: 15000, labels: ["Vignerons indépendants"], notes: "Cerdon, Manicle, Montagnieu : passage le mercredi" },
  { key: "beaujolais", name: "Caveau Beaujolais & Mâconnais", type: "vigneron", isLocalProducer: true, city: "Villié-Morgon", deliveryDays: [2], minOrderCents: 20000, labels: [], notes: "Crus du Beaujolais et blancs du Mâconnais" },
] as const;

export const WINE_DEFS: WineDef[] = [
  // Bugey
  { key: "cerdon", kind: "vin", name: "Cerdon méthode ancestrale", domain: "Domaine du Val d'Ain", appellation: "Bugey Cerdon", region: "Bugey", vintage: null, color: "effervescent", grapes: ["Gamay", "Poulsard"], purchase: 9.8, bottle: 32, glass: 7, takeaway: 16, stock: 30, min: 12, location: "Casier A1", notes: "rosé demi-sec, fraise des bois et framboise, bulles fines", pairs: ["Tatin", "création du pâtissier", "foie gras"], supplier: "bugey" },
  { key: "manicle_blanc", kind: "vin", name: "Manicle Chardonnay", domain: "Domaine des Balmettes", appellation: "Bugey Manicle", region: "Bugey", vintage: 2023, color: "blanc", grapes: ["Chardonnay"], purchase: 11.5, bottle: 38, glass: 8, stock: 18, min: 6, location: "Casier A2", notes: "minéral et tendu, notes d'agrumes et de noisette fraîche", pairs: ["Grenouilles", "truite"], supplier: "bugey" },
  { key: "manicle_rouge", kind: "vin", name: "Manicle Pinot noir", domain: "Domaine des Balmettes", appellation: "Bugey Manicle", region: "Bugey", vintage: 2022, color: "rouge", grapes: ["Pinot noir"], purchase: 12.5, bottle: 40, stock: 9, min: 6, location: "Casier B1", notes: "griotte, sous-bois, tanins soyeux", pairs: ["rognon", "veau"], supplier: "bugey" },
  { key: "montagnieu", kind: "vin", name: "Montagnieu brut", domain: "Cellier de Montagnieu", appellation: "Bugey Montagnieu", region: "Bugey", vintage: null, color: "effervescent", grapes: ["Chardonnay", "Mondeuse"], purchase: 10.2, bottle: 34, glass: 7.5, stock: 14, min: 6, location: "Casier A1", notes: "bulle fine, pomme verte et brioche", pairs: ["Accras", "Planche océane"], supplier: "bugey" },
  { key: "mondeuse_bugey", kind: "vin", name: "Mondeuse", domain: "Domaine du Val d'Ain", appellation: "Bugey", region: "Bugey", vintage: 2022, color: "rouge", grapes: ["Mondeuse"], purchase: 8.9, bottle: 30, glass: 6.5, stock: 24, min: 8, location: "Casier B1", notes: "poivré, fruits noirs, belle fraîcheur", pairs: ["Onglet", "Burger", "Planche campagnarde"], supplier: "bugey" },
  { key: "roussette_bugey", kind: "vin", name: "Roussette du Bugey", domain: "Domaine des Balmettes", appellation: "Roussette du Bugey", region: "Bugey", vintage: 2023, color: "blanc", grapes: ["Altesse"], purchase: 9.5, bottle: 33, glass: 7, stock: 4, min: 6, location: "Casier A2", notes: "fleurs blanches, miel léger, finale vive", pairs: ["Saint-Marcellin", "Chèvre"], supplier: "bugey" },
  // Beaujolais
  { key: "morgon", kind: "vin", name: "Morgon Côte du Py", domain: "Domaine de la Roche Bleue", appellation: "Morgon", region: "Beaujolais", vintage: 2022, color: "rouge", grapes: ["Gamay"], purchase: 11, bottle: 36, glass: 7.5, stock: 26, min: 12, location: "Casier B2", notes: "cerise noire, kirsch, structure de schiste", pairs: ["Onglet", "rognon", "Terrine"], supplier: "beaujolais" },
  { key: "fleurie", kind: "vin", name: "Fleurie", domain: "Domaine des Grands Prés", appellation: "Fleurie", region: "Beaujolais", vintage: 2023, color: "rouge", grapes: ["Gamay"], purchase: 10, bottle: 34, glass: 7, takeaway: 17, stock: 22, min: 8, location: "Casier B2", notes: "pivoine, framboise, toucher velouté", pairs: ["volaille", "Assiette végétarienne"], supplier: "beaujolais" },
  { key: "moulin_a_vent", kind: "vin", name: "Moulin-à-Vent vieilles vignes", domain: "Château des Ailes", appellation: "Moulin-à-Vent", region: "Beaujolais", vintage: 2020, color: "rouge", grapes: ["Gamay"], purchase: 15.5, bottle: 48, stock: 10, min: 6, location: "Cave B3", notes: "épices douces, fruits mûrs, garde", pairs: ["Onglet", "veau"], supplier: "beaujolais" },
  { key: "brouilly", kind: "vin", name: "Brouilly", domain: "Domaine des Grands Prés", appellation: "Brouilly", region: "Beaujolais", vintage: 2023, color: "rouge", grapes: ["Gamay"], purchase: 8.4, bottle: 29, glass: 6, stock: 30, min: 12, location: "Casier B2", notes: "gourmand, fruits rouges croquants", pairs: ["Croque", "Planche campagnarde", "Lasagne"], supplier: "beaujolais" },
  { key: "chiroubles", kind: "vin", name: "Chiroubles", domain: "Domaine de la Roche Bleue", appellation: "Chiroubles", region: "Beaujolais", vintage: 2023, color: "rouge", grapes: ["Gamay"], purchase: 9.2, bottle: 31, stock: 3, min: 6, location: "Casier B2", notes: "aérien, violette et fraise", pairs: ["truite", "Terrine"], supplier: "beaujolais" },
  { key: "beaujolais_blanc", kind: "vin", name: "Beaujolais blanc", domain: "Domaine des Grands Prés", appellation: "Beaujolais", region: "Beaujolais", vintage: 2023, color: "blanc", grapes: ["Chardonnay"], purchase: 7.8, bottle: 27, glass: 6, stock: 18, min: 8, location: "Casier A3", notes: "pêche blanche, rondeur et fraîcheur", pairs: ["Salade d'Automne", "Œuf mollet"], supplier: "beaujolais" },
  // Bourgogne / Mâconnais
  { key: "pouilly_fuisse", kind: "vin", name: "Pouilly-Fuissé", domain: "Domaine du Mont Vergisson", appellation: "Pouilly-Fuissé", region: "Bourgogne", vintage: 2022, color: "blanc", grapes: ["Chardonnay"], purchase: 19.5, bottle: 58, stock: 12, min: 6, location: "Cave A4", notes: "beurré, amande grillée, belle tension", pairs: ["Saumon fumé", "truite", "volaille"], supplier: "beaujolais" },
  { key: "saint_veran", kind: "vin", name: "Saint-Véran", domain: "Domaine du Mont Vergisson", appellation: "Saint-Véran", region: "Bourgogne", vintage: 2023, color: "blanc", grapes: ["Chardonnay"], purchase: 12.8, bottle: 42, glass: 8.5, stock: 20, min: 8, location: "Casier A3", notes: "agrumes, fleurs blanches, minéralité", pairs: ["Grenouilles", "Saumon fumé", "Planche océane"], supplier: "beaujolais" },
  { key: "macon_villages", kind: "vin", name: "Mâcon-Villages", domain: "Cave des Coteaux Mâconnais", appellation: "Mâcon-Villages", region: "Bourgogne", vintage: 2023, color: "blanc", grapes: ["Chardonnay"], purchase: 7.2, bottle: 26, glass: 5.5, takeaway: 13, stock: 36, min: 12, location: "Casier A3", notes: "fruité, frais, facile", pairs: ["Grenouilles", "Accras"], supplier: "beaujolais" },
  { key: "aligote", kind: "vin", name: "Bourgogne Aligoté", domain: "Domaine Côte Chalonnaise", appellation: "Bourgogne Aligoté", region: "Bourgogne", vintage: 2023, color: "blanc", grapes: ["Aligoté"], purchase: 8.5, bottle: 29, stock: 2, min: 6, location: "Casier A3", notes: "vif, citronné, apéritif idéal", pairs: ["Rillettes", "Chipiron"], supplier: "grossiste" },
  { key: "givry", kind: "vin", name: "Givry 1er cru", domain: "Domaine Côte Chalonnaise", appellation: "Givry", region: "Bourgogne", vintage: 2021, color: "rouge", grapes: ["Pinot noir"], purchase: 17, bottle: 52, stock: 8, min: 4, location: "Cave B3", notes: "cerise, réglisse, élégance", pairs: ["volaille", "veau", "rognon"], supplier: "grossiste" },
  // Jura
  { key: "vin_jaune", kind: "vin", name: "Vin jaune", domain: "Domaine des Planches", appellation: "Côtes du Jura", region: "Jura", vintage: 2016, color: "blanc", grapes: ["Savagnin"], purchase: 32, bottle: 98, stock: 6, min: 3, location: "Cave A5", notes: "noix, curry, morille, longueur infinie", pairs: ["volaille", "Comté"], supplier: "grossiste", bottleCl: 62, glassCl: 8 },
  { key: "savagnin", kind: "vin", name: "Savagnin ouillé", domain: "Domaine des Planches", appellation: "Arbois", region: "Jura", vintage: 2021, color: "blanc", grapes: ["Savagnin"], purchase: 16.5, bottle: 49, glass: 9.5, stock: 14, min: 6, location: "Cave A5", notes: "noisette, fruits jaunes, salinité", pairs: ["volaille", "Croque", "Œuf mollet"], supplier: "grossiste" },
  { key: "chardonnay_jura", kind: "vin", name: "Chardonnay « Les Marnes »", domain: "Domaine des Planches", appellation: "Côtes du Jura", region: "Jura", vintage: 2022, color: "blanc", grapes: ["Chardonnay"], purchase: 13.5, bottle: 44, stock: 11, min: 6, location: "Casier A4", notes: "fruits blancs, pointe briochée", pairs: ["truite", "Grenouilles"], supplier: "grossiste" },
  { key: "trousseau", kind: "vin", name: "Trousseau", domain: "Domaine de la Cuisance", appellation: "Arbois", region: "Jura", vintage: 2022, color: "rouge", grapes: ["Trousseau"], purchase: 15, bottle: 47, stock: 7, min: 4, location: "Cave B4", notes: "groseille, poivre, légèreté", pairs: ["Burger", "Planche campagnarde"], supplier: "grossiste" },
  { key: "cremant_jura", kind: "vin", name: "Crémant du Jura brut", domain: "Domaine de la Cuisance", appellation: "Crémant du Jura", region: "Jura", vintage: null, color: "effervescent", grapes: ["Chardonnay"], purchase: 10.5, bottle: 36, glass: 7.5, stock: 16, min: 6, location: "Casier A1", notes: "pomme, brioche, bulle crémeuse", pairs: ["L'Épicurienne", "Accras"], supplier: "grossiste" },
  // Savoie / Rhône / Loire
  { key: "chignin", kind: "vin", name: "Chignin-Bergeron", domain: "Domaine des Abymes", appellation: "Chignin-Bergeron", region: "Savoie", vintage: 2023, color: "blanc", grapes: ["Roussanne"], purchase: 13, bottle: 43, stock: 9, min: 4, location: "Casier A4", notes: "abricot, miel, fraîcheur alpine", pairs: ["Saumon fumé", "foie gras"], supplier: "grossiste" },
  { key: "crozes", kind: "vin", name: "Crozes-Hermitage", domain: "Domaine des Terrasses", appellation: "Crozes-Hermitage", region: "Vallée du Rhône", vintage: 2021, color: "rouge", grapes: ["Syrah"], purchase: 12, bottle: 40, glass: 8, stock: 20, min: 8, location: "Casier B4", notes: "violette, olive noire, poivre", pairs: ["Burger", "Onglet"], supplier: "grossiste" },
  { key: "saint_joseph", kind: "vin", name: "Saint-Joseph", domain: "Domaine des Terrasses", appellation: "Saint-Joseph", region: "Vallée du Rhône", vintage: 2021, color: "rouge", grapes: ["Syrah"], purchase: 16, bottle: 50, stock: 8, min: 4, location: "Cave B4", notes: "fruits noirs, fumé, tanins fins", pairs: ["Burger", "agneau"], supplier: "grossiste" },
  { key: "condrieu", kind: "vin", name: "Condrieu", domain: "Domaine des Terrasses", appellation: "Condrieu", region: "Vallée du Rhône", vintage: 2022, color: "blanc", grapes: ["Viognier"], purchase: 28, bottle: 82, stock: 5, min: 2, location: "Cave A5", notes: "abricot, violette, opulence", pairs: ["foie gras", "truite"], supplier: "grossiste" },
  { key: "sancerre", kind: "vin", name: "Sancerre", domain: "Domaine des Caillottes", appellation: "Sancerre", region: "Loire", vintage: 2023, color: "blanc", grapes: ["Sauvignon"], purchase: 13.8, bottle: 45, glass: 9, stock: 15, min: 6, location: "Casier A3", notes: "agrumes, pierre à fusil", pairs: ["Chèvre", "Saumon fumé"], supplier: "grossiste" },
  { key: "rose_provence", kind: "vin", name: "Rosé « Terrasse »", domain: "Domaine des Pins", appellation: "Côtes de Provence", region: "Autre", vintage: 2024, color: "rose", grapes: ["Grenache", "Cinsault"], purchase: 7.5, bottle: 28, glass: 6, stock: 12, min: 6, location: "Bar", notes: "pamplemousse, pêche, très frais", pairs: ["Salade d'Automne", "Planche océane"], supplier: "grossiste" },
  // Champagne
  { key: "champagne_brut", kind: "champagne", name: "Champagne brut de la maison", domain: "Maison Delaunay-Villers", appellation: "Champagne", region: "Champagne", vintage: null, color: "effervescent", grapes: ["Pinot noir", "Chardonnay", "Meunier"], purchase: 21, bottle: 69, glass: 12, stock: 24, min: 12, location: "Cave C1", notes: "brioche, fruits blancs, bulle vive", pairs: ["L'Épicurienne", "foie gras"], supplier: "grossiste", gourmand: true },
  { key: "champagne_rose", kind: "champagne", name: "Champagne rosé", domain: "Maison Delaunay-Villers", appellation: "Champagne", region: "Champagne", vintage: null, color: "effervescent", grapes: ["Pinot noir", "Chardonnay"], purchase: 27, bottle: 85, stock: 6, min: 3, location: "Cave C1", notes: "fraise, groseille, finale crayeuse", pairs: ["douceur", "création du pâtissier"], supplier: "grossiste" },
  // Autres boissons
  { key: "biere_dombes", kind: "biere", name: "Bière blonde des Étangs (33 cl)", domain: "Brasserie de la Dombes", appellation: "", region: "Autre", vintage: null, color: null, grapes: [], purchase: 1.6, bottle: 6.5, stock: 72, min: 24, location: "Bar", notes: "blonde houblonnée, brassée à 15 km", pairs: ["Burger", "Accras"], supplier: "grossiste", bottleCl: 33 },
  { key: "cidre", kind: "cidre", name: "Cidre fermier brut", domain: "Ferme du Verger", appellation: "", region: "Autre", vintage: null, color: null, grapes: [], purchase: 3.2, bottle: 16, stock: 18, min: 6, location: "Bar", notes: "pomme acidulée, fines bulles", pairs: ["Tatin"], supplier: "grossiste" },
  { key: "chartreuse", kind: "spiritueux", name: "Chartreuse verte", domain: "Pères Chartreux", appellation: "Liqueur", region: "Autre", vintage: null, color: null, grapes: [], purchase: 31, bottle: null, glass: 9, stock: 2, min: 1, location: "Bar", notes: "130 plantes, digestif", pairs: [], supplier: "grossiste", bottleCl: 70, glassCl: 4 },
  { key: "jus_pomme", kind: "soft", name: "Jus de pomme artisanal (1 L)", domain: "Ferme du Verger", appellation: "", region: "Autre", vintage: null, color: null, grapes: [], purchase: 2.4, bottle: 12, glass: 4.5, stock: 20, min: 8, location: "Bar", notes: "pur jus, non filtré", pairs: ["Menu Enfant"], supplier: "grossiste", bottleCl: 100, glassCl: 25 },
];
