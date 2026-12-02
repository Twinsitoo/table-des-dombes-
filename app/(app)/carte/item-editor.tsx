"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Wand2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ALLERGENS, type AllergenCode } from "@/lib/constants/allergens";
import { centsToInput, parseEuros, SIZE_LABELS } from "@/lib/carte/labels";
import { formatCents, formatPercent } from "@/lib/format";
import type { ConsumptionMode, Service } from "@/lib/carte/types";
import type { PriceInput } from "@/lib/data/carte";
import { cn } from "@/lib/utils";
import { saveItem } from "./actions";
import type { ArticleRow } from "./articles-view";

export function ItemEditor({
  row,
  takeawayRuleCents,
  showCosts,
  onClose,
}: {
  row: ArticleRow;
  takeawayRuleCents: number;
  showCosts: boolean;
  onClose: () => void;
}) {
  const { item } = row;
  const router = useRouter();
  const byWeight = item.kind === "vente_poids";
  const [name, setName] = React.useState(item.name);
  const [description, setDescription] = React.useState(item.description ?? "");
  const [services, setServices] = React.useState<Service[]>(item.services);
  const [takeaway, setTakeaway] = React.useState(item.takeawayAvailable);
  const [excluded, setExcluded] = React.useState(item.excludedFromSetMenus);
  const [toConfirm, setToConfirm] = React.useState(item.priceToConfirm);
  const [allergens, setAllergens] = React.useState<AllergenCode[]>(item.allergens);
  const priceOf = (sizeId: string | null, mode: ConsumptionMode) => item.prices.find((p) => p.sizeId === sizeId && p.mode === mode)?.priceCents ?? null;
  const [prices, setPrices] = React.useState(() =>
    row.sizes.map((s) => ({
      sizeId: s.sizeId,
      label: s.sizeLabel || SIZE_LABELS[s.sizeCode],
      sp: centsToInput(priceOf(s.sizeId, byWeight ? "au_kilo" : "sur_place")),
      em: centsToInput(priceOf(s.sizeId, "emporter")),
      costCents: s.costCents,
    })),
  );
  const [pending, startTransition] = React.useTransition();

  function applyRule() {
    setTakeaway(true);
    setPrices((ps) => ps.map((p) => {
      const sp = parseEuros(p.sp);
      return sp != null && !Number.isNaN(sp) ? { ...p, em: centsToInput(Math.max(0, sp - takeawayRuleCents)) } : p;
    }));
  }

  function submit() {
    const payload: PriceInput[] = [];
    for (const p of prices) {
      const sp = parseEuros(p.sp);
      const em = takeaway ? parseEuros(p.em) : null;
      if (Number.isNaN(sp) || Number.isNaN(em)) return toast.error(`Prix invalide (${p.label})`);
      const curSp = priceOf(p.sizeId, byWeight ? "au_kilo" : "sur_place");
      const curEm = priceOf(p.sizeId, "emporter");
      if (sp !== curSp) payload.push({ sizeId: p.sizeId, mode: byWeight ? "au_kilo" : "sur_place", priceCents: sp });
      if (!byWeight && em !== curEm) payload.push({ sizeId: p.sizeId, mode: "emporter", priceCents: em });
    }
    if (!services.length) return toast.error("Choisissez au moins un service");
    startTransition(async () => {
      const res = await saveItem(
        item.id,
        {
          name, description: description.trim() || null, services, takeawayAvailable: byWeight ? true : takeaway,
          excludedFromSetMenus: excluded, priceToConfirm: toConfirm, allergens,
        },
        payload.length ? payload : undefined,
      );
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Article enregistré");
      router.refresh();
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{item.name}</DialogTitle>
          <DialogDescription>
            Les changements de prix sont historisés et se reflètent immédiatement sur la carte digitale et la prise de commande.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="it-name">Nom</Label>
            <Input id="it-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="it-desc">Description</Label>
            <Textarea id="it-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          <div className="rounded-xl border border-glass-border p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-medium">Prix {byWeight ? "au kilo" : "TTC"}</p>
              {!byWeight && (
                <Button type="button" variant="outline" size="sm" onClick={applyRule}>
                  <Wand2 /> Emporter = sur place − {formatCents(takeawayRuleCents)}
                </Button>
              )}
            </div>
            <div className="grid gap-2">
              <div className="grid grid-cols-[1fr_6rem_6rem] gap-2 text-xs text-muted-foreground sm:grid-cols-[1fr_7rem_7rem_7rem]">
                <span>Taille</span>
                <span>{byWeight ? "€/kg" : "Sur place"}</span>
                <span className={cn(byWeight && "invisible", "text-brand")}>À emporter</span>
                {showCosts && <span className="hidden sm:block">Food cost</span>}
              </div>
              {prices.map((p, i) => {
                const sp = parseEuros(p.sp);
                const fc = showCosts && p.costCents != null && sp ? p.costCents / (sp / 1.1) : null;
                return (
                  <div key={p.sizeId ?? "unique"} className="grid grid-cols-[1fr_6rem_6rem] items-center gap-2 sm:grid-cols-[1fr_7rem_7rem_7rem]">
                    <span className="text-sm">{p.label}</span>
                    <Input inputMode="decimal" value={p.sp} placeholder="—" onChange={(e) => setPrices((ps) => ps.map((x, j) => (j === i ? { ...x, sp: e.target.value } : x)))} className="tabular" />
                    {byWeight ? <span /> : (
                      <Input inputMode="decimal" value={takeaway ? p.em : ""} disabled={!takeaway} placeholder={takeaway ? "—" : "non"} onChange={(e) => setPrices((ps) => ps.map((x, j) => (j === i ? { ...x, em: e.target.value } : x)))} className="tabular text-brand" />
                    )}
                    {showCosts && (
                      <span className="hidden text-sm tabular sm:block" title="Estimation TVA 10 %">
                        {fc != null ? formatPercent(fc) : "—"}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
              {!byWeight && <Toggle label="Proposé à emporter" checked={takeaway} onChange={setTakeaway} />}
              <Toggle label="Prix à confirmer" checked={toConfirm} onChange={setToConfirm} />
              <Toggle label="Exclu des menus" checked={excluded} onChange={setExcluded} />
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium">Services</p>
            <div className="flex gap-2">
              {(["midi", "soir"] as Service[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setServices((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))}
                  className={cn("rounded-lg border px-3 py-1.5 text-sm capitalize", services.includes(s) ? "border-brand/40 bg-brand/15" : "border-glass-border text-muted-foreground")}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium">Allergènes (règlement INCO — 14 allergènes)</p>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const on = allergens.includes(a.code);
                return (
                  <button
                    key={a.code}
                    type="button"
                    onClick={() => setAllergens((cur) => (on ? cur.filter((x) => x !== a.code) : [...cur, a.code]))}
                    className={cn("rounded-md border px-2 py-1 text-xs", on ? "border-warn/40 bg-warn/15 text-warn" : "border-glass-border text-muted-foreground")}
                  >
                    {a.fr}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={submit} disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <Switch checked={checked} onCheckedChange={onChange} size="sm" />
      {label}
    </label>
  );
}
