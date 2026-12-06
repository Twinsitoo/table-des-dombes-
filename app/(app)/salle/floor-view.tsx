"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, Armchair, Check, ChefHat, Copy, Minus, Pencil, Plus, Receipt, RotateCw, Sparkles, Trash2, Users, UtensilsCrossed, X,
} from "lucide-react";
import { GlassCard, KpiCard } from "@/components/glass";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ALLERGENS, type AllergenCode } from "@/lib/constants/allergens";
import { TABLE_STATE_META } from "@/lib/salle/engine";
import { formatCents } from "@/lib/format";
import type { DiningTable, Room, TableShape, TableState } from "@/lib/salle/types";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/auth/session-context";
import { LayoutGrid, List } from "lucide-react";
import { openTableAction, saveLayoutAction, tableStateAction } from "./actions";
import { seatAction } from "./accueil/actions";

export interface TableSummary {
  table: DiningTable;
  state: TableState;
  order: {
    id: string;
    number: number;
    covers: number;
    totalCents: number;
    openedAt: string;
    pending: number;
    sent: number;
    ready: boolean;
    allergies: AllergenCode[];
    serverName: string | null;
  } | null;
  /** Prochaine réservation sur cette table (dans l’heure). */
  booking?: { time: string; guestName: string; partySize: number } | null;
  /** Table rapprochée d’une autre table occupée (même groupe). */
  joined?: { label: string; orderId: string } | null;
}

export interface WaitingGroup {
  id: string;
  name: string;
  partySize: number;
  arrivedAt: string | null;
}

const STATE_STYLE: Record<TableState, string> = {
  libre: "border-glass-border bg-glass text-muted-foreground",
  reservee: "border-cave/50 bg-cave/15 text-foreground",
  installee: "border-brand/60 bg-brand/15 text-foreground",
  commandee: "border-cuisine/60 bg-cuisine/15 text-foreground",
  servie: "border-ok/60 bg-ok/15 text-foreground",
  addition: "border-emporter/70 bg-emporter/20 text-foreground",
  a_debarrasser: "border-dashed border-alert/70 bg-alert/[0.06] text-foreground",
};
const STATE_DOT: Record<TableState, string> = {
  libre: "bg-muted-foreground/50", reservee: "bg-cave", installee: "bg-brand", commandee: "bg-cuisine", servie: "bg-ok", addition: "bg-emporter", a_debarrasser: "bg-alert",
};

function useNow(intervalMs = 30_000) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const minutesSince = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
const fmtMin = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);

