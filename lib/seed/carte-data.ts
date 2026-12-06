/**
 * LA VRAIE CARTE DE LA TABLE DES DOMBES (prix sur place / prix à emporter)
 * + fournisseurs, ingrédients, préparations de base et fiches techniques.
 *
 * Les prix de vente sont ceux de la carte actuelle. Les fiches techniques,
 * grammages et prix d'achat sont des estimations réalistes, à corriger par le chef.
 * Source unique : sert au seed Supabase (scripts/generate-seed.ts) et au mode démo.
 */
import type { AllergenCode } from "@/lib/constants/allergens";
import type {
  CarteData, Course, Ingredient, MenuItem, Recipe, RecipeLine, RetailProduct, Service, SetMenu,
  SizeCode, Station, Supplier, Unit, WeeklySpecial,
} from "@/lib/carte/types";
import { sid } from "./ids";

const c = (euros: number) => Math.round(euros * 100);

// ---------------------------------------------------------------- TVA
const VAT = {
  restauration: sid("vat:restauration"),
  epicerie: sid("vat:epicerie"),
  poids: sid("vat:vente_poids"),
  alcool: sid("vat:alcool"),
  champagneGourmand: sid("vat:champagne_gourmand"),
  soft: sid("vat:soft"),
};

const vatProfiles: CarteData["vatProfiles"] = [
  {
    id: VAT.restauration, name: "Restauration", description: "Plats et desserts : 10 % sur place et à emporter (consommation immédiate)",
    rules: [{ mode: "sur_place", rate: 0.1, share: 1 }, { mode: "emporter", rate: 0.1, share: 1 }],
  },
  {
    id: VAT.epicerie, name: "Épicerie", description: "Pots et conserves : 10 % sur place, 5,5 % à emporter (non consommés immédiatement)",
    rules: [{ mode: "sur_place", rate: 0.1, share: 1 }, { mode: "emporter", rate: 0.055, share: 1 }],
  },
  {
    id: VAT.poids, name: "Vente au poids", description: "Foie gras et saumon fumé au kilo : 5,5 %",
    rules: [{ mode: "au_kilo", rate: 0.055, share: 1 }, { mode: "emporter", rate: 0.055, share: 1 }],
  },
  {
    id: VAT.alcool, name: "Boissons alcoolisées", description: "20 % quel que soit le mode",
    rules: [{ mode: "sur_place", rate: 0.2, share: 1 }, { mode: "emporter", rate: 0.2, share: 1 }],
  },
  {
    id: VAT.champagneGourmand, name: "Mixte — Champagne gourmand", description: "Ventilation : part champagne à 20 %, part desserts à 10 % (à valider avec l'expert-comptable)",
    rules: [
      { mode: "sur_place", rate: 0.2, share: 0.45, label: "Part champagne" },
      { mode: "sur_place", rate: 0.1, share: 0.55, label: "Part desserts" },
    ],
  },
  {
    id: VAT.soft, name: "Boissons sans alcool", description: "10 % sur place, 5,5 % à emporter",
    rules: [{ mode: "sur_place", rate: 0.1, share: 1 }, { mode: "emporter", rate: 0.055, share: 1 }],
  },
];

// ---------------------------------------------------------------- Catégories
const CAT = {
  entrees: sid("cat:entrees"),
  plats: sid("cat:plats"),
  partager: sid("cat:partager"),
  fromages: sid("cat:fromages"),
  desserts: sid("cat:desserts"),
  suggestions: sid("cat:suggestions"),
  commande: sid("cat:sur_commande"),
  enfant: sid("cat:menu_enfant"),
};

const categories: CarteData["categories"] = [
  { id: CAT.entrees, name: "Les Entrées", nameEn: "Starters", course: "entree", position: 1, visiblePublic: true, foodCostTarget: null, vatProfileId: VAT.restauration, defaultStation: "froid" },
  { id: CAT.plats, name: "Les Plats", nameEn: "Main courses", course: "plat", position: 2, visiblePublic: true, foodCostTarget: null, vatProfileId: VAT.restauration, defaultStation: "chaud" },
  { id: CAT.partager, name: "À partager / Apéritif", nameEn: "To share / Aperitif", course: "aperitif", position: 3, visiblePublic: true, foodCostTarget: 0.32, vatProfileId: VAT.restauration, defaultStation: "froid" },
  { id: CAT.fromages, name: "Les Fromages", nameEn: "Cheeses", course: "fromage", position: 4, visiblePublic: true, foodCostTarget: null, vatProfileId: VAT.restauration, defaultStation: "froid" },
  { id: CAT.desserts, name: "Les Desserts", nameEn: "Desserts", course: "dessert", position: 5, visiblePublic: true, foodCostTarget: 0.25, vatProfileId: VAT.restauration, defaultStation: "patisserie" },
  { id: CAT.suggestions, name: "Suggestions du chef", nameEn: "Chef's specials", course: null, position: 6, visiblePublic: true, foodCostTarget: null, vatProfileId: VAT.restauration, defaultStation: "chaud" },
  { id: CAT.commande, name: "À emporter sur commande", nameEn: "To order (one week ahead)", course: null, position: 7, visiblePublic: true, foodCostTarget: 0.35, vatProfileId: VAT.poids, defaultStation: "froid" },
  { id: CAT.enfant, name: "Menu enfant (composants)", nameEn: "Kids menu", course: null, position: 8, visiblePublic: false, foodCostTarget: null, vatProfileId: VAT.restauration, defaultStation: "chaud" },
];

// ---------------------------------------------------------------- Fournisseurs (5 producteurs locaux)
type SupplierDef = Omit<Supplier, "id"> & { key: string };
const supplierDefs: SupplierDef[] = [
  { key: "pisciculture", name: "Pisciculture des Étangs de la Dombes", type: "pisciculteur", isLocalProducer: true, city: "Villars-les-Dombes", deliveryDays: [2, 5], labels: ["Poissons d'étang de la Dombes"], notes: "Carpe, truite, brochet selon la saison des pêches d'étangs" },
  { key: "volailles", name: "Volailles fermières de l'Ain", type: "volailler", isLocalProducer: true, city: "Bourg-en-Bresse", deliveryDays: [2, 4], minOrderCents: c(80), labels: ["Label Rouge", "Volaille fermière élevée en plein air"] },
  { key: "maraicher", name: "Les Jardins de Vancia", type: "maraicher", isLocalProducer: true, city: "Rillieux-la-Pape (Vancia)", deliveryDays: [2, 5], marketDays: "Marché de producteurs le samedi matin", labels: ["Agriculture raisonnée"], notes: "Salade verte de Vancia, légumes du moment" },
  { key: "fromager", name: "Fromagerie de la Côtière", type: "fromager", isLocalProducer: true, city: "Montluel", deliveryDays: [3], labels: ["Saint-Marcellin IGP", "Comté AOP"] },
  { key: "fumet", name: "Le Fumet des Dombes", type: "epicerie_fine", isLocalProducer: true, city: "Dombes", deliveryDays: [4], minOrderCents: c(150), labels: ["Conserverie artisanale"], notes: "Rillettes de poissons d'étang et de grenouille, tartinables" },
  { key: "boucherie", name: "Boucherie-Charcuterie Bressane", type: "boucher", isLocalProducer: false, city: "Bourg-en-Bresse", deliveryDays: [2, 4, 6], labels: [] },
  { key: "maree", name: "Marée Rhône-Alpes", type: "grossiste", isLocalProducer: false, city: "Lyon (Corbas)", deliveryDays: [2, 3, 4, 5, 6], labels: [], notes: "Grenouilles, saumon, poissons de mer" },
  { key: "grossiste", name: "Épicerie & crèmerie pro Lyon", type: "grossiste", isLocalProducer: false, city: "Lyon", deliveryDays: [2, 4], minOrderCents: c(200), labels: [] },
];
const SUP = Object.fromEntries(supplierDefs.map((s) => [s.key, sid(`sup:${s.key}`)])) as Record<string, string>;
// Adresses fictives (domaine exemple.fr) pour la démonstration des commandes par email
const CONTACTS: Record<string, string> = { pisciculture: "Marc", volailles: "Sylvie", maraicher: "Julien", fromager: "Hélène", fumet: "Thomas", boucherie: "Bernard", maree: "Karim", grossiste: "Nadia" };
const suppliers: Supplier[] = supplierDefs.map(({ key, ...s }) => ({ id: SUP[key], contactName: CONTACTS[key], email: `commandes.${key}@exemple.fr`, ...s }));

