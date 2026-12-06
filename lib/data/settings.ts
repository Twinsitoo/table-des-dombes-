import "server-only";
import { isSupabaseConfigured } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/session-context";
import type { Role } from "@/lib/auth/roles";
import { demoDb } from "./demo-store";
import { getEstablishment, type Establishment } from "./establishment";
import { getReservationSettings } from "./reservations";
import { getPreorderSettings } from "./emporter";
import { getServiceCalendar } from "./calendar";
import { getCarte, getCarteSettings } from "./carte";
import { getPersonnel, setDemoPin } from "./personnel";
import type { ReservationSettings } from "@/lib/reservations/engine";
import type { PreorderSettings } from "@/lib/emporter/engine";
import type { ServiceCalendar, ServicePeriod } from "@/lib/menu/service";
import type { VatProfile } from "@/lib/carte/types";
import { POS_PROVIDERS } from "@/lib/pos/provider";
import { AUTOMATIONS } from "@/lib/automations/catalog";

/* eslint-disable @typescript-eslint/no-explicit-any -- lignes brutes Supabase */

export interface Objectives {
  foodCostTarget: number; // 0.30
  wineCoefficient: number; // 3
  labourRatioTarget: number; // 0.35
  monthlyRevenueTargetCents: number;
}
export const DEFAULT_OBJECTIVES: Objectives = { foodCostTarget: 0.3, wineCoefficient: 3, labourRatioTarget: 0.35, monthlyRevenueTargetCents: 8_500_000 };

export interface AppUser {
  id: string;
  fullName: string;
  role: Role;
  active: boolean;
  hasPin: boolean;
  email?: string;
  employeeId: string | null;
  position?: string;
}

export interface Integration {
  key: string;
  label: string;
  env: string;
  set: boolean;
  group: "Supabase" | "Paiement en ligne" | "Caisse" | "IA" | "n8n" | "Sécurité";
  help: string;
}

export interface SettingsData {
  establishment: Establishment;
  reservation: ReservationSettings;
  preorder: PreorderSettings;
  takeawayRuleCents: number;
  objectives: Objectives;
  calendar: ServiceCalendar;
  vatProfiles: VatProfile[];
  integrations: Integration[];
  users: AppUser[];
  demo: boolean;
}

async function sb() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

type DemoSettings = { objectives?: Objectives; userRoles?: Record<string, { role?: Role; active?: boolean }> };
const demoSettings = () => {
  const db = demoDb() as ReturnType<typeof demoDb> & { settingsExtra?: DemoSettings; reservationSettings?: ReservationSettings; preorderSettings?: PreorderSettings; calendar?: ServiceCalendar };
  db.settingsExtra ??= {};
  return db;
};

const roleForPosition = (pos: string): Role =>
  pos === "gerant" ? "gerant" : pos === "chef" || pos === "second" ? "chef" : pos === "maitre_hotel" ? "manager" : ["serveur", "barman", "extra"].includes(pos) ? "serveur" : ["cuisinier", "patissier"].includes(pos) ? "chef" : "commis";

function integrations(): Integration[] {
  const has = (k: string) => !!process.env[k];
  const pos = process.env.POS_PROVIDER ?? "manual_csv";
  return [
    { key: "supabase", label: "Base de données Supabase", env: "NEXT_PUBLIC_SUPABASE_URL", set: has("NEXT_PUBLIC_SUPABASE_URL") && has("SUPABASE_SERVICE_ROLE_KEY"), group: "Supabase", help: "Sans elle, l’application tourne en mode démonstration (données en mémoire)." },
    { key: "stripe", label: "Stripe (acomptes, click & collect, empreinte bancaire)", env: "STRIPE_SECRET_KEY", set: has("STRIPE_SECRET_KEY") && has("STRIPE_WEBHOOK_SECRET"), group: "Paiement en ligne", help: "Paiements en ligne uniquement : l’encaissement en salle reste sur la caisse certifiée." },
    { key: "pos", label: `Caisse : ${POS_PROVIDERS.find((p) => p.id === pos)?.label ?? pos}`, env: "POS_API_KEY", set: pos === "manual_csv" || has("POS_API_KEY"), group: "Caisse", help: "Import manuel par CSV par défaut ; clé d’API requise pour les connecteurs." },
    { key: "anthropic", label: "IA (fiches vins, réponses aux avis, lecture des factures)", env: "ANTHROPIC_API_KEY", set: has("ANTHROPIC_API_KEY"), group: "IA", help: "Utilisée par les workflows n8n et les suggestions de texte." },
    { key: "n8n", label: `Webhooks n8n (${AUTOMATIONS.filter((a) => has(a.env)).length} / ${AUTOMATIONS.length} renseignés)`, env: "N8N_WEBHOOK_*", set: AUTOMATIONS.some((a) => has(a.env)), group: "n8n", help: "Une URL par automatisation, voir le centre d’automatisations." },
    { key: "n8n_secret", label: "Signature des webhooks n8n", env: "N8N_WEBHOOK_SECRET", set: has("N8N_WEBHOOK_SECRET"), group: "Sécurité", help: "HMAC-SHA256 des appels sortants et vérification des retours." },
    { key: "cron", label: "Secret des tâches planifiées", env: "CRON_SECRET", set: has("CRON_SECRET"), group: "Sécurité", help: "Protège /api/cron/* (crons Vercel)." },
  ];
}

