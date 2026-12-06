import type { Metadata } from "next";
import { PageHeader } from "@/components/data/page-header";
import { requireUser } from "@/lib/auth/session";
import { getCarte, getCarteSettings } from "@/lib/data/carte";
import { getServiceCalendar } from "@/lib/data/calendar";
import { getActivityFeed, getAlerts, getSalesHistory, getStockValue } from "@/lib/data/dashboard";
import { getCaveValue } from "@/lib/data/cave";
import { getPreorders, getTakeawayOrders } from "@/lib/data/emporter";
import { listReservations } from "@/lib/data/reservations";
import { createCostEngine } from "@/lib/carte/costing";
import {
  CHANNELS, HEATMAP_HOURS, dailySeries, delta, heatmap, menuEngineering, mondayOf, monthlySeries, salesByLabel, summarize, topItems,
  type DailySales, type PeriodSummary,
} from "@/lib/dashboard/engine";
import { addDaysIso, isClosed, isoWeekday, parisParts, periodFor, type ServiceCalendar } from "@/lib/menu/service";
import { getTodayActions } from "@/lib/data/today-actions";
import { DashboardView, type DashboardData, type Period } from "./dashboard-view";
import { HomeView } from "./home-view";
import { AnalyseTabs } from "./analyse-tabs";

export const metadata: Metadata = { title: "Tableau de bord" };
export const dynamic = "force-dynamic";

