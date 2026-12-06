"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowRight, BellRing, CalendarClock, Check, DoorOpen, Info, LogOut, Minus, Plus, Sparkles, UserPlus, Users,
} from "lucide-react";
import { GlassCard, GlassCardHeader } from "@/components/glass";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ALLERGENS, type AllergenCode } from "@/lib/constants/allergens";
import type { AccueilData, AccueilGroup, AccueilTable } from "@/lib/data/accueil";
import { cn } from "@/lib/utils";
import { arrivedAction, leftQueueAction, seatAction, tableReadyAction, walkInAction } from "./actions";

const timeFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const hhmm = (iso: string) => timeFmt.format(new Date(iso));
const minutesSince = (iso: string | null | undefined, now: number) => (iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000)) : 0);

function useNow(intervalMs = 15_000) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function AccueilView({ data, serverNow }: { data: AccueilData; serverNow: number }) {
  const router = useRouter();
  const clientNow = useNow();
  const now = Math.max(clientNow, serverNow);
  const [groupId, setGroupId] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [roomId, setRoomId] = React.useState(data.rooms.find((r) => !r.outdoor)?.id ?? data.rooms[0]?.id ?? "");
  const [pending, start] = React.useTransition();

  const tableById = React.useMemo(() => new Map(data.tables.map((t) => [t.id, t])), [data.tables]);
  const labels = (ids: string[]) => ids.map((id) => tableById.get(id)?.label ?? "?").join(" + ");
  const group = [...data.waiting, ...data.expected].find((g) => g.id === groupId) ?? null;

  // Rafraîchit toutes les 10 s : un serveur installe, une table se libère…
  React.useEffect(() => {
    const id = setInterval(() => !pending && router.refresh(), 10_000);
    return () => clearInterval(id);
  }, [router, pending]);

  // Le groupe sélectionné a disparu (installé depuis une autre tablette)
  React.useEffect(() => {
    if (groupId && !group) {
      setGroupId(null);
      setPicked([]);
    }
  }, [groupId, group]);

  function select(g: AccueilGroup | null) {
    if (!g || g.id === groupId) {
      setGroupId(null);
      setPicked([]);
      return;
    }
    setGroupId(g.id);
    setPicked(g.suggestion);
    const first = tableById.get(g.suggestion[0] ?? "");
    if (first) setRoomId(first.roomId);
  }

  function seat(g: AccueilGroup, ids: string[]) {
    if (!ids.length) return void toast.error("Choisissez une table sur le plan.");
    start(async () => {
      const res = await seatAction(g.id, ids);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${g.name} → Table ${labels(ids)}`, { description: `${g.partySize} couvert${g.partySize > 1 ? "s" : ""}, commande ouverte en salle.` });
      setGroupId(null);
      setPicked([]);
      router.refresh();
    });
  }

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) {
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? "Erreur");
      toast.success(ok);
      router.refresh();
    });
  }

  function onTable(t: AccueilTable) {
    if (t.status === "a_debarrasser") return act(() => tableReadyAction(t.id), `Table ${t.label} prête`);
    if (t.status === "occupee") {
      if (t.orderId) router.push(`/salle/commande/${t.orderId}`);
      return;
    }
    if (!group) return void toast.info("Sélectionnez d’abord un groupe dans la file « À installer ».");
    setPicked((p) => (p.includes(t.id) ? p.filter((x) => x !== t.id) : [...p, t.id]));
  }

  const free = data.tables.filter((t) => t.status === "libre");
  const toClear = data.tables.filter((t) => t.status === "a_debarrasser");
  const seatsFree = free.reduce((s, t) => s + t.seats, 0);
  const free2 = free.filter((t) => t.seats <= 2).length;
  const pickedSeats = picked.reduce((s, id) => s + (tableById.get(id)?.seats ?? 0), 0);

  return (
    <div className="space-y-5">
      {/* Résumé instantané */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Tables libres" value={`${free.length}`} hint={`${seatsFree} places · ${free2} table${free2 > 1 ? "s" : ""} de 2`} tone={free.length ? "ok" : "alert"} />
        <Stat label="À installer" value={`${data.waiting.length}`} hint={`${data.waiting.reduce((s, g) => s + g.partySize, 0)} personnes à l’accueil`} tone={data.waiting.length ? "warn" : "muted"} />
        <Stat label="Attendus dans l’heure" value={`${data.expected.length}`} hint={`${data.expected.reduce((s, g) => s + g.partySize, 0)} couverts réservés`} tone="muted" />
        <Stat label="À débarrasser" value={`${toClear.length}`} hint={toClear.length ? `table ${toClear.map((t) => t.label).join(", ")}` : "salle propre"} tone={toClear.length ? "warn" : "muted"} />
      </div>

      {/* Alertes de mise en place */}
      <AnimatePresence initial={false}>
        {data.alerts.map((a) => (
          <motion.div
            key={a.id}
            layout
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            role={a.tone === "alert" ? "alert" : "status"}
            className={cn(
              "flex items-start gap-3 rounded-2xl border px-4 py-3 backdrop-blur-md",
              a.tone === "alert" ? "border-alert/50 bg-alert/10" : a.tone === "warn" ? "border-warn/50 bg-warn/10" : "border-salle/40 bg-salle/10",
            )}
          >
            {a.tone === "info" ? <Info className="mt-0.5 size-5 shrink-0 text-salle" /> : <AlertTriangle className={cn("mt-0.5 size-5 shrink-0", a.tone === "alert" ? "text-alert" : "text-warn")} />}
            <div className="min-w-0">
              <p className="text-sm font-semibold">{a.title}</p>
              <p className="text-sm text-muted-foreground">{a.detail}</p>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        {/* Plan */}
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="glass inline-flex rounded-xl p-1">
              {data.rooms.map((r) => {
                const n = data.tables.filter((t) => t.roomId === r.id);
                return (
                  <button
                    key={r.id}
                    onClick={() => setRoomId(r.id)}
                    className={cn("relative rounded-lg px-4 py-1.5 text-sm font-medium transition-colors", r.id === roomId ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
                  >
                    {r.id === roomId && <motion.span layoutId="accueil-room" className="absolute inset-0 rounded-lg bg-salle/15" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
                    <span className="relative">{r.name} <span className="text-xs text-muted-foreground">{n.filter((t) => t.status === "libre").length} libres</span></span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <Legend className="border-ok/60 bg-ok/10" label="Libre" />
              <Legend className="border-brand/60 bg-brand/15" label="Occupée" />
              <Legend className="border-dashed border-alert/70" label="À débarrasser" />
              {group && <Legend className="border-salle bg-salle/25" label="Proposée" />}
            </div>
          </div>

          <FloorPlan
            room={data.rooms.find((r) => r.id === roomId) ?? data.rooms[0]}
            tables={data.tables.filter((t) => t.roomId === roomId)}
            group={group}
            picked={picked}
            now={now}
            onTable={onTable}
          />

          <AnimatePresence>
            {group && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
                <GlassCard className="flex flex-wrap items-center gap-3 border-salle/40">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif text-lg font-semibold">
                      {group.name} <span className="text-muted-foreground">({group.partySize})</span>
                      <ArrowRight className="mx-2 inline size-4 text-salle" />
                      {picked.length ? `Table ${labels(picked)}` : "choisir une table"}
                    </p>
                    <p className={cn("text-xs", picked.length && pickedSeats < group.partySize ? "text-warn" : "text-muted-foreground")}>
                      {picked.length
                        ? `${pickedSeats} place${pickedSeats > 1 ? "s" : ""}${pickedSeats < group.partySize ? " : pas assez, ajoutez une table" : ""}${picked.length > 1 ? " · tables à rapprocher" : ""}`
                        : "Touchez une table libre sur le plan."}
                    </p>
                  </div>
                  <Button variant="ghost" onClick={() => select(null)}>Annuler</Button>
                  <Button size="lg" disabled={pending || !picked.length} onClick={() => seat(group, picked)}><Check /> Installer</Button>
                </GlassCard>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Colonne accueil */}
        <div className="space-y-5">
          <WalkInForm disabled={pending} onDone={() => router.refresh()} />

          <GlassCard>
            <GlassCardHeader title="À installer" description="Arrivés à l’accueil, dans l’ordre d’arrivée" icon={BellRing} accent="emporter" />
            {data.waiting.length ? (
              <ul className="space-y-2">
                {data.waiting.map((g) => {
                  const wait = minutesSince(g.arrivedAt, now);
                  return (
                    <li key={g.id} className={cn("rounded-xl border p-3 transition-colors", g.id === groupId ? "border-salle/60 bg-salle/10" : "border-glass-border bg-glass")}>
                      <div className="flex items-start justify-between gap-2">
                        <button className="min-w-0 text-left" onClick={() => select(g)}>
                          <p className="truncate font-medium">{g.name}</p>
                          <p className="text-xs text-muted-foreground">
                            <Users className="mr-1 inline size-3" />{g.partySize} pers.
                            {!g.walkIn && g.at && <> · résa {hhmm(g.at)}</>}
                            {g.occasion && <> · {g.occasion}</>}
                          </p>
                        </button>
                        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs tabular", wait >= 10 ? "bg-alert/15 text-alert" : "bg-glass text-muted-foreground")}>{wait} min</span>
                      </div>
                      {g.allergies.length > 0 && (
                        <p className="mt-1 text-xs text-alert"><AlertTriangle className="mr-1 inline size-3" />{g.allergies.map((a) => ALLERGENS.find((x) => x.code === a)?.fr ?? a).join(", ")}</p>
                      )}
                      {g.notes && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{g.notes}</p>}
                      <div className="mt-2 flex flex-wrap gap-2">
                        {g.suggestion.length ? (
                          <Button size="sm" disabled={pending} onClick={() => seat(g, g.suggestion)}>
                            <Check /> Table {labels(g.suggestion)}
                          </Button>
                        ) : (
                          <span className="self-center text-xs text-warn">Aucune table libre adaptée</span>
                        )}
                        <Button size="sm" variant="outline" onClick={() => select(g)}>{g.id === groupId ? "Fermer le plan" : "Autre table"}</Button>
                        <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" disabled={pending} onClick={() => act(() => leftQueueAction(g.id), `${g.name} retiré de la file`)} title="Le groupe est reparti">
                          <LogOut /> Parti
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Personne n’attend. Ajoutez un client sans réservation ou marquez une réservation « Arrivé ».</p>
            )}
          </GlassCard>

          <GlassCard>
            <GlassCardHeader title="Attendus dans l’heure" description="Réservations : marquez-les à leur arrivée" icon={CalendarClock} accent="cave" />
            {data.expected.length ? (
              <ul className="divide-y divide-glass-border">
                {data.expected.map((g) => {
                  const late = g.at ? minutesSince(g.at, now) : 0;
                  return (
                    <li key={g.id} className="flex items-center gap-3 py-2">
                      <span className={cn("w-12 shrink-0 font-serif text-base font-semibold tabular", late > 10 && "text-alert")}>{g.at ? hhmm(g.at) : "—"}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{g.name} <span className="text-muted-foreground">({g.partySize})</span></p>
                        <p className="truncate text-xs text-muted-foreground">
                          {g.suggestion.length ? `prévu table ${labels(g.suggestion)}` : "pas de table libre adaptée"}
                          {late > 10 && <span className="text-alert"> · {late} min de retard</span>}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => arrivedAction(g.id), `${g.name} : arrivée notée`)}>
                        <DoorOpen /> Arrivé
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Aucune réservation dans l’heure.</p>
            )}
          </GlassCard>

          <GlassCard>
            <GlassCardHeader title="Mouvements" description="Qui a été installé où, qui est parti" icon={Sparkles} accent="salle" />
            {data.recent.length ? (
              <ul className="space-y-1.5 text-sm">
                {data.recent.map((r) => (
                  <li key={r.id} className="flex items-baseline gap-2">
                    <span className="w-11 shrink-0 text-xs text-muted-foreground tabular">{hhmm(r.at)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {r.left ? (
                        <span className="text-muted-foreground">Départ de {r.name} · table {r.tables} libérée</span>
                      ) : (
                        <>
                          <strong className="font-medium">{r.name}</strong> <ArrowRight className="inline size-3 text-salle" /> Table {r.tables}
                          {r.by && <span className="text-muted-foreground"> · par {r.by}</span>}
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Aucun mouvement pour l’instant.</p>
            )}
          </GlassCard>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: "ok" | "warn" | "alert" | "muted" }) {
  return (
    <GlassCard className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("font-serif text-3xl font-semibold tabular", tone === "ok" && "text-ok", tone === "warn" && "text-warn", tone === "alert" && "text-alert")}>{value}</p>
      <p className="truncate text-xs text-muted-foreground">{hint}</p>
    </GlassCard>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return <span className="inline-flex items-center gap-1.5"><span className={cn("size-3 rounded border-2", className)} />{label}</span>;
}

// ------------------------------------------------------------------ Plan compact
function FloorPlan({ room, tables, group, picked, now, onTable }: {
  room: AccueilData["rooms"][number] | undefined;
  tables: AccueilTable[];
  group: AccueilGroup | null;
  picked: string[];
  now: number;
  onTable: (t: AccueilTable) => void;
}) {
  if (!room) return <GlassCard>Aucune salle configurée.</GlassCard>;
  return (
    <GlassCard padding="none" className="overflow-hidden">
      <div className="overflow-x-auto">
        <div className="relative min-w-[600px]" style={{ aspectRatio: `${room.width} / ${room.height}` }}>
          <div
            aria-hidden
            className="absolute inset-0 opacity-40"
            style={{ backgroundImage: "radial-gradient(circle, color-mix(in oklab, var(--foreground) 14%, transparent) 1px, transparent 1px)", backgroundSize: "4% 6.25%" }}
          />
          {tables.map((t) => {
            const isPicked = picked.includes(t.id);
            const fits = !!group && t.status === "libre" && t.seats >= group.partySize && t.minSeats <= group.partySize;
            const mins = minutesSince(t.since, now);
            return (
              <motion.button
                key={t.id}
                layout
                whileTap={{ scale: 0.96 }}
                onClick={() => onTable(t)}
                aria-pressed={isPicked}
                aria-label={`Table ${t.label}, ${t.seats} places, ${t.status === "libre" ? "libre" : t.status === "occupee" ? `occupée${t.guestName ? ` par ${t.guestName}` : ""}` : "à débarrasser"}`}
                style={{
                  left: `${(t.x / room.width) * 100}%`,
                  top: `${(t.y / room.height) * 100}%`,
                  width: `${(t.width / room.width) * 100}%`,
                  height: `${(t.height / room.height) * 100}%`,
                }}
                className={cn(
                  "absolute flex flex-col items-center justify-center gap-0.5 overflow-hidden border-2 p-1 text-center backdrop-blur-md transition-all",
                  t.shape === "rond" ? "rounded-full" : "rounded-2xl",
                  t.status === "libre" && "border-ok/60 bg-ok/10",
                  t.status === "occupee" && "border-brand/50 bg-brand/15",
                  t.status === "a_debarrasser" && "border-dashed border-alert/70 bg-alert/[0.06]",
                  group && t.status === "libre" && !fits && !isPicked && "opacity-45",
                  fits && !isPicked && "border-salle/70 shadow-[0_0_18px_-6px_var(--salle)]",
                  isPicked && "z-10 scale-105 border-salle bg-salle/30 shadow-[0_0_28px_-4px_var(--salle)]",
                )}
              >
                <span className="font-serif text-lg leading-none font-semibold">{t.label}</span>
                {t.status === "occupee" ? (
                  <>
                    <span className="max-w-full truncate px-0.5 text-[11px] leading-tight">{t.joinedTo ? `avec ${t.joinedTo}` : t.guestName ?? `${t.covers ?? "?"} couv.`}</span>
                    {!t.joinedTo && <span className="text-[10px] leading-none text-muted-foreground tabular">{t.serverName ? `${t.serverName.split(" ")[0]} · ` : ""}{mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")}`}</span>}
                  </>
                ) : t.status === "a_debarrasser" ? (
                  <span className="text-[11px] leading-tight text-alert">à débarrasser</span>
                ) : t.booking ? (
                  <span className="max-w-full truncate px-0.5 text-[11px] leading-tight text-cave" title={`${t.booking.guestName} (${t.booking.partySize})`}>résa {t.booking.time}</span>
                ) : (
                  <span className="text-[11px] leading-none text-muted-foreground">{t.seats} pl.</span>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>
    </GlassCard>
  );
}