// ================================================================== Lecture
export async function getSettings(): Promise<SettingsData> {
  const [establishment, reservation, preorder, carteSettings, calendar, carte] = await Promise.all([
    getEstablishment(), getReservationSettings(), getPreorderSettings(), getCarteSettings(), getServiceCalendar(), getCarte(),
  ]);
  const base = { establishment, reservation, preorder, takeawayRuleCents: carteSettings.takeawayRuleCents, calendar, vatProfiles: carte.vatProfiles, integrations: integrations() };
  if (!isSupabaseConfigured()) {
    const db = demoSettings();
    const extra = db.settingsExtra!;
    const p = await getPersonnel();
    const users: AppUser[] = p.employees.filter((e) => e.active).map((e) => {
      const o = extra.userRoles?.[e.id] ?? {};
      return { id: e.id, employeeId: e.id, fullName: `${e.firstName} ${e.lastName}`, role: o.role ?? roleForPosition(e.position), active: o.active ?? true, hasPin: e.hasPin, email: e.email, position: e.position };
    });
    return { ...base, objectives: { ...DEFAULT_OBJECTIVES, foodCostTarget: carteSettings.foodCostTarget, ...extra.objectives }, users, demo: true };
  }
  const db = await sb();
  const [{ data: r }, { data: profiles }] = await Promise.all([
    db.from("restaurants").select("settings").limit(1).single(),
    db.from("profiles").select("id, full_name, role, active, employee_id, pin_hash").order("full_name"),
  ]);
  const s = (r?.settings ?? {}) as any;
  const o = s.objectives ?? {};
  return {
    ...base,
    objectives: {
      foodCostTarget: carteSettings.foodCostTarget,
      wineCoefficient: Number(o.wine_coefficient ?? DEFAULT_OBJECTIVES.wineCoefficient),
      labourRatioTarget: Number(o.labour_ratio_target ?? DEFAULT_OBJECTIVES.labourRatioTarget),
      monthlyRevenueTargetCents: Number(o.monthly_revenue_target_cents ?? DEFAULT_OBJECTIVES.monthlyRevenueTargetCents),
    },
    users: ((profiles ?? []) as any[]).map((u) => ({ id: u.id, fullName: u.full_name, role: u.role, active: u.active, hasPin: !!u.pin_hash, employeeId: u.employee_id })),
    demo: false,
  };
}

// ================================================================== Écriture
async function mergeSettings(patch: Record<string, unknown>) {
  const db = await sb();
  const { data, error } = await db.from("restaurants").select("id, settings").limit(1).single();
  if (error || !data) throw new Error(error?.message ?? "Établissement introuvable.");
  const { error: e2 } = await db.from("restaurants").update({ settings: { ...(data.settings ?? {}), ...patch } }).eq("id", data.id);
  if (e2) throw new Error(e2.message);
}

export async function saveReservationSettings(v: ReservationSettings) {
  if (!isSupabaseConfigured()) {
    demoSettings().reservationSettings = v;
    return;
  }
  await mergeSettings({
    default_table_duration_minutes: v.durationMinutes,
    online_lead_minutes: v.onlineLeadMinutes, online_horizon_days: v.onlineHorizonDays, online_max_party: v.onlineMaxParty,
    no_show_policy: { enabled: v.noShow.enabled, min_party_size: v.noShow.minPartySize, fee_per_person_cents: v.noShow.feePerPersonCents, cancel_hours: v.noShow.cancelHours },
  });
}

export async function savePreorderAndTakeaway(v: { preorder: PreorderSettings; takeawayRuleCents: number }) {
  if (!isSupabaseConfigured()) {
    const db = demoSettings();
    db.preorderSettings = v.preorder;
    db.settings.takeawayRuleCents = v.takeawayRuleCents;
    return;
  }
  await mergeSettings({
    preorder_min_lead_days: v.preorder.minLeadDays,
    preorder_deposit: { type: v.preorder.deposit.type, value: v.preorder.deposit.value },
    takeaway_price_rule: { type: "minus_cents", value: v.takeawayRuleCents },
  });
}

