"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarDays, Copy, Plus, Send, Archive, Trash2, Wand2 } from "lucide-react";
import { GlassCard, GlassCardHeader } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { PriceTag } from "@/components/carte/price-tag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSession } from "@/lib/auth/session-context";
import { WEEKLY_SPECIAL_STATUS } from "@/lib/constants/statuses";
import { centsToInput, COURSE_LABELS, parseEuros } from "@/lib/carte/labels";
import { formatCents, formatDate } from "@/lib/format";
import type { Course, Service } from "@/lib/carte/types";
import { cn } from "@/lib/utils";
import { changeWeeklyStatus, saveWeeklySpecial } from "../actions";
import type { WeeklySpecialInput } from "@/lib/data/carte";

export interface WeekView {
  id: string;
  title: string;
  validFrom: string;
  validTo: string;
  services: Service[];
  excludePublicHolidays: boolean;
  status: "brouillon" | "publiee" | "expiree";
  items: { menuItemId: string; name: string; course: Course; priceSurPlaceCents: number; priceEmporterCents: number | null }[];
  formulas: { label: string; courses: Course[]; priceSurPlaceCents: number; priceEmporterCents: number | null }[];
}

const COURSES: Course[] = ["entree", "plat", "dessert"];

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function shortDate(iso: string) {
  return formatDate(iso).slice(0, 5);
}

interface Draft {
  title: string;
  validFrom: string;
  validTo: string;
  services: Service[];
  excludePublicHolidays: boolean;
  items: { key: string; menuItemId?: string; name: string; course: Course; sp: string; em: string }[];
  formulas: { key: string; label: string; courses: Course[]; sp: string; em: string }[];
}

