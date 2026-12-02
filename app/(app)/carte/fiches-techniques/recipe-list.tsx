"use client";

import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/data/data-table";
import { GlassCard } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { STATION_LABELS, UNIT_LABELS } from "@/lib/carte/labels";
import { formatCents, formatPercent } from "@/lib/format";
import type { Station, Unit } from "@/lib/carte/types";
import { cn } from "@/lib/utils";

export interface RecipeListRow {
  id: string;
  name: string;
  station: Station;
  yieldLabel: string;
  yieldUnit: Unit;
  lines: number;
  unitCostCents: number | null;
  items: string[];
  usedIn: string[];
  foodCostPct: number | null;
  overTarget: boolean;
}

export function RecipeList({ rows, showCosts, base }: { rows: RecipeListRow[]; showCosts: boolean; base: boolean }) {
  const router = useRouter();
  const columns: Column<RecipeListRow>[] = [
    {
      key: "name",
      header: base ? "Préparation" : "Fiche technique",
      sortable: true,
      cell: (r) => (
        <div>
          <p className="font-medium">{r.name}</p>
          <p className="text-xs text-muted-foreground">
            {base ? (r.usedIn.length ? `Utilisée dans : ${r.usedIn.join(", ")}` : "Non utilisée") : r.items.join(", ") || "Aucun article lié"}
          </p>
        </div>
      ),
      value: (r) => `${r.name} ${r.items.join(" ")} ${r.usedIn.join(" ")}`,
    },
    {
      key: "station",
      header: "Poste",
      sortable: true,
      hideBelow: "md",
      value: (r) => STATION_LABELS[r.station],
      cell: (r) => <StatusBadge label={STATION_LABELS[r.station]} tone={r.station === "patisserie" ? "emporter" : r.station === "froid" ? "salle" : "cuisine"} dot={false} />,
    },
    { key: "yield", header: "Rendement", hideBelow: "sm", value: (r) => r.yieldLabel, cell: (r) => <span className="tabular">{r.yieldLabel}</span> },
    { key: "lines", header: "Lignes", align: "right", hideBelow: "lg", sortable: true, value: (r) => r.lines },
  ];
  if (showCosts) {
    columns.push({
      key: "cost",
      header: base ? "Coût / unité" : "Coût portion",
      align: "right",
      sortable: true,
      value: (r) => r.unitCostCents,
      cell: (r) => (
        <span className="tabular">
          {formatCents(r.unitCostCents == null ? null : Math.round(r.unitCostCents))}
          {base && <span className="text-xs text-muted-foreground"> /{UNIT_LABELS[r.yieldUnit]}</span>}
        </span>
      ),
    });
    if (!base) {
      columns.push({
        key: "fc",
        header: "Food cost",
        align: "right",
        sortable: true,
        value: (r) => r.foodCostPct,
        cell: (r) =>
          r.foodCostPct == null ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium tabular", r.overTarget ? "bg-alert/15 text-alert" : "bg-ok/12 text-ok")}>
              {formatPercent(r.foodCostPct)}
            </span>
          ),
      });
    }
  }
  return (
    <GlassCard padding="md">
      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.id}
        onRowClick={(r) => router.push(`/carte/fiches-techniques/${r.id}`)}
        searchPlaceholder={base ? "Rechercher une préparation…" : "Rechercher une fiche…"}
        initialSort={showCosts && !base ? { key: "fc", dir: "desc" } : { key: "name", dir: "asc" }}
        pageSize={25}
      />
    </GlassCard>
  );
}
