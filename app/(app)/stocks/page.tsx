import { PageHeader } from "@/components/data/page-header";
import { QuickBar } from "@/components/actions/quick-bar";
import { getOrderTodos } from "@/lib/data/today-actions";
import { aiEnabled } from "@/lib/ai/draft";
import { requireUser } from "@/lib/auth/session";
import { getStocks } from "@/lib/data/stocks";
import { getPreorders } from "@/lib/data/emporter";
import { getCarte } from "@/lib/data/carte";
import { parisParts } from "@/lib/menu/service";
import { dlcSoon, preorderNeeds, stockItems, suggestOrders } from "@/lib/stocks/engine";
import { StocksView, type StocksTab } from "./stocks-view";

export const metadata = { title: "Stocks & achats" };
export const dynamic = "force-dynamic";

const TABS: StocksTab[] = ["stock", "commandes", "receptions", "pertes", "inventaire", "fournisseurs"];

export default async function StocksPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const user = await requireUser("stocks");
  const { onglet } = await searchParams;
  const [data, preorders, carte] = await Promise.all([getStocks(), getPreorders(), getCarte()]);
  const today = parisParts(new Date()).date;
  const items = stockItems(data.carte);
  const needs = preorderNeeds(carte, preorders, today);
  const suggestions = suggestOrders(items, data.carte.suppliers, needs, data.orders, today);
  const showCosts = user.role !== "commis";

  return (
    <>
      <PageHeader
        eyebrow="Ma carte"
        title="Stocks & fournisseurs"
        description="Niveaux, commandes, réceptions et inventaires."
      />
      <QuickBar data={["gerant","manager","chef"].includes(user.role) ? { orders: await getOrderTodos(), ai: aiEnabled() } : {}} />
      <StocksView
        initialTab={TABS.includes(onglet as StocksTab) ? (onglet as StocksTab) : user.role === "commis" ? "receptions" : "stock"}
        role={user.role}
        showCosts={showCosts}
        today={today}
        items={items}
        suppliers={data.carte.suppliers}
        orders={data.orders}
        receipts={data.receipts}
        waste={data.waste}
        inventories={data.inventories}
        prices={showCosts ? data.prices : []}
        suggestions={showCosts ? suggestions : []}
        needs={needs
          .map((n) => { const it = items.find((i) => i.id === n.ingredientId); return { ...n, label: it?.name ?? "?", value: n.quantity * (it?.unitCostCents ?? 0) }; })
          .sort((a, b) => b.value - a.value)
          .slice(0, 3)}
        dlc={dlcSoon(data.receipts, today)}
      />
    </>
  );
}
