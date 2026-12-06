import "server-only";
import { createHmac } from "node:crypto";
import { after } from "next/server";
import { isSupabaseConfigured } from "@/lib/auth/session";
import { demoDb } from "@/lib/data/demo-store";
import {
  AUTOMATIONS, AUTOMATION_BY_KEY, type AutomationKey, type AutomationLog, type AutomationState, type RunStatus,
} from "./catalog";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase */

const TIMEOUT_MS = 8000;
const uid = () => crypto.randomUUID();

/** Accès aux tables d'automatisation : client « service role » (aussi appelé depuis les crons et les pages publiques). */
async function admin() {
  const { createAdminClient } = await import("@/lib/supabase/server");
  return createAdminClient();
}

async function restaurantId(db: any): Promise<string> {
  const { data } = await db.from("restaurants").select("id").limit(1).single();
  if (!data) throw new Error("Restaurant introuvable.");
  return data.id as string;
}

// ------------------------------------------------------------------ démo
type DemoAuto = { states: Record<string, { enabled: boolean }>; logs: AutomationLog[] };

function demoAuto(): DemoAuto {
  const db = demoDb() as ReturnType<typeof demoDb> & { automations?: DemoAuto };
  if (!db.automations) db.automations = seedDemo();
  return db.automations;
}

function seedDemo(): DemoAuto {
  const states = Object.fromEntries(AUTOMATIONS.map((a) => [a.key, { enabled: a.defaultEnabled }]));
  const logs: AutomationLog[] = [];
  const now = Date.now();
  // ~14 jours d'historique plausible : événements en journée, tâches planifiées à leur heure
  const perDay: [AutomationKey, number][] = [
    ["reservation.created", 6], ["reservation.reminder", 1], ["visit.thanks", 1], ["takeaway.created", 3], ["takeaway.ready", 3],
    ["preorder.created", 2], ["report.service", 1], ["stock.low", 1], ["invoice.overdue", 1], ["customer.birthday", 1], ["preorder.reminder", 1],
  ];
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let d = 13; d >= 0; d--) {
    const day = new Date(now - d * 86_400_000);
    if (day.getDay() === 1) {
      logs.push(mk("report.weekly", day, 8, 2));
      continue; // fermé le lundi
    }
    for (const [key, n] of perDay) {
      const count = Math.max(0, Math.round(n * (0.6 + rnd() * 0.8)));
      const cron = AUTOMATION_BY_KEY[key].schedule?.cron.split(" ");
      if (cron) logs.push(mk(key, day, Number(cron[1]), Number(cron[0])));
      else for (let i = 0; i < count; i++) logs.push(mk(key, day, 9 + Math.floor(rnd() * 13), Math.floor(rnd() * 59)));
    }
    logs.push(mk("reservation.last_call", day, 10, 30), mk("reservation.last_call", day, 17, 45));
    if (rnd() < 0.15) logs.push(mk("review.negative", day, 14, 12));
    if (rnd() < 0.25) logs.push(mk("supplier_invoice.ocr", day, 10, 5));
  }
  logs.push(mk("specials.published", new Date(now - 5 * 86_400_000), 9, 30), mk("specials.expired", new Date(now - 7 * 86_400_000), 15, 0), mk("schedule.published", new Date(now - 4 * 86_400_000), 17, 10));
  // Deux erreurs réalistes pour montrer le journal
  logs.push({ ...mk("takeaway.ready", new Date(now - 2 * 86_400_000), 12, 41), status: "error", httpStatus: 502, error: "n8n : délai dépassé côté passerelle SMS (502)" });
  logs.push({ ...mk("reservation.created", new Date(now - 6 * 86_400_000), 18, 3), status: "error", httpStatus: 500, error: "Numéro de téléphone invalide pour l’envoi SMS" });
  logs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { states, logs: logs.filter((l) => new Date(l.createdAt).getTime() <= now) };

  function mk(key: AutomationKey, day: Date, h: number, m: number): AutomationLog {
    const at = new Date(day);
    at.setHours(h, m, Math.floor(rnd() * 59), 0);
    return {
      id: uid(), key, direction: "out", status: "success", httpStatus: 200, durationMs: 180 + Math.floor(rnd() * 900),
      payload: AUTOMATION_BY_KEY[key].sample, error: null, simulated: true, createdAt: at.toISOString(),
    };
  }
}

