"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  Building2, CalendarClock, CheckCircle2, CircleAlert, KeyRound, Percent, Plug, Receipt, ShoppingBag, Target, UserPlus, Users,
} from "lucide-react";
import { GlassCard, GlassCardHeader } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ROLES, ROLE_LABELS, ROLE_MODULES, type Role } from "@/lib/auth/roles";
import { CSV_COLUMNS, POS_PROVIDERS, type PosProviderId } from "@/lib/pos/provider";
import type { Establishment } from "@/lib/data/establishment";
import type { AppUser, SettingsData } from "@/lib/data/settings";
import { cn } from "@/lib/utils";
import { establishmentAction, inviteAction, userAction } from "./actions";
import { EmporterTab, ObjectifsTab, ServicesTab, TvaTab } from "./service-tabs";

export type SettingsTab = "etablissement" | "services" | "emporter" | "tva" | "objectifs" | "caisse" | "integrations" | "utilisateurs";

export type Props = SettingsData & { initialTab: SettingsTab; currentUserId: string };

/** Enregistrement commun : toast + rafraîchissement. */
export function useSave() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const save = (fn: () => Promise<{ ok: boolean; error?: string }>, msg = "Paramètres enregistrés", after?: () => void) => start(async () => {
    const res = await fn();
    if (!res.ok) return void toast.error(res.error);
    toast.success(msg);
    after?.();
    router.refresh();
  });
  return { pending, save };
}

export function Field({ id, label, hint, className, children }: { id: string; label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ParametresView(props: Props) {
  const [tab, setTab] = React.useState<SettingsTab>(props.initialTab);
  const tabs: { key: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: "etablissement", label: "Établissement", icon: Building2 },
    { key: "services", label: "Services & réservations", icon: CalendarClock },
    { key: "emporter", label: "Emporter & précommandes", icon: ShoppingBag },
    { key: "tva", label: "TVA", icon: Percent },
    { key: "objectifs", label: "Objectifs", icon: Target },
    { key: "caisse", label: "Caisse", icon: Receipt },
    { key: "integrations", label: "Intégrations", icon: Plug },
    { key: "utilisateurs", label: "Utilisateurs", icon: Users },
  ];
  function go(t: SettingsTab) {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("onglet", t);
    window.history.replaceState(null, "", url);
  }
  return (
    <div className="space-y-5">
      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Sections paramètres">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => go(t.key)} aria-current={tab === t.key ? "page" : undefined} className={cn("relative inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {tab === t.key && <motion.span layoutId="param-tab" className="glass absolute inset-0 rounded-xl" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
            <t.icon className={cn("relative size-4", tab === t.key && "text-brand")} />
            <span className="relative">{t.label}</span>
          </button>
        ))}
      </nav>
      {tab === "etablissement" && <EtablissementTab est={props.establishment} />}
      {tab === "services" && <ServicesTab {...props} />}
      {tab === "emporter" && <EmporterTab {...props} />}
      {tab === "tva" && <TvaTab {...props} />}
      {tab === "objectifs" && <ObjectifsTab {...props} />}
      {tab === "caisse" && <CaisseTab est={props.establishment} />}
      {tab === "integrations" && <IntegrationsTab {...props} />}
      {tab === "utilisateurs" && <UtilisateursTab {...props} />}
    </div>
  );
}

// ================================================================== Établissement
function EtablissementTab({ est }: { est: Establishment }) {
  const [v, setV] = React.useState(est);
  const { pending, save } = useSave();
  const set = (k: keyof Establishment) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const input = (k: keyof Establishment, label: string, opts: { hint?: string; placeholder?: string; className?: string; inputMode?: "numeric" | "email" | "tel" } = {}) => (
    <Field id={`est-${k}`} label={label} hint={opts.hint} className={opts.className}>
      <Input id={`est-${k}`} value={v[k] as string} onChange={set(k)} placeholder={opts.placeholder} inputMode={opts.inputMode} />
    </Field>
  );
  return (
    <form className="grid gap-5 lg:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(() => establishmentAction(v), "Établissement enregistré"); }}>
      <GlassCard padding="none">
        <GlassCardHeader title="Identité et coordonnées" description="Affichées sur la carte en ligne, les emails et les factures" icon={Building2} accent="brand" />
        <div className="grid gap-3 p-5 pt-0 sm:grid-cols-2">
          {input("name", "Nom commercial", { className: "sm:col-span-2" })}
          {input("address", "Adresse", { className: "sm:col-span-2" })}
          {input("postalCode", "Code postal", { inputMode: "numeric" })}
          {input("city", "Ville")}
          {input("phone", "Téléphone", { inputMode: "tel" })}
          {input("email", "Email", { inputMode: "email" })}
          {input("website", "Site internet", { className: "sm:col-span-2", placeholder: "https://…" })}
        </div>
      </GlassCard>
      <GlassCard padding="none">
        <GlassCardHeader title="Mentions légales" description="Obligatoires sur les factures (art. L441-9 du Code de commerce)" icon={Receipt} accent="brand" />
        <div className="grid gap-3 p-5 pt-0 sm:grid-cols-2">
          {input("legalName", "Raison sociale", { className: "sm:col-span-2" })}
          {input("legalForm", "Forme juridique", { placeholder: "SARL, SAS…" })}
          {input("shareCapital", "Capital social", { placeholder: "10 000 €" })}
          {input("siret", "SIRET", { inputMode: "numeric", hint: "14 chiffres" })}
          {input("vatNumber", "N° de TVA intracommunautaire", { placeholder: "FR…" })}
          {input("rcs", "RCS", { placeholder: "RCS Bourg-en-Bresse 123 456 789" })}
          {input("naf", "Code NAF", { placeholder: "5610A" })}
          {input("iban", "IBAN", { hint: "Affiché dans les conditions de paiement" })}
          {input("bic", "BIC")}
          <Field id="est-legalMentions" label="Mentions complémentaires" className="sm:col-span-2">
            <Textarea id="est-legalMentions" rows={2} value={v.legalMentions} onChange={set("legalMentions")} placeholder="Licence IV n°…, médiateur de la consommation…" />
          </Field>
        </div>
      </GlassCard>
      <div className="flex justify-end lg:col-span-2">
        <Button type="submit" disabled={pending}>Enregistrer</Button>
      </div>
    </form>
  );
}