// ---------------------------------------------------------------- Ingrédients
type IngDef = [key: string, name: string, category: string, unit: Unit, priceEuros: number, supplier: string, stock: number, min: number, zone: string, allergens?: AllergenCode[], usableYield?: number, season?: number[]];
const ingDefs: IngDef[] = [
  ["grenouille", "Cuisses de grenouilles", "Marée", "kg", 27.5, "maree", 9, 6, "Chambre froide positive", [], 0.92],
  ["volaille", "Cuisses de volaille fermière Label Rouge", "Volaille", "kg", 11.8, "volailles", 14, 8, "Chambre froide positive"],
  ["morille", "Morilles séchées", "Épicerie", "kg", 380, "grossiste", 0.35, 0.2, "Réserve sèche"],
  ["vin_jaune", "Vin jaune du Jura", "Cave cuisine", "l", 34, "grossiste", 2.2, 1.5, "Réserve sèche", ["sulfites"]],
  ["creme", "Crème fraîche liquide 35 %", "Crèmerie", "l", 4.2, "grossiste", 18, 10, "Chambre froide positive", ["lait"]],
  ["beurre", "Beurre doux AOP", "Crèmerie", "kg", 9.8, "grossiste", 6, 4, "Chambre froide positive", ["lait"]],
  ["lait", "Lait entier", "Crèmerie", "l", 1.05, "grossiste", 12, 8, "Chambre froide positive", ["lait"]],
  ["pdt", "Pommes de terre (Agata)", "Légumes", "kg", 1.15, "maraicher", 60, 30, "Réserve légumes"],
  ["ail", "Ail", "Légumes", "kg", 6.5, "maraicher", 1.5, 0.8, "Réserve légumes"],
  ["persil", "Persil plat", "Herbes", "kg", 9, "maraicher", 0.8, 0.5, "Chambre froide positive"],
  ["echalote", "Échalotes", "Légumes", "kg", 4.8, "maraicher", 4, 2, "Réserve légumes"],
  ["salade", "Salade verte de Vancia", "Légumes", "kg", 8, "maraicher", 2.5, 1.5, "Chambre froide positive", [], 0.85],
  ["legumes", "Légumes du moment", "Légumes", "kg", 3.4, "maraicher", 18, 10, "Chambre froide positive", [], 0.85],
  ["champignon", "Champignons de Paris", "Légumes", "kg", 4.6, "maraicher", 5, 3, "Chambre froide positive"],
  ["fruits", "Fruits du moment", "Fruits", "kg", 3.6, "maraicher", 6, 3, "Chambre froide positive", [], 0.85],
  ["pomme", "Pommes (Tatin)", "Fruits", "kg", 2.3, "maraicher", 12, 6, "Réserve légumes", [], 0.8],
  ["poire", "Poires", "Fruits", "kg", 2.9, "maraicher", 5, 3, "Chambre froide positive", [], 0.8],
  ["truite", "Pavés de truite de mer", "Poissonnerie", "kg", 19.5, "pisciculture", 6, 4, "Frigo poisson", ["poissons"]],
  ["saumon", "Filets de saumon frais", "Poissonnerie", "kg", 16.8, "maree", 10, 6, "Frigo poisson", ["poissons"], 0.9],
  ["lieu_fume", "Lieu noir fumé", "Poissonnerie", "kg", 17.5, "maree", 3, 2, "Frigo poisson", ["poissons"]],
  ["fumet_crustaces", "Fumet / carcasses de crustacés", "Poissonnerie", "kg", 11, "maree", 4, 2, "Congélateur", ["crustaces"]],
  ["foie_gras", "Foie gras de canard cru extra", "Boucherie", "kg", 44, "boucherie", 8, 4, "Chambre froide positive", [], 0.92],
  ["agneau", "Épaule d'agneau", "Boucherie", "kg", 15.5, "boucherie", 7, 4, "Chambre froide positive", [], 0.8],
  ["rognon", "Rognons de veau", "Boucherie", "kg", 14.5, "boucherie", 4, 3, "Chambre froide positive", [], 0.85],
  ["veau", "Quasi de veau", "Boucherie", "kg", 21, "boucherie", 6, 4, "Chambre froide positive", [], 0.9],
  ["onglet", "Onglet de bœuf", "Boucherie", "kg", 24, "boucherie", 6, 4, "Chambre froide positive", [], 0.9],
  ["porc", "Gorge et échine de porc (terrine)", "Boucherie", "kg", 6.8, "boucherie", 5, 3, "Chambre froide positive"],
  ["jambon_truffe", "Jambon truffé", "Charcuterie", "kg", 39, "grossiste", 1.5, 1, "Chambre froide positive"],
  ["charcuterie", "Charcuteries artisanales assorties", "Charcuterie", "kg", 23, "boucherie", 3, 2, "Chambre froide positive"],
  ["comte", "Comté AOP 18 mois", "Fromages", "kg", 19, "fromager", 3, 1.5, "Chambre froide positive", ["lait"]],
  ["tomme_brebis", "Tomme de brebis à l'ail noir", "Fromages", "kg", 26, "fromager", 2, 1, "Chambre froide positive", ["lait"]],
  ["faisselle", "Fromage blanc en faisselle", "Fromages", "kg", 4.6, "fromager", 6, 4, "Chambre froide positive", ["lait"]],
  ["st_marcellin", "Saint-Marcellin IGP", "Fromages", "piece", 2.15, "fromager", 24, 12, "Chambre froide positive", ["lait"]],
  ["chevre", "Chèvre frais", "Fromages", "kg", 15, "fromager", 2, 1, "Chambre froide positive", ["lait"]],
  ["fromages_secs", "Fromages secs affinés assortis", "Fromages", "kg", 22, "fromager", 2.5, 1.5, "Chambre froide positive", ["lait"]],
  ["yaourt", "Yaourt nature", "Crèmerie", "kg", 2.7, "grossiste", 4, 2, "Chambre froide positive", ["lait"]],
  ["oeuf", "Œufs plein air", "Crèmerie", "piece", 0.29, "grossiste", 180, 90, "Chambre froide positive", ["oeufs"]],
  ["farine", "Farine de blé T55", "Épicerie", "kg", 0.95, "grossiste", 25, 10, "Réserve sèche", ["gluten"]],
  ["farine_sarrasin", "Farine de sarrasin", "Épicerie", "kg", 3.2, "grossiste", 4, 2, "Réserve sèche"],
  ["sucre", "Sucre semoule", "Épicerie", "kg", 1.25, "grossiste", 20, 10, "Réserve sèche"],
  ["chocolat", "Chocolat noir 70 %", "Épicerie", "kg", 14.5, "grossiste", 4, 2, "Réserve sèche", ["lait", "soja"]],
  ["creme_marrons", "Crème de marrons", "Épicerie", "kg", 9.2, "grossiste", 3, 2, "Réserve sèche"],
  ["noix", "Cerneaux de noix", "Épicerie", "kg", 14, "grossiste", 2, 1, "Réserve sèche", ["fruits_coque"]],
  ["noisette", "Noisettes torréfiées", "Épicerie", "kg", 16, "grossiste", 1.5, 1, "Réserve sèche", ["fruits_coque"]],
  ["haricots_coco", "Haricots coco secs", "Épicerie", "kg", 6.5, "grossiste", 6, 3, "Réserve sèche"],
  ["riz", "Riz long", "Épicerie", "kg", 2.4, "grossiste", 10, 5, "Réserve sèche"],
  ["huile_olive", "Huile d'olive vierge extra", "Épicerie", "l", 9.5, "grossiste", 6, 3, "Réserve sèche"],
  ["huile_friture", "Huile de friture (tournesol)", "Épicerie", "l", 2.1, "grossiste", 40, 20, "Réserve sèche"],
  ["vinaigre", "Vinaigre de cidre", "Épicerie", "l", 3.1, "grossiste", 5, 2, "Réserve sèche", ["sulfites"]],
  ["sel", "Sel (gros et fin)", "Épicerie", "kg", 0.6, "grossiste", 15, 5, "Réserve sèche"],
  ["aneth", "Aneth frais", "Herbes", "kg", 22, "maraicher", 0.3, 0.2, "Chambre froide positive"],
  ["citron_vert", "Citrons verts", "Fruits", "piece", 0.35, "grossiste", 40, 20, "Chambre froide positive"],
  ["vanille", "Gousses de vanille", "Épicerie", "piece", 2.6, "grossiste", 20, 10, "Réserve sèche"],
  ["pain_nordique", "Pain nordique aux graines", "Boulangerie", "kg", 8.5, "grossiste", 2, 1, "Réserve sèche", ["gluten", "sesame"]],
  ["champagne", "Champagne brut (cuisine et gourmand)", "Cave", "l", 30, "grossiste", 6, 3, "Cave", ["sulfites"]],
  ["cafe", "Café (dose)", "Boissons", "piece", 0.22, "grossiste", 600, 200, "Bar"],
  ["the", "Thé (sachet premium)", "Boissons", "piece", 0.32, "grossiste", 200, 80, "Bar"],
  ["glace_enfant", "Glace enfant aux bonbons (pot)", "Surgelés", "piece", 0.95, "grossiste", 30, 15, "Congélateur", ["lait"]],
  ["lapin", "Lapin entier", "Volaille", "kg", 12.5, "volailles", 3, 0, "Chambre froide positive", [], 0.7],
  ["boeuf_hache", "Bœuf haché (bolognaise)", "Boucherie", "kg", 11.5, "boucherie", 4, 0, "Chambre froide positive"],
  ["pates_lasagne", "Plaques de lasagne fraîches", "Épicerie", "kg", 4.2, "grossiste", 3, 0, "Chambre froide positive", ["gluten", "oeufs"]],
  ["tomate", "Tomates concassées", "Épicerie", "kg", 2.6, "grossiste", 8, 4, "Réserve sèche"],
  ["poisson_blanc", "Filets de poisson blanc (beignets)", "Poissonnerie", "kg", 14, "maree", 3, 0, "Frigo poisson", ["poissons"]],
  ["ciboulette", "Ciboulette", "Herbes", "kg", 18, "maraicher", 0.3, 0.2, "Chambre froide positive"],
];
const ING = Object.fromEntries(ingDefs.map(([k]) => [k, sid(`ing:${k}`)])) as Record<string, string>;
const ingredients: Ingredient[] = ingDefs.map(([key, name, category, unit, price, sup, stock, min, zone, allergens = [], usableYield = 1, season = []]) => ({
  id: ING[key], name, category, unit, priceCentsPerUnit: c(price), usableYield, supplierId: SUP[sup] ?? null,
  currentStock: stock, minStock: min, storageZone: zone, seasonMonths: season, allergens,
}));