export function FloorView({ rooms, tables, canEditLayout, waiting = [] }: { rooms: Room[]; tables: TableSummary[]; canEditLayout: boolean; waiting?: WaitingGroup[] }) {
  const router = useRouter();
  const now = useNow();
  const [roomId, setRoomId] = React.useState(rooms[0]?.id ?? "");
  const [editing, setEditing] = React.useState(false);
  const [opening, setOpening] = React.useState<DiningTable | null>(null);
  const [clearing, setClearing] = React.useState<DiningTable | null>(null);
  const [view, setView] = React.useState<"plan" | "liste">("plan");
  const [mine, setMine] = React.useState(false);
  const me = useSession();
  // Sur téléphone, la liste est plus lisible que le plan
  React.useEffect(() => {
    const mql = window.matchMedia("(max-width: 767px)");
    const apply = () => setView(mql.matches ? "liste" : "plan");
    apply();
    mql.addEventListener("change", apply);
    return () => mql.removeEventListener("change", apply);
  }, []);
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0];

  // Rafraîchit le plan toutes les 20 s (autres serveurs, cuisine)
  React.useEffect(() => {
    if (editing) return;
    const id = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(id);
  }, [router, editing]);

  const occupied = tables.filter((t) => t.order);
  const covers = occupied.reduce((s, t) => s + (t.order?.covers ?? 0), 0);
  const capacity = tables.reduce((s, t) => s + t.table.seats, 0);
  const bills = tables.filter((t) => t.state === "addition").length;
  const running = occupied.reduce((s, t) => s + (t.order?.totalCents ?? 0), 0);

  function onTable(t: TableSummary) {
    if (t.order) return router.push(`/salle/commande/${t.order.id}`);
    if (t.joined) return router.push(`/salle/commande/${t.joined.orderId}`);
    if (t.state === "a_debarrasser") return setClearing(t.table);
    setOpening(t.table);
  }

  if (!room) return <GlassCard>Aucune salle configurée.</GlassCard>;

  return (
    <div className="space-y-5">
      <div className="glass flex items-center justify-around rounded-2xl px-3 py-2.5 text-center text-sm sm:hidden">
        <span><b className="block font-serif text-lg tabular">{covers}</b><span className="text-xs text-muted-foreground">couverts</span></span>
        <span><b className="block font-serif text-lg tabular">{occupied.length}/{tables.length}</b><span className="text-xs text-muted-foreground">tables</span></span>
        <span className={cn(bills && "text-emporter")}><b className="block font-serif text-lg tabular">{bills}</b><span className="text-xs text-muted-foreground">additions</span></span>
      </div>
      <div className="hidden grid-cols-2 gap-3 sm:grid lg:grid-cols-4">
        <KpiCard label="Couverts en salle" value={covers} format={(v) => `${Math.round(v)} / ${capacity}`} icon={Users} accent="salle" />
        <KpiCard label="Tables occupées" value={occupied.length} format={(v) => `${Math.round(v)} / ${tables.length}`} icon={Armchair} accent="brand" />
        <KpiCard label="Additions demandées" value={bills} format={(v) => String(Math.round(v))} icon={Receipt} accent={bills ? "alert" : "ok"} />
        <KpiCard label="En cours (TTC)" value={running / 100} format={(v) => formatCents(Math.round(v * 100))} icon={UtensilsCrossed} accent="cuisine" hint="commandes ouvertes, avant encaissement" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="glass inline-flex rounded-xl p-1">
          {rooms.map((r) => {
            const n = tables.filter((t) => t.table.roomId === r.id);
            return (
              <button
                key={r.id}
                onClick={() => setRoomId(r.id)}
                className={cn("relative rounded-lg px-4 py-1.5 text-sm font-medium transition-colors", r.id === room.id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {r.id === room.id && <motion.span layoutId="room-tab" className="absolute inset-0 rounded-lg bg-salle/15" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
                <span className="relative">
                  {r.name} <span className="text-xs text-muted-foreground">{n.filter((t) => t.order).length}/{n.length}</span>
                </span>
              </button>
            );
          })}
        </div>
        {!editing && (
          <div className="flex items-center gap-1">
            <div className="glass inline-flex rounded-xl p-1" role="group" aria-label="Affichage">
              <button onClick={() => setView("plan")} aria-pressed={view === "plan"} className={cn("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium", view === "plan" ? "bg-salle/15 text-foreground" : "text-muted-foreground")}><LayoutGrid className="size-3.5" /> Plan</button>
              <button onClick={() => setView("liste")} aria-pressed={view === "liste"} className={cn("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium", view === "liste" ? "bg-salle/15 text-foreground" : "text-muted-foreground")}><List className="size-3.5" /> Liste</button>
            </div>
            {view === "liste" && (
              <button onClick={() => setMine(!mine)} aria-pressed={mine} className={cn("glass rounded-xl px-3 py-2 text-xs font-medium", mine ? "text-brand" : "text-muted-foreground")}>Mes tables</button>
            )}
          </div>
        )}
        {!editing && view === "plan" && (
          <div className="hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:flex">
            {(Object.keys(TABLE_STATE_META) as TableState[]).map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5"><span className={cn("size-2 rounded-full", STATE_DOT[s])} />{TABLE_STATE_META[s].label}</span>
            ))}
          </div>
        )}
        {canEditLayout && !editing && view === "plan" && (
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil /> Modifier le plan</Button>
        )}
      </div>

      {editing ? (
        <LayoutEditor
          room={room}
          tables={tables.filter((t) => t.table.roomId === room.id)}
          allLabels={tables.filter((t) => t.table.roomId !== room.id).map((t) => t.table.label)}
          onDone={() => {
            setEditing(false);
            router.refresh();
          }}
        />
      ) : view === "liste" ? (
        <TableList
          tables={tables.filter((t) => t.table.roomId === room.id && (!mine || t.order?.serverName === me.fullName))}
          now={now}
          onTable={onTable}
          emptyLabel={mine ? "Aucune table ouverte à votre nom dans cette salle." : "Aucune table dans cette salle."}
        />
      ) : (
        <GlassCard padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="relative min-w-[640px]" style={{ aspectRatio: `${room.width} / ${room.height}` }}>
              <FloorGrid />
              {tables.filter((t) => t.table.roomId === room.id).map((t) => (
                <TableTile key={t.table.id} room={room} summary={t} now={now} onClick={() => onTable(t)} />
              ))}
            </div>
          </div>
        </GlassCard>
      )}

      {opening && <OpenTableDialog table={opening} waiting={waiting} onClose={() => setOpening(null)} />}
      {clearing && <ClearTableDialog table={clearing} onClose={() => setClearing(null)} />}
    </div>
  );
}

