import { requireUser } from "@/lib/auth/session";
import { getKitchenBoard } from "@/lib/data/salle";
import { KitchenView } from "./kitchen-view";

export const metadata = { title: "Cuisine" };
export const dynamic = "force-dynamic";

export default async function CuisinePage() {
  await requireUser("cuisine");
  const board = await getKitchenBoard();
  return <KitchenView board={board} realtime={Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL)} />;
}