// ================================================================== Caisse
function CaisseTab({ est }: { est: Establishment }) {
  const [provider, setProvider] = React.useState<PosProviderId>(est.posProvider as PosProviderId);
  const { pending, save } = useSave();
  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <GlassCard padding="none">
        <GlassCardHeader title="Caisse enregistreuse (PosProvider)" description="Source des clôtures Z et des ventes" icon={Receipt} accent="brand" />
        <div className="space-y-2 p-5 pt-0">
          {POS_PROVIDERS.map((p) => (
            <label key={p.id} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors", provider === p.id ? "border-brand bg-brand/10" : "border-glass-border hover:bg-white/5")}>
              <input type="radio" name="pos" className="mt-1 accent-[var(--brand)]" checked={provider === p.id} onChange={() => setProvider(p.id)} />
              <span className="flex-1">
                <span className="flex flex-wrap items-center gap-2 font-medium">{p.label}<StatusBadge label={p.available ? "Disponible" : "Connecteur à venir · CSV en attendant"} tone={p.available ? "ok" : "neutral"} /></span>
                <span className="text-sm text-muted-foreground">{p.note}</span>
              </span>
            </label>
          ))}
          <div className="flex justify-end pt-2">
            <Button disabled={pending || provider === est.posProvider} onClick={() => save(() => establishmentAction({ ...est, posProvider: provider }), "Caisse enregistrée")}>Enregistrer</Button>
          </div>
        </div>
      </GlassCard>
      <GlassCard className="space-y-3 text-sm">
        <p className="font-serif text-lg">Pourquoi l’application n’encaisse pas</p>
        <p className="text-muted-foreground">Depuis 2018, tout logiciel qui enregistre des encaissements doit être certifié (NF525 ou attestation éditeur). L’application ne se présente donc pas comme une caisse : la commande est saisie ici, l’encaissement et le ticket se font sur votre caisse certifiée, et les clôtures Z sont ensuite importées pour la comptabilité.</p>
        <p className="text-muted-foreground">Stripe n’est utilisé que pour les paiements en ligne : click & collect, acomptes de précommande et empreinte bancaire des groupes.</p>
        <p className="font-semibold">Format de l’import CSV</p>
        <p className="break-words font-mono text-xs text-muted-foreground">{CSV_COLUMNS.join(" ; ")}</p>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/facturation?onglet=clotures" />}>Importer des clôtures</Button>
      </GlassCard>
    </div>
  );
}

// ================================================================== Intégrations
function IntegrationsTab({ integrations, demo }: Props) {
  return (
    <div className="space-y-4">
      <GlassCard padding="none">
        <GlassCardHeader title="Intégrations et clés" description="Les secrets se renseignent dans les variables d’environnement Vercel, jamais dans l’application" icon={KeyRound} accent="brand" />
        <ul className="divide-y divide-glass-border/60">
          {integrations.map((i) => (
            <li key={i.key} className="flex flex-wrap items-center gap-3 px-5 py-3">
              {i.set ? <CheckCircle2 className="size-5 shrink-0 text-ok" /> : <CircleAlert className="size-5 shrink-0 text-warn" />}
              <div className="min-w-0 flex-1">
                <p className="font-medium">{i.label}</p>
                <p className="text-sm text-muted-foreground">{i.help}</p>
              </div>
              <code className="rounded-md bg-black/30 px-2 py-0.5 font-mono text-xs">{i.env}</code>
              <StatusBadge label={i.set ? "Configurée" : "À renseigner"} tone={i.set ? "ok" : "warn"} dot />
            </li>
          ))}
        </ul>
      </GlassCard>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/automatisations" />}>Webhooks n8n par automatisation</Button>
      </div>
      {demo && <p className="text-xs text-muted-foreground">Mode démonstration : renseignez NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY pour passer sur la base de production (voir le README).</p>}
    </div>
  );
}