// ---------------------------------------------------------------- Épicerie revendue
type RetailDef = [key: string, name: string, variant: string | undefined, packaging: string, weight: number | undefined, sup: string, purchase: number, stock: number, min: number];
const retailDefs: RetailDef[] = [
  ["rillettes_carpe", "Rillettes du Fumet des Dombes", "Carpe au citron", "pot de 90 g", 90, "fumet", 3.9, 18, 8],
  ["rillettes_truite", "Rillettes du Fumet des Dombes", "Truite à la Chartreuse", "pot de 90 g", 90, "fumet", 4.1, 14, 8],
  ["rillettes_grenouille", "Rillettes du Fumet des Dombes", "Grenouille en persillade", "pot de 90 g", 90, "fumet", 4.4, 12, 8],
  ["pate_bearnais", "Pâté béarnais au piment d'Espelette", undefined, "pot de 130 g", 130, "fumet", 3.8, 10, 5],
  ["chipiron", "Chipiron à l'encre de seiche", undefined, "boîte de 111 g", 111, "fumet", 4.2, 9, 5],
  ["creme_artichaut", "Crème d'artichaut", undefined, "pot de 130 g", 130, "fumet", 4.3, 11, 5],
  ["chichons", "Chichons de canard", undefined, "pot de 130 g", 130, "fumet", 5.6, 8, 4],
];
const RET = Object.fromEntries(retailDefs.map(([k]) => [k, sid(`ret:${k}`)])) as Record<string, string>;
const retailProducts: RetailProduct[] = retailDefs.map(([key, name, variant, packaging, w, sup, p, stock, min]) => ({
  id: RET[key], name, variant, packaging, netWeightG: w, supplierId: SUP[sup], purchasePriceCents: c(p), currentStock: stock, minStock: min,
}));

// ---------------------------------------------------------------- Fiches techniques
type L = [ref: string, qty: number, unit: Unit, loss?: number];   // ref = "ing:x" | "sub:x"
const recipes: Recipe[] = [];
const REC: Record<string, string> = {};
function recipe(
  key: string, name: string, opts: { base?: boolean; yield?: number; unit?: Unit; loss?: number; station?: Station; shelf?: number; prep?: number; steps?: string[] },
  lines: L[],
) {
  const id = sid(`rec:${key}`);
  REC[key] = id;
  recipes.push({
    id, name, isBase: !!opts.base, yieldQty: opts.yield ?? 1, yieldUnit: opts.unit ?? "portion", lossPct: opts.loss ?? 0,
    station: opts.station ?? "chaud", shelfLifeDays: opts.shelf, prepMinutes: opts.prep, steps: opts.steps ?? [],
    lines: lines.map(([ref, qty, unit, loss], i): RecipeLine => {
      const [kind, k] = ref.split(":");
      if (kind === "ing" && !ING[k]) throw new Error(`Ingrédient inconnu : ${k}`);
      return {
        id: sid(`rl:${key}:${i}`),
        ingredientId: kind === "ing" ? ING[k] : null,
        subRecipeId: kind === "sub" ? sid(`rec:${k}`) : null,
        quantity: qty, unit, lossPct: loss ?? 0,
      };
    }),
  });
}

// Préparations de base (réutilisées dans plusieurs plats)
recipe("gratin", "Gratin dauphinois", { base: true, yield: 5, unit: "kg", station: "chaud", shelf: 3, prep: 90, steps: [
  "Éplucher et trancher finement les pommes de terre (mandoline, 3 mm), sans les laver.",
  "Porter à frémissement lait, crème, ail écrasé, sel, poivre, muscade.",
  "Cuire les pommes de terre 10 min dans le mélange, puis disposer en plaque beurrée.",
  "Cuire 1 h 15 à 150 °C. Refroidir rapidement, détailler en portions de 180 g.",
] }, [["ing:pdt", 4.5, "kg"], ["ing:creme", 1.2, "l"], ["ing:lait", 0.8, "l"], ["ing:ail", 30, "g"], ["ing:beurre", 60, "g"], ["ing:sel", 30, "g"]]);
recipe("brioche", "Pain brioché maison", { base: true, yield: 1.2, unit: "kg", station: "patisserie", shelf: 2, prep: 240 },
  [["ing:farine", 600, "g"], ["ing:beurre", 250, "g"], ["ing:oeuf", 6, "piece"], ["ing:sucre", 60, "g"], ["ing:lait", 120, "ml"], ["ing:sel", 12, "g"]]);
recipe("saumon_fume", "Saumon fumé par nos soins à l'aneth", { base: true, yield: 1, unit: "kg", station: "froid", shelf: 10, prep: 2880, steps: [
  "Parer et désarêter les filets.", "Saler au mélange sel / sucre / aneth 12 h au frais.",
  "Rincer, sécher 12 h, fumer à froid 8 h (< 30 °C).", "Ressuyer 24 h, trancher en tranches épaisses, mettre sous vide, étiqueter (lot, DLC).",
] }, [["ing:saumon", 1.35, "kg"], ["ing:sel", 0.5, "kg"], ["ing:sucre", 0.25, "kg"], ["ing:aneth", 40, "g"]]);
recipe("bisque", "Crème à la bisque", { base: true, yield: 1, unit: "l", shelf: 3 },
  [["ing:fumet_crustaces", 400, "g"], ["ing:creme", 500, "ml"], ["ing:echalote", 50, "g"], ["ing:beurre", 30, "g"], ["ing:tomate", 80, "g"]]);
recipe("forestiere", "Sauce forestière", { base: true, yield: 1, unit: "kg", shelf: 3 },
  [["ing:champignon", 600, "g"], ["ing:echalote", 80, "g"], ["ing:creme", 300, "ml"], ["ing:beurre", 40, "g"], ["ing:persil", 15, "g"]]);
recipe("persillade", "Persillade (beurre persillé à l'ail)", { base: true, yield: 0.5, unit: "kg", shelf: 4 },
  [["ing:persil", 180, "g"], ["ing:ail", 110, "g"], ["ing:beurre", 250, "g"]]);
recipe("bechamel_morilles", "Béchamel aux morilles et comté", { base: true, yield: 1, unit: "kg", shelf: 2 },
  [["ing:lait", 700, "ml"], ["ing:beurre", 50, "g"], ["ing:farine", 50, "g"], ["ing:comte", 150, "g"], ["ing:morille", 15, "g"]]);
recipe("jus_vin_jaune", "Jus crémé au vin jaune et morilles", { base: true, yield: 1, unit: "l", shelf: 2 },
  [["ing:vin_jaune", 250, "ml"], ["ing:creme", 600, "ml"], ["ing:morille", 40, "g"], ["ing:echalote", 60, "g"], ["ing:beurre", 40, "g"]]);
recipe("pickles", "Pickles de légumes et d'oignons", { base: true, yield: 1, unit: "kg", station: "froid", shelf: 21 },
  [["ing:legumes", 800, "g"], ["ing:vinaigre", 400, "ml"], ["ing:sucre", 80, "g"], ["ing:sel", 20, "g"]]);
recipe("chutney", "Chutney de fruits du moment", { base: true, yield: 1, unit: "kg", station: "froid", shelf: 14 },
  [["ing:fruits", 900, "g"], ["ing:sucre", 200, "g"], ["ing:vinaigre", 150, "ml"]]);
recipe("frites", "Frites fraîches", { base: true, yield: 1, unit: "kg", shelf: 1 },
  [["ing:pdt", 1.4, "kg"], ["ing:huile_friture", 80, "ml"], ["ing:sel", 10, "g"]]);
recipe("legumes_moment", "Légumes du moment", { base: true, yield: 1, unit: "kg", shelf: 2 },
  [["ing:legumes", 1.15, "kg"], ["ing:beurre", 30, "g"], ["ing:sel", 8, "g"]]);
recipe("haricots", "Petits haricots coco cuisinés", { base: true, yield: 1, unit: "kg", shelf: 3 },
  [["ing:haricots_coco", 400, "g"], ["ing:legumes", 150, "g"], ["ing:huile_olive", 30, "ml"], ["ing:ail", 10, "g"]]);
recipe("chantilly", "Chantilly", { base: true, yield: 1, unit: "l", station: "patisserie", shelf: 2 },
  [["ing:creme", 1, "l"], ["ing:sucre", 80, "g"], ["ing:vanille", 0.5, "piece"]]);
