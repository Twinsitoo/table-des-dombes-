"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, ArrowRightLeft, BellRing, Check, ChefHat, Clock, Gift, MoreHorizontal, Receipt, Search, Send, ShoppingBag, Sparkles, Trash2, Undo2, Users, X,
} from "lucide-react";
import { GlassCard } from "@/components/glass";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/data/status-badge";
import { useSession } from "@/lib/auth/session-context";
import { ALLERGEN_BY_CODE, type AllergenCode } from "@/lib/constants/allergens";
import { COURSE_LABELS } from "@/lib/carte/labels";
import { TAKEAWAY_STATUS_META } from "@/lib/emporter/engine";
import { courseRank, courseStatusOf, coursesOf, TABLE_STATE_META, tableStateFor, type ItemRequest, type MenuRequest, type PadCatalogue, type PadItem, type PadSetMenu } from "@/lib/salle/engine";
import { formatCents, formatMenuPrice, formatTime } from "@/lib/format";
import type { Course } from "@/lib/carte/types";
import type { DiningTable, Order, OrderItem } from "@/lib/salle/types";
import { cn } from "@/lib/utils";
import {
  addLinesAction, billAction, cancelOrderAction, closeOrderAction, fireAction, offerAction, servedAction, transferAction, updateOrderAction, voidAction,
} from "../../actions";
import { AllergiesDialog, BillDialog, ItemDialog, MenuDialog, ReasonDialog, TransferDialog, type Draft } from "./pad-dialogs";

type Tab = "menus" | "suggestions" | string;

