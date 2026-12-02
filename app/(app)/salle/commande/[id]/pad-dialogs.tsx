"use client";

import * as React from "react";
import { AlertTriangle, Check, Minus, Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AllergenBadge } from "@/components/carte/allergen-badge";
import { ALLERGENS, type AllergenCode } from "@/lib/constants/allergens";
import { COURSE_LABELS } from "@/lib/carte/labels";
import { courseRank, type ItemRequest, type MenuRequest, type PadCatalogue, type PadItem, type PadSetMenu } from "@/lib/salle/engine";
import { formatCents, formatDateTime, formatMenuPrice } from "@/lib/format";
import type { DiningTable, Order } from "@/lib/salle/types";
import { cn } from "@/lib/utils";

/** Ligne saisie, pas encore enregistrée (prix indicatif, recalculé par le serveur). */
export type Draft = (ItemRequest | MenuRequest) & { key: string; label: string; detail?: string; previewCents: number; course: PadItem["course"]; conflicts: AllergenCode[] };

export function Stepper({ value, onChange, min = 1, max = 50 }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <div className="inline-flex items-center gap-2">
      <Button variant="outline" size="icon" onClick={() => onChange(Math.max(min, value - 1))} aria-label="Moins"><Minus /></Button>
      <span className="w-8 text-center text-lg font-semibold tabular">{value}</span>
      <Button variant="outline" size="icon" onClick={() => onChange(Math.min(max, value + 1))} aria-label="Plus"><Plus /></Button>
    </div>
  );
}

function Choice({ active, onClick, children, disabled, warn }: { active: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean; warn?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "rounded-xl border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through",
        active ? "border-salle/60 bg-salle/15 text-foreground" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground",
        warn && "border-alert/50",
      )}
    >
      {children}
    </button>
  );
}

const conflictsOf = (allergens: AllergenCode[], tableAllergies: AllergenCode[]) => allergens.filter((a) => tableAllergies.includes(a));

function ConflictBanner({ codes }: { codes: AllergenCode[] }) {
  if (!codes.length) return null;
  return (
    <div className="flex items-start gap-2 rounded-xl border border-alert/40 bg-alert/10 px-3 py-2 text-sm text-alert">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>Contient un allergène signalé par la table : {codes.map((c) => ALLERGENS.find((a) => a.code === c)?.fr).join(", ")}.</span>
    </div>
  );
}