recipe("glace_vanille", "Glace vanille maison", { base: true, yield: 1, unit: "l", station: "patisserie", shelf: 30 },
  [["ing:lait", 600, "ml"], ["ing:creme", 300, "ml"], ["ing:oeuf", 6, "piece"], ["ing:sucre", 150, "g"], ["ing:vanille", 1, "piece"]]);
recipe("glace_yaourt", "Glace maison au yaourt", { base: true, yield: 1, unit: "l", station: "patisserie", shelf: 30 },
  [["ing:yaourt", 600, "g"], ["ing:creme", 300, "ml"], ["ing:sucre", 150, "g"]]);
recipe("caramel_citron", "Sauce caramel citronné", { base: true, yield: 0.5, unit: "l", station: "patisserie", shelf: 10 },
  [["ing:sucre", 250, "g"], ["ing:creme", 200, "ml"], ["ing:beurre", 50, "g"], ["ing:citron_vert", 2, "piece"]]);
recipe("creme_citron_vert", "Crème fouettée au citron vert", { base: true, yield: 0.5, unit: "l", station: "froid", shelf: 1 },
  [["ing:creme", 450, "ml"], ["ing:citron_vert", 3, "piece"], ["ing:sel", 2, "g"]]);
recipe("terrine", "Terrine de campagne maison", { base: true, yield: 2, unit: "kg", station: "froid", shelf: 7, loss: 0.08 },
  [["ing:porc", 1.7, "kg"], ["ing:oeuf", 2, "piece"], ["ing:echalote", 100, "g"], ["ing:sel", 28, "g"], ["ing:persil", 20, "g"]]);
recipe("ballottine", "Ballottine de foie gras maison", { base: true, yield: 1, unit: "kg", station: "froid", shelf: 10, loss: 0.05, steps: [
  "Dénerver les lobes à température ambiante.", "Assaisonner (sel 12 g/kg, poivre 2 g/kg, sucre 3 g/kg), rouler en ballottine.",
  "Pocher à 65 °C à cœur, refroidir rapidement (< 10 °C en moins de 2 h).", "Reposer 48 h, étiqueter lot et DLC.",
] }, [["ing:foie_gras", 1.15, "kg"], ["ing:sel", 14, "g"], ["ing:sucre", 4, "g"]]);
recipe("mini_desserts", "Assortiment de mignardises (gourmands)", { base: true, yield: 1, unit: "portion", station: "patisserie" },
  [["ing:chocolat", 15, "g"], ["sub:chantilly", 20, "ml"], ["ing:pomme", 50, "g"], ["ing:sucre", 10, "g"], ["ing:beurre", 10, "g"], ["ing:creme_marrons", 15, "g"]]);

// Plats de la carte (1 portion ; la petite / la portion enfant utilisent un coefficient)
recipe("salade_automne", "Salade d'Automne (grande)", { station: "froid" },
  [["ing:salade", 70, "g"], ["ing:jambon_truffe", 45, "g"], ["ing:tomme_brebis", 40, "g"], ["ing:noix", 15, "g"], ["ing:legumes", 60, "g"], ["ing:huile_olive", 12, "ml"], ["ing:vinaigre", 5, "ml"]]);
recipe("oeuf_mollet", "Œuf mollet et velouté de champignons (grand)", { station: "chaud" },
  [["ing:oeuf", 2, "piece"], ["ing:champignon", 140, "g"], ["ing:creme", 50, "ml"], ["ing:noisette", 12, "g"], ["ing:beurre", 10, "g"], ["ing:echalote", 15, "g"]]);
recipe("terrine_assiette", "Terrine de campagne, pickles et condiments", { station: "froid" },
  [["sub:terrine", 130, "g"], ["sub:pickles", 40, "g"], ["sub:brioche", 30, "g"]]);
recipe("croque", "Croque des Dombes", { station: "chaud" },
  [["sub:brioche", 120, "g"], ["ing:volaille", 110, "g", 0.25], ["sub:bechamel_morilles", 80, "g"], ["ing:comte", 20, "g"], ["ing:salade", 30, "g"]]);
recipe("saumon_assiette", "Saumon fumé en tranche épaisse (grand)", { station: "froid" },
  [["sub:saumon_fume", 130, "g"], ["sub:creme_citron_vert", 40, "ml"], ["ing:pain_nordique", 25, "g"]]);
recipe("foie_gras_assiette", "Ballottine de foie gras, chutney, pain toasté", { station: "froid" },
  [["sub:ballottine", 80, "g"], ["sub:chutney", 40, "g"], ["sub:brioche", 40, "g"]]);
recipe("vegetarienne", "Assiette végétarienne", {},
  [["sub:gratin", 200, "g"], ["sub:legumes_moment", 150, "g"], ["sub:haricots", 130, "g"]]);
recipe("truite_bisque", "Pavé de truite de mer crème à la bisque", {},
  [["ing:truite", 160, "g"], ["sub:bisque", 80, "ml"], ["sub:haricots", 100, "g"], ["sub:legumes_moment", 100, "g"]]);
recipe("grenouilles", "Grenouilles en persillade comme en Dombes", { steps: [
  "Fariner les cuisses, secouer l'excédent.", "Saisir au beurre clarifié très chaud, 3 à 4 min.",
  "Ajouter la persillade hors du feu, napper.", "Servir avec le gratin dauphinois.",
] }, [["ing:grenouille", 300, "g"], ["sub:persillade", 55, "g"], ["ing:farine", 25, "g"], ["sub:gratin", 180, "g"]]);
recipe("burger_agneau", "Burger d'agneau confit", {},
  [["sub:brioche", 100, "g"], ["ing:agneau", 170, "g"], ["ing:tomme_brebis", 30, "g"], ["sub:pickles", 30, "g"], ["ing:oeuf", 0.3, "piece"], ["ing:huile_olive", 20, "ml"], ["sub:frites", 180, "g"], ["ing:salade", 30, "g"]]);
recipe("rognon", "Minute de rognon de veau sauce forestière", {},
  [["ing:rognon", 200, "g"], ["sub:forestiere", 100, "g"], ["sub:legumes_moment", 150, "g"]]);
recipe("blanquette", "Médaillon de veau façon blanquette à l'ancienne", {},
  [["ing:veau", 180, "g"], ["ing:creme", 60, "ml"], ["ing:champignon", 40, "g"], ["ing:beurre", 10, "g"], ["ing:riz", 70, "g"], ["ing:legumes", 40, "g"]]);
recipe("onglet", "Onglet de bœuf à l'échalote", {},
  [["ing:onglet", 200, "g"], ["ing:echalote", 40, "g"], ["ing:beurre", 15, "g"], ["sub:frites", 200, "g"], ["ing:salade", 30, "g"]]);
recipe("volaille_morilles", "Cuisse de volaille fermière, jus crémé au vin jaune et morilles", {},
  [["ing:volaille", 350, "g"], ["sub:jus_vin_jaune", 90, "ml"], ["sub:gratin", 180, "g"]]);
recipe("faisselle", "Faisselle de fromage blanc", { station: "froid" }, [["ing:faisselle", 150, "g"], ["ing:creme", 20, "ml"]]);
recipe("demi_st_marcellin", "Demi Saint-Marcellin", { station: "froid" }, [["ing:st_marcellin", 0.5, "piece"]]);
recipe("chevre", "Chèvre frais à l'huile d'olive et aromates", { station: "froid" },
  [["ing:chevre", 100, "g"], ["ing:huile_olive", 10, "ml"], ["ing:persil", 3, "g"], ["ing:ciboulette", 3, "g"]]);
recipe("st_marcellin_entier", "Saint-Marcellin entier ou assiette de fromages secs", { station: "froid" }, [["ing:st_marcellin", 1, "piece"], ["ing:fromages_secs", 20, "g"]]);
recipe("douceur_chocolat", "La douceur de la Table au chocolat", { station: "patisserie" },
  [["ing:chocolat", 60, "g"], ["ing:beurre", 40, "g"], ["ing:oeuf", 1, "piece"], ["ing:sucre", 30, "g"], ["ing:farine", 10, "g"], ["sub:chantilly", 40, "ml"], ["sub:glace_vanille", 60, "ml"]]);
recipe("creation_patissier", "Chiboust glacée aux marrons, poires à la cardamome, crumble de sarrasin", { station: "patisserie" },
  [["ing:creme_marrons", 60, "g"], ["ing:creme", 40, "ml"], ["ing:oeuf", 1, "piece"], ["ing:poire", 100, "g"], ["ing:sucre", 25, "g"], ["ing:farine_sarrasin", 30, "g"], ["ing:beurre", 20, "g"]]);
recipe("tatin", "Tarte Tatin, glace yaourt, caramel citronné", { station: "patisserie" },
  [["ing:pomme", 220, "g"], ["ing:sucre", 40, "g"], ["ing:beurre", 30, "g"], ["ing:farine", 40, "g"], ["sub:glace_yaourt", 60, "ml"], ["sub:caramel_citron", 30, "ml"]]);