/** Places offertes sur une liste de jours (capacité × services ouverts). */
function seatsOffered(cal: ServiceCalendar, days: DailySales[]) {
  let n = 0;
  for (const d of days) for (const s of ["midi", "soir"] as const) {
    const p = periodFor(cal, d.date, s);
    if (p && !isClosed(cal, d.date, s)) n += p.capacityCovers ?? 0;
  }
  return n;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ periode?: string; vue?: string }> }) {
  const user = await requireUser("dashboard");
  const { periode, vue } = await searchParams;
  const period: Period = periode === "semaine" || periode === "annee" ? periode : "mois";
  const now = new Date();
  const today = parisParts(now).date;

  const [history, cal, carte, settings, feed, alerts, stockValue, resas, takeaway, preorders, caveValue] = await Promise.all([
    getSalesHistory(addDaysIso(today, -400), today), getServiceCalendar(), getCarte(), getCarteSettings(), getActivityFeed(), getAlerts(),
    getStockValue(), listReservations(today, today), getTakeawayOrders(), getPreorders(), getCaveValue(),
  ]);
  const { days, sales } = history;
  const range = (from: string, to: string) => days.filter((d) => d.date >= from && d.date <= to);

  // --- Chiffre d'affaires jour / semaine / mois (à date, comparé à la période précédente équivalente)
  const monday = mondayOf(today);
  const monthStart = `${today.slice(0, 7)}-01`;
  const todayRow = days.find((d) => d.date === today);
  const lastWeekSame = days.find((d) => d.date === addDaysIso(today, -7));
  // Les comparaisons s’arrêtent au dernier jour complet (la journée en cours fausserait les variations)
  const last = todayRow?.partial ? addDaysIso(today, -1) : today;
  const cmp = (from: string, to: string) => (to < from ? null : summarize(range(from, to)).totalCents);
  const revenue = {
    day: summarize(todayRow ? [todayRow] : []),
    dayPrev: summarize(lastWeekSame ? [lastWeekSame] : []),
    week: summarize(range(monday, today)),
    weekCmp: cmp(monday, last),
    weekPrev: cmp(addDaysIso(monday, -7), addDaysIso(last, -7)),
    month: summarize(range(monthStart, today)),
    monthCmp: last.startsWith(today.slice(0, 7)) ? cmp(monthStart, last) : null,
    // Mois précédent décalé de 4 semaines : mêmes jours de la semaine (fermetures alignées)
    monthPrev: cmp(addDaysIso(monthStart, -28), addDaysIso(last, -28)),
    monthLastYear: cmp(addDaysIso(monthStart, -364), addDaysIso(last, -364)),
  };

  // --- Période d'analyse
  const periodFrom = period === "semaine" ? addDaysIso(last, -6) : period === "mois" ? addDaysIso(last, -29) : addDaysIso(last, -364);
  const len = period === "semaine" ? 7 : period === "mois" ? 30 : 365;
  const cur = range(periodFrom, last);
  const prev = range(addDaysIso(periodFrom, -len), addDaysIso(periodFrom, -1));
  const s = summarize(cur);
  const p = summarize(prev);
  const periodSales = sales.filter((x) => x.date >= periodFrom && x.date <= last);
  const menuCovers = periodSales.filter((x) => x.setMenuId && !x.label.startsWith("Supplément")).reduce((n, x) => n + x.quantity, 0);
  const prevMenuCovers = sales.filter((x) => x.date >= addDaysIso(periodFrom, -len) && x.date < periodFrom && x.setMenuId && !x.label.startsWith("Supplément")).reduce((n, x) => n + x.quantity, 0);
  const occ = s.covers / Math.max(1, seatsOffered(cal, cur));
  const occPrev = p.covers / Math.max(1, seatsOffered(cal, prev));

  // --- Menu engineering : plats à la carte de la période
  const engine = createCostEngine(carte, { globalFoodCostTarget: settings.foodCostTarget });
  const catCourse = new Map(carte.categories.map((c) => [c.id, c.course]));
  const itemById = new Map(carte.items.map((i) => [i.id, i]));
  const engRows = topItems(periodSales, 200)
    .map((t) => {
      const it = itemById.get(t.id);
      const course = it ? catCourse.get(it.categoryId) : null;
      const cost = engine.itemUnitCost(t.id);
      const unitHt = t.revenueCents / t.quantity / 1.1;
      return it && course && course !== "boisson" && cost != null ? { id: t.id, label: t.label, quantity: t.quantity, unitMarginCents: Math.round(unitHt - cost), course } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x != null && x.course === "plat");
  const eng = menuEngineering(engRows);

  // --- Suggestions du chef, semaine par semaine
  const specials = [...carte.weeklySpecials].filter((w) => w.validFrom <= today).sort((a, b) => a.validFrom.localeCompare(b.validFrom)).slice(-9);
  const suggestions = specials.map((w) => {
    const ids = new Set(w.items.map((i) => i.menuItemId));
    const inWeek = sales.filter((x) => x.date >= w.validFrom && x.date <= w.validTo);
    const direct = inWeek.filter((x) => x.menuItemId && ids.has(x.menuItemId) && !x.setMenuId);
    const formules = inWeek.filter((x) => x.setMenuId && carte.setMenus.find((m) => m.id === x.setMenuId)?.weeklySpecialId === w.id && !x.label.startsWith("Supplément"));
    const midiCovers = range(w.validFrom, w.validTo).reduce((n, d) => n + d.coversMidi, 0);
    const best = [...ids].map((id) => ({ id, q: direct.filter((x) => x.menuItemId === id).reduce((n, x) => n + x.quantity, 0) })).sort((a, b) => b.q - a.q)[0];
    return {
      key: w.validFrom,
      label: `${w.validFrom.slice(8)}/${w.validFrom.slice(5, 7)}`,
      title: w.title,
      dishes: direct.reduce((n, x) => n + x.quantity, 0),
      formules: formules.reduce((n, x) => n + x.quantity, 0),
      revenueCents: [...direct, ...formules].reduce((n, x) => n + x.revenueCents, 0),
      takeRate: midiCovers ? (direct.filter((x) => carte.weeklySpecials.find((ws) => ws.id === w.id)?.items.find((i) => i.menuItemId === x.menuItemId)?.course === "plat").reduce((n, x) => n + x.quantity, 0) + formules.reduce((n, x) => n + x.quantity, 0)) / midiCovers : 0,
      best: best ? (itemById.get(best.id)?.name ?? "") : "",
      current: w.validFrom <= today && w.validTo >= today,
    };
  });

  // --- Fréquentation (8 dernières semaines)
  const heatFrom = addDaysIso(today, -55);
  const hm = heatmap(
    history.hourly.filter((x) => x.date >= heatFrom).map((x) => ({ weekday: isoWeekday(x.date), hour: x.hour, covers: x.covers })),
    8,
  );

  // --- Exploitation du jour
  const live = resas.filter((r) => r.status !== "annulee" && r.status !== "no_show");
  const todaysTakeaway = takeaway.filter((o) => o.businessDate === today && o.takeawayStatus !== "annulee");
  const toPrepare = preorders.filter((x) => (x.status === "recue" || x.status === "confirmee" || x.status === "en_production") && x.pickupDate >= today);

  const compact = (x: PeriodSummary) => ({
    totalCents: x.totalCents, byChannel: x.byChannel, covers: x.covers, coversMidi: x.coversMidi, coversSoir: x.coversSoir,
    avgFoodCents: x.avgFoodCents, avgDrinksCents: x.avgDrinksCents, avgTicketCents: x.avgTicketCents, foodCostPct: x.foodCostPct,
    laborPct: x.laborPct, grossMarginCents: x.grossMarginCents, offeredCents: x.offeredCents,
  });

  const data: DashboardData = {
    today,
    period,
    revenue: {
      day: { cents: revenue.day.totalCents, byChannel: revenue.day.byChannel, delta: todayRow?.partial ? null : delta(revenue.day.totalCents, revenue.dayPrev.totalCents), partial: !!todayRow?.partial, covers: revenue.day.covers },
      week: { cents: revenue.week.totalCents, byChannel: revenue.week.byChannel, delta: delta(revenue.weekCmp, revenue.weekPrev), covers: revenue.week.covers },
      month: { cents: revenue.month.totalCents, byChannel: revenue.month.byChannel, delta: delta(revenue.monthCmp, revenue.monthPrev), deltaYear: delta(revenue.monthCmp, revenue.monthLastYear), covers: revenue.month.covers },
    },
    current: { ...compact(s), menuShare: s.covers ? menuCovers / s.covers : null, occupancy: occ },
    previous: { ...compact(p), menuShare: p.covers ? prevMenuCovers / p.covers : null, occupancy: occPrev },
    foodCostTarget: settings.foodCostTarget,
    laborTarget: 0.35,
    today_: {
      reservations: live.length,
      reservationCovers: live.reduce((n, r) => n + r.partySize, 0),
      pendingReservations: resas.filter((r) => r.status === "en_attente").length,
      takeaway: todaysTakeaway.length,
      takeawayCents: todaysTakeaway.reduce((n, o) => n + o.totalCents, 0),
      preorderKg: toPrepare.reduce((n, x) => n + x.quantityG, 0) / 1000,
      preorderDetail: [...new Set(toPrepare.map((x) => x.itemName))].map((name) => ({ name, kg: toPrepare.filter((x) => x.itemName === name).reduce((n, x) => n + x.quantityG, 0) / 1000 })),
      stockValueCents: stockValue,
      caveValueCents: caveValue,
    },
    daily: dailySeries(range(addDaysIso(today, -29), today)),
    monthly: monthlySeries(days, today.slice(0, 7), 12),
    channels: CHANNELS,
    top: topItems(periodSales, 10).map((t) => ({ label: t.label, quantity: t.quantity, revenueCents: t.revenueCents })),
    menus: salesByLabel(periodSales, (x) => !!x.setMenuId && !x.label.startsWith("Supplément") && !/^Formule/.test(x.label)),
    supplements: salesByLabel(periodSales, (x) => x.label.startsWith("Supplément")).map((x) => ({ ...x, label: x.label.replace(/^Supplément\s*/, "") })),
    suggestions,
    engineering: { ...eng, rows: eng.rows.map((r) => ({ label: r.label, quantity: r.quantity, unitMarginCents: r.unitMarginCents, share: r.share, cls: r.cls })) },
    heatmap: { ...hm, hours: HEATMAP_HOURS },
    payments: Object.entries(s.payments).map(([k, v]) => ({ method: k, cents: v ?? 0 })).sort((a, b) => b.cents - a.cents),
    feed,
    alerts,
  };

  if (vue !== "analyse") {
    const last30 = summarize(range(addDaysIso(last, -29), last));
    const actions = await getTodayActions();
    return (
      <HomeView
        data={{
          firstName: user.demo ? "Laurent" : (user.fullName.split(" ")[0] ?? ""),
          role: user.role,
          today,
          kpis: {
            dayCents: data.revenue.day.cents, dayPartial: data.revenue.day.partial, dayDelta: data.revenue.day.delta,
            tonightCovers: data.today_.reservationCovers, tonightResas: data.today_.reservations,
            monthCents: data.revenue.month.cents, monthDelta: data.revenue.month.delta,
            foodCost: last30.foodCostPct, foodCostTarget: settings.foodCostTarget,
            takeaway: data.today_.takeaway, takeawayCents: data.today_.takeawayCents,
          },
          daily: data.daily.map((x) => ({ key: x.key, total: x.total })),
          top: topItems(sales.filter((x) => x.date >= addDaysIso(last, -29) && x.date <= last && !x.label.startsWith("Supplément")), 5)
            .map((t) => ({ label: t.label, quantity: t.quantity, revenueCents: t.revenueCents })),
          actions,
        }}
      />
    );
  }

  return (
    <>
      <PageHeader eyebrow="Pilotage" title="Analyse détaillée" actions={<AnalyseTabs />} />
      <DashboardView data={data} />
    </>
  );
}
