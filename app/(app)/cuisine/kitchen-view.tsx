"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { AlertTriangle, BellRing, Check, ChefHat, Clock, Flame, Hourglass, Maximize, Minimize, RotateCcw, Send, ShoppingBag, Volume2, VolumeX } from "lucide-react";
import { GlassCard } from "@/components/glass";
import { Button } from "@/components/ui/button";
import { ALLERGEN_BY_CODE } from "@/lib/constants/allergens";
import { COURSE_LABELS, STATION_LABELS } from "@/lib/carte/labels";
import { courseRank } from "@/lib/salle/engine";
import type { KitchenBoard, UpcomingDish } from "@/lib/data/salle";
import type { Station } from "@/lib/carte/types";
import type { KitchenTicket } from "@/lib/salle/types";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ticketStatusAction } from "./actions";

type Filter = "tout" | Station;
const STATIONS: Station[] = ["chaud", "froid", "patisserie", "bar"];
const ACTIVE = ["recu", "en_preparation", "pret"] as const;

interface Card {
  key: string;
  orderId: string;
  orderNumber: number;
  tableLabel: string | null;
  isTakeaway: boolean;
  firedAt: string;
  target: number;
  tickets: KitchenTicket[];
}

function useNow(start: number, ms = 1000) {
  const [now, setNow] = React.useState(start);
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Bip court (pas de fichier audio) : nouveau bon reçu. */
function beep(ctx: AudioContext | null) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = "sine";
  o.frequency.value = 880;
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + 0.4);
}