recipe("cafe_gourmand", "Café gourmand", { station: "patisserie" }, [["ing:cafe", 1, "piece"], ["sub:mini_desserts", 1, "portion"]]);
recipe("the_gourmand", "Thé gourmand", { station: "patisserie" }, [["ing:the", 1, "piece"], ["sub:mini_desserts", 1, "portion"]]);
recipe("champagne_gourmand", "Champagne gourmand", { station: "patisserie" }, [["ing:champagne", 12, "cl"], ["sub:mini_desserts", 1, "portion"]]);
recipe("accras", "Accras de lieu noir fumé (8 pièces)", { station: "chaud" },
  [["ing:lieu_fume", 120, "g"], ["ing:farine", 70, "g"], ["ing:oeuf", 1, "piece"], ["ing:huile_friture", 40, "ml"], ["ing:ciboulette", 5, "g"]]);
recipe("planche_campagnarde", "Planche campagnarde", { station: "froid" },
  [["ing:charcuterie", 120, "g"], ["ing:fromages_secs", 90, "g"], ["sub:pickles", 40, "g"], ["sub:brioche", 40, "g"]]);
recipe("planche_oceane", "Planche océane", { station: "froid" },
  [["sub:saumon_fume", 90, "g"], ["ing:lieu_fume", 60, "g"], ["ing:farine", 35, "g"], ["ing:huile_friture", 20, "ml"], ["ing:pain_nordique", 30, "g"], ["sub:creme_citron_vert", 30, "ml"]]);
recipe("epicurienne", "L'Épicurienne", { station: "froid" },
  [["sub:saumon_fume", 70, "g"], ["ing:jambon_truffe", 50, "g"], ["sub:terrine", 70, "g"], ["ing:charcuterie", 50, "g"], ["sub:pickles", 30, "g"], ["sub:brioche", 40, "g"]]);
recipe("charcuterie_enfant", "Assiette de charcuterie (enfant)", { station: "froid" }, [["ing:charcuterie", 60, "g"], ["sub:pickles", 15, "g"]]);
recipe("glace_haribo", "Glace enfant aux bonbons", { station: "patisserie" }, [["ing:glace_enfant", 1, "piece"]]);
// Suggestions du chef (semaine du 02/12)
recipe("galantine_lapin", "Galantine de lapin", { station: "froid" }, [["ing:lapin", 110, "g"], ["ing:porc", 30, "g"], ["sub:pickles", 20, "g"]]);
recipe("lasagne", "Lasagne bolognaise", {}, [["ing:pates_lasagne", 90, "g"], ["ing:boeuf_hache", 130, "g"], ["ing:tomate", 120, "g"], ["ing:lait", 100, "ml"], ["ing:beurre", 10, "g"], ["ing:farine", 10, "g"], ["ing:comte", 25, "g"], ["ing:salade", 30, "g"]]);
recipe("beignet_poisson", "Beignet de poisson et cervelle des Canuts", {}, [["ing:poisson_blanc", 150, "g"], ["ing:farine", 40, "g"], ["ing:oeuf", 0.5, "piece"], ["ing:huile_friture", 40, "ml"], ["ing:faisselle", 80, "g"], ["ing:ciboulette", 5, "g"], ["ing:echalote", 10, "g"], ["ing:salade", 30, "g"]]);
recipe("mousse_chocolat", "Mousse au chocolat", { station: "patisserie" }, [["ing:chocolat", 45, "g"], ["ing:oeuf", 1.5, "piece"], ["ing:sucre", 10, "g"]]);

// ---------------------------------------------------------------- Carte
const items: MenuItem[] = [];
const ITEM: Record<string, string> = {};
type PriceDef = { size?: Exclude<SizeCode, "unique" | "enfant">; dineIn: number; takeaway: number | null };
interface ItemDef {
  key: string; cat: string; name: string; nameEn?: string; description?: string; descriptionEn?: string; sides?: string[];
  kind?: MenuItem["kind"]; prices?: PriceDef[]; sizeLabels?: { petite?: string; grande?: string }; enfant?: { coef: number; label?: string };
  kilo?: number; recipe?: string; retail?: string; options?: { label: string; labelEn?: string; retail?: string }[]; optionGroup?: string;
  allergens?: AllergenCode[]; horsMenus?: boolean; packaging?: string; priceToConfirm?: boolean; note?: string; vat?: string;
  services?: Service[]; homemade?: boolean; producer?: string; station?: Station; menuOnly?: boolean;
}

let pos = 0;
function item(d: ItemDef) {
  const id = sid(`item:${d.key}`);
  ITEM[d.key] = id;
  const sizes: MenuItem["sizes"] = [];
  const hasSizes = d.prices?.some((p) => p.size);
  if (hasSizes) {
    sizes.push({ id: sid(`size:${d.key}:petite`), code: "petite", label: d.sizeLabels?.petite ?? "petite", portionCoef: 0.7, position: 1 });
    sizes.push({ id: sid(`size:${d.key}:grande`), code: "grande", label: d.sizeLabels?.grande ?? "grande", portionCoef: 1, position: 2 });
  }
  if (d.enfant) sizes.push({ id: sid(`size:${d.key}:enfant`), code: "enfant", label: d.enfant.label ?? "portion enfant", portionCoef: d.enfant.coef, position: 3 });
  const sizeId = (code?: string) => (code ? sizes.find((s) => s.code === code)!.id : null);

  const prices: MenuItem["prices"] = [];
  for (const p of d.prices ?? []) {
    prices.push({ id: sid(`price:${d.key}:${p.size ?? "u"}:sp`), sizeId: sizeId(p.size), mode: "sur_place", priceCents: c(p.dineIn) });
    if (p.takeaway != null) prices.push({ id: sid(`price:${d.key}:${p.size ?? "u"}:em`), sizeId: sizeId(p.size), mode: "emporter", priceCents: c(p.takeaway) });
  }
  if (d.kilo) prices.push({ id: sid(`price:${d.key}:kg`), sizeId: null, mode: "au_kilo", priceCents: c(d.kilo) });
  const takeaway = d.kilo ? true : (d.prices ?? []).some((p) => p.takeaway != null);

  items.push({
    id, categoryId: CAT[d.cat as keyof typeof CAT], kind: d.kind ?? "plat", name: d.name, nameEn: d.nameEn, description: d.description, descriptionEn: d.descriptionEn,
    sides: d.sides ?? [], isHomemade: d.homemade ?? !d.retail, producerNote: d.producer, excludedFromSetMenus: !!d.horsMenus,
    dineInAvailable: !d.kilo, takeawayAvailable: takeaway, services: d.services ?? ["midi", "soir"], station: d.station ?? null,
    recipeId: d.recipe ? REC[d.recipe] : null, retailProductId: d.retail ? RET[d.retail] : null, packaging: d.packaging,
    minLeadDays: d.kilo ? 7 : undefined, qtyStepG: d.kilo ? 100 : undefined, minQtyG: d.kilo ? 200 : undefined,
    vatProfileId: d.vat ?? null, is86: false, priceToConfirm: !!d.priceToConfirm, internalNote: d.note, position: ++pos,
    active: true, sizes, prices,
    options: (d.options ?? []).map((o, i) => ({
      id: sid(`opt:${d.key}:${i}`), groupLabel: d.optionGroup ?? "Au choix", label: o.label, labelEn: o.labelEn, priceDeltaCents: 0,
      retailProductId: o.retail ? RET[o.retail] : null, is86: false,
    })),
    allergens: d.allergens ?? [],
  });
  if (d.recipe && !REC[d.recipe]) throw new Error(`Recette inconnue : ${d.recipe}`);
}

// Les Entrées
item({ key: "salade_automne", cat: "entrees", name: "Salade d'Automne", nameEn: "Autumn salad",
  description: "Salade verte de Vancia, jambon truffé, tomme de brebis à l'ail noir, noix et crudités",
  descriptionEn: "Vancia green salad, truffled ham, black-garlic sheep's tomme, walnuts and raw vegetables",
  prices: [{ size: "petite", dineIn: 15, takeaway: 14 }, { size: "grande", dineIn: 19.5, takeaway: 18.5 }],
  recipe: "salade_automne", allergens: ["lait", "fruits_coque", "sulfites"], producer: "Salade des Jardins de Vancia" });
item({ key: "oeuf_mollet", cat: "entrees", name: "Œuf mollet et velouté de champignons", nameEn: "Soft-boiled egg, mushroom velouté",
  description: "Éclats de noisettes", descriptionEn: "Crushed hazelnuts", sizeLabels: { petite: "petit", grande: "grand" },
  prices: [{ size: "petite", dineIn: 14, takeaway: 13 }, { size: "grande", dineIn: 18.5, takeaway: 17.5 }],
  recipe: "oeuf_mollet", allergens: ["oeufs", "lait", "fruits_coque"], station: "chaud" });
item({ key: "terrine", cat: "entrees", name: "Terrine de campagne maison", nameEn: "Homemade country terrine",
  description: "Pickles de légumes et condiments", descriptionEn: "Vegetable pickles and condiments",
  prices: [{ dineIn: 15, takeaway: 14 }], recipe: "terrine_assiette", allergens: ["oeufs", "gluten", "sulfites", "moutarde"] });