export function OrderPad({ order, table, catalogue, freeTables, variant = "salle" }: {
  variant?: "salle" | "emporter";
  order: Order;
  table: DiningTable | null;
  catalogue: PadCatalogue;
  freeTables: { id: string; label: string; seats: number; room: string }[];
}) {
  const router = useRouter();
  const { role } = useSession();
  const isManager = role === "gerant" || role === "manager";
  const closed = order.status === "cloturee" || order.status === "annulee";
  const takeaway = variant === "emporter";
  const back = takeaway ? "/emporter" : "/salle";
  const [pending, start] = React.useTransition();
  const [drafts, setDrafts] = React.useState<Draft[]>([]);
  const [tab, setTab] = React.useState<Tab>(catalogue.setMenus.length ? "menus" : catalogue.categories[0]?.id ?? "menus");
  const [query, setQuery] = React.useState("");
  const [itemDialog, setItemDialog] = React.useState<PadItem | null>(null);
  const [menuDialog, setMenuDialog] = React.useState<PadSetMenu | null>(null);
  const [voiding, setVoiding] = React.useState<OrderItem | null>(null);
  const [offering, setOffering] = React.useState<OrderItem | null>(null);
  const [dialog, setDialog] = React.useState<"bill" | "allergies" | "transfer" | null>(null);

  // Rafraîchit la commande (statuts cuisine) toutes les 15 s quand rien n'est en cours de saisie
  React.useEffect(() => {
    if (drafts.length || closed) return;
    const id = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(id);
  }, [router, drafts.length, closed]);

  const call = (fn: () => Promise<{ ok: boolean; error?: string; count?: number }>, success?: string | ((count?: number) => string), after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? "Erreur");
      if (success) toast.success(typeof success === "function" ? success(res.count) : success);
      after?.();
      router.refresh();
    });

  // ---------------------------------------------------------------- Catalogue
  const weekly = catalogue.items.filter((i) => i.weekly);
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const visibleItems = query
    ? catalogue.items.filter((i) => norm(i.name).includes(norm(query)))
    : tab === "suggestions" ? weekly : catalogue.items.filter((i) => i.categoryId === tab && !i.weekly);
  const conflicts = (codes: AllergenCode[]) => codes.filter((a) => order.allergies.includes(a));

  function tapItem(it: PadItem) {
    if (it.is86) return void toast.error(`« ${it.name} » est en rupture`);
    const simple = it.sizes.length === 1 && it.options.length === 0 && !it.cookings && conflicts(it.allergens).length === 0;
    if (!simple) return setItemDialog(it);
    setDrafts((ds) => {
      const same = ds.find((d) => d.kind === "item" && d.menuItemId === it.id && !d.comment && !d.seatNumber);
      if (same) return ds.map((d) => (d === same ? { ...d, quantity: d.quantity + 1, previewCents: (d.previewCents / d.quantity) * (d.quantity + 1) } : d));
      return [...ds, { kind: "item", key: crypto.randomUUID(), menuItemId: it.id, sizeCode: it.sizes[0].code, optionId: null, quantity: 1, label: it.name, previewCents: it.sizes[0].priceCents, course: it.course, conflicts: [] }];
    });
  }

  function saveDrafts(thenFire?: Course | "all") {
    const lines = drafts.map(toRequest);
    start(async () => {
      const res = await addLinesAction(order.id, lines);
      if (!res.ok) return void toast.error(res.error);
      setDrafts([]);
      if (thenFire) {
        const f = await fireAction(order.id, thenFire);
        if (!f.ok) toast.error(f.error);
        else toast.success(`${f.count ?? 0} bon${(f.count ?? 0) > 1 ? "s" : ""} envoyé${(f.count ?? 0) > 1 ? "s" : ""} en cuisine`);
      } else toast.success("Saisie enregistrée");
      router.refresh();
    });
  }

  // ---------------------------------------------------------------- Ticket groupé par service
  const live = order.items.filter((i) => !i.voidedAt);
  const voided = order.items.filter((i) => i.voidedAt);
  const courses = [...new Set(live.flatMap(coursesOf))].sort((a, b) => courseRank(a) - courseRank(b));
  const draftTotal = drafts.reduce((s, d) => s + d.previewCents, 0);
  const pendingCourses = courses.filter((c) => live.some((i) => coursesOf(i).includes(c) && courseStatusOf(i, c) === "en_attente"));
  const firstPending = pendingCourses[0];
  const state = order.status === "addition" ? "addition" : tableStateFor(order);
  const minutes = Math.floor((Date.now() - new Date(order.openedAt).getTime()) / 60_000);

  return (
    <div className="space-y-4 pb-24 lg:pb-0">
      {/* En-tête */}
      <div className="flex flex-wrap items-center gap-3">
        <Link href={back} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label={takeaway ? "Retour aux commandes à emporter" : "Retour au plan"}><ArrowLeft /></Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {takeaway ? (
              <>
                <h1 className="flex items-center gap-2 font-serif text-3xl font-semibold"><ShoppingBag className="size-6 text-emporter" />{order.guestName ?? "À emporter"}</h1>
                <StatusBadge label={TAKEAWAY_STATUS_META[order.takeawayStatus ?? "recue"].label} tone={TAKEAWAY_STATUS_META[order.takeawayStatus ?? "recue"].tone} />
                {order.paidOnline && <StatusBadge label="Payée en ligne" tone="ok" />}
              </>
            ) : (
              <>
                <h1 className="font-serif text-3xl font-semibold">Table {table?.label ?? "—"}</h1>
                <StatusBadge label={closed ? (order.status === "annulee" ? "Annulée" : "Clôturée") : TABLE_STATE_META[state].label} tone={closed ? "neutral" : TABLE_STATE_META[state].tone} />
              </>
            )}
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{takeaway ? "À emporter n° " : "Commande n° "}{order.number}</span>
            {takeaway ? (
              <>
                {order.pickupAt && <span className="inline-flex items-center gap-1 font-medium text-foreground"><Clock className="size-3.5" />retrait {formatTime(order.pickupAt)}</span>}
                {order.guestPhone && <a href={`tel:${order.guestPhone.replace(/s/g, "")}`} className="hover:text-foreground">{order.guestPhone}</a>}
                {order.notes && <span className="text-warn italic">« {order.notes} »</span>}
              </>
            ) : (
              <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />{formatTime(order.openedAt)} · {minutes} min</span>
            )}
            {order.serverName && <span>{order.serverName}</span>}
          </p>
        </div>
        {!closed && (
          <div className="flex flex-wrap items-center gap-2">
            {!takeaway && (
            <div className="glass inline-flex items-center gap-1 rounded-xl px-1 py-0.5">
              <Button variant="ghost" size="icon-sm" disabled={pending || (order.covers ?? 1) <= 1} onClick={() => call(() => updateOrderAction(order.id, { covers: (order.covers ?? 1) - 1 }))} aria-label="Un couvert de moins">−</Button>
              <span className="inline-flex items-center gap-1 px-1 text-sm font-medium tabular"><Users className="size-4 text-salle" />{order.covers ?? "?"}</span>
              <Button variant="ghost" size="icon-sm" disabled={pending} onClick={() => call(() => updateOrderAction(order.id, { covers: (order.covers ?? 0) + 1 }))} aria-label="Un couvert de plus">+</Button>
            </div>
            )}
            <Button variant="outline" onClick={() => setDialog("allergies")} className={cn(order.allergies.length && "border-alert/50 text-alert")}>
              <AlertTriangle /> {order.allergies.length ? order.allergies.map((a) => ALLERGEN_BY_CODE[a].fr).join(", ") : "Allergies"}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="Plus d'actions" />}><MoreHorizontal /></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {!takeaway && <DropdownMenuItem onClick={() => setDialog("transfer")}><ArrowRightLeft /> Changer de table</DropdownMenuItem>}
                {order.status === "addition" && <DropdownMenuItem onClick={() => call(() => billAction(order.id, false), "Retour en service")}><Undo2 /> Reprendre la commande</DropdownMenuItem>}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-alert"
                  disabled={live.some((i) => i.fireStatus !== "en_attente")}
                  onClick={() => call(() => cancelOrderAction(order.id), takeaway ? "Commande annulée" : "Commande annulée, table libérée", () => router.push(back))}
                >
                  <X /> Annuler la commande
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {order.allergies.length > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-alert/40 bg-alert/10 px-4 py-2 text-sm text-alert">
          <AlertTriangle className="size-4 shrink-0" />
          Allergies signalées : <strong>{order.allergies.map((a) => ALLERGEN_BY_CODE[a].fr).join(", ")}</strong>. Les plats concernés sont marqués en rouge.
        </div>
      )}

      <div className={cn("grid gap-4", !closed && "lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]")}>
        {/* ------------------------------------------------ Catalogue */}
        {!closed && order.status !== "addition" && (
          <div className="min-w-0 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
                {catalogue.setMenus.length > 0 && <TabChip active={!query && tab === "menus"} onClick={() => { setTab("menus"); setQuery(""); }}>Menus</TabChip>}
                {weekly.length > 0 && <TabChip active={!query && tab === "suggestions"} onClick={() => { setTab("suggestions"); setQuery(""); }}><Sparkles className="size-3.5 text-brand" />Suggestions</TabChip>}
                {catalogue.categories.filter((c) => catalogue.items.some((i) => i.categoryId === c.id && !i.weekly)).map((c) => (
                  <TabChip key={c.id} active={!query && tab === c.id} onClick={() => { setTab(c.id); setQuery(""); }}>{c.name}</TabChip>
                ))}
              </div>
              <div className="relative sm:w-48">
                <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Chercher…" className="pl-8" />
              </div>
            </div>

            {!query && tab === "menus" ? (
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {catalogue.setMenus.map((m) => (
                  <button key={m.id} onClick={() => setMenuDialog(m)} className="glass rounded-2xl p-4 text-left transition-colors hover:border-cuisine/50 active:scale-[0.98]">
                    <p className="font-serif text-lg font-semibold">{m.name}</p>
                    <p className="mt-1 text-sm text-cuisine tabular">{m.variants.map((v) => `${m.variants.length > 1 ? `${v.label} ` : ""}${formatMenuPrice(v.priceCents)} €`).join(" · ")}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{m.steps.map((s) => s.label).join(" → ")}</p>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                {visibleItems.map((it) => {
                  const bad = conflicts(it.allergens);
                  return (
                    <button
                      key={it.id}
                      onClick={() => tapItem(it)}
                      className={cn(
                        "glass relative flex min-h-20 flex-col justify-between rounded-2xl p-3 text-left transition-colors hover:border-salle/50 active:scale-[0.97]",
                        it.is86 && "opacity-40",
                        bad.length && "border-alert/50",
                      )}
                    >
                      <span className={cn("text-sm leading-snug font-medium", it.is86 && "line-through")}>{it.name}</span>
                      <span className="mt-1 flex items-end justify-between gap-1 text-xs text-muted-foreground">
                        <span className="tabular">{it.sizes.map((s) => formatMenuPrice(s.priceCents)).join(" / ")} €</span>
                        {it.is86 ? <span className="text-alert">rupture</span> : bad.length ? <AlertTriangle className="size-3.5 text-alert" /> : null}
                      </span>
                    </button>
                  );
                })}
                {!visibleItems.length && <p className="col-span-full py-8 text-center text-sm text-muted-foreground">Aucun article.</p>}
              </div>
            )}
          </div>
        )}

        {/* ------------------------------------------------ Ticket */}
        <GlassCard id="ticket" className={cn("flex flex-col gap-3 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto", closed && "mx-auto w-full max-w-xl")}>
          <AnimatePresence initial={false}>
            {drafts.length > 0 && (
              <motion.div key="drafts" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <div className="rounded-xl border border-salle/40 bg-salle/10 p-3">
                  <p className="mb-2 text-xs font-medium tracking-wide text-salle uppercase">Nouvelle saisie</p>
                  <ul className="space-y-1.5">
                    {drafts.map((d) => (
                      <li key={d.key} className="flex items-start gap-2 text-sm">
                        <span className="w-6 shrink-0 font-semibold tabular">{d.quantity}×</span>
                        <span className="min-w-0 flex-1">
                          <span className={cn(d.conflicts.length && "text-alert")}>{d.label}</span>
                          {d.detail && <span className="block text-xs text-muted-foreground">{d.detail}</span>}
                        </span>
                        <span className="tabular">{formatCents(d.previewCents)}</span>
                        <button onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))} aria-label={`Retirer ${d.label}`} className="text-muted-foreground hover:text-alert"><X className="size-4" /></button>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button variant="outline" disabled={pending} onClick={() => saveDrafts()}><Check /> Enregistrer</Button>
                    <Button disabled={pending} onClick={() => saveDrafts(takeaway ? "all" : earliest(drafts.map((d) => d.course), live))}><Send /> Envoyer</Button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">{takeaway ? "« Envoyer » transmet toute la commande en cuisine ; « Enregistrer » la garde pour plus tard." : "« Envoyer » transmet le premier service en attente ; les suivants restent à réclamer."}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {courses.length === 0 && !drafts.length && (
            <p className="py-6 text-center text-sm text-muted-foreground">{closed ? "Commande vide." : "Touchez un plat ou un menu pour commencer la saisie."}</p>
          )}

          {courses.map((c) => {
            const lines = live.filter((i) => coursesOf(i).includes(c));
            const waiting = lines.some((i) => courseStatusOf(i, c) === "en_attente");
            const sent = lines.some((i) => courseStatusOf(i, c) === "envoye");
            const ready = lines.some((i) => i.courseReady?.[c]);
            return (
              <section key={c}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{COURSE_LABELS[c]}s{!closed && ready && <span className="animate-pulse rounded-md bg-ok/15 px-1.5 py-0.5 text-[10px] font-semibold text-ok normal-case">Prêt au passe</span>}</p>
                  {!closed && waiting && (
                    <Button size="xs" variant={c === firstPending ? "default" : "outline"} disabled={pending} onClick={() => call(() => fireAction(order.id, c), (n) => `${COURSE_LABELS[c]}s envoyé${(n ?? 0) > 1 ? "s" : ""} en cuisine`)}>
                      {c === firstPending ? <Send /> : <BellRing />} {c === firstPending ? "Envoyer" : "Réclamer"}
                    </Button>
                  )}
                  {!closed && !waiting && sent && !takeaway && (
                    <Button size="xs" variant="ghost" disabled={pending} onClick={() => call(() => servedAction(order.id, c), `${COURSE_LABELS[c]}s servis`)}><Check /> Servi</Button>
                  )}
                </div>
                <ul className="divide-y divide-glass-border rounded-xl border border-glass-border">
                  {lines.map((i) => (
                    <TicketLine
                      key={`${i.id}:${c}`}
                      item={i}
                      course={c}
                      closed={closed}
                      canManage={isManager}
                      allergensOf={(id) => catalogue.items.find((x) => x.id === id)?.allergens ?? []}
                      onVoid={() => setVoiding(i)}
                      onOffer={() => (i.offered ? call(() => offerAction(order.id, i.id, null), "Remis au prix normal") : setOffering(i))}
                    />
                  ))}
                </ul>
              </section>
            );
          })}

          {voided.length > 0 && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">{voided.length} ligne{voided.length > 1 ? "s" : ""} annulée{voided.length > 1 ? "s" : ""}</summary>
              <ul className="mt-1 space-y-0.5">{voided.map((i) => <li key={i.id} className="line-through">{i.quantity}× {i.label} — {i.voidReason}</li>)}</ul>
            </details>
          )}

          <div className="mt-auto space-y-2 border-t border-glass-border pt-3">
            {order.offeredCents > 0 && <p className="flex justify-between text-sm text-muted-foreground"><span>Offert</span><span className="tabular">−{formatCents(order.offeredCents)}</span></p>}
            <p className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">Total TTC{drafts.length ? " (hors saisie)" : ""}</span>
              <span className="font-serif text-2xl font-semibold tabular">{formatCents(order.totalCents)}</span>
            </p>
            {!closed && (
              <div className="grid grid-cols-2 gap-2">
                {firstPending && !drafts.length ? (
                  <Button variant="outline" disabled={pending} onClick={() => call(() => fireAction(order.id, "all"), (n) => `${n ?? 0} bons envoyés en cuisine`)}><ChefHat /> Tout envoyer</Button>
                ) : <span />}
                <Button
                  size="lg"
                  disabled={pending || !live.length || drafts.length > 0}
                  onClick={() => (takeaway || order.status === "addition" ? setDialog("bill") : call(() => billAction(order.id, true), "Addition demandée", () => setDialog("bill")))}
                  className="bg-emporter text-black hover:bg-emporter/90"
                >
                  <Receipt /> {takeaway ? "Remettre" : "Addition"}
                </Button>
              </div>
            )}
            {closed && order.posTicketRef && <p className="text-xs text-muted-foreground">Ticket de caisse n° {order.posTicketRef}</p>}
          </div>
        </GlassCard>
      </div>

      {/* Barre mobile */}
      {!closed && (drafts.length > 0 || live.length > 0) && (
        <a href="#ticket" className="glass-strong fixed inset-x-4 bottom-4 z-30 flex items-center justify-between rounded-2xl px-4 py-3 shadow-lg lg:hidden">
          <span className="text-sm">{drafts.length ? `${drafts.length} en saisie` : `${live.length} ligne${live.length > 1 ? "s" : ""}`}</span>
          <span className="font-semibold tabular">{formatCents(order.totalCents + draftTotal)}</span>
        </a>
      )}

      {itemDialog && <ItemDialog item={itemDialog} tableAllergies={order.allergies} covers={order.covers ?? 1} onAdd={(d) => setDrafts((ds) => [...ds, d])} onClose={() => setItemDialog(null)} />}
      {menuDialog && <MenuDialog menu={menuDialog} catalogue={catalogue} tableAllergies={order.allergies} onAdd={(d) => setDrafts((ds) => [...ds, d])} onClose={() => setMenuDialog(null)} />}
      {voiding && (
        <ReasonDialog
          title={`Annuler « ${voiding.label} »`}
          description={voiding.fireStatus === "en_attente" ? "La ligne n'a pas été envoyée : elle sera simplement retirée." : "Déjà envoyé en cuisine : l'annulation est tracée et le bon cuisine annulé."}
          presets={voiding.fireStatus === "en_attente" ? ["Erreur de saisie", "Le client a changé d'avis"] : ["Erreur de saisie", "Retour client", "Plat non conforme", "Rupture en cours de service"]}
          confirm="Annuler la ligne"
          danger
          onClose={() => setVoiding(null)}
          onConfirm={(r) => call(() => voidAction(order.id, voiding.id, r), "Ligne annulée", () => setVoiding(null))}
        />
      )}
      {offering && (
        <ReasonDialog
          title={`Offrir « ${offering.label} »`}
          description="L'article reste sur la note à 0 € avec le motif (suivi des offerts au tableau de bord)."
          presets={["Geste commercial", "Attente trop longue", "Plat non conforme", "Anniversaire", "Habitué"]}
          confirm="Offrir"
          onClose={() => setOffering(null)}
          onConfirm={(r) => call(() => offerAction(order.id, offering.id, r), "Article offert", () => setOffering(null))}
        />
      )}
      {dialog === "allergies" && (
        <AllergiesDialog value={order.allergies} onClose={() => setDialog(null)} onSave={(v) => call(() => updateOrderAction(order.id, { allergies: v }), "Allergies mises à jour", () => setDialog(null))} />
      )}
      {dialog === "transfer" && (
        <TransferDialog tables={freeTables} onClose={() => setDialog(null)} onPick={(id) => call(() => transferAction(order.id, id), "Table changée", () => setDialog(null))} />
      )}
      {dialog === "bill" && (
        <BillDialog
          order={order}
          table={table}
          pending={pending}
          onClose={() => setDialog(null)}
          onCloseOrder={(ref) => call(() => closeOrderAction(order.id, ref), takeaway ? `Commande n° ${order.number} remise au client` : `Table ${table?.label ?? ""} clôturée — à débarrasser`, () => router.push(back))}
        />
      )}
    </div>
  );
}

/** Premier service de la saisie qui n'a encore rien d'envoyé (les entrées avant les plats). */
function earliest(draftCourses: Course[], live: OrderItem[]): Course {
  const all = [...new Set([...draftCourses, ...live.filter((i) => i.fireStatus === "en_attente").flatMap(coursesOf)])];
  return all.sort((a, b) => courseRank(a) - courseRank(b))[0] ?? "plat";
}

function TabChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors",
        active ? "border-salle/40 bg-salle/15 text-foreground" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

const FIRE_BADGE = {
  en_attente: { label: "à envoyer", cls: "text-muted-foreground" },
  envoye: { label: "en cuisine", cls: "text-cuisine" },
  servi: { label: "servi", cls: "text-ok" },
} as const;

function TicketLine({ item, course, closed, canManage, allergensOf, onVoid, onOffer }: {
  item: OrderItem;
  course: Course;
  closed: boolean;
  canManage: boolean;
  allergensOf: (menuItemId: string) => AllergenCode[];
  onVoid: () => void;
  onOffer: () => void;
}) {
  const isMenu = !item.menuItemId;
  const choices = isMenu ? item.choices.filter((c) => c.course === course) : [];
  const first = !isMenu || item.choices.find((c) => c.course === course)?.position === Math.min(...item.choices.map((c) => c.position));
  const fireState = courseStatusOf(item, course);
  const flagged = isMenu ? item.allergensFlagged.filter((a) => choices.some((c) => allergensOf(c.menuItemId).includes(a))) : item.allergensFlagged;
  const fire = fireState === "envoye" && item.courseReady?.[course] ? { label: "prêt au passe", cls: "font-semibold text-ok" } : FIRE_BADGE[fireState];
  return (
    <li className={cn("flex items-start gap-2 px-3 py-2 text-sm", item.offered && "opacity-70")}>
      <span className="w-6 shrink-0 font-semibold tabular">{item.quantity}×</span>
      <div className="min-w-0 flex-1">
        {isMenu ? (
          <>
            {choices.map((c) => (
              <p key={c.id} className={cn(item.allergensFlagged.some((a) => allergensOf(c.menuItemId).includes(a)) && "text-alert")}>
                {c.label}{c.cooking && <span className="text-muted-foreground"> · {c.cooking.toLowerCase()}</span>}
              </p>
            ))}
            <p className="text-[11px] text-muted-foreground">{item.label}</p>
          </>
        ) : (
          <p className={cn(item.allergensFlagged.length && "text-alert")}>
            {item.label}{item.cooking && <span className="text-muted-foreground"> · {item.cooking.toLowerCase()}</span>}
          </p>
        )}
        <p className="flex flex-wrap gap-x-2 text-[11px]">
          <span className={fire.cls}>{fire.label}{item.sentAt && fireState !== "en_attente" ? ` ${formatTime(item.sentAt)}` : ""}</span>
          {item.seatNumber && <span className="text-muted-foreground">convive {item.seatNumber}</span>}
          {item.comment && <span className="text-muted-foreground italic">« {item.comment} »</span>}
          {flagged.length > 0 && <span className="text-alert">⚠ {flagged.map((a) => ALLERGEN_BY_CODE[a].fr).join(", ")}</span>}
          {item.offered && <span className="text-ok">offert · {item.offeredReason}</span>}
        </p>
      </div>
      {first && <span className={cn("tabular", item.offered && "line-through")}>{formatCents(item.totalCents)}</span>}
      {first && !closed && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<button className="text-muted-foreground hover:text-foreground" aria-label={`Actions pour ${item.label}`} />}><MoreHorizontal className="size-4" /></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canManage && <DropdownMenuItem onClick={onOffer}><Gift /> {item.offered ? "Ne plus offrir" : "Offrir"}</DropdownMenuItem>}
            <DropdownMenuItem className="text-alert" disabled={item.fireStatus !== "en_attente" && !canManage} onClick={onVoid}>
              <Trash2 /> {item.fireStatus === "en_attente" ? "Retirer" : "Annuler (tracé)"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}

/** Ne transmet au serveur que la demande (le prix affiché est indicatif et recalculé côté serveur). */
function toRequest(d: Draft): ItemRequest | MenuRequest {
  if (d.kind === "item") {
    return { kind: "item", menuItemId: d.menuItemId, sizeCode: d.sizeCode, optionId: d.optionId, quantity: d.quantity, comment: d.comment, cooking: d.cooking, seatNumber: d.seatNumber };
  }
  return { kind: "menu", setMenuId: d.setMenuId, variantId: d.variantId, quantity: d.quantity, comment: d.comment, seatNumber: d.seatNumber, choices: d.choices };
}