// ------------------------------------------------------------------ lecture
export interface AutomationsData {
  states: AutomationState[];
  logs: AutomationLog[];
  signed: boolean;
  demo: boolean;
}

const configured = (key: AutomationKey) => !!process.env[AUTOMATION_BY_KEY[key].env];

function rollup(key: AutomationKey, enabled: boolean, logs: AutomationLog[]): AutomationState {
  const own = logs.filter((l) => l.key === key && l.direction === "out");
  return {
    key, enabled, configured: configured(key), lastRunAt: own[0]?.createdAt ?? null, lastStatus: own[0]?.status ?? null,
    runs: own.filter((l) => l.status !== "skipped").length, errors: own.filter((l) => l.status === "error").length,
  };
}

export async function getAutomations(): Promise<AutomationsData> {
  const signed = !!process.env.N8N_WEBHOOK_SECRET;
  if (!isSupabaseConfigured()) {
    const a = demoAuto();
    return { states: AUTOMATIONS.map((d) => rollup(d.key, a.states[d.key]?.enabled ?? d.defaultEnabled, a.logs)), logs: a.logs.slice(0, 300), signed, demo: true };
  }
  const db = await admin();
  const [{ data: rows }, { data: logRows }] = await Promise.all([
    db.from("automations").select("key, enabled, last_run_at, last_status, runs_count, errors_count"),
    db.from("automation_logs").select("*").order("created_at", { ascending: false }).limit(300),
  ]);
  const byKey = new Map((rows ?? []).map((r: any) => [r.key, r]));
  const logs: AutomationLog[] = (logRows ?? []).map((r: any) => ({
    id: r.id, key: r.key, direction: r.direction, status: r.status, httpStatus: r.http_status, durationMs: r.duration_ms, payload: r.payload, error: r.error, createdAt: r.created_at,
  }));
  return {
    states: AUTOMATIONS.map((d) => {
      const r: any = byKey.get(d.key);
      return r
        ? { key: d.key, enabled: r.enabled, configured: configured(d.key), lastRunAt: r.last_run_at, lastStatus: r.last_status, runs: r.runs_count, errors: r.errors_count }
        : rollup(d.key, d.defaultEnabled, logs);
    }),
    logs, signed, demo: false,
  };
}

async function isEnabled(key: AutomationKey): Promise<boolean> {
  if (!isSupabaseConfigured()) return demoAuto().states[key]?.enabled ?? AUTOMATION_BY_KEY[key].defaultEnabled;
  const db = await admin();
  const { data } = await db.from("automations").select("enabled").eq("key", key).maybeSingle();
  return data ? !!data.enabled : AUTOMATION_BY_KEY[key].defaultEnabled;
}

// ------------------------------------------------------------------ écriture
export async function setAutomationEnabled(key: AutomationKey, enabled: boolean) {
  if (!isSupabaseConfigured()) {
    demoAuto().states[key] = { enabled };
    return;
  }
  const db = await admin();
  const def = AUTOMATION_BY_KEY[key];
  const { error } = await db.from("automations").upsert({
    restaurant_id: await restaurantId(db), key, name: def.name, description: def.description, trigger_label: def.trigger, trigger_type: def.type,
    schedule_cron: def.schedule?.cron ?? null, webhook_env: def.env, enabled,
  }, { onConflict: "restaurant_id,key" });
  if (error) throw new Error(error.message);
}