item({ key: "croque_entree", cat: "entrees", name: "Croque des Dombes", nameEn: "Dombes croque",
  description: "Pain brioché maison, volaille désossée, béchamel aux morilles et comté, bouquet de salade",
  prices: [{ dineIn: 15, takeaway: 17 }], recipe: "croque", allergens: ["gluten", "lait", "oeufs"], station: "chaud",
  priceToConfirm: true, note: "Prix à confirmer : 15 € sur place / 17 € à emporter (à emporter plus cher que sur place ?)" });
item({ key: "saumon_fume", cat: "entrees", name: "Saumon fumé par nos soins à l'aneth", nameEn: "House-smoked salmon with dill",
  description: "Servi en tranche épaisse, crème fouettée au citron vert et chips de pain nordique",
  descriptionEn: "Thick-cut, lime whipped cream and Nordic bread crisps", sizeLabels: { petite: "petit", grande: "grand" },
  prices: [{ size: "petite", dineIn: 18, takeaway: 17 }, { size: "grande", dineIn: 24, takeaway: 23 }], enfant: { coef: 0.4 },
  recipe: "saumon_assiette", allergens: ["poissons", "lait", "gluten", "sesame"] });
item({ key: "foie_gras", cat: "entrees", name: "Ballottine de foie gras maison", nameEn: "Homemade foie gras ballotine",
  description: "Chutney de fruits du moment, pain toasté", descriptionEn: "Seasonal fruit chutney, toasted bread",
  prices: [{ dineIn: 20, takeaway: 19 }], recipe: "foie_gras_assiette", allergens: ["gluten", "lait", "oeufs", "sulfites"] });

// Les Plats
item({ key: "vegetarienne", cat: "plats", name: "Assiette végétarienne", nameEn: "Vegetarian plate",
  sides: ["Gratin dauphinois", "Légumes du moment", "Petits haricots coco"], prices: [{ dineIn: 17, takeaway: 16 }], enfant: { coef: 0.6 },
  recipe: "vegetarienne", allergens: ["lait"] });
item({ key: "truite", cat: "plats", name: "Pavé de truite de mer crème à la bisque", nameEn: "Sea trout, bisque cream",
  sides: ["Petits haricots coco", "Légumes du moment"], prices: [{ dineIn: 26, takeaway: 25 }], enfant: { coef: 0.6 },
  recipe: "truite_bisque", allergens: ["poissons", "crustaces", "lait"], producer: "Truite de la Pisciculture des Étangs de la Dombes" });
item({ key: "grenouilles", cat: "plats", name: "Grenouilles en persillade préparées comme en Dombes", nameEn: "Frog legs in parsley butter, Dombes style",
  sides: ["Gratin dauphinois"], prices: [{ dineIn: 29, takeaway: 28 }], enfant: { coef: 0.6 },
  recipe: "grenouilles", allergens: ["gluten", "lait"] });
item({ key: "burger_agneau", cat: "plats", name: "Burger d'agneau confit", nameEn: "Confit lamb burger",
  description: "Pain maison, mayonnaise et tomme de brebis à l'ail noir, pickles d'oignons", sides: ["Frites fraîches et salade"],
  prices: [{ dineIn: 24, takeaway: 23 }], recipe: "burger_agneau", allergens: ["gluten", "lait", "oeufs", "moutarde", "sulfites"] });
item({ key: "rognon", cat: "plats", name: "Minute de rognon de veau sauce forestière", nameEn: "Veal kidney, forestière sauce",
  sides: ["Légumes du moment"], prices: [{ dineIn: 24, takeaway: 23 }], recipe: "rognon", allergens: ["lait"] });
item({ key: "blanquette", cat: "plats", name: "Médaillon de veau façon blanquette à l'ancienne", nameEn: "Veal medallion, old-style blanquette",
  sides: ["Riz"], prices: [{ dineIn: 25, takeaway: 24 }], recipe: "blanquette", allergens: ["lait", "celeri"] });
item({ key: "onglet", cat: "plats", name: "Onglet de bœuf à l'échalote", nameEn: "Beef hanger steak, shallots",
  sides: ["Frites fraîches et salade"], prices: [{ dineIn: 27, takeaway: null }], recipe: "onglet", allergens: ["lait"] });
item({ key: "volaille", cat: "plats", name: "Cuisse de volaille fermière jus crémé au vin jaune et morilles", nameEn: "Free-range chicken leg, vin jaune and morel cream",
  sides: ["Gratin dauphinois"], prices: [{ dineIn: 29, takeaway: 28 }], enfant: { coef: 0.6 },
  recipe: "volaille_morilles", allergens: ["lait", "sulfites"], producer: "Volaille fermière Label Rouge de l'Ain" });

// À partager / Apéritif
item({ key: "rillettes", cat: "partager", kind: "epicerie", name: "Rillettes du Fumet des Dombes", nameEn: "Fumet des Dombes rillettes",
  description: "Au choix", packaging: "pot de 90 g", prices: [{ dineIn: 8, takeaway: 6.5 }], optionGroup: "Parfum", homemade: false,
  options: [
    { label: "Carpe au citron", labelEn: "Carp with lemon", retail: "rillettes_carpe" },
    { label: "Truite à la Chartreuse", labelEn: "Trout with Chartreuse", retail: "rillettes_truite" },
    { label: "Grenouille en persillade", labelEn: "Frog in parsley", retail: "rillettes_grenouille" },
  ], allergens: ["poissons"], vat: VAT.epicerie, producer: "Le Fumet des Dombes", note: "Stock géré par parfum (option)" });
item({ key: "pate_bearnais", cat: "partager", kind: "epicerie", name: "Pâté béarnais au piment d'Espelette", nameEn: "Béarn pâté with Espelette pepper",
  packaging: "pot de 130 g", prices: [{ dineIn: 8, takeaway: 6.5 }], retail: "pate_bearnais", vat: VAT.epicerie });
item({ key: "chipiron", cat: "partager", kind: "epicerie", name: "Chipiron à l'encre de seiche", nameEn: "Baby squid in ink",
  packaging: "boîte de 111 g", prices: [{ dineIn: 8, takeaway: 6.5 }], retail: "chipiron", allergens: ["mollusques"], vat: VAT.epicerie });
item({ key: "creme_artichaut", cat: "partager", kind: "epicerie", name: "Crème d'artichaut", nameEn: "Artichoke spread",
  packaging: "pot de 130 g", prices: [{ dineIn: 9, takeaway: 7.5 }], retail: "creme_artichaut", vat: VAT.epicerie });
item({ key: "chichons", cat: "partager", kind: "epicerie", name: "Chichons de canard", nameEn: "Duck chichons",
  packaging: "pot de 130 g", prices: [{ dineIn: 11, takeaway: 9.5 }], retail: "chichons", vat: VAT.epicerie });
item({ key: "accras", cat: "partager", name: "Accras de lieu noir fumé", nameEn: "Smoked pollock fritters", packaging: "les 8 pièces",
  prices: [{ dineIn: 14, takeaway: 12.5 }], recipe: "accras", allergens: ["poissons", "gluten", "oeufs"], station: "chaud" });
item({ key: "croque_partager", cat: "partager", name: "Croque des Dombes", nameEn: "Dombes croque",
  description: "Pain brioché maison, volaille désossée, béchamel aux morilles et comté",
  prices: [{ dineIn: 19, takeaway: 17 }], recipe: "croque", allergens: ["gluten", "lait", "oeufs"], station: "chaud",
  priceToConfirm: true, note: "Prix à confirmer : 19 € / 17 € (version à partager) — l'entrée est à 15 € / 17 €" });
item({ key: "planche_campagnarde", cat: "partager", name: "Planche campagnarde", nameEn: "Country board",
  description: "Assortiment de charcuteries artisanales et fromages", prices: [{ dineIn: 19, takeaway: 17 }],
  recipe: "planche_campagnarde", allergens: ["lait", "gluten", "sulfites", "moutarde"] });
item({ key: "planche_oceane", cat: "partager", name: "Planche océane", nameEn: "Ocean board",
  description: "Saumon fumé par nos soins, accras de lieu noir fumé, selon l'inspiration du chef", prices: [{ dineIn: 20, takeaway: 18 }],
  recipe: "planche_oceane", allergens: ["poissons", "gluten", "lait", "sesame"] });
item({ key: "epicurienne", cat: "partager", name: "L'Épicurienne", nameEn: "The Epicurean board",
  description: "Saumon fumé par nos soins, jambon truffé, charcuterie maison, l'inspiration du chef selon le moment",
  prices: [{ dineIn: 22, takeaway: 20 }], recipe: "epicurienne", allergens: ["poissons", "gluten", "lait", "oeufs", "sulfites"] });

// Les Fromages
item({ key: "faisselle", cat: "fromages", name: "Faisselle de fromage blanc", nameEn: "Fresh fromage blanc (faisselle)",
  prices: [{ dineIn: 6, takeaway: 5 }], enfant: { coef: 0.7, label: "fromage blanc enfant" }, recipe: "faisselle", allergens: ["lait"] });
