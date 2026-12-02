/** Les 14 allergènes à déclaration obligatoire (règlement INCO UE 1169/2011, annexe II). */
export const ALLERGENS = [
  { code: "gluten", fr: "Gluten", en: "Gluten", short: "GL" },
  { code: "crustaces", fr: "Crustacés", en: "Crustaceans", short: "CR" },
  { code: "oeufs", fr: "Œufs", en: "Eggs", short: "OE" },
  { code: "poissons", fr: "Poissons", en: "Fish", short: "PO" },
  { code: "arachides", fr: "Arachides", en: "Peanuts", short: "AR" },
  { code: "soja", fr: "Soja", en: "Soy", short: "SO" },
  { code: "lait", fr: "Lait", en: "Milk", short: "LA" },
  { code: "fruits_coque", fr: "Fruits à coque", en: "Tree nuts", short: "FC" },
  { code: "celeri", fr: "Céleri", en: "Celery", short: "CE" },
  { code: "moutarde", fr: "Moutarde", en: "Mustard", short: "MO" },
  { code: "sesame", fr: "Sésame", en: "Sesame", short: "SE" },
  { code: "sulfites", fr: "Sulfites", en: "Sulphites", short: "SU" },
  { code: "lupin", fr: "Lupin", en: "Lupin", short: "LU" },
  { code: "mollusques", fr: "Mollusques", en: "Molluscs", short: "ML" },
] as const;

export type AllergenCode = (typeof ALLERGENS)[number]["code"];

export const ALLERGEN_BY_CODE = Object.fromEntries(ALLERGENS.map((a) => [a.code, a])) as Record<
  AllergenCode,
  (typeof ALLERGENS)[number]
>;