// ------------------------------------------------------------------ Article
export function ItemDialog({ item, tableAllergies, covers, onAdd, onClose }: {
  item: PadItem;
  tableAllergies: AllergenCode[];
  covers: number;
  onAdd: (d: Draft) => void;
  onClose: () => void;
}) {
  const [size, setSize] = React.useState(item.sizes[0].code);
  const [optionId, setOptionId] = React.useState<string | null>(item.options[0]?.id ?? null);
  const [cooking, setCooking] = React.useState<string>(item.cookings ? "À point" : "");
  const [qty, setQty] = React.useState(1);
  const [comment, setComment] = React.useState("");
  const [seat, setSeat] = React.useState<number | null>(null);
  const s = item.sizes.find((x) => x.code === size)!;
  const opt = item.options.find((o) => o.id === optionId);
  const unit = s.priceCents + (opt?.deltaCents ?? 0);
  const conflicts = conflictsOf(item.allergens, tableAllergies);

  function add() {
    onAdd({
      kind: "item", key: crypto.randomUUID(), menuItemId: item.id, sizeCode: size, optionId, quantity: qty, comment: comment || undefined,
      cooking: cooking || undefined, seatNumber: seat, label: `${item.name}${s.label ? ` (${s.label.toLowerCase()})` : ""}`,
      detail: [opt?.label, cooking, comment].filter(Boolean).join(" · ") || undefined, previewCents: unit * qty, course: item.course, conflicts,
    });
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{item.name}</DialogTitle>
          <DialogDescription>{COURSE_LABELS[item.course]}{item.weekly ? " · suggestion de la semaine" : ""}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <ConflictBanner codes={conflicts} />
          {item.allergens.length > 0 && (
            <div className="flex flex-wrap gap-1">{item.allergens.map((a) => <AllergenBadge key={a} code={a} highlight={conflicts.includes(a)} />)}</div>
          )}
          {item.sizes.length > 1 && (
            <div>
              <Label className="mb-1.5 block">Taille</Label>
              <div className="grid grid-cols-2 gap-2">
                {item.sizes.map((x) => (
                  <Choice key={x.code} active={x.code === size} onClick={() => setSize(x.code)}>
                    <span className="block font-medium text-foreground">{x.label || "Portion"}</span>
                    <span className="tabular">{formatMenuPrice(x.priceCents)} €</span>
                  </Choice>
                ))}
              </div>
            </div>
          )}
          {item.options.length > 0 && (
            <div>
              <Label className="mb-1.5 block">{item.options[0].group}</Label>
              <div className="grid grid-cols-2 gap-2">
                {item.options.map((o) => (
                  <Choice key={o.id} active={o.id === optionId} onClick={() => setOptionId(o.id)}>
                    {o.label}{o.deltaCents ? ` (+${formatMenuPrice(o.deltaCents)} €)` : ""}
                  </Choice>
                ))}
              </div>
            </div>
          )}
          {item.cookings && (
            <div>
              <Label className="mb-1.5 block">Cuisson</Label>
              <div className="grid grid-cols-4 gap-2">
                {item.cookings.map((c) => <Choice key={c} active={c === cooking} onClick={() => setCooking(c)}>{c}</Choice>)}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-6">
            <div>
              <Label className="mb-1.5 block">Quantité</Label>
              <Stepper value={qty} onChange={setQty} />
            </div>
            {covers > 1 && (
              <div>
                <Label className="mb-1.5 block">Convive</Label>
                <div className="flex flex-wrap gap-1">
                  <Choice active={seat == null} onClick={() => setSeat(null)}>—</Choice>
                  {Array.from({ length: Math.min(covers, 12) }, (_, i) => i + 1).map((n) => (
                    <Choice key={n} active={seat === n} onClick={() => setSeat(n)}>{n}</Choice>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div>
            <Label htmlFor="it-comment" className="mb-1.5 block">Commentaire cuisine</Label>
            <Input id="it-comment" value={comment} maxLength={200} onChange={(e) => setComment(e.target.value)} placeholder="ex. sans sauce, sauce à part…" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button size="lg" onClick={add}><Plus /> Ajouter · {formatCents(unit * qty)}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Menu
export function MenuDialog({ menu, catalogue, tableAllergies, onAdd, onClose }: {
  menu: PadSetMenu;
  catalogue: PadCatalogue;
  tableAllergies: AllergenCode[];
  onAdd: (d: Draft) => void;
  onClose: () => void;
}) {
  const [variantId, setVariantId] = React.useState(menu.variants[0].id);
  const variant = menu.variants.find((v) => v.id === variantId)!;
  const steps = menu.steps.filter((s) => !variant.stepIds || variant.stepIds.includes(s.id));
  const [picks, setPicks] = React.useState<Record<string, { itemId?: string; supplementId?: string; cooking?: string }>>(() =>
    Object.fromEntries(menu.steps.map((s) => {
      const avail = s.choices.filter((c) => !c.is86);
      const def = avail.find((c) => c.isDefault) ?? (avail.length === 1 ? avail[0] : undefined);
      return [s.id, def ? { itemId: def.itemId } : {}];
    })),
  );
  const [qty, setQty] = React.useState(1);
  const [comment, setComment] = React.useState("");
  const itemOf = (id: string) => catalogue.items.find((i) => i.id === id);

  const missing = steps.filter((s) => !picks[s.id]?.itemId && !picks[s.id]?.supplementId);
  let extras = 0;
  const parts: string[] = [];
  const allergens = new Set<AllergenCode>();
  for (const st of steps) {
    const p = picks[st.id] ?? {};
    const sup = menu.supplements.find((x) => x.id === p.supplementId);
    const ch = st.choices.find((c) => c.itemId === p.itemId);
    if (sup) {
      extras += sup.surchargeCents;
      parts.push(sup.label);
      itemOf(sup.itemId)?.allergens.forEach((a) => allergens.add(a));
    } else if (ch) {
      extras += ch.surchargeCents;
      parts.push(ch.label + (p.cooking ? ` (${p.cooking.toLowerCase()})` : ""));
      itemOf(ch.itemId)?.allergens.forEach((a) => allergens.add(a));
    }
  }
  const conflicts = conflictsOf([...allergens], tableAllergies);
  const unit = variant.priceCents + extras;

  function add() {
    const choices = steps.map((st) => {
      const p = picks[st.id];
      const sup = menu.supplements.find((x) => x.id === p.supplementId);
      return sup
        ? { stepId: null, supplementId: sup.id, menuItemId: sup.itemId }
        : { stepId: st.id, supplementId: null, menuItemId: p.itemId!, cooking: p.cooking };
    });
    onAdd({
      kind: "menu", key: crypto.randomUUID(), setMenuId: menu.id, variantId, quantity: qty, comment: comment || undefined, choices,
      label: menu.variants.length > 1 ? `${menu.name} — ${variant.label}` : menu.name, detail: parts.join(" / "),
      previewCents: unit * qty, course: steps[0]?.course ?? "plat", conflicts,
    });
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{menu.name}</DialogTitle>
          <DialogDescription>Un choix par étape. Les plats en rupture sont barrés.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {menu.variants.length > 1 && (
            <div className="grid grid-cols-2 gap-2">
              {menu.variants.map((v) => (
                <Choice key={v.id} active={v.id === variantId} onClick={() => setVariantId(v.id)}>
                  <span className="block font-medium text-foreground">{v.label}</span>
                  <span className="tabular">{formatMenuPrice(v.priceCents)} €</span>
                </Choice>
              ))}
            </div>
          )}
          {[...steps].sort((a, b) => courseRank(a.course) - courseRank(b.course) || 0).map((st) => {
            const p = picks[st.id] ?? {};
            const sups = menu.supplements.filter((x) => x.replacesStepId === st.id);
            const chosen = p.itemId ? itemOf(p.itemId) : undefined;
            return (
              <div key={st.id}>
                <Label className="mb-1.5 block">{st.label}</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {st.choices.map((c) => {
                    const warn = conflictsOf(itemOf(c.itemId)?.allergens ?? [], tableAllergies).length > 0;
                    return (
                      <Choice key={c.itemId} active={p.itemId === c.itemId && !p.supplementId} disabled={c.is86} warn={warn} onClick={() => setPicks((s) => ({ ...s, [st.id]: { itemId: c.itemId, cooking: itemOf(c.itemId)?.cookings ? "À point" : undefined } }))}>
                        {c.label}
                        {c.surchargeCents > 0 && <span className="ml-1 text-cuisine">+{formatMenuPrice(c.surchargeCents)} €</span>}
                        {warn && <AlertTriangle className="ml-1 inline size-3.5 text-alert" />}
                      </Choice>
                    );
                  })}
                  {sups.map((x) => (
                    <Choice key={x.id} active={p.supplementId === x.id} disabled={x.is86} onClick={() => setPicks((s) => ({ ...s, [st.id]: { supplementId: x.id } }))}>
                      {x.label} <span className="text-cuisine">+{formatMenuPrice(x.surchargeCents)} €</span>
                    </Choice>
                  ))}
                </div>
                {chosen?.cookings && !p.supplementId && (
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {chosen.cookings.map((c) => <Choice key={c} active={p.cooking === c} onClick={() => setPicks((s) => ({ ...s, [st.id]: { ...p, cooking: c } }))}>{c}</Choice>)}
                  </div>
                )}
              </div>
            );
          })}
          <ConflictBanner codes={conflicts} />
          <div className="flex flex-wrap items-end gap-6">
            <div>
              <Label className="mb-1.5 block">Quantité</Label>
              <Stepper value={qty} onChange={setQty} />
            </div>
            <div className="min-w-48 flex-1">
              <Label htmlFor="mn-comment" className="mb-1.5 block">Commentaire</Label>
              <Input id="mn-comment" value={comment} maxLength={200} onChange={(e) => setComment(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button size="lg" disabled={missing.length > 0} onClick={add} title={missing.length ? `Choix manquant : ${missing.map((m) => m.label).join(", ")}` : undefined}>
            <Plus /> Ajouter · {formatCents(unit * qty)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Saisie d'un motif
export function ReasonDialog({ title, description, presets, confirm, onConfirm, onClose, danger }: {
  title: string;
  description?: string;
  presets: string[];
  confirm: string;
  onConfirm: (reason: string) => void;
  onClose: () => void;
  danger?: boolean;
}) {
  const [reason, setReason] = React.useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => <Choice key={p} active={reason === p} onClick={() => setReason(p)}>{p}</Choice>)}
          </div>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motif" maxLength={200} rows={2} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Retour</Button>
          <Button variant={danger ? "destructive" : "default"} disabled={reason.trim().length < 2} onClick={() => onConfirm(reason.trim())}>{confirm}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Note (addition)
export function BillDialog({ order, table, onClose, onCloseOrder, pending }: {
  order: Order;
  table: DiningTable | null;
  onClose: () => void;
  onCloseOrder: (ref: string) => void;
  pending: boolean;
}) {
  const [ref, setRef] = React.useState("");
  const lines = order.items.filter((i) => !i.voidedAt);
  const perCover = order.covers ? Math.round(order.totalCents / order.covers) : null;
  const takeaway = order.mode === "emporter";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{takeaway ? `Remise — à emporter n° ${order.number}` : `Addition — table ${table?.label ?? "—"}`}</DialogTitle>
          <DialogDescription>
            {takeaway && order.paidOnline ? "Commande déjà payée en ligne : il suffit de la remettre au client." : "À saisir ou à transmettre à la caisse enregistreuse, qui encaisse et édite le ticket."}
          </DialogDescription>
        </DialogHeader>

        <div className="print-area rounded-xl bg-white p-5 font-mono text-[13px] text-neutral-900">
          <p className="text-center font-serif text-lg font-semibold">La Table des Dombes</p>
          <p className="mb-3 text-center text-[11px] text-neutral-500">
            {takeaway ? `À emporter · ${order.guestName ?? "client"}` : `Table ${table?.label ?? "—"} · ${order.covers ?? "?"} couvert${(order.covers ?? 0) > 1 ? "s" : ""}`} · commande n° {order.number} · {formatDateTime(new Date())}
          </p>
          <table className="w-full">
            <tbody>
              {lines.map((i) => (
                <tr key={i.id} className="align-top">
                  <td className="pr-2 tabular">{i.quantity}×</td>
                  <td className="w-full">
                    {i.label}
                    {i.choices.length > 0 && <span className="block text-[11px] text-neutral-500">{i.choices.map((c) => c.label).join(" / ")}</span>}
                    {i.offered && <span className="block text-[11px] text-neutral-500">offert — {i.offeredReason}</span>}
                  </td>
                  <td className="pl-2 text-right whitespace-nowrap tabular">{i.offered ? "0,00 €" : formatCents(i.totalCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 space-y-0.5 border-t border-dashed border-neutral-400 pt-2">
            {order.offeredCents > 0 && <p className="flex justify-between"><span>Offert</span><span className="tabular">−{formatCents(order.offeredCents)}</span></p>}
            <p className="flex justify-between text-base font-bold"><span>Total TTC</span><span className="tabular">{formatCents(order.totalCents)}</span></p>
            {perCover && (order.covers ?? 0) > 1 && <p className="flex justify-between text-[11px] text-neutral-500"><span>Soit par personne</span><span className="tabular">{formatCents(perCover)}</span></p>}
            {Object.entries(order.vatBreakdown).sort().map(([rate, v]) => (
              <p key={rate} className="flex justify-between text-[11px] text-neutral-500">
                <span>TVA {(Number(rate) * 100).toLocaleString("fr-FR")} % sur {formatCents(v.htCents)} HT</span>
                <span className="tabular">{formatCents(v.tvaCents)}</span>
              </p>
            ))}
          </div>
          <p className="mt-3 border-t border-dashed border-neutral-400 pt-2 text-center text-[10px] text-neutral-500">
            Note provisoire — ne vaut pas ticket de caisse. Le ticket est remis par la caisse enregistreuse.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pos-ref">N° du ticket de caisse (facultatif)</Label>
          <Input id="pos-ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="ex. 0142" maxLength={60} />
          <p className="text-xs text-muted-foreground">Permet de rapprocher la table du Z de caisse importé.</p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => window.print()}><Printer /> Imprimer la note</Button>
          <Button size="lg" disabled={pending} onClick={() => onCloseOrder(ref.trim())}><Check /> {takeaway ? (order.paidOnline ? "Remise au client" : "Encaissée et remise") : "Encaissée en caisse"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AllergiesDialog({ value, onSave, onClose }: { value: AllergenCode[]; onSave: (v: AllergenCode[]) => void; onClose: () => void }) {
  const [list, setList] = React.useState(value);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Allergies de la table</DialogTitle>
          <DialogDescription>Les plats concernés sont signalés à la saisie et sur les bons cuisine.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          {ALLERGENS.map((a) => (
            <Choice key={a.code} active={list.includes(a.code)} onClick={() => setList((l) => (l.includes(a.code) ? l.filter((x) => x !== a.code) : [...l, a.code]))}>{a.fr}</Choice>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={() => onSave(list)}><Check /> Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TransferDialog({ tables, onPick, onClose }: { tables: { id: string; label: string; seats: number; room: string }[]; onPick: (id: string) => void; onClose: () => void }) {
  const rooms = [...new Set(tables.map((t) => t.room))];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Changer de table</DialogTitle>
          <DialogDescription>La commande et les bons cuisine suivent la table choisie.</DialogDescription>
        </DialogHeader>
        {tables.length === 0 && <p className="text-sm text-muted-foreground">Aucune table libre.</p>}
        {rooms.map((r) => (
          <div key={r}>
            <p className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">{r}</p>
            <div className="grid grid-cols-4 gap-2">
              {tables.filter((t) => t.room === r).map((t) => (
                <button key={t.id} onClick={() => onPick(t.id)} className="rounded-xl border border-glass-border bg-glass py-2 text-center hover:border-salle/50">
                  <span className="block font-serif text-lg font-semibold">{t.label}</span>
                  <span className="text-[11px] text-muted-foreground">{t.seats} pl.</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}