item({ key: "demi_st_marcellin", cat: "fromages", name: "Demi Saint-Marcellin", nameEn: "Half Saint-Marcellin",
  prices: [{ dineIn: 7.5, takeaway: 6.5 }], recipe: "demi_st_marcellin", allergens: ["lait"] });
item({ key: "chevre", cat: "fromages", name: "Chèvre frais à l'huile d'olive et aromates", nameEn: "Fresh goat cheese, olive oil and herbs",
  prices: [{ dineIn: 7, takeaway: 6 }], recipe: "chevre", allergens: ["lait"] });
item({ key: "st_marcellin_entier", cat: "fromages", name: "Saint-Marcellin entier ou assiette de fromages secs", nameEn: "Whole Saint-Marcellin or aged cheese plate",
  description: "Hors menus", prices: [{ dineIn: 12.5, takeaway: 11 }], recipe: "st_marcellin_entier", allergens: ["lait"], horsMenus: true });

// Les Desserts
item({ key: "douceur_chocolat", cat: "desserts", name: "La douceur de la Table au chocolat", nameEn: "The Table's chocolate treat",
  description: "Fondant au chocolat noir, chantilly et glace vanille", prices: [{ dineIn: 9, takeaway: 8 }],
  enfant: { coef: 0.7, label: "moelleux enfant" }, recipe: "douceur_chocolat", allergens: ["gluten", "lait", "oeufs", "soja"] });
item({ key: "creation_patissier", cat: "desserts", name: "La création du pâtissier", nameEn: "The pastry chef's creation",
  description: "Chiboust glacée aux marrons, poires à la cardamome et crumble de sarrasin", prices: [{ dineIn: 9, takeaway: 8 }],
  recipe: "creation_patissier", allergens: ["lait", "oeufs"] });
item({ key: "tatin", cat: "desserts", name: "Tarte Tatin", nameEn: "Tarte Tatin",
  description: "Glace maison au yaourt, sauce caramel citronné", prices: [{ dineIn: 9, takeaway: 8 }], recipe: "tatin", allergens: ["gluten", "lait"] });
item({ key: "cafe_gourmand", cat: "desserts", kind: "gourmand", name: "Café gourmand", nameEn: "Coffee with mini desserts",
  prices: [{ dineIn: 10.5, takeaway: null }], recipe: "cafe_gourmand", allergens: ["gluten", "lait", "oeufs", "soja"] });
item({ key: "the_gourmand", cat: "desserts", kind: "gourmand", name: "Thé gourmand", nameEn: "Tea with mini desserts",
  prices: [{ dineIn: 11.5, takeaway: null }], recipe: "the_gourmand", allergens: ["gluten", "lait", "oeufs", "soja"] });
item({ key: "champagne_gourmand", cat: "desserts", kind: "gourmand", name: "Champagne gourmand", nameEn: "Champagne with mini desserts",
  prices: [{ dineIn: 16, takeaway: null }], recipe: "champagne_gourmand", allergens: ["gluten", "lait", "oeufs", "soja", "sulfites"], vat: VAT.champagneGourmand });

// À emporter sur commande (une semaine à l'avance)
item({ key: "foie_gras_kilo", cat: "commande", kind: "vente_poids", name: "Ballottine de foie gras maison", nameEn: "Homemade foie gras ballotine (by weight)",
  description: "Vendue au poids, selon vos besoins — sur commande une semaine à l'avance", kilo: 150, recipe: "ballottine",
  allergens: ["sulfites"], vat: VAT.poids });
item({ key: "saumon_kilo", cat: "commande", kind: "vente_poids", name: "Saumon fumé par nos soins", nameEn: "House-smoked salmon (by weight)",
  description: "Vendu au poids, selon vos besoins — sur commande une semaine à l'avance", kilo: 70, recipe: "saumon_fume",
  allergens: ["poissons"], vat: VAT.poids });

// Composants du menu enfant (sans prix propre : invisibles sur la carte)
item({ key: "charcuterie_enfant", cat: "enfant", name: "Assiette de charcuterie", nameEn: "Cold cuts", recipe: "charcuterie_enfant", allergens: ["sulfites"], menuOnly: true });
item({ key: "glace_haribo", cat: "enfant", name: "Glace Haribo", nameEn: "Candy ice cream", recipe: "glace_haribo", homemade: false, allergens: ["lait"], menuOnly: true });

// Suggestions du chef (articles réutilisables d'une semaine à l'autre)
const suggestionDefs: [key: string, name: string, recipeKey: string, allergens: AllergenCode[], description?: string][] = [
  ["galantine_lapin", "Galantine de lapin", "galantine_lapin", ["oeufs", "sulfites"]],
  ["lasagne", "Lasagne bolognaise", "lasagne", ["gluten", "oeufs", "lait"]],
  ["beignet_poisson", "Beignet de poisson et cervelle des Canuts", "beignet_poisson", ["poissons", "gluten", "oeufs", "lait"]],
  ["mousse_chocolat", "Mousse au chocolat", "mousse_chocolat", ["oeufs", "lait", "soja"]],
];
for (const [key, name, rk, allergens, description] of suggestionDefs) {
  item({ key, cat: "suggestions", kind: "suggestion", name, recipe: rk, allergens, description, services: ["midi"] });
}

// ---------------------------------------------------------------- Menus
const GOURMANDS = [
  { item: "cafe_gourmand", surcharge: 4.5 },
  { item: "the_gourmand", surcharge: 5.5 },
  { item: "champagne_gourmand", surcharge: 9.5 },
];
type ChoiceDef = { item?: string; cat?: string; size?: SizeCode; surcharge?: number; def?: boolean; label?: string };
function setMenu(
  key: string,
  m: { name: string; nameEn?: string; kind: SetMenu["kind"]; description?: string; maxAge?: number; weeklySpecial?: string; services?: Service[]; position: number },
  variants: { label: string; dineIn: number; takeaway: number | null; steps?: number[] }[],
  steps: { label: string; labelEn?: string; course: Course; choices: ChoiceDef[] }[],
  supplements: { item: string; surcharge: number; replacesStep?: number }[] = [],
): SetMenu {
  const stepIds = steps.map((_, i) => sid(`sms:${key}:${i + 1}`));
  return {
    id: sid(`menu:${key}`), name: m.name, nameEn: m.nameEn, kind: m.kind, description: m.description, maxAge: m.maxAge,
    weeklySpecialId: m.weeklySpecial ?? null, dineInAvailable: true, takeawayAvailable: variants.some((v) => v.takeaway != null),
    services: m.services ?? ["midi", "soir"], position: m.position, active: true,
    variants: variants.map((v, i) => ({
      id: sid(`smv:${key}:${i}`), label: v.label, priceSurPlaceCents: c(v.dineIn), priceEmporterCents: v.takeaway == null ? null : c(v.takeaway),
      stepIds: v.steps ? v.steps.map((n) => stepIds[n - 1]) : null,
    })),
    steps: steps.map((s, i) => ({
      id: stepIds[i], position: i + 1, label: s.label, labelEn: s.labelEn, course: s.course,
      choices: s.choices.map((ch, j) => ({
        id: sid(`smc:${key}:${i + 1}:${j}`),
        menuItemId: ch.item ? ITEM[ch.item] ?? (() => { throw new Error(`Article inconnu : ${ch.item}`); })() : null,
        categoryId: ch.cat ? CAT[ch.cat as keyof typeof CAT] : null,
        sizeCode: ch.size ?? "unique", surchargeCents: c(ch.surcharge ?? 0), isDefault: !!ch.def, labelOverride: ch.label,
      })),
    })),
    supplements: supplements.map((s, i) => ({
      id: sid(`smsup:${key}:${i}`), replacesStepId: s.replacesStep ? stepIds[s.replacesStep - 1] : null,
      menuItemId: ITEM[s.item], surchargeCents: c(s.surcharge),
    })),
  };
}

const WS_CURRENT = sid("ws:2026-12-02");