async function log(entry: Omit<AutomationLog, "id" | "createdAt">) {
  if (!isSupabaseConfigured()) {
    demoAuto().logs.unshift({ ...entry, id: uid(), createdAt: new Date().toISOString() });
    return;
  }
  const db = await admin();
  const rid = await restaurantId(db);
  let { data: row } = await db.from("automations").select("id").eq("key", entry.key).maybeSingle();
  if (!row) {
    await setAutomationEnabled(entry.key, AUTOMATION_BY_KEY[entry.key].defaultEnabled);
    ({ data: row } = await db.from("automations").select("id").eq("key", entry.key).maybeSingle());
  }
  await db.from("automation_logs").insert({
    restaurant_id: rid, automation_id: row?.id ?? null, key: entry.key, direction: entry.direction, status: entry.status, http_status: entry.httpStatus,
    duration_ms: entry.durationMs, payload: entry.payload, error: entry.error,
  });
}

/** Signature HMAC-SHA256 du corps, vérifiable côté n8n (en-tête X-Signature). */
export function sign(body: string) {
  const secret = process.env.N8N_WEBHOOK_SECRET;
  return secret ? createHmac("sha256", secret).update(body).digest("hex") : null;
}

export interface TriggerResult { status: RunStatus | "disabled"; error?: string; simulated?: boolean }

/**
 * Déclenche une automatisation : vérifie qu'elle est active, appelle le webhook n8n
 * (URL lue dans la variable d'environnement dédiée) et journalise le résultat.
 * Ne lève jamais d'erreur : une automatisation en échec ne bloque pas le métier.
 */
export async function triggerAutomation(key: AutomationKey, payload: Record<string, unknown>, opts: { force?: boolean } = {}): Promise<TriggerResult> {
  try {
    const def = AUTOMATION_BY_KEY[key];
    if (!def) return { status: "disabled" };
    if (!opts.force && !(await isEnabled(key))) return { status: "disabled" };
    const url = process.env[def.env];
    if (!url) {
      // Démo : exécution simulée pour montrer le journal ; production : ignorée tant que l'URL n'est pas renseignée.
      const demo = !isSupabaseConfigured();
      await log({ key, direction: "out", status: demo ? "success" : "skipped", httpStatus: null, durationMs: null, payload, error: demo ? null : `Variable ${def.env} non renseignée`, simulated: demo });
      return { status: demo ? "success" : "skipped", simulated: demo };
    }
    const body = JSON.stringify({ key, sentAt: new Date().toISOString(), appUrl: process.env.NEXT_PUBLIC_APP_URL ?? null, data: payload });
    const started = Date.now();
    const headers: Record<string, string> = { "Content-Type": "application/json", "X-Automation-Key": key };
    const signature = sign(body);
    if (signature) headers["X-Signature"] = signature;
    try {
      const res = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const ok = res.ok;
      const error = ok ? null : `HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`.trim();
      await log({ key, direction: "out", status: ok ? "success" : "error", httpStatus: res.status, durationMs: Date.now() - started, payload, error });
      return ok ? { status: "success" } : { status: "error", error: error ?? undefined };
    } catch (e) {
      const error = e instanceof Error && e.name === "TimeoutError" ? `Pas de réponse de n8n en ${TIMEOUT_MS / 1000} s` : e instanceof Error ? e.message : "Erreur réseau";
      await log({ key, direction: "out", status: "error", httpStatus: null, durationMs: Date.now() - started, payload, error });
      return { status: "error", error };
    }
  } catch (e) {
    console.error(`[automation ${key}]`, e);
    return { status: "error", error: e instanceof Error ? e.message : "Erreur" };
  }
}

/** Déclenche après l'envoi de la réponse (n'allonge pas l'action de l'utilisateur). */
export function fireAutomation(key: AutomationKey, payload: Record<string, unknown>) {
  try {
    after(() => triggerAutomation(key, payload));
  } catch {
    void triggerAutomation(key, payload);
  }
}

/** Retour d'un workflow n8n (journal « entrant »). */
export async function logInbound(key: AutomationKey, payload: Record<string, unknown>, status: RunStatus, error?: string) {
  await log({ key, direction: "in", status, httpStatus: 200, durationMs: null, payload, error: error ?? null });
}
