import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getCarte, getCarteSettings } from "@/lib/data/carte";
import type { CarteData } from "@/lib/carte/types";
import { RecipeEditor } from "./recipe-editor";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const carte = await getCarte();
  return { title: `Fiche — ${carte.recipes.find((r) => r.id === id)?.name ?? "introuvable"}` };
}

export default async function FichePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser("carte");
  if (user.role === "serveur") redirect("/carte");
  const [carte, settings] = await Promise.all([getCarte(), getCarteSettings()]);
  const recipe = carte.recipes.find((r) => r.id === id);
  if (!recipe) notFound();
  const showCosts = user.role === "gerant" || user.role === "chef";

  // Sans droit financier : on ne transmet pas les prix d'achat au navigateur.
  const data: CarteData = showCosts
    ? carte
    : {
        ...carte,
        ingredients: carte.ingredients.map((i) => ({ ...i, priceCentsPerUnit: 0 })),
        retailProducts: carte.retailProducts.map((p) => ({ ...p, purchasePriceCents: 0 })),
      };

  return (
    <RecipeEditor
      recipeId={recipe.id}
      carte={data}
      foodCostTarget={settings.foodCostTarget}
      showCosts={showCosts}
      canEdit={user.role === "gerant" || user.role === "chef"}
    />
  );
}
