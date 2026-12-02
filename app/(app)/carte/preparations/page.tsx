import { loadRecipeRows } from "../fiches-techniques/load";
import { RecipeList } from "../fiches-techniques/recipe-list";

export const metadata = { title: "Carte — préparations de base" };

export default async function PreparationsPage() {
  const { rows, showCosts } = await loadRecipeRows(true);
  return <RecipeList rows={rows} showCosts={showCosts} base />;
}