export async function saveObjectives(v: Objectives) {
  if (!isSupabaseConfigured()) {
    const db = demoSettings();
    db.settings.foodCostTarget = v.foodCostTarget;
    db.settingsExtra!.objectives = v;
    return;
  }
  await mergeSettings({
    food_cost_target: v.foodCostTarget,
    objectives: { wine_coefficient: v.wineCoefficient, labour_ratio_target: v.labourRatioTarget, monthly_revenue_target_cents: v.monthlyRevenueTargetCents },
  });
}

export async function saveServicePeriods(periods: ServicePeriod[], user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const db = demoSettings();
    const cal = await getServiceCalendar();
    db.calendar = { ...cal, periods };
    return;
  }
  const db = await sb();
  const { error } = await db.from("service_periods").delete().eq("restaurant_id", user.restaurantId);
  if (error) throw new Error(error.message);
  if (!periods.length) return;
  const { error: e2 } = await db.from("service_periods").insert(periods.map((p) => ({
    restaurant_id: user.restaurantId, service: p.service, weekday: p.weekday, opens_at: p.opensAt, closes_at: p.closesAt, last_seating_at: p.lastSeatingAt,
    capacity_covers: p.capacityCovers ?? 45, slot_interval_minutes: p.slotIntervalMinutes ?? 15, max_covers_per_slot: p.maxCoversPerSlot ?? 20,
  })));
  if (e2) throw new Error(e2.message);
}

export async function saveClosures(closures: ServiceCalendar["closures"], user: SessionUser) {
  if (!isSupabaseConfigured()) {
    const db = demoSettings();
    const cal = await getServiceCalendar();
    db.calendar = { ...cal, closures };
    return;
  }
  const db = await sb();
  await db.from("closures").delete().eq("restaurant_id", user.restaurantId);
  if (!closures.length) return;
  const { error } = await db.from("closures").insert(closures.map((c) => ({ restaurant_id: user.restaurantId, starts_on: c.startsOn, ends_on: c.endsOn, services: c.services, reason: c.reason ?? null })));
  if (error) throw new Error(error.message);
}

export async function saveVatRates(profiles: { id: string; rules: VatProfile["rules"] }[], user: SessionUser) {
  for (const p of profiles) {
    const byMode = new Map<string, number>();
    for (const r of p.rules) byMode.set(r.mode, (byMode.get(r.mode) ?? 0) + r.share);
    for (const [mode, total] of byMode) if (Math.abs(total - 1) > 0.001) throw new Error(`Ventilation incomplète (${mode}) : la somme des parts doit faire 100 %.`);
  }
  if (!isSupabaseConfigured()) {
    const carte = demoDb().carte;
    for (const p of profiles) {
      const vp = carte.vatProfiles.find((x) => x.id === p.id);
      if (vp) vp.rules = p.rules;
    }
    return;
  }
  const db = await sb();
  for (const p of profiles) {
    await db.from("vat_profile_rules").delete().eq("vat_profile_id", p.id);
    const { error } = await db.from("vat_profile_rules").insert(p.rules.map((r) => ({ restaurant_id: user.restaurantId, vat_profile_id: p.id, mode: r.mode, rate: r.rate, share: r.share, label: r.label ?? null })));
    if (error) throw new Error(error.message);
  }
}

export async function saveUser(input: { id: string; role: Role; active: boolean; pin?: string | null }, actor: SessionUser) {
  if (input.id === actor.id && (input.role !== "gerant" || !input.active)) throw new Error("Vous ne pouvez pas retirer vos propres droits de gérant.");
  if (!isSupabaseConfigured()) {
    const db = demoSettings();
    db.settingsExtra!.userRoles ??= {};
    db.settingsExtra!.userRoles[input.id] = { role: input.role, active: input.active };
    if (input.pin !== undefined) await setDemoPin(input.id, input.pin);
    return;
  }
  const db = await sb();
  const { error } = await db.from("profiles").update({ role: input.role, active: input.active }).eq("id", input.id);
  if (error) throw new Error(error.message);
  if (input.pin) {
    const { error: e2 } = await db.rpc("set_pin", { p_profile: input.id, p_pin: input.pin });
    if (e2) throw new Error(e2.message);
  } else if (input.pin === null) {
    await db.from("profiles").update({ pin_hash: null }).eq("id", input.id);
  }
}

/** Invitation d'un nouvel utilisateur (email Supabase Auth) ; le profil est créé avec son rôle. */
export async function inviteUser(input: { email: string; fullName: string; role: Role }, actor: SessionUser) {
  if (!isSupabaseConfigured()) throw new Error("Invitations indisponibles en mode démonstration : les comptes sont simulés à partir de l’équipe.");
  const { createAdminClient } = await import("@/lib/supabase/server");
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(input.email, {
    data: { full_name: input.fullName, role: input.role, restaurant_id: actor.restaurantId },
    redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/connexion`,
  });
  if (error) throw new Error(error.message);
  await admin.from("profiles").upsert({ id: data.user.id, restaurant_id: actor.restaurantId, full_name: input.fullName, role: input.role });
}