const LIST_ORDER: Record<TableState, number> = { addition: 0, commandee: 1, installee: 2, servie: 3, a_debarrasser: 4, reservee: 5, libre: 6 };

/** Vue liste (mobile serveur) : tables triées par urgence, gros boutons tactiles. */
function TableList({ tables, now, onTable, emptyLabel }: { tables: TableSummary[]; now: number; onTable: (t: TableSummary) => void; emptyLabel: string }) {
  const sorted = [...tables].sort((a, b) => LIST_ORDER[a.state] - LIST_ORDER[b.state] || (a.order && b.order ? a.order.openedAt.localeCompare(b.order.openedAt) : 0) || a.table.label.localeCompare(b.table.label, "fr", { numeric: true }));
  if (!sorted.length) return <GlassCard className="text-center text-sm text-muted-foreground">{emptyLabel}</GlassCard>;
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
      {sorted.map((t) => {
        const since = t.order ? minutesSince(t.order.openedAt, now) : null;
        return (
          <motion.button
            key={t.table.id}
            layout
            whileTap={{ scale: 0.97 }}
            onClick={() => onTable(t)}
            aria-label={`Table ${t.table.label}, ${TABLE_STATE_META[t.state].label}`}
            className={cn("relative flex min-h-24 flex-col items-start gap-1 rounded-2xl border-2 p-3 text-left backdrop-blur-md", STATE_STYLE[t.state], t.state === "addition" && "animate-pulse")}
          >
            <span className="flex w-full items-center justify-between">
              <span className="font-serif text-2xl leading-none font-semibold">{t.table.label}</span>
              <span className="inline-flex items-center gap-1 text-xs"><span className={cn("size-2 rounded-full", STATE_DOT[t.state])} />{TABLE_STATE_META[t.state].label}</span>
            </span>
            {t.order ? (
              <>
                <span className="flex w-full items-center gap-1.5 text-sm"><Users className="size-3.5" />{t.order.covers}<span className="text-muted-foreground">·</span><span suppressHydrationWarning className={cn("tabular whitespace-nowrap", since! > 105 ? "font-semibold text-alert" : "text-muted-foreground")}>{fmtMin(since!)}</span></span>
                <span className="font-medium tabular">{formatCents(t.order.totalCents)}</span>
                <span className="flex flex-wrap gap-1 text-[11px]">
                  {t.order.pending > 0 && <span className="rounded-full bg-cuisine px-1.5 font-bold text-black">{t.order.pending} à envoyer</span>}
                  {t.order.ready && <span className="inline-flex items-center gap-0.5 rounded-full bg-ok px-1.5 font-bold text-black"><ChefHat className="size-3" /> prêt</span>}
                  {t.order.allergies.length > 0 && <span className="inline-flex items-center gap-0.5 rounded-full bg-alert/20 px-1.5 text-alert"><AlertTriangle className="size-3" /> allergies</span>}
                  {t.order.serverName && <span className="text-muted-foreground">{t.order.serverName.split(" ")[0]}</span>}
                </span>
              </>
            ) : t.joined ? (
              <span className="text-xs text-muted-foreground">avec la table {t.joined.label}</span>
            ) : t.booking && t.state !== "a_debarrasser" ? (
              <span className="text-xs text-cave">{t.booking.time} · {t.booking.guestName} ({t.booking.partySize})</span>
            ) : (
              <span className="text-xs text-muted-foreground">{t.state === "a_debarrasser" ? "à débarrasser" : `${t.table.seats} places`}</span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}

function FloorGrid() {
  return (
    <div
      aria-hidden
      className="absolute inset-0 opacity-40"
      style={{
        backgroundImage: "radial-gradient(circle, color-mix(in oklab, var(--foreground) 14%, transparent) 1px, transparent 1px)",
        backgroundSize: "4% 6.25%",
      }}
    />
  );
}

function pos(room: Room, t: Pick<DiningTable, "x" | "y" | "width" | "height" | "rotation">): React.CSSProperties {
  return {
    left: `${(t.x / room.width) * 100}%`,
    top: `${(t.y / room.height) * 100}%`,
    width: `${(t.width / room.width) * 100}%`,
    height: `${(t.height / room.height) * 100}%`,
    transform: t.rotation ? `rotate(${t.rotation}deg)` : undefined,
  };
}

function TableTile({ room, summary, now, onClick }: { room: Room; summary: TableSummary; now: number; onClick: () => void }) {
  const { table: t, state, order } = summary;
  const since = order ? minutesSince(order.openedAt, now) : minutesSince(t.stateSince, now);
  const long = order && since > 105;
  return (
    <motion.button
      layout
      onClick={onClick}
      whileTap={{ scale: 0.96 }}
      style={pos(room, t)}
      aria-label={`Table ${t.label}, ${TABLE_STATE_META[state].label}`}
      className={cn(
        "absolute flex flex-col items-center justify-center gap-0.5 border-2 p-1 text-center shadow-sm backdrop-blur-md transition-colors hover:brightness-125",
        t.shape === "rond" ? "rounded-full" : "rounded-2xl",
        STATE_STYLE[state],
        state === "addition" && "animate-pulse",
      )}
    >
      <span className="font-serif text-lg leading-none font-semibold">{t.label}</span>
      {order ? (
        <>
          <span className="flex items-center gap-1 text-[11px] leading-none text-muted-foreground"><Users className="size-3" />{order.covers}</span>
          <span suppressHydrationWarning className={cn("text-[11px] leading-none tabular", long ? "font-semibold text-alert" : "text-muted-foreground")}>{fmtMin(since)}</span>
          {order.pending > 0 && <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-cuisine text-[10px] font-bold text-black" title="Lignes non envoyées en cuisine">{order.pending}</span>}
          {order.ready && <span className="absolute -right-1.5 -bottom-1.5 grid size-5 place-items-center rounded-full bg-ok text-black" title="Plats prêts au passe"><ChefHat className="size-3" /></span>}
          {order.allergies.length > 0 && <AlertTriangle className="absolute -top-1.5 -left-1.5 size-4 rounded-full bg-background text-alert" aria-label="Allergies signalées" />}
        </>
      ) : summary.joined ? (
        <span className="text-[11px] leading-none text-muted-foreground">avec {summary.joined.label}</span>
      ) : (
        summary.booking && state !== "a_debarrasser" ? (
          <span className="max-w-full truncate px-0.5 text-[11px] leading-tight text-cave" title={`Réservée ${summary.booking.time} · ${summary.booking.guestName} (${summary.booking.partySize})`}>
            {summary.booking.time} · {summary.booking.partySize}p
          </span>
        ) : (
          <span className="text-[11px] leading-none text-muted-foreground">{state === "a_debarrasser" ? "à débarrasser" : `${t.seats} pl.`}</span>
        )
      )}
    </motion.button>
  );
}

// ------------------------------------------------------------------ Installer une table
function OpenTableDialog({ table, waiting, onClose }: { table: DiningTable; waiting: WaitingGroup[]; onClose: () => void }) {
  const router = useRouter();
  const [covers, setCovers] = React.useState(Math.min(table.seats, 2));
  const [allergies, setAllergies] = React.useState<AllergenCode[]>([]);
  const [pending, start] = React.useTransition();

  function seatGroup(g: WaitingGroup) {
    start(async () => {
      const res = await seatAction(g.id, [table.id]);
      if (!res.ok || !res.id) {
        toast.error(res.ok ? "Erreur" : res.error);
        return;
      }
      toast.success(`${g.name} → Table ${table.label}`);
      router.push(`/salle/commande/${res.id}`);
    });
  }

  function submit() {
    start(async () => {
      const res = await openTableAction(table.id, covers, allergies);
      if (!res.ok || !res.id) {
        toast.error(res.ok ? "Erreur" : res.error);
        return;
      }
      router.push(`/salle/commande/${res.id}`);
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Installer la table {table.label}</DialogTitle>
          <DialogDescription>{table.seats} places · ouvre une commande pour ce service.</DialogDescription>
        </DialogHeader>
        {waiting.length > 0 && (
          <div className="space-y-2">
            <Label className="block">Groupe qui attend à l’accueil</Label>
            <div className="grid max-h-48 gap-1.5 overflow-y-auto pr-1">
              {waiting.map((g) => (
                <button
                  key={g.id}
                  disabled={pending}
                  onClick={() => seatGroup(g)}
                  className={cn("flex items-center justify-between gap-2 rounded-xl border border-salle/40 bg-salle/10 px-3 py-2 text-left text-sm transition-colors hover:bg-salle/20", g.partySize > table.seats && "border-warn/50")}
                >
                  <span className="min-w-0 truncate font-medium">{g.name}</span>
                  <span className={cn("shrink-0 text-xs", g.partySize > table.seats ? "text-warn" : "text-muted-foreground")}><Users className="mr-1 inline size-3" />{g.partySize}{g.partySize > table.seats ? ` (> ${table.seats} pl.)` : ""}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Ou ouvrez la table pour un autre client :</p>
          </div>
        )}
        <div className="space-y-5">
          <div>
            <Label className="mb-2 block">Couverts</Label>
            <div className="flex items-center gap-3">
              <Button variant="outline" size="icon-lg" onClick={() => setCovers((c) => Math.max(1, c - 1))} aria-label="Un couvert de moins"><Minus /></Button>
              <span className="w-12 text-center font-serif text-4xl font-semibold tabular">{covers}</span>
              <Button variant="outline" size="icon-lg" onClick={() => setCovers((c) => Math.min(40, c + 1))} aria-label="Un couvert de plus"><Plus /></Button>
              {covers > table.seats && <span className="text-xs text-warn">au-delà des {table.seats} places</span>}
            </div>
          </div>
          <div>
            <Label className="mb-2 block">Allergies signalées par la table</Label>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const on = allergies.includes(a.code);
                return (
                  <button
                    key={a.code}
                    onClick={() => setAllergies((l) => (on ? l.filter((x) => x !== a.code) : [...l, a.code]))}
                    aria-pressed={on}
                    className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "border-alert/50 bg-alert/20 text-alert" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground")}
                  >
                    {a.fr}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">Les plats concernés seront signalés au serveur et en cuisine.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={submit} disabled={pending} size="lg"><Check /> Installer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ClearTableDialog({ table, onClose }: { table: DiningTable; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Table {table.label} débarrassée ?</DialogTitle>
          <DialogDescription>Elle redevient libre et réservable.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Pas encore</Button>
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await tableStateAction(table.id, "libre");
                if (!res.ok) return void toast.error(res.error);
                toast.success(`Table ${table.label} libre`);
                onClose();
                router.refresh();
              })
            }
          >
            <Sparkles /> Table prête
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Éditeur de plan
interface DraftTable {
  key: string;
  id: string | null;
  label: string;
  shape: TableShape;
  seats: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  busy: boolean;
}

const SNAP = 10;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

function LayoutEditor({ room, tables, allLabels, onDone }: { room: Room; tables: TableSummary[]; allLabels: string[]; onDone: () => void }) {
  const [draft, setDraft] = React.useState<DraftTable[]>(() =>
    tables.map((t) => ({ key: t.table.id, id: t.table.id, label: t.table.label, shape: t.table.shape, seats: t.table.seats, x: t.table.x, y: t.table.y, width: t.table.width, height: t.table.height, rotation: t.table.rotation, busy: !!t.order })),
  );
  const [selected, setSelected] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const canvas = React.useRef<HTMLDivElement>(null);
  const drag = React.useRef<{ key: string; sx: number; sy: number; x: number; y: number } | null>(null);
  const sel = draft.find((d) => d.key === selected) ?? null;
  const seats = draft.reduce((s, d) => s + d.seats, 0);

  const update = (key: string, patch: Partial<DraftTable>) => setDraft((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  function onPointerDown(e: React.PointerEvent, d: DraftTable) {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setSelected(d.key);
    drag.current = { key: d.key, sx: e.clientX, sy: e.clientY, x: d.x, y: d.y };
  }
  function onPointerMove(e: React.PointerEvent) {
    const g = drag.current;
    const rect = canvas.current?.getBoundingClientRect();
    if (!g || !rect) return;
    const d = draft.find((x) => x.key === g.key)!;
    const nx = snap(g.x + ((e.clientX - g.sx) / rect.width) * room.width);
    const ny = snap(g.y + ((e.clientY - g.sy) / rect.height) * room.height);
    update(g.key, { x: Math.max(0, Math.min(room.width - d.width, nx)), y: Math.max(0, Math.min(room.height - d.height, ny)) });
  }

  function nextLabel() {
    const used = new Set([...allLabels, ...draft.map((d) => d.label)].map((l) => l.toLowerCase()));
    const prefix = room.isOutdoor ? "T" : "";
    for (let i = 1; i < 200; i++) if (!used.has(`${prefix}${i}`.toLowerCase())) return `${prefix}${i}`;
    return `${prefix}${Date.now() % 1000}`;
  }

  function add(from?: DraftTable) {
    const key = `new-${Math.random().toString(36).slice(2)}`;
    const base = from ?? { shape: "carre" as TableShape, seats: 2, width: 80, height: 80, rotation: 0, x: room.width / 2 - 40, y: room.height / 2 - 40 };
    const t: DraftTable = { key, id: null, label: nextLabel(), shape: base.shape, seats: base.seats, width: base.width, height: base.height, rotation: base.rotation, x: snap(Math.min(room.width - base.width, base.x + (from ? 30 : 0))), y: snap(Math.min(room.height - base.height, base.y + (from ? 30 : 0))), busy: false };
    setDraft((ds) => [...ds, t]);
    setSelected(key);
  }

  function setShape(d: DraftTable, shape: TableShape) {
    const dims = shape === "rectangle" ? { width: 130, height: 85 } : shape === "rond" ? { width: Math.max(80, d.width), height: Math.max(80, d.width) } : { width: 80, height: 80 };
    update(d.key, { shape, ...dims });
  }

  function save() {
    start(async () => {
      const res = await saveLayoutAction(room.id, draft.map(({ id, label, shape, seats, x, y, width, height, rotation }) => ({ id, roomId: room.id, label, shape, seats, x: Math.round(x), y: Math.round(y), width, height, rotation })));
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Plan « ${room.name} » enregistré`);
      onDone();
    });
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <GlassCard padding="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-glass-border px-4 py-2.5">
          <p className="text-sm text-muted-foreground">Glissez les tables pour les placer. <strong className="text-foreground">{draft.length} tables · {seats} couverts</strong></p>
          <Button size="sm" variant="outline" onClick={() => add()}><Plus /> Ajouter une table</Button>
        </div>
        <div className="overflow-x-auto">
          <div
            ref={canvas}
            className="relative min-w-[640px] touch-none select-none"
            style={{ aspectRatio: `${room.width} / ${room.height}` }}
            onPointerMove={onPointerMove}
            onPointerUp={() => (drag.current = null)}
            onPointerDown={(e) => e.target === e.currentTarget && setSelected(null)}
          >
            <FloorGrid />
            {draft.map((d) => (
              <div
                key={d.key}
                onPointerDown={(e) => onPointerDown(e, d)}
                style={pos(room, d)}
                className={cn(
                  "absolute flex cursor-grab flex-col items-center justify-center border-2 bg-glass text-center backdrop-blur-md active:cursor-grabbing",
                  d.shape === "rond" ? "rounded-full" : "rounded-2xl",
                  d.key === selected ? "border-salle bg-salle/20 shadow-[0_0_24px_-6px_var(--salle)]" : "border-glass-border",
                )}
              >
                <span className="pointer-events-none font-serif text-lg leading-none font-semibold">{d.label}</span>
                <span className="pointer-events-none text-[11px] text-muted-foreground">{d.seats} pl.</span>
              </div>
            ))}
          </div>
        </div>
      </GlassCard>

      <GlassCard className="space-y-4">
        {sel ? (
          <>
            <div className="flex items-center justify-between">
              <p className="font-serif text-lg font-semibold">Table {sel.label}</p>
              <button onClick={() => setSelected(null)} aria-label="Fermer" className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="tb-label">Numéro</Label>
                <Input id="tb-label" value={sel.label} maxLength={8} onChange={(e) => update(sel.key, { label: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tb-seats">Places</Label>
                <Input id="tb-seats" type="number" min={1} max={30} value={sel.seats} onChange={(e) => update(sel.key, { seats: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Forme</Label>
              <div className="flex gap-1.5">
                {(["carre", "rectangle", "rond"] as const).map((s) => (
                  <button key={s} onClick={() => setShape(sel, s)} className={cn("flex-1 rounded-lg border px-2 py-1.5 text-sm capitalize", sel.shape === s ? "border-salle/50 bg-salle/15" : "border-glass-border bg-glass text-muted-foreground")}>
                    {s === "carre" ? "Carrée" : s === "rond" ? "Ronde" : "Rect."}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="tb-w">Largeur</Label>
                <Input id="tb-w" type="number" step={10} min={40} max={400} value={sel.width} onChange={(e) => update(sel.key, { width: Math.max(40, Math.min(400, Number(e.target.value) || 40)) })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tb-h">Profondeur</Label>
                <Input id="tb-h" type="number" step={10} min={40} max={400} value={sel.height} disabled={sel.shape === "rond"} onChange={(e) => update(sel.key, { height: Math.max(40, Math.min(400, Number(e.target.value) || 40)) })} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => update(sel.key, { rotation: sel.rotation >= 90 ? 0 : sel.rotation + 45 })}><RotateCw /> {sel.rotation}°</Button>
              <Button variant="outline" size="sm" onClick={() => add(sel)}><Copy /> Dupliquer</Button>
              <Button
                variant="outline"
                size="sm"
                disabled={sel.busy}
                title={sel.busy ? "Table occupée" : undefined}
                className="text-alert"
                onClick={() => {
                  setDraft((ds) => ds.filter((d) => d.key !== sel.key));
                  setSelected(null);
                }}
              >
                <Trash2 /> Supprimer
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Sélectionnez une table pour changer son numéro, ses places ou sa forme.</p>
        )}
        <div className="flex gap-2 border-t border-glass-border pt-4">
          <Button variant="ghost" className="flex-1" onClick={onDone}>Annuler</Button>
          <Button className="flex-1" onClick={save} disabled={pending}><Check /> Enregistrer</Button>
        </div>
      </GlassCard>
    </div>
  );
}
