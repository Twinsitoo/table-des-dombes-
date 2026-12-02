import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getCarte, getCarteSettings } from "@/lib/data/carte";
import { Simulator } from "./simulator";

export const metadata = { title: "Carte — simulateur de hausse" };

export default async function SimulateurPage() {
  const user = await requireUser("carte");
  if (user.role !== "gerant" && user.role !== "chef") redirect("/carte");
  const [carte, settings] = await Promise.all([getCarte(), getCarteSettings()]);
  return <Simulator carte={carte} foodCostTarget={settings.foodCostTarget} />;
}