export function SuggestionsView({
  weeks,
  library,
  takeawayRuleCents,
}: {
  weeks: WeekView[];
  library: { id: string; name: string }[];
  takeawayRuleCents: number;
}) {
  const { role } = useSession();
  const canEdit = role === "gerant" || role === "chef";
  const router = useRouter();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [pending, startTransition] = React.useTransition();
  const today = new Date().toISOString().slice(0, 10);
  const current = weeks.find((w) => w.status === "publiee" && w.validFrom <= today && w.validTo >= today);

  function draftFrom(w: WeekView | undefined, keepItems: boolean): Draft {
    const from = w ? addDays(w.validFrom, 7) : today;
    const to = w ? addDays(w.validTo, 7) : addDays(today, 2);
    return {
      title: `Suggestions du ${shortDate(from)} au ${shortDate(to)}`,
      validFrom: from,
      validTo: to,
      services: w?.services ?? ["midi"],
      excludePublicHolidays: w?.excludePublicHolidays ?? true,
      items: keepItems && w
        ? w.items.map((it, i) => ({ key: `i${i}`, menuItemId: it.menuItemId, name: it.name, course: it.course, sp: centsToInput(it.priceSurPlaceCents), em: centsToInput(it.priceEmporterCents) }))
        : COURSES.map((c, i) => ({ key: `n${i}`, name: "", course: c, sp: "", em: "" })),
      formulas: (w?.formulas ?? []).map((f, i) => ({ key: `f${i}`, label: f.label, courses: f.courses, sp: centsToInput(f.priceSurPlaceCents), em: centsToInput(f.priceEmporterCents) })),
    };
  }

  function setStatus(w: WeekView, status: WeekView["status"]) {
    startTransition(async () => {
      const res = await changeWeeklyStatus(w.id, status);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(status === "publiee" ? "Suggestions publiées sur la carte digitale (midi uniquement)" : "Statut mis à jour");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <GlassCard accent="brand">
          <GlassCardHeader
            icon={CalendarDays}
            title="Cette semaine"
            description={current ? `${current.title} — midis uniquement${current.excludePublicHolidays ? ", hors jours fériés" : ""}` : "Aucune suggestion publiée pour aujourd'hui"}
            action={current && <StatusBadge status={current.status} registry={WEEKLY_SPECIAL_STATUS} pulse />}
          />
          {current ? <WeekContent week={current} /> : <p className="text-sm text-muted-foreground">Créez ou publiez une semaine de suggestions.</p>}
        </GlassCard>

        <GlassCard>
          <GlassCardHeader icon={Plus} title="Préparer la semaine suivante" description="Dupliquer la dernière semaine puis ajuster les plats et les prix." />
          <div className="flex flex-col gap-2">
            {canEdit ? (
              <>
                <Button onClick={() => setDraft(draftFrom(weeks[0], true))}><Copy /> Dupliquer la dernière semaine</Button>
                <Button variant="outline" onClick={() => setDraft(draftFrom(weeks[0], false))}><Plus /> Nouvelle semaine vierge</Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Seuls le gérant et le chef peuvent modifier les suggestions.</p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Règle à emporter : prix sur place − {formatCents(takeawayRuleCents)}. Une semaine publiée apparaît automatiquement sur la carte
              digitale et dans la prise de commande les midis de la période, puis expire seule.
            </p>
          </div>
        </GlassCard>
      </div>

      <h2 className="px-1 font-serif text-xl font-semibold">Historique</h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {weeks.filter((w) => w.id !== current?.id).map((w) => (
          <GlassCard key={w.id} padding="md">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <p className="font-medium">{w.title}</p>
                <p className="text-xs text-muted-foreground">{formatDate(w.validFrom)} → {formatDate(w.validTo)}</p>
              </div>
              <StatusBadge status={w.status} registry={WEEKLY_SPECIAL_STATUS} />
            </div>
            <WeekContent week={w} compact />
            {canEdit && (
              <div className="mt-3 flex flex-wrap gap-2 border-t border-glass-border pt-3">
                <Button size="sm" variant="outline" onClick={() => setDraft(draftFrom(w, true))}><Copy /> Dupliquer</Button>
                {w.status === "brouillon" && <Button size="sm" disabled={pending} onClick={() => setStatus(w, "publiee")}><Send /> Publier</Button>}
                {w.status === "publiee" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => setStatus(w, "expiree")}><Archive /> Archiver</Button>}
              </div>
            )}
          </GlassCard>
        ))}
      </div>

      {draft && (
        <WeekEditor
          draft={draft}
          setDraft={setDraft}
          library={library}
          takeawayRuleCents={takeawayRuleCents}
          onSaved={() => {
            setDraft(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function WeekContent({ week, compact }: { week: WeekView; compact?: boolean }) {
  return (
    <div className="space-y-3">
      {COURSES.map((c) => {
        const list = week.items.filter((i) => i.course === c);
        if (!list.length) return null;
        return (
          <div key={c}>
            {!compact && <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{COURSE_LABELS[c]}</p>}
            {list.map((it) => (
              <div key={it.menuItemId} className="flex items-baseline justify-between gap-3 text-sm">
                <span className={cn(compact && "text-muted-foreground")}>{it.name}</span>
                <PriceTag dineInCents={it.priceSurPlaceCents} takeawayCents={it.priceEmporterCents} size="sm" />
              </div>
            ))}
          </div>
        );
      })}
      {week.formulas.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {week.formulas.map((f) => (
            <span key={f.label} className="rounded-lg border border-brand/25 bg-brand/10 px-2 py-1 text-xs">
              {f.label} · <PriceTag dineInCents={f.priceSurPlaceCents} takeawayCents={f.priceEmporterCents} size="sm" className="text-xs" />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function WeekEditor({
  draft,
  setDraft,
  library,
  takeawayRuleCents,
  onSaved,
}: {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft | null>>;
  library: { id: string; name: string }[];
  takeawayRuleCents: number;
  onSaved: () => void;
}) {
  const [pending, startTransition] = React.useTransition();
  const upd = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const updItem = (key: string, patch: Partial<Draft["items"][number]>) =>
    upd({ items: draft.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) });
  const updFormula = (key: string, patch: Partial<Draft["formulas"][number]>) =>
    upd({ formulas: draft.formulas.map((f) => (f.key === key ? { ...f, ...patch } : f)) });
  const rule = (sp: string) => {
    const v = parseEuros(sp);
    return v != null && !Number.isNaN(v) ? centsToInput(Math.max(0, v - takeawayRuleCents)) : "";
  };

  function submit() {
    const items: WeeklySpecialInput["items"] = [];
    for (const it of draft.items) {
      if (!it.name.trim() && !it.menuItemId) continue;
      const sp = parseEuros(it.sp);
      const em = parseEuros(it.em);
      if (sp == null || Number.isNaN(sp) || Number.isNaN(em)) {
        toast.error(`Prix invalide pour « ${it.name || "?"} »`);
        return;
      }
      const lib = library.find((l) => l.name.toLowerCase() === it.name.trim().toLowerCase());
      const menuItemId = it.menuItemId && library.find((l) => l.id === it.menuItemId)?.name === it.name ? it.menuItemId : lib?.id;
      items.push({ menuItemId, newName: menuItemId ? undefined : it.name.trim(), course: it.course, priceSurPlaceCents: sp, priceEmporterCents: em });
    }
    const formulas: WeeklySpecialInput["formulas"] = [];
    for (const f of draft.formulas) {
      const sp = parseEuros(f.sp);
      const em = parseEuros(f.em);
      if (sp == null || Number.isNaN(sp) || Number.isNaN(em)) {
        toast.error(`Prix invalide pour « ${f.label} »`);
        return;
      }
      formulas.push({ label: f.label, courses: f.courses, priceSurPlaceCents: sp, priceEmporterCents: em });
    }
    startTransition(async () => {
      const res = await saveWeeklySpecial({
        title: draft.title, validFrom: draft.validFrom, validTo: draft.validTo, services: draft.services,
        excludePublicHolidays: draft.excludePublicHolidays, items, formulas,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Semaine enregistrée en brouillon — pensez à la publier");
      onSaved();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && setDraft(null)}>
      <DialogContent className="glass-strong max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Suggestions de la semaine</DialogTitle>
          <DialogDescription>Servies uniquement le midi. Les plats déjà proposés sont réutilisés (historique et statistiques conservés).</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <div className="grid gap-1.5">
            <Label>Titre</Label>
            <Input value={draft.title} onChange={(e) => upd({ title: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label>Du</Label>
            <Input type="date" value={draft.validFrom} onChange={(e) => upd({ validFrom: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label>Au</Label>
            <Input type="date" value={draft.validTo} onChange={(e) => upd({ validTo: e.target.value })} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={draft.excludePublicHolidays} onCheckedChange={(v) => upd({ excludePublicHolidays: v })} size="sm" />
          Pas de suggestions les jours fériés
        </label>

        <datalist id="sugg-library">
          {library.map((l) => <option key={l.id} value={l.name} />)}
        </datalist>

        <div className="space-y-2">
          <div className="grid grid-cols-[6.5rem_1fr_5rem_5rem_2rem] gap-2 text-xs text-muted-foreground">
            <span>Service</span><span>Plat</span><span>Sur place</span><span className="text-brand">Emporter</span><span />
          </div>
          {draft.items.map((it) => (
            <div key={it.key} className="grid grid-cols-[6.5rem_1fr_5rem_5rem_2rem] items-center gap-2">
              <select
                value={it.course}
                onChange={(e) => updItem(it.key, { course: e.target.value as Course })}
                className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
              >
                {COURSES.map((c) => <option key={c} value={c}>{COURSE_LABELS[c]}</option>)}
              </select>
              <Input list="sugg-library" value={it.name} placeholder="Nom du plat" onChange={(e) => updItem(it.key, { name: e.target.value })} />
              <Input inputMode="decimal" value={it.sp} placeholder="€" onChange={(e) => updItem(it.key, { sp: e.target.value, em: it.em && it.em !== rule(it.sp) ? it.em : rule(e.target.value) })} className="tabular" />
              <Input inputMode="decimal" value={it.em} placeholder="—" onChange={(e) => updItem(it.key, { em: e.target.value })} className="tabular text-brand" />
              <Button variant="ghost" size="icon-sm" onClick={() => upd({ items: draft.items.filter((x) => x.key !== it.key) })} aria-label="Retirer"><Trash2 /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => upd({ items: [...draft.items, { key: `n${Date.now()}`, name: "", course: "plat", sp: "", em: "" }] })}>
            <Plus /> Ajouter un plat
          </Button>
        </div>

        <div className="space-y-2 rounded-xl border border-glass-border p-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">Formules de la semaine</p>
            <Button variant="ghost" size="sm" onClick={() => upd({ formulas: [...draft.formulas, { key: `f${Date.now()}`, label: "Entrée + Plat", courses: ["entree", "plat"], sp: "", em: "" }] })}>
              <Plus /> Formule
            </Button>
          </div>
          {draft.formulas.map((f) => (
            <div key={f.key} className="flex flex-wrap items-center gap-2">
              <Input value={f.label} onChange={(e) => updFormula(f.key, { label: e.target.value })} className="w-44" />
              {COURSES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updFormula(f.key, { courses: f.courses.includes(c) ? f.courses.filter((x) => x !== c) : COURSES.filter((x) => x === c || f.courses.includes(x)) })}
                  className={cn("rounded-md border px-2 py-1 text-xs", f.courses.includes(c) ? "border-brand/40 bg-brand/15" : "border-glass-border text-muted-foreground")}
                >
                  {COURSE_LABELS[c]}
                </button>
              ))}
              <Input inputMode="decimal" value={f.sp} placeholder="€" onChange={(e) => updFormula(f.key, { sp: e.target.value })} className="w-20 tabular" />
              <Input inputMode="decimal" value={f.em} placeholder="emp." onChange={(e) => updFormula(f.key, { em: e.target.value })} className="w-20 tabular text-brand" />
              <Button variant="ghost" size="icon-sm" onClick={() => updFormula(f.key, { em: rule(f.sp) })} title="Appliquer −1 €"><Wand2 /></Button>
              <Button variant="ghost" size="icon-sm" onClick={() => upd({ formulas: draft.formulas.filter((x) => x.key !== f.key) })} aria-label="Retirer"><Trash2 /></Button>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setDraft(null)}>Annuler</Button>
          <Button onClick={submit} disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer le brouillon"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