// ------------------------------------------------------------------ Arrivée sans réservation
function WalkInForm({ disabled, onDone }: { disabled: boolean; onDone: () => void }) {
  const [name, setName] = React.useState("");
  const [size, setSize] = React.useState(2);
  const [allergies, setAllergies] = React.useState<AllergenCode[]>([]);
  const [showAllergies, setShowAllergies] = React.useState(false);
  const [pending, start] = React.useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await walkInAction({ name: name.trim(), partySize: size, allergies });
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${name.trim() || "Groupe"} (${size}) ajouté à la file`);
      setName("");
      setSize(2);
      setAllergies([]);
      setShowAllergies(false);
      onDone();
    });
  }

  return (
    <GlassCard>
      <GlassCardHeader title="Client sans réservation" description="Il rejoint la file « À installer »" icon={UserPlus} accent="brand" />
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="wi-name">Nom (facultatif)</Label>
          <Input id="wi-name" value={name} maxLength={80} placeholder="Ex. Marc Dupont" onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </div>
        <div className="space-y-1">
          <Label>Nombre de personnes</Label>
          <div className="flex flex-wrap items-center gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setSize(n)}
                aria-pressed={size === n}
                className={cn("size-10 rounded-xl border text-sm font-semibold tabular transition-colors", size === n ? "border-salle bg-salle/20 text-foreground" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground")}
              >
                {n}
              </button>
            ))}
            <div className="ml-1 flex items-center gap-1">
              <Button type="button" variant="outline" size="icon" onClick={() => setSize((s) => Math.max(1, s - 1))} aria-label="Une personne de moins"><Minus /></Button>
              <span className={cn("w-8 text-center font-serif text-xl font-semibold tabular", size > 6 && "text-salle")}>{size}</span>
              <Button type="button" variant="outline" size="icon" onClick={() => setSize((s) => Math.min(40, s + 1))} aria-label="Une personne de plus"><Plus /></Button>
            </div>
          </div>
        </div>
        {showAllergies ? (
          <div className="flex flex-wrap gap-1.5">
            {ALLERGENS.map((a) => {
              const on = allergies.includes(a.code);
              return (
                <button
                  key={a.code}
                  type="button"
                  onClick={() => setAllergies((l) => (on ? l.filter((x) => x !== a.code) : [...l, a.code]))}
                  aria-pressed={on}
                  className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "border-alert/50 bg-alert/20 text-alert" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground")}
                >
                  {a.fr}
                </button>
              );
            })}
          </div>
        ) : (
          <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => setShowAllergies(true)}>
            + Allergies signalées
          </button>
        )}
        <Button type="submit" className="w-full" size="lg" disabled={pending || disabled}>
          <UserPlus /> Ajouter à la file
        </Button>
      </form>
    </GlassCard>
  );
}