const setMenus: SetMenu[] = [
  setMenu("dombiste", { name: "Le Menu Dombiste", nameEn: "The Dombes menu", kind: "menu", position: 1,
    description: "Grenouilles en persillade comme en Dombes, gratin dauphinois, puis fromage blanc faisselle" },
    [{ label: "Menu", dineIn: 34, takeaway: null }],
    [
      { label: "Plat", labelEn: "Main course", course: "plat", choices: [{ item: "grenouilles", def: true }] },
      { label: "Fromage blanc ou dessert", labelEn: "Fromage blanc or dessert", course: "fromage", choices: [
        { item: "faisselle", def: true, label: "Fromage blanc faisselle" },
        { cat: "desserts", surcharge: 3, label: "Dessert au choix de la carte (+3 €)" },
      ] },
    ],
    GOURMANDS.map((g) => ({ item: g.item, surcharge: g.surcharge, replacesStep: 2 }))),
  setMenu("incontournable", { name: "L'Incontournable", nameEn: "The Essential", kind: "menu", position: 2,
    description: "Entrée, plat, fromage ou dessert au choix" },
    [{ label: "Menu", dineIn: 49, takeaway: null }],
    [
      { label: "Entrée", labelEn: "Starter", course: "entree", choices: [{ item: "terrine" }, { item: "saumon_fume", size: "petite" }] },
      { label: "Plat", labelEn: "Main course", course: "plat", choices: [{ item: "grenouilles" }, { item: "volaille" }] },
      { label: "Fromage ou dessert", labelEn: "Cheese or dessert", course: "dessert", choices: [{ cat: "fromages" }, { cat: "desserts" }] },
    ],
    GOURMANDS.map((g) => ({ item: g.item, surcharge: g.surcharge, replacesStep: 3 }))),
  setMenu("enfant", { name: "Le Menu Enfant", nameEn: "Kids menu", kind: "enfant", maxAge: 12, position: 3,
    description: "Pour les moins de 12 ans : les plats de la carte en portions adaptées" },
    [
      { label: "Avec entrée", dineIn: 19, takeaway: null, steps: [1, 2, 3] },
      { label: "Sans entrée", dineIn: 15, takeaway: null, steps: [2, 3] },
    ],
    [
      { label: "Entrée", labelEn: "Starter", course: "entree", choices: [{ item: "charcuterie_enfant", label: "Charcuterie" }, { item: "saumon_fume", size: "enfant", label: "Saumon fumé" }] },
      { label: "Plat", labelEn: "Main course", course: "plat", choices: [
        { item: "volaille", size: "enfant", label: "Volaille aux morilles" }, { item: "truite", size: "enfant", label: "Pavé de truite à la bisque" },
        { item: "grenouilles", size: "enfant", label: "Grenouilles en persillade" }, { item: "vegetarienne", size: "enfant", label: "Assiette végétarienne" },
      ] },
      { label: "Dessert", labelEn: "Dessert", course: "dessert", choices: [
        { item: "faisselle", size: "enfant", label: "Fromage blanc" }, { item: "glace_haribo", label: "Glace Haribo" },
        { item: "douceur_chocolat", size: "enfant", label: "Moelleux au chocolat et chantilly" },
      ] },
    ]),
  setMenu("formule_pd_2026-12-02", { name: "Formule Plat + Dessert", kind: "formule_suggestion", weeklySpecial: WS_CURRENT, services: ["midi"], position: 10 },
    [{ label: "Formule", dineIn: 19, takeaway: 17 }],
    [
      { label: "Plat", course: "plat", choices: [{ item: "lasagne" }, { item: "beignet_poisson" }] },
      { label: "Dessert", course: "dessert", choices: [{ item: "mousse_chocolat" }] },
    ]),
  setMenu("formule_epd_2026-12-02", { name: "Formule Entrée + Plat + Dessert", kind: "formule_suggestion", weeklySpecial: WS_CURRENT, services: ["midi"], position: 11 },
    [{ label: "Formule", dineIn: 25, takeaway: 23 }],
    [
      { label: "Entrée", course: "entree", choices: [{ item: "galantine_lapin" }] },
      { label: "Plat", course: "plat", choices: [{ item: "lasagne" }, { item: "beignet_poisson" }] },
      { label: "Dessert", course: "dessert", choices: [{ item: "mousse_chocolat" }] },
    ]),
];

// ---------------------------------------------------------------- Suggestions de la semaine
const weeklySpecials: WeeklySpecial[] = [
  {
    id: WS_CURRENT, title: "Suggestions du 02 au 04 décembre", validFrom: "2026-12-02", validTo: "2026-12-04",
    services: ["midi"], excludePublicHolidays: true, status: "publiee", publishedAt: "2026-11-30T16:00:00+01:00",
    items: [
      { key: "galantine_lapin", course: "entree" as Course, sp: 7, em: 6 },
      { key: "lasagne", course: "plat" as Course, sp: 16, em: 14 },
      { key: "beignet_poisson", course: "plat" as Course, sp: 16, em: 14 },
      { key: "mousse_chocolat", course: "dessert" as Course, sp: 6, em: 5 },
    ].map((s, i) => ({
      id: sid(`wsi:2026-12-02:${s.key}`), menuItemId: ITEM[s.key], course: s.course,
      priceSurPlaceCents: c(s.sp), priceEmporterCents: c(s.em), position: i + 1,
    })),
  },
];

// 8 semaines passées (démo) : du mercredi au vendredi midi, statut « expirée »
const PAST_WEEKS: { from: string; to: string; dishes: [course: Course, name: string, sp: number, em: number, allergens: AllergenCode[]][] }[] = [
  { from: "2026-10-07", to: "2026-10-09", dishes: [["entree", "Velouté de potimarron", 7, 6, ["lait"]], ["plat", "Parmentier de canard", 16, 14, ["lait"]], ["plat", "Quenelle de brochet sauce Nantua", 16, 14, ["poissons", "crustaces", "gluten", "oeufs", "lait"]], ["dessert", "Crème caramel", 6, 5, ["oeufs", "lait"]]] },
  { from: "2026-10-14", to: "2026-10-16", dishes: [["entree", "Œuf en meurette", 7, 6, ["oeufs", "sulfites", "gluten"]], ["plat", "Joue de porc confite au cidre", 16, 14, ["sulfites"]], ["plat", "Filet de carpe de la Dombes, beurre blanc", 16, 14, ["poissons", "lait"]], ["dessert", "Riz au lait vanille", 6, 5, ["lait"]]] },
  { from: "2026-10-21", to: "2026-10-23", dishes: [["entree", "Pâté en croûte maison", 7, 6, ["gluten", "oeufs"]], ["plat", "Andouillette à la moutarde", 16, 14, ["moutarde", "sulfites"]], ["plat", "Risotto aux champignons des bois", 16, 14, ["lait"]], ["dessert", "Tarte aux pralines", 6, 5, ["gluten", "lait", "fruits_coque"]]] },
  { from: "2026-10-28", to: "2026-10-30", dishes: [["entree", "Salade lyonnaise", 7, 6, ["oeufs", "gluten", "moutarde"]], ["plat", "Blanquette de dinde", 16, 14, ["lait"]], ["plat", "Gratin de ravioles et poulet", 16, 14, ["gluten", "lait", "oeufs"]], ["dessert", "Pomme au four", 6, 5, ["lait"]]] },
  { from: "2026-11-04", to: "2026-11-06", dishes: [["entree", "Terrine de brochet", 7, 6, ["poissons", "oeufs", "lait"]], ["plat", "Bœuf bourguignon", 16, 14, ["sulfites"]], ["plat", "Dos de cabillaud, purée maison", 16, 14, ["poissons", "lait"]], ["dessert", "Île flottante", 6, 5, ["oeufs", "lait"]]] },
  { from: "2026-11-11", to: "2026-11-13", dishes: [["entree", "Cervelle des Canuts et crudités", 7, 6, ["lait"]], ["plat", "Saucisson brioché", 16, 14, ["gluten", "oeufs", "lait"]], ["plat", "Tagliatelles au saumon", 16, 14, ["poissons", "gluten", "oeufs", "lait"]], ["dessert", "Fromage blanc au coulis", 6, 5, ["lait"]]] },
  { from: "2026-11-18", to: "2026-11-20", dishes: [["entree", "Soupe à l'oignon gratinée", 7, 6, ["gluten", "lait"]], ["plat", "Poule au pot", 16, 14, ["celeri"]], ["plat", "Gratin de crozets au reblochon", 16, 14, ["gluten", "lait"]], ["dessert", "Tarte au citron", 6, 5, ["gluten", "oeufs", "lait"]]] },
  { from: "2026-11-25", to: "2026-11-27", dishes: [["entree", "Rillettes de carpe maison", 7, 6, ["poissons"]], ["plat", "Tête de veau sauce gribiche", 16, 14, ["oeufs", "moutarde"]], ["plat", "Lieu jaune, beurre blanc", 16, 14, ["poissons", "lait"]], ["dessert", "Poire Belle-Hélène", 6, 5, ["lait", "soja"]]] },
];
for (const w of PAST_WEEKS) {
  const wsId = sid(`ws:${w.from}`);
  const wsItems: WeeklySpecial["items"] = [];
  w.dishes.forEach(([course, name, sp, em, allergens], i) => {
    const key = `sugg:${w.from}:${i}`;
    item({ key, cat: "suggestions", kind: "suggestion", name, allergens, services: ["midi"] });
    wsItems.push({ id: sid(`wsi:${w.from}:${i}`), menuItemId: ITEM[key], course, priceSurPlaceCents: c(sp), priceEmporterCents: c(em), position: i + 1 });
  });
  const [y, m, d] = w.from.split("-");
  const [, m2, d2] = w.to.split("-");
  const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(new Date(`${w.from}T12:00:00`));
  weeklySpecials.push({
    id: wsId, title: `Suggestions du ${d}${m2 !== m ? `/${m}` : ""} au ${d2} ${monthName}`, validFrom: w.from, validTo: w.to,
    services: ["midi"], excludePublicHolidays: true, status: "expiree", publishedAt: `${y}-${m}-${String(Number(d) - 2).padStart(2, "0")}T16:00:00+02:00`,
    items: wsItems,
  });
}

export const CARTE: CarteData = {
  vatProfiles, categories, suppliers, ingredients, retailProducts, recipes, items, setMenus, weeklySpecials,
};

export const KEYS = { CAT, VAT, SUP, ING, RET, REC, ITEM, WS_CURRENT };