// ================================================================== Utilisateurs
function UtilisateursTab({ users, currentUserId, demo }: Props) {
  const [editing, setEditing] = React.useState<AppUser | null>(null);
  const [inviting, setInviting] = React.useState(false);
  return (
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <GlassCard padding="none">
        <GlassCardHeader
          title="Comptes de l’équipe"
          description={`${users.filter((u) => u.active).length} compte(s) actif(s) · le code PIN sert à la badgeuse et aux tablettes partagées`}
          icon={Users}
          accent="brand"
          action={!demo ? <Button size="sm" onClick={() => setInviting(true)}><UserPlus /> Inviter</Button> : undefined}
        />
        <ul className="divide-y divide-glass-border/60">
          {users.map((u) => (
            <li key={u.id} className={cn("flex flex-wrap items-center gap-3 px-5 py-2.5", !u.active && "opacity-55")}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{u.fullName}{u.id === currentUserId && <span className="ml-2 text-xs text-muted-foreground">(vous)</span>}</p>
                <p className="text-xs text-muted-foreground">{u.email ?? ""}</p>
              </div>
              <StatusBadge label={ROLE_LABELS[u.role]} tone={u.role === "gerant" ? "brand" : u.role === "chef" || u.role === "commis" ? "cuisine" : "salle"} />
              <StatusBadge label={u.hasPin ? "PIN défini" : "Sans PIN"} tone={u.hasPin ? "ok" : "neutral"} />
              {!u.active && <StatusBadge label="Désactivé" tone="alert" />}
              <Button size="sm" variant="outline" onClick={() => setEditing(u)}>Modifier</Button>
            </li>
          ))}
        </ul>
      </GlassCard>
      <GlassCard padding="none">
        <GlassCardHeader title="Rôles et accès" description="Modules visibles par rôle ; la base applique les mêmes règles (RLS)" icon={KeyRound} accent="brand" />
        <ul className="space-y-3 p-5 pt-0 text-sm">
          {ROLES.map((r) => (
            <li key={r}>
              <p className="font-medium">{ROLE_LABELS[r]}</p>
              <p className="text-muted-foreground">{r === "gerant" ? "Tous les modules, données financières, paramètres" : ROLE_MODULES[r].join(", ")}</p>
            </li>
          ))}
        </ul>
      </GlassCard>
      {editing && <UserDialog user={editing} onClose={() => setEditing(null)} />}
      {inviting && <InviteDialog onClose={() => setInviting(false)} />}
    </div>
  );
}

function UserDialog({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [role, setRole] = React.useState<Role>(user.role);
  const [active, setActive] = React.useState(user.active);
  const [pin, setPin] = React.useState("");
  const [removePin, setRemovePin] = React.useState(false);
  const { pending, save } = useSave();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{user.fullName}</DialogTitle>
          <DialogDescription>Rôle, accès et code PIN de badgeuse.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field id="u-role" label="Rôle">
            <NativeSelect id="u-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </NativeSelect>
          </Field>
          <label className="flex items-center justify-between gap-3 text-sm"><span>Compte actif</span><Switch checked={active} onCheckedChange={setActive} /></label>
          <Field id="u-pin" label={user.hasPin ? "Nouveau code PIN" : "Code PIN"} hint="4 à 6 chiffres, unique dans l’équipe. Laisser vide pour ne pas changer.">
            <Input id="u-pin" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} disabled={removePin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
          </Field>
          {user.hasPin && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={removePin} onChange={(e) => setRemovePin(e.target.checked)} /> Retirer le code PIN</label>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button disabled={pending} onClick={() => save(() => userAction({ id: user.id, role, active, pin: removePin ? null : pin || undefined }), "Utilisateur enregistré", onClose)}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InviteDialog({ onClose }: { onClose: () => void }) {
  const [v, setV] = React.useState({ fullName: "", email: "", role: "serveur" as Role });
  const { pending, save } = useSave();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Inviter un utilisateur</DialogTitle>
          <DialogDescription>Un email d’invitation est envoyé ; la personne choisit son mot de passe.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field id="i-name" label="Nom complet"><Input id="i-name" value={v.fullName} onChange={(e) => setV({ ...v, fullName: e.target.value })} /></Field>
          <Field id="i-email" label="Email"><Input id="i-email" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
          <Field id="i-role" label="Rôle">
            <NativeSelect id="i-role" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</NativeSelect>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button disabled={pending} onClick={() => save(() => inviteAction(v), "Invitation envoyée", onClose)}><UserPlus /> Inviter</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
