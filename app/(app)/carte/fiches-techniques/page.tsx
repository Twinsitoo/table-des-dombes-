import { loadRecipeRows } from "./load";
import { RecipeList } from "./recipe-list";

export const metadata = { title: "Carte — fiches techniques" };

export default async function FichesPage() {
  const { rows, showCosts } = await loadRecipeRows(false);
  return <RecipeList rows={rows} showCosts={showCosts} base={false} />;
}