export function KitchenView({ board, realtime, serverNow }: { board: KitchenBoard; realtime: boolean; serverNow: number }) {
  const router = useRouter();
  const now = useNow(serverNow);
  const [filter, setFilter] = React.useState<Filter>("tout");
  const [sound, setSound] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const [busy, setBusy] = React.useState<Set<string>>(new Set());
  const [optimistic, setOptimistic] = React.useState<Record<string, KitchenTicket["status"]>>({});
  const audio = React.useRef<AudioContext | null>(null);
  const seen = React.useRef<Set<string> | null>(null);

  // Temps réel : Supabase Realtime si configuré, sinon rafraîchissement toutes les 5 s
  React.useEffect(() => {
    const id = setInterval(() => router.refresh(), realtime ? 30_000 : 5_000);
    if (!realtime) return () => clearInterval(id);
    let cleanup = () => {};
    import("@/lib/supabase/client").then(({ createClient }) => {
      const sb = createClient();
      const ch = sb
        .channel("kds")
        .on("postgres_changes", { event: "*", schema: "public", table: "kitchen_tickets" }, () => router.refresh())
        .subscribe();
      cleanup = () => void sb.removeChannel(ch);
    });
    return () => {
      clearInterval(id);
      cleanup();
    };
  }, [router, realtime]);

  // Les états optimistes sont remplacés par les données serveur à chaque rafraîchissement
  React.useEffect(() => setOptimistic({}), [board]);

  // Nouveaux bons → bip + toast
  React.useEffect(() => {
    const ids = new Set(board.tickets.filter((k) => k.status === "recu").map((k) => k.id));
    if (seen.current) {
      const fresh = [...ids].filter((id) => !seen.current!.has(id));
      if (fresh.length) {
        if (sound) beep(audio.current);
        const k = board.tickets.find((t) => t.id === fresh[0]);
        toast(`Nouveau bon — ${k?.isTakeaway ? `emporter n° ${k.orderNumber}` : `table ${k?.tableLabel ?? "?"}`}`, { icon: <BellRing className="size-4" /> });
      }
    }
    seen.current = new Set([...(seen.current ?? []), ...ids]);
  }, [board, sound]);

  React.useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const status = (k: KitchenTicket) => optimistic[k.id] ?? k.status;
  const inStation = (k: KitchenTicket) => filter === "tout" || k.station === filter;
  const tickets = board.tickets.filter(inStation);
  const active = tickets.filter((k) => (ACTIVE as readonly string[]).includes(status(k)));
  const served = tickets.filter((k) => !(ACTIVE as readonly string[]).includes(status(k)));

  const cards = group(active).sort((a, b) => a.firedAt.localeCompare(b.firedAt));
  const servedCards = group(served).sort((a, b) => b.firedAt.localeCompare(a.firedAt)).slice(0, 8);

  function move(ids: string[], to: KitchenTicket["status"]) {
    if (!ids.length) return;
    setOptimistic((o) => ({ ...o, ...Object.fromEntries(ids.map((id) => [id, to])) }));
    setBusy((b) => new Set([...b, ...ids]));
    ticketStatusAction(ids, to).then((res) => {
      setBusy((b) => new Set([...b].filter((x) => !ids.includes(x))));
      if (!res.ok) {
        setOptimistic((o) => Object.fromEntries(Object.entries(o).filter(([k]) => !ids.includes(k))));
        toast.error(res.error);
      }
      router.refresh();
    });
  }

  function toggleSound() {
    if (!sound) {
      audio.current ??= new AudioContext();
      void audio.current.resume();
      beep(audio.current);
    }
    setSound((s) => !s);
  }

  async function toggleFull() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      toast.error("Plein écran indisponible sur cet appareil");
    }
  }

  // Récapitulatif « à produire » : plats lancés ou reçus, agrégés
  const toProduce = aggregate(active.filter((k) => status(k) !== "pret"));
  const counts = {
    recu: active.filter((k) => status(k) === "recu").length,
    prep: active.filter((k) => status(k) === "en_preparation").length,
    pret: active.filter((k) => status(k) === "pret").length,
  };
  const late = cards.filter((c) => minutes(c.firedAt, now) >= c.target && c.tickets.some((k) => status(k) !== "pret")).length;

  return (
    <div className="space-y-4">
      {/* Barre de commande */}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-2 flex items-center gap-2 font-serif text-3xl font-semibold"><ChefHat className="size-7 text-cuisine" /> Cuisine</h1>
        <div className="glass inline-flex rounded-xl p-1">
          {(["tout", ...STATIONS] as Filter[]).map((s) => {
            const n = board.tickets.filter((k) => (s === "tout" || k.station === s) && (ACTIVE as readonly string[]).includes(status(k))).length;
            if (s !== "tout" && !n && filter !== s) return null;
            return (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={cn("rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors", filter === s ? "bg-cuisine/20 text-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {s === "tout" ? "Tous les postes" : STATION_LABELS[s]} <span className="text-xs text-muted-foreground tabular">{n}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand" />{counts.recu} à lancer</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-cuisine" />{counts.prep} en cours</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-ok" />{counts.pret} au passe</span>
          {late > 0 && <span className="inline-flex items-center gap-1.5 font-semibold text-alert"><Flame className="size-4" />{late} en retard</span>}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="font-serif text-2xl tabular">{formatTime(new Date(now))}</span>
          <Button variant="outline" size="icon" onClick={toggleSound} aria-label={sound ? "Couper le son" : "Activer le son"} aria-pressed={sound}>{sound ? <Volume2 /> : <VolumeX />}</Button>
          <Button variant="outline" size="icon" onClick={toggleFull} aria-label="Plein écran">{full ? <Minimize /> : <Maximize />}</Button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
        {/* Bons */}
        <div className="min-w-0">
          {cards.length === 0 ? (
            <GlassCard className="flex flex-col items-center gap-2 py-16 text-center">
              <Check className="size-10 text-ok" />
              <p className="font-serif text-xl">Aucun bon en cours</p>
              <p className="text-sm text-muted-foreground">Les commandes envoyées par la salle apparaissent ici en temps réel.</p>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(15.5rem,1fr))] items-start gap-3">
              <AnimatePresence initial={false}>
                {cards.map((c) => (
                  <TicketCard key={c.key} card={c} now={now} status={status} busy={busy} onMove={move} />
                ))}
              </AnimatePresence>
            </div>
          )}

          {servedCards.length > 0 && (
            <div className="mt-6">
              <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Envoyés récemment</p>
              <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                {servedCards.map((c) => (
                  <div key={c.key} className="glass flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-sm opacity-70">
                    <span className="font-semibold">{c.isTakeaway ? `Emp. ${c.orderNumber}` : `T. ${c.tableLabel ?? "?"}`}</span>
                    <span className="max-w-40 truncate text-muted-foreground">{c.tickets.map((k) => k.label).join(", ")}</span>
                    <Button size="xs" variant="ghost" onClick={() => move(c.tickets.map((k) => k.id), "pret")}><RotateCcw /> Rappeler</Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* À produire / à suivre */}
        <div className="space-y-4">
          <GlassCard padding="sm">
            <p className="mb-2 flex items-center gap-2 px-1 text-sm font-medium"><Flame className="size-4 text-cuisine" /> À produire</p>
            {toProduce.length === 0 ? (
              <p className="px-1 py-2 text-sm text-muted-foreground">Rien en attente.</p>
            ) : (
              <ul className="space-y-1">
                {toProduce.map((a) => (
                  <li key={a.label} className="flex items-baseline justify-between gap-2 rounded-lg px-1 py-0.5 text-sm">
                    <span className="min-w-0">{a.label}{a.cookings && <span className="block text-xs text-muted-foreground">{a.cookings}</span>}</span>
                    <span className="font-serif text-xl font-semibold text-cuisine tabular">{a.qty}</span>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
          <Upcoming dishes={board.upcoming} />
        </div>
      </div>
    </div>
  );
}

function group(tickets: KitchenTicket[]): Card[] {
  const map = new Map<string, Card>();
  for (const k of tickets) {
    const key = `${k.orderId}:${k.firedAt}`;
    const c = map.get(key) ?? { key, orderId: k.orderId, orderNumber: k.orderNumber, tableLabel: k.tableLabel, isTakeaway: k.isTakeaway, firedAt: k.firedAt, target: k.targetMinutes, tickets: [] };
    c.tickets.push(k);
    c.target = Math.max(c.target, k.targetMinutes);
    map.set(key, c);
  }
  return [...map.values()];
}

function aggregate(tickets: KitchenTicket[]) {
  const m = new Map<string, { label: string; qty: number; cookings: Map<string, number> }>();
  for (const k of tickets) {
    const a = m.get(k.label) ?? { label: k.label, qty: 0, cookings: new Map() };
    a.qty += k.quantity;
    if (k.cooking) a.cookings.set(k.cooking, (a.cookings.get(k.cooking) ?? 0) + k.quantity);
    m.set(k.label, a);
  }
  return [...m.values()]
    .sort((a, b) => b.qty - a.qty || a.label.localeCompare(b.label, "fr"))
    .map((a) => ({ label: a.label, qty: a.qty, cookings: [...a.cookings].map(([c, n]) => `${n} ${c.toLowerCase()}`).join(", ") || null }));
}

const minutes = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));

const STEP_STYLE: Record<string, string> = {
  recu: "border-l-brand",
  en_preparation: "border-l-cuisine bg-cuisine/[0.07]",
  pret: "border-l-ok bg-ok/10",
};

function TicketCard({ card, now, status, busy, onMove }: {
  card: Card;
  now: number;
  status: (k: KitchenTicket) => KitchenTicket["status"];
  busy: Set<string>;
  onMove: (ids: string[], to: KitchenTicket["status"]) => void;
}) {
  const elapsed = minutes(card.firedAt, now);
  const allReady = card.tickets.every((k) => status(k) === "pret");
  const anyWaiting = card.tickets.some((k) => status(k) === "recu");
  const tone = allReady ? "ok" : elapsed >= card.target ? "alert" : elapsed >= card.target * 0.6 ? "warn" : "ok";
  const allergens = [...new Set(card.tickets.flatMap((k) => k.allergens))];
  const byCourse = [...new Set(card.tickets.map((k) => k.course))].sort((a, b) => courseRank(a) - courseRank(b));
  const ids = card.tickets.map((k) => k.id);
  const pending = ids.some((id) => busy.has(id));

  const next = (k: KitchenTicket) => (status(k) === "recu" ? "en_preparation" : status(k) === "en_preparation" ? "pret" : "en_preparation");

  return (
    <motion.article
      layout
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.18 }}
      className={cn(
        "glass flex flex-col overflow-hidden rounded-2xl border-t-4",
        tone === "alert" && "border-t-alert shadow-[0_0_30px_-10px_var(--alert)]",
        tone === "warn" && "border-t-cuisine",
        tone === "ok" && (allReady ? "border-t-ok" : "border-t-brand"),
      )}
    >
      <header className="flex items-start justify-between gap-2 px-3.5 pt-3 pb-2">
        <div>
          <p className="flex items-center gap-1.5 font-serif text-2xl leading-none font-semibold">
            {card.isTakeaway ? <><ShoppingBag className="size-5 text-emporter" /> {card.orderNumber}</> : <>Table {card.tableLabel ?? "?"}</>}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">n° {card.orderNumber} · envoyé {formatTime(card.firedAt)}</p>
        </div>
        <span className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1 text-lg font-semibold tabular", tone === "alert" ? "animate-pulse bg-alert/20 text-alert" : tone === "warn" ? "bg-cuisine/15 text-cuisine" : "bg-ok/12 text-ok")}>
          <Clock className="size-4" />{elapsed}′
        </span>
      </header>

      {allergens.length > 0 && (
        <div className="mx-3.5 mb-2 flex items-center gap-1.5 rounded-lg bg-alert px-2.5 py-1.5 text-sm font-bold text-white">
          <AlertTriangle className="size-4 shrink-0" /> ALLERGIE : {allergens.map((a) => ALLERGEN_BY_CODE[a].fr.toUpperCase()).join(", ")}
        </div>
      )}

      <div className="flex-1 space-y-2 px-2 pb-2">
        {byCourse.map((course) => (
          <div key={course}>
            {byCourse.length > 1 && <p className="px-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{COURSE_LABELS[course]}</p>}
            <ul className="space-y-1">
              {card.tickets.filter((k) => k.course === course).map((k) => (
                <li key={k.id}>
                  <button
                    onClick={() => onMove([k.id], next(k))}
                    disabled={busy.has(k.id)}
                    className={cn("flex w-full items-start gap-2 rounded-lg border-l-4 px-2 py-1.5 text-left transition-colors hover:bg-foreground/5", STEP_STYLE[status(k)])}
                  >
                    <span className="w-6 shrink-0 text-lg leading-tight font-bold tabular">{k.quantity}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block leading-tight font-medium", status(k) === "pret" && "text-ok")}>{k.label}</span>
                      {k.cooking && <span className="mt-0.5 inline-block rounded bg-cuisine/20 px-1.5 text-sm font-semibold text-cuisine uppercase">{k.cooking}</span>}
                      {k.comment && <span className="block text-sm text-warn italic">« {k.comment} »</span>}
                      {k.allergens.length > 0 && <span className="block text-xs font-semibold text-alert">⚠ {k.allergens.map((a) => ALLERGEN_BY_CODE[a].fr).join(", ")}</span>}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {status(k) === "recu" ? "" : status(k) === "en_preparation" ? <Hourglass className="size-3.5 text-cuisine" /> : <Check className="size-4 text-ok" />}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <footer className="grid grid-cols-2 gap-1.5 border-t border-glass-border p-2">
        {allReady ? (
          <>
            <Button variant="ghost" disabled={pending} onClick={() => onMove(ids, "en_preparation")}><RotateCcw /> Relancer</Button>
            <Button disabled={pending} onClick={() => onMove(ids, "servi")} className="bg-ok text-black hover:bg-ok/90"><Send /> Envoyé</Button>
          </>
        ) : (
          <>
            <Button variant="outline" disabled={pending || !anyWaiting} onClick={() => onMove(card.tickets.filter((k) => status(k) === "recu").map((k) => k.id), "en_preparation")}><Flame /> Lancer</Button>
            <Button disabled={pending} onClick={() => onMove(card.tickets.filter((k) => status(k) !== "pret").map((k) => k.id), "pret")} className="bg-ok text-black hover:bg-ok/90"><Check /> Prêt</Button>
          </>
        )}
      </footer>
    </motion.article>
  );
}

function Upcoming({ dishes }: { dishes: UpcomingDish[] }) {
  const byOrder = new Map<string, UpcomingDish[]>();
  for (const d of dishes) byOrder.set(d.orderId, [...(byOrder.get(d.orderId) ?? []), d]);
  return (
    <GlassCard padding="sm">
      <p className="mb-2 flex items-center gap-2 px-1 text-sm font-medium"><Hourglass className="size-4 text-brand" /> À suivre <span className="text-xs text-muted-foreground">(pas encore réclamé)</span></p>
      {byOrder.size === 0 ? (
        <p className="px-1 py-2 text-sm text-muted-foreground">Aucun plat en attente en salle.</p>
      ) : (
        <ul className="space-y-2">
          {[...byOrder.values()].map((list) => (
            <li key={list[0].orderId} className="rounded-lg border border-glass-border px-2.5 py-2">
              <p className="mb-0.5 text-sm font-semibold">Table {list[0].tableLabel ?? "?"} <span className="font-normal text-muted-foreground">· {list[0].covers ?? "?"} couv.</span></p>
              <ul className="text-sm text-muted-foreground">
                {list.sort((a, b) => courseRank(a.course) - courseRank(b.course)).map((d, i) => (
                  <li key={i} className={cn(d.allergens.length && "text-alert")}>
                    {d.quantity}× {d.label}{d.cooking ? ` · ${d.cooking.toLowerCase()}` : ""}
                    <span className="text-[11px]"> — {COURSE_LABELS[d.course].toLowerCase()}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}
