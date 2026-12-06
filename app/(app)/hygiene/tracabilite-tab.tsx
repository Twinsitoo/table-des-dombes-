"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Droplets, Flame, Plus, Printer, Snowflake, Tag, X } from "lucide-react";
import { GlassCard, GlassCardHeader } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ALLERGENS, ALLERGEN_BY_CODE, type AllergenCode } from "@/lib/constants/allergens";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  BATCH_KINDS, BATCH_STATUS, LABEL_STORAGE, OPENED_SHELF_DAYS, addDays, coolingOk, dlcState, formatC, oilStatus,
  type BatchKind, type ProductionBatch, type ProductionLabel,
} from "@/lib/hygiene/engine";
import { cn } from "@/lib/utils";
import { batchAction, batchCheckAction, finishBatchAction, labelAction, oilAction } from "./actions";
import type { HygieneProps } from "./hygiene-view";

const parisDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
const parseNum = (s: string) => {
  const n = Number(s.replace(",", ".").replace("−", "-").trim());
  return s.trim() === "" || Number.isNaN(n) ? null : n;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Impression d’une étiquette 60 × 40 mm (imprimante thermique ou A4 découpé). */
export function printLabel(l: Pick<ProductionLabel, "productName" | "lotNumber" | "producedAt" | "dlc" | "openedAt" | "storage" | "allergens" | "printedBy">) {
  const w = window.open("", "_blank", "width=420,height=360");
  if (!w) return void toast.error("Autorisez les fenêtres surgissantes pour imprimer l’étiquette.");
  const allergens = l.allergens.map((a) => ALLERGEN_BY_CODE[a]?.fr ?? a).join(", ") || "Aucun";
  const opened = l.openedAt ? `<div><b>Ouvert le</b> ${formatDateTime(l.openedAt)} · à consommer sous ${OPENED_SHELF_DAYS} j</div>` : "";
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Étiquette ${esc(l.lotNumber)}</title>
<style>@page{size:60mm 40mm;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif}
.l{width:60mm;height:40mm;padding:2.5mm 3mm;display:flex;flex-direction:column;gap:.6mm;font-size:7.5pt;line-height:1.2;border:1px dashed #999}
h1{font-size:10pt;margin:0 0 .5mm}.dlc{font-size:11pt;font-weight:700;border:1.5px solid #000;padding:.6mm 1.5mm;align-self:flex-start;margin:.5mm 0}
.a{font-weight:700}.f{margin-top:auto;font-size:6pt;color:#333}@media print{.l{border:0}}</style></head>
<body><div class="l"><h1>${esc(l.productName)}</h1><div><b>Lot</b> ${esc(l.lotNumber)} · <b>Fabriqué le</b> ${formatDateTime(l.producedAt)}</div>
<div class="dlc">DLC ${formatDate(l.dlc)}</div>${opened}<div><b>Conservation</b> ${esc(l.storage)}</div><div class="a">Allergènes : ${esc(allergens)}</div>
<div class="f">La Table des Dombes · ${esc(l.printedBy)}</div></div><script>window.onload=()=>{window.print()}</script></body></html>`);
  w.document.close();
}

export function TracabiliteTab(props: HygieneProps) {
  const { batches, today } = props;
  const [creating, setCreating] = React.useState(false);
  const [openBatch, setOpenBatch] = React.useState<ProductionBatch | null>(null);
  const active = batches.filter((b) => b.status === "planifie" || b.status === "en_cours");
  const finished = batches.filter((b) => b.status === "termine" || b.status === "jete").slice(0, 14);
  const current = openBatch ? batches.find((b) => b.id === openBatch.id) ?? openBatch : null;

  const row = (b: ProductionBatch) => {
    const def = BATCH_KINDS[b.kind];
    const dlc = b.dlc ? dlcState(b.dlc, today) : null;
    const nok = b.checks.some((c) => !c.ok);
    return (
      <li key={b.id}>
        <button className="flex w-full flex-wrap items-center gap-3 px-5 py-3 text-left hover:bg-glass" onClick={() => setOpenBatch(b)}>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{b.name}</p>
            <p className="text-xs text-muted-foreground tabular">
              Lot {b.lotNumber} · {b.quantity.toLocaleString("fr-FR")} {b.unit} · {b.plannedFor ? formatDate(b.plannedFor) : "—"}
              {b.forPickupDate ? ` · retraits du ${formatDate(b.forPickupDate)}` : ""}
            </p>
          </div>
          {def.steps.length > 0 && b.status !== "planifie" && <span className="text-xs text-muted-foreground tabular">{b.checks.length} / {def.steps.length} étapes</span>}
          {nok && <StatusBadge label="Écart" tone="alert" />}
          {dlc && b.status === "termine" ? <StatusBadge label={`DLC ${formatDate(b.dlc!)}`} tone={dlc.tone} /> : <StatusBadge label={BATCH_STATUS[b.status].label} tone={BATCH_STATUS[b.status].tone} dot />}
        </button>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-2">
        <GlassCard padding="none">
          <GlassCardHeader
            title="Productions maison en cours"
            description="Fumage du saumon, foie gras, terrines, conserves : étapes contrôlées et lot tracé."
            icon={Flame}
            accent="cuisine"
            action={<Button size="sm" onClick={() => setCreating(true)}><Plus /> Nouveau lot</Button>}
          />
          <ul className="divide-y divide-glass-border/60">
            {active.length === 0 && <li className="px-5 py-6 text-sm text-muted-foreground">Aucune production en cours.</li>}
            {active.map(row)}
          </ul>
        </GlassCard>
        <GlassCard padding="none">
          <GlassCardHeader title="Lots terminés" description="Les plus récents, avec leur DLC" icon={Check} accent="ok" />
          <ul className="max-h-[420px] divide-y divide-glass-border/60 overflow-y-auto">{finished.map(row)}</ul>
        </GlassCard>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <LabelsCard {...props} />
        <OilCard {...props} />
      </div>

      {creating && <BatchCreateDialog today={today} onClose={() => setCreating(false)} />}
      {current && <BatchDialog batch={current} today={today} onClose={() => setOpenBatch(null)} />}
    </div>
  );
}

// ------------------------------------------------------------------ Lots
function BatchCreateDialog({ today, onClose }: { today: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [v, setV] = React.useState({ kind: "fumage_saumon" as BatchKind, name: "", quantity: "", unit: "kg" as ProductionBatch["unit"], plannedFor: today, forPickupDate: "", notes: "" });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Nouveau lot de production</DialogTitle>
          <DialogDescription>Le numéro de lot est attribué automatiquement.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1">
            <Label htmlFor="bt-k">Production</Label>
            <NativeSelect id="bt-k" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as BatchKind })}>
              {(Object.keys(BATCH_KINDS) as BatchKind[]).map((k) => <option key={k} value={k}>{BATCH_KINDS[k].label}</option>)}
            </NativeSelect>
          </div>
          <div className="col-span-2 space-y-1"><Label htmlFor="bt-n">Désignation</Label><Input id="bt-n" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder={BATCH_KINDS[v.kind].label} /></div>
          <div className="space-y-1"><Label htmlFor="bt-q">Quantité</Label><Input id="bt-q" inputMode="decimal" value={v.quantity} onChange={(e) => setV({ ...v, quantity: e.target.value })} /></div>
          <div className="space-y-1">
            <Label htmlFor="bt-u">Unité</Label>
            <NativeSelect id="bt-u" value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value as ProductionBatch["unit"] })}>
              <option value="kg">kg</option><option value="l">litres</option><option value="piece">pièces / bocaux</option><option value="portion">portions</option>
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label htmlFor="bt-d">Date de production</Label><Input id="bt-d" type="date" value={v.plannedFor} onChange={(e) => setV({ ...v, plannedFor: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="bt-p">Pour les retraits du</Label><Input id="bt-p" type="date" value={v.forPickupDate} onChange={(e) => setV({ ...v, forPickupDate: e.target.value })} /></div>
        </div>
        <ul className="space-y-0.5 rounded-xl border border-glass-border px-3 py-2 text-xs text-muted-foreground">
          {BATCH_KINDS[v.kind].steps.map((s) => <li key={s.step}><span className="text-foreground">{s.step}</span> · {s.target}</li>)}
          <li>DLC indicative : {BATCH_KINDS[v.kind].shelfDays} jours · {BATCH_KINDS[v.kind].storage}</li>
        </ul>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending}
            onClick={() => start(async () => {
              const res = await batchAction({ kind: v.kind, name: v.name, quantity: parseNum(v.quantity) ?? 0, unit: v.unit, plannedFor: v.plannedFor, forPickupDate: v.forPickupDate || null, notes: v.notes || undefined });
              if (!res.ok) return void toast.error(res.error);
              toast.success("Lot créé");
              onClose();
              router.refresh();
            })}
          >
            Créer le lot
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BatchDialog({ batch: b, today, onClose }: { batch: ProductionBatch; today: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const def = BATCH_KINDS[b.kind];
  const nextStep = def.steps.find((s) => !b.checks.some((c) => c.step === s.step));
  const [temp, setTemp] = React.useState("");
  const [note, setNote] = React.useState("");
  const hasCooling = def.steps.some((s) => s.step === "Refroidissement rapide");
  const [fin, setFin] = React.useState({
    dlc: b.dlc ?? addDays(b.producedAt ? parisDate(b.producedAt) : today, def.shelfDays),
    coolingStartC: b.coolingStartC?.toString() ?? "", coolingEndC: b.coolingEndC?.toString() ?? "", coolingMinutes: b.coolingMinutes?.toString() ?? "",
  });
  const cool = coolingOk(parseNum(fin.coolingStartC), parseNum(fin.coolingEndC), parseNum(fin.coolingMinutes));
  const open = b.status === "planifie" || b.status === "en_cours";

  function check() {
    if (!nextStep) return;
    start(async () => {
      const res = await batchCheckAction(b.id, { step: nextStep.step, tempC: parseNum(temp), note: note || undefined });
      if (!res.ok) return void toast.error(res.error);
      if (res.data === false) toast.warning(`« ${nextStep.step} » hors cible`, { description: "Une non-conformité a été ouverte." });
      else toast.success(`« ${nextStep.step} » validée`);
      setTemp("");
      setNote("");
      router.refresh();
    });
  }

  function finish(status: "termine" | "jete") {
    start(async () => {
      const res = await finishBatchAction(b.id, {
        status, dlc: status === "termine" ? fin.dlc : null, coolingStartC: parseNum(fin.coolingStartC), coolingEndC: parseNum(fin.coolingEndC), coolingMinutes: parseNum(fin.coolingMinutes),
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(status === "termine" ? "Lot terminé" : "Lot déclaré jeté");
      router.refresh();
    });
  }

  function label() {
    start(async () => {
      const allergens: AllergenCode[] = b.kind === "fumage_saumon" ? ["poissons"] : b.kind === "foie_gras" ? ["sulfites"] : [];
      const input = { batchId: b.id, productName: b.name, lotNumber: b.lotNumber, producedAt: b.producedAt ?? new Date().toISOString(), dlc: b.dlc ?? fin.dlc, storage: def.storage, allergens, opened: false };
      const res = await labelAction(input);
      if (!res.ok) return void toast.error(res.error);
      printLabel({ ...input, openedAt: null, printedBy: "La Table des Dombes" });
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{b.name}</DialogTitle>
          <DialogDescription>Lot {b.lotNumber} · {b.quantity.toLocaleString("fr-FR")} {b.unit} · {BATCH_STATUS[b.status].label}{b.dlc ? ` · DLC ${formatDate(b.dlc)}` : ""}</DialogDescription>
        </DialogHeader>
        <ol className="space-y-2">
          {def.steps.map((s, i) => {
            const c = b.checks.find((x) => x.step === s.step);
            return (
              <li key={s.step} className={cn("flex items-start gap-3 rounded-xl border px-3 py-2", c ? (c.ok ? "border-ok/40" : "border-alert/50") : "border-dashed border-glass-border")}>
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold", c ? (c.ok ? "bg-ok text-black" : "bg-alert text-white") : "bg-muted text-muted-foreground")}>{c ? (c.ok ? <Check className="size-3.5" /> : <X className="size-3.5" />) : i + 1}</span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{s.step}</p>
                  <p className="text-xs text-muted-foreground">Cible : {s.target}</p>
                  {c && <p className="text-xs">{c.tempC != null ? `${formatC(c.tempC)} · ` : ""}{formatDateTime(c.at)} · {c.by}{c.note ? ` · ${c.note}` : ""}</p>}
                </div>
              </li>
            );
          })}
        </ol>
        {open && nextStep && (
          <div className="space-y-2 rounded-xl border border-glass-border p-3">
            <p className="text-sm font-medium">Valider « {nextStep.step} »</p>
            <div className="flex gap-2">
              <Input aria-label="Température relevée" inputMode="decimal" placeholder="°C (si mesurée)" value={temp} onChange={(e) => setTemp(e.target.value)} className="w-36" />
              <Input aria-label="Remarque" placeholder="Remarque" value={note} onChange={(e) => setNote(e.target.value)} />
              <Button onClick={check} disabled={pending}><Check /></Button>
            </div>
          </div>
        )}
        {open && (
          <div className="space-y-3 rounded-xl border border-glass-border p-3">
            <p className="text-sm font-medium">Clôturer le lot</p>
            {hasCooling && (
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1"><Label htmlFor="cl-s" className="text-xs">Départ (°C)</Label><Input id="cl-s" inputMode="decimal" value={fin.coolingStartC} onChange={(e) => setFin({ ...fin, coolingStartC: e.target.value })} placeholder="≥ 63" /></div>
                <div className="space-y-1"><Label htmlFor="cl-e" className="text-xs">Arrivée (°C)</Label><Input id="cl-e" inputMode="decimal" value={fin.coolingEndC} onChange={(e) => setFin({ ...fin, coolingEndC: e.target.value })} placeholder="< 10" /></div>
                <div className="space-y-1"><Label htmlFor="cl-m" className="text-xs">Durée (min)</Label><Input id="cl-m" inputMode="numeric" value={fin.coolingMinutes} onChange={(e) => setFin({ ...fin, coolingMinutes: e.target.value })} placeholder="≤ 120" /></div>
                {cool != null && <p className={cn("col-span-3 flex items-center gap-1.5 text-xs", cool ? "text-ok" : "text-alert")}><Snowflake className="size-3.5" />Refroidissement rapide {cool ? "conforme" : "non conforme (< 10 °C en 2 h maximum)"}</p>}
              </div>
            )}
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1"><Label htmlFor="cl-dlc" className="text-xs">DLC</Label><Input id="cl-dlc" type="date" value={fin.dlc} onChange={(e) => setFin({ ...fin, dlc: e.target.value })} /></div>
              <Button variant="outline" className="text-alert" disabled={pending} onClick={() => finish("jete")}>Jeter</Button>
              <Button disabled={pending} onClick={() => finish("termine")}><Check /> Terminer</Button>
            </div>
          </div>
        )}
        {b.status === "termine" && b.coolingMinutes != null && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Snowflake className="size-4" />Refroidissement : {formatC(b.coolingStartC)} → {formatC(b.coolingEndC)} en {b.coolingMinutes} min</p>
        )}
        <DialogFooter>
          {b.status === "termine" && <Button variant="outline" disabled={pending} onClick={label}><Printer /> {b.labelPrintedAt ? "Réimprimer l’étiquette" : "Imprimer l’étiquette"}</Button>}
          <Button variant="ghost" onClick={onClose}>Fermer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Étiquettes
function LabelsCard({ labels, recipes, today }: HygieneProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [open, setOpen] = React.useState(false);
  const blank = { recipeId: "", productName: "", dlc: addDays(today, 3), storage: LABEL_STORAGE[0] as string, allergens: [] as AllergenCode[], opened: false };
  const [v, setV] = React.useState(blank);

  function pickRecipe(id: string) {
    const r = recipes.find((x) => x.id === id);
    setV(r ? { ...v, recipeId: id, productName: r.name, dlc: addDays(today, r.shelfLifeDays), allergens: r.allergens } : { ...v, recipeId: "" });
  }

  function submit() {
    start(async () => {
      const seq = labels.filter((l) => parisDate(l.printedAt) === today).length + 1;
      const input = { batchId: null, productName: v.productName, lotNumber: `PRE-${today.slice(2).replace(/-/g, "")}-${seq}`, producedAt: new Date().toISOString(), dlc: v.dlc, storage: v.storage, allergens: v.allergens, opened: v.opened };
      const res = await labelAction(input);
      if (!res.ok) return void toast.error(res.error);
      printLabel({ ...input, openedAt: v.opened ? new Date().toISOString() : null, printedBy: "La Table des Dombes" });
      toast.success("Étiquette créée");
      setOpen(false);
      setV(blank);
      router.refresh();
    });
  }

  return (
    <GlassCard padding="none">
      <GlassCardHeader title="Étiquettes de production" description="Produit, lot, date de fabrication, DLC, allergènes" icon={Tag} accent="brand" action={<Button size="sm" onClick={() => setOpen(true)}><Printer /> Nouvelle étiquette</Button>} />
      <ul className="max-h-[360px] divide-y divide-glass-border/60 overflow-y-auto">
        {labels.slice(0, 30).map((l) => {
          const st = dlcState(l.dlc, today);
          return (
            <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{l.productName}</p>
                <p className="text-xs text-muted-foreground tabular">{l.lotNumber} · fabriqué le {formatDate(l.producedAt)} · {l.allergens.map((a) => ALLERGEN_BY_CODE[a]?.fr ?? a).join(", ") || "sans allergène"}</p>
              </div>
              <StatusBadge label={`DLC ${formatDate(l.dlc)}`} tone={st.tone} />
              <Button size="icon-sm" variant="ghost" aria-label={`Réimprimer ${l.productName}`} onClick={() => printLabel(l)}><Printer /></Button>
            </li>
          );
        })}
      </ul>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent className="glass-strong sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="font-serif text-xl">Nouvelle étiquette</DialogTitle>
              <DialogDescription>Choisissez une préparation de la carte pour reprendre ses allergènes et sa durée de vie.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1">
                <Label htmlFor="lb-r">Préparation</Label>
                <NativeSelect id="lb-r" value={v.recipeId} onChange={(e) => pickRecipe(e.target.value)}>
                  <option value="">Saisie libre</option>
                  {recipes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </NativeSelect>
              </div>
              <div className="col-span-2 space-y-1"><Label htmlFor="lb-n">Produit</Label><Input id="lb-n" value={v.productName} onChange={(e) => setV({ ...v, productName: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="lb-d">DLC</Label><Input id="lb-d" type="date" value={v.dlc} min={today} onChange={(e) => setV({ ...v, dlc: e.target.value })} /></div>
              <div className="space-y-1">
                <Label htmlFor="lb-s">Conservation</Label>
                <NativeSelect id="lb-s" value={v.storage} onChange={(e) => setV({ ...v, storage: e.target.value })}>
                  {LABEL_STORAGE.map((s) => <option key={s} value={s}>{s}</option>)}
                </NativeSelect>
              </div>
              <fieldset className="col-span-2 space-y-1.5">
                <legend className="text-sm font-medium">Allergènes</legend>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => {
                    const on = v.allergens.includes(a.code);
                    return (
                      <button key={a.code} type="button" aria-pressed={on} onClick={() => setV({ ...v, allergens: on ? v.allergens.filter((x) => x !== a.code) : [...v.allergens, a.code] })} className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "border-warn bg-warn/20 text-foreground" : "border-glass-border text-muted-foreground hover:text-foreground")}>
                        {a.fr}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <label className="col-span-2 flex items-center gap-2 text-sm"><Switch checked={v.opened} onCheckedChange={(c) => setV({ ...v, opened: c })} /> Étiquette d’ouverture (produit entamé, {OPENED_SHELF_DAYS} jours)</label>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
              <Button disabled={pending || v.productName.trim().length < 2} onClick={submit}><Printer /> Enregistrer et imprimer</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </GlassCard>
  );
}

// ------------------------------------------------------------------ Huiles
function OilCard({ oil, equipment }: HygieneProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const fryer = equipment.find((e) => e.kind === "friteuse" && e.active);
  const [pct, setPct] = React.useState("");
  const [action, setAction] = React.useState<"controle" | "filtrage" | "changement">("controle");
  const last = oil[0];
  const st = oilStatus(last?.polarPct ?? null);
  const lastChange = oil.find((o) => o.action === "changement");
  const recent = oil.slice(0, 12).reverse();

  return (
    <GlassCard padding="none">
      <GlassCardHeader title="Huiles de friture" description="Composés polaires : seuil réglementaire 25 %" icon={Droplets} accent="cuisine" />
      <div className="space-y-4 px-5 pb-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-2xl font-semibold tabular">{last?.polarPct != null ? `${last.polarPct.toLocaleString("fr-FR")} %` : "—"}</p>
            <p className="text-xs text-muted-foreground">{last ? `${formatDateTime(last.recordedAt)} · ${last.recordedBy}` : "Aucun contrôle"}{lastChange ? ` · huile changée le ${formatDate(lastChange.recordedAt)}` : ""}</p>
          </div>
          <StatusBadge label={st.label} tone={st.tone} dot />
        </div>
        <div className="flex h-16 items-end gap-1" aria-label="Évolution des composés polaires">
          {recent.map((o) => (
            <div key={o.id} className="flex flex-1 flex-col items-center gap-0.5" title={`${formatDate(o.recordedAt)} : ${o.polarPct ?? "—"} %${o.action === "changement" ? " (changement)" : ""}`}>
              <div className={cn("w-full rounded-t", (o.polarPct ?? 0) >= 25 ? "bg-alert" : (o.polarPct ?? 0) >= 20 ? "bg-warn" : "bg-cuisine/70")} style={{ height: `${Math.max(4, ((o.polarPct ?? 0) / 30) * 56)}px` }} />
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <Input aria-label="Composés polaires (%)" inputMode="decimal" placeholder="% polaires" value={pct} onChange={(e) => setPct(e.target.value)} className="w-28" />
          <NativeSelect aria-label="Action" value={action} onChange={(e) => setAction(e.target.value as typeof action)}>
            <option value="controle">Contrôle</option><option value="filtrage">Filtrage</option><option value="changement">Changement d’huile</option>
          </NativeSelect>
          <Button
            disabled={pending || (action === "controle" && parseNum(pct) == null)}
            onClick={() => start(async () => {
              const res = await oilAction({ equipmentId: fryer?.id ?? null, polarPct: parseNum(pct), action });
              if (!res.ok) return void toast.error(res.error);
              toast.success("Contrôle enregistré");
              setPct("");
              router.refresh();
            })}
          >
            <Check />
          </Button>
        </div>
      </div>
    </GlassCard>
  );
}
