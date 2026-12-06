"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Gift, MessageSquareReply, Printer, Sparkles, Star, Ticket, TrendingDown, TrendingUp } from "lucide-react";
import { GlassCard, GlassCardHeader, KpiCard } from "@/components/glass";
import { StatusBadge } from "@/components/data/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCents, formatDate } from "@/lib/format";
import {
  GIFT_STATUS, LOYALTY, PLATFORM_META, TOPIC_LABELS, giftCardState, loyaltyLevel, reviewStats, suggestReply,
  type GiftCard, type Platform, type Review,
} from "@/lib/clients/engine";
import { cn } from "@/lib/utils";
import { giftCardAction, redeemAction, replyAction } from "./actions";
import { fullName, type ClientsProps } from "./clients-view";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const euros = (s: string) => Math.round(Number(s.replace(",", ".")) * 100) || 0;

/** Bon cadeau A5 paysage, imprimable ou à enregistrer en PDF. */
function printVoucher(g: GiftCard, today: string) {
  const w = window.open("", "_blank", "width=900,height=700");
  if (!w) return void toast.error("Autorisez les fenêtres surgissantes pour imprimer le bon.");
  const value = g.kind === "montant" ? formatCents(g.amountCents) : `${esc(g.setMenuName ?? "Menu")} pour ${g.covers ?? 2}`;
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bon cadeau ${esc(g.code)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=Inter:wght@400;600&display=swap" rel="stylesheet">
<style>@page{size:A5 landscape;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Inter,Arial,sans-serif;background:#f4efe6}
.v{width:210mm;height:148mm;padding:14mm 16mm;position:relative;background:linear-gradient(135deg,#1f2a27 0%,#2f3d36 60%,#3b4a3c 100%);color:#f6efe2;overflow:hidden}
.v:before{content:"";position:absolute;inset:6mm;border:1px solid rgba(233,184,114,.6);border-radius:4mm}
.k{font-size:9pt;letter-spacing:.35em;text-transform:uppercase;color:#e9b872}.t{font-family:'Playfair Display',serif;font-size:30pt;margin:3mm 0 1mm}
.s{font-family:'Playfair Display',serif;font-style:italic;font-size:13pt;color:#d9cdb6}.val{font-family:'Playfair Display',serif;font-size:34pt;color:#e9b872;margin:9mm 0 2mm}
.msg{font-size:11pt;max-width:120mm;color:#efe6d6}.f{position:absolute;left:16mm;right:16mm;bottom:13mm;display:flex;justify-content:space-between;align-items:flex-end;font-size:8.5pt;color:#cfc4b0}
.code{font-family:ui-monospace,Consolas,monospace;font-size:13pt;letter-spacing:.12em;color:#fff;background:rgba(0,0,0,.25);padding:2mm 3mm;border-radius:2mm}
.leaf{position:absolute;right:-20mm;top:-20mm;width:90mm;height:90mm;border-radius:50%;background:radial-gradient(circle,rgba(233,184,114,.25),transparent 70%)}</style></head>
<body><div class="v"><div class="leaf"></div><div class="k">Bon cadeau</div><div class="t">La Table des Dombes</div><div class="s">Bistronomie de saison au cœur de la Dombes</div>
<div class="val">${value}</div><div class="msg">${g.beneficiaryName ? `<b>${esc(g.beneficiaryName)}</b><br>` : ""}${g.message ? esc(g.message) : ""}${g.purchaserName ? `<br><i>De la part de ${esc(g.purchaserName)}</i>` : ""}</div>
<div class="f"><div>Valable jusqu’au ${g.expiresOn ? formatDate(g.expiresOn) : "—"} · sur réservation · non remboursable<br>Émis le ${formatDate(g.issuedAt || today)}</div><div class="code">${esc(g.code)}</div></div></div>
<script>window.onload=()=>setTimeout(()=>window.print(),400)</script></body></html>`);
  w.document.close();
}

// ================================================================== Fidélité & cartes cadeaux
export function FideliteTab({ customers, giftCards, setMenus, today, role }: ClientsProps) {
  const [creating, setCreating] = React.useState(false);
  const [redeeming, setRedeeming] = React.useState(false);
  const top = [...customers].sort((a, b) => b.loyaltyPoints - a.loyaltyPoints).slice(0, 10);
  const eligible = customers.filter((c) => c.loyaltyPoints >= LOYALTY.rewardThreshold).length;
  const activeCards = giftCards.filter((g) => giftCardState(g, today) === "active");
  const outstanding = activeCards.reduce((s, g) => s + (g.balanceCents ?? 0), 0);
  const canIssue = role === "gerant" || role === "manager";

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Récompenses disponibles" value={eligible} format={(v) => String(Math.round(v))} icon={Sparkles} accent="brand" hint={`clients ayant ${LOYALTY.rewardThreshold} points ou plus`} />
        <KpiCard label="Points en circulation" value={customers.reduce((s, c) => s + c.loyaltyPoints, 0)} format={(v) => Math.round(v).toLocaleString("fr-FR")} icon={Star} accent="salle" hint={`1 point par euro dépensé`} />
        <KpiCard label="Cartes cadeaux actives" value={activeCards.length} format={(v) => String(Math.round(v))} icon={Gift} accent="ok" hint={`${giftCards.length} émises`} />
        <KpiCard label="Encours cartes montant" value={outstanding / 100} format={(v) => formatCents(Math.round(v * 100))} icon={Ticket} accent="cuisine" hint="à servir (passif)" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1fr_1.5fr]">
        <GlassCard padding="none">
          <GlassCardHeader title="Programme de fidélité" description={`1 point par euro · ${LOYALTY.rewardThreshold} points = ${LOYALTY.rewardLabel}`} icon={Star} accent="brand" />
          <ul className="divide-y divide-glass-border/60">
            {top.map((c, i) => {
              const lvl = loyaltyLevel(c.visitsCount, c.totalSpentCents);
              return (
                <li key={c.id} className="flex items-center gap-3 px-5 py-2">
                  <span className="w-5 text-xs text-muted-foreground tabular">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{fullName(c)}</span>
                  <StatusBadge label={lvl.label} tone={lvl.tone} />
                  <span className={cn("w-16 text-right tabular", c.loyaltyPoints >= LOYALTY.rewardThreshold && "font-semibold text-brand")}>{c.loyaltyPoints} pts</span>
                </li>
              );
            })}
          </ul>
        </GlassCard>
        <GlassCard padding="none">
          <GlassCardHeader
            title="Cartes cadeaux"
            description="Montant ou menu offert, code unique et bon PDF"
            icon={Gift}
            accent="ok"
            action={
              <div className="flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setRedeeming(true)}><Check /> Encaisser</Button>
                {canIssue && <Button size="sm" onClick={() => setCreating(true)}><Gift /> Nouvelle carte</Button>}
              </div>
            }
          />
          <ul className="divide-y divide-glass-border/60">
            {giftCards.map((g) => {
              const st = giftCardState(g, today);
              return (
                <li key={g.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{g.kind === "montant" ? formatCents(g.amountCents) : `${g.setMenuName ?? "Menu"} pour ${g.covers}`} <span className="font-mono text-xs text-muted-foreground">{g.code}</span></p>
                    <p className="text-xs text-muted-foreground">{g.beneficiaryName ?? "—"}{g.purchaserName ? ` · offert par ${g.purchaserName}` : ""} · émise le {formatDate(g.issuedAt)}{g.expiresOn ? ` · valable jusqu’au ${formatDate(g.expiresOn)}` : ""}</p>
                  </div>
                  {g.kind === "montant" && st === "active" && g.balanceCents !== g.amountCents && <span className="text-xs tabular">reste {formatCents(g.balanceCents)}</span>}
                  <StatusBadge label={GIFT_STATUS[st].label} tone={GIFT_STATUS[st].tone} dot />
                  <Button size="icon-sm" variant="ghost" aria-label={`Imprimer le bon ${g.code}`} onClick={() => printVoucher(g, today)}><Printer /></Button>
                </li>
              );
            })}
          </ul>
        </GlassCard>
      </div>
      {creating && <GiftDialog setMenus={setMenus} today={today} onClose={() => setCreating(false)} />}
      {redeeming && <RedeemDialog giftCards={giftCards} today={today} onClose={() => setRedeeming(false)} />}
    </div>
  );
}

function GiftDialog({ setMenus, today, onClose }: { setMenus: ClientsProps["setMenus"]; today: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const next = new Date(`${today}T12:00:00Z`);
  next.setUTCFullYear(next.getUTCFullYear() + 1);
  const [v, setV] = React.useState({ kind: "montant" as "montant" | "menu", amount: "100", setMenuId: setMenus[0]?.id ?? "", covers: "2", purchaserName: "", beneficiaryName: "", message: "", expiresOn: next.toISOString().slice(0, 10) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Nouvelle carte cadeau</DialogTitle>
          <DialogDescription>Le paiement se fait en caisse (ou en ligne via Stripe) : l’application émet seulement le bon et son code.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 flex gap-1.5">
            <Button size="sm" variant={v.kind === "montant" ? "default" : "outline"} onClick={() => setV({ ...v, kind: "montant" })}>Montant</Button>
            <Button size="sm" variant={v.kind === "menu" ? "default" : "outline"} onClick={() => setV({ ...v, kind: "menu" })}>Menu offert</Button>
          </div>
          {v.kind === "montant" ? (
            <div className="col-span-2 space-y-1"><Label htmlFor="gc-a">Montant (€)</Label><Input id="gc-a" inputMode="decimal" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} /></div>
          ) : (
            <>
              <div className="space-y-1">
                <Label htmlFor="gc-m">Menu</Label>
                <NativeSelect id="gc-m" value={v.setMenuId} onChange={(e) => setV({ ...v, setMenuId: e.target.value })}>
                  {setMenus.map((m) => <option key={m.id} value={m.id}>{m.name}{m.priceCents ? ` (${formatCents(m.priceCents)})` : ""}</option>)}
                </NativeSelect>
              </div>
              <div className="space-y-1"><Label htmlFor="gc-c">Personnes</Label><Input id="gc-c" inputMode="numeric" value={v.covers} onChange={(e) => setV({ ...v, covers: e.target.value })} /></div>
            </>
          )}
          <div className="space-y-1"><Label htmlFor="gc-p">Offert par</Label><Input id="gc-p" value={v.purchaserName} onChange={(e) => setV({ ...v, purchaserName: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="gc-b">Pour</Label><Input id="gc-b" value={v.beneficiaryName} onChange={(e) => setV({ ...v, beneficiaryName: e.target.value })} /></div>
          <div className="col-span-2 space-y-1"><Label htmlFor="gc-msg">Message</Label><Input id="gc-msg" value={v.message} onChange={(e) => setV({ ...v, message: e.target.value })} placeholder="Joyeux anniversaire !" /></div>
          <div className="space-y-1"><Label htmlFor="gc-x">Valable jusqu’au</Label><Input id="gc-x" type="date" min={today} value={v.expiresOn} onChange={(e) => setV({ ...v, expiresOn: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending}
            onClick={() => start(async () => {
              const res = await giftCardAction({
                kind: v.kind, amountCents: v.kind === "montant" ? euros(v.amount) : null, setMenuId: v.kind === "menu" ? v.setMenuId : null, covers: v.kind === "menu" ? Number(v.covers) || 2 : null,
                purchaserName: v.purchaserName, beneficiaryName: v.beneficiaryName, message: v.message, expiresOn: v.expiresOn,
              });
              if (!res.ok || !res.data) return void toast.error(res.ok ? "Erreur" : res.error);
              toast.success(`Carte ${res.data.code} créée`);
              printVoucher(res.data, today);
              onClose();
              router.refresh();
            })}
          >
            <Printer /> Créer et imprimer le bon
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RedeemDialog({ giftCards, today, onClose }: { giftCards: GiftCard[]; today: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [code, setCode] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const card = giftCards.find((g) => g.code === code.trim().toUpperCase());
  const st = card ? giftCardState(card, today) : null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-strong sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Encaisser une carte cadeau</DialogTitle>
          <DialogDescription>Le montant utilisé est déduit en caisse ; ici on met à jour le solde de la carte.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label htmlFor="rd-c">Code</Label><Input id="rd-c" className="font-mono uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="LTD-XXXX-XXXX" /></div>
          {card && (
            <p className="text-sm">
              {card.kind === "montant" ? `Solde : ${formatCents(card.balanceCents)} sur ${formatCents(card.amountCents)}` : `${card.setMenuName} pour ${card.covers}`} · <StatusBadge label={GIFT_STATUS[st!].label} tone={GIFT_STATUS[st!].tone} />
            </p>
          )}
          {card?.kind === "montant" && <div className="space-y-1"><Label htmlFor="rd-a">Montant utilisé (€)</Label><Input id="rd-a" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={((card.balanceCents ?? 0) / 100).toFixed(2).replace(".", ",")} /></div>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={pending || !card || st !== "active"}
            onClick={() => start(async () => {
              const res = await redeemAction(code, card?.kind === "montant" && amount ? euros(amount) : null);
              if (!res.ok) return void toast.error(res.error);
              toast.success("Carte cadeau mise à jour");
              onClose();
              router.refresh();
            })}
          >
            Valider
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================== Avis
const stars = (n: number) => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));

export function AvisTab({ reviews, today, role }: ClientsProps) {
  const [filter, setFilter] = React.useState<"a_repondre" | "negatifs" | "tous">("a_repondre");
  const [platform, setPlatform] = React.useState<Platform | "toutes">("toutes");
  const s = reviewStats(reviews, today);
  const trend = s.prev90 ? s.last90 - s.prev90 : 0;
  const list = reviews.filter((r) => (platform === "toutes" || r.platform === platform) && (filter === "tous" || (filter === "a_repondre" ? !r.reply : r.rating <= 3)));
  const maxDist = Math.max(1, ...s.distribution.map((d) => d.count));
  const canReply = role === "gerant" || role === "manager";

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Note moyenne" value={s.average} format={(v) => `${v.toFixed(2).replace(".", ",")} / 5`} icon={Star} accent="brand" hint={`${s.count} avis toutes plateformes`} />
        <KpiCard label="90 derniers jours" value={s.last90} format={(v) => `${v.toFixed(2).replace(".", ",")} / 5`} icon={trend >= 0 ? TrendingUp : TrendingDown} accent={trend >= 0 ? "ok" : "alert"} hint={`${s.last90Count} avis · ${trend >= 0 ? "+" : ""}${trend.toFixed(2).replace(".", ",")} vs période précédente`} />
        <KpiCard label="Sans réponse" value={s.unanswered} format={(v) => String(Math.round(v))} icon={MessageSquareReply} accent={s.unanswered ? "cuisine" : "ok"} hint="toutes notes" onClick={() => setFilter("a_repondre")} />
        <KpiCard label="Avis négatifs à traiter" value={s.negativeUnanswered} format={(v) => String(Math.round(v))} icon={TrendingDown} accent={s.negativeUnanswered ? "alert" : "ok"} hint="3 étoiles ou moins, sans réponse" onClick={() => setFilter("negatifs")} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <GlassCard>
          <p className="mb-3 text-sm font-semibold">Par plateforme</p>
          <ul className="space-y-2 text-sm">
            {s.byPlatform.map((p) => (
              <li key={p.platform} className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ background: PLATFORM_META[p.platform].color }} />
                <span className="flex-1">{PLATFORM_META[p.platform].label}</span>
                <span className="text-muted-foreground tabular">{p.count} avis</span>
                <span className="w-12 text-right font-semibold tabular">{p.average.toFixed(1).replace(".", ",")}</span>
              </li>
            ))}
          </ul>
        </GlassCard>
        <GlassCard>
          <p className="mb-3 text-sm font-semibold">Répartition des notes</p>
          <ul className="space-y-1.5 text-sm">
            {s.distribution.map((d) => (
              <li key={d.stars} className="flex items-center gap-2">
                <span className="w-8 tabular">{d.stars} ★</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", d.stars >= 4 ? "bg-ok" : d.stars === 3 ? "bg-warn" : "bg-alert")} style={{ width: `${(d.count / maxDist) * 100}%` }} /></div>
                <span className="w-6 text-right text-muted-foreground tabular">{d.count}</span>
              </li>
            ))}
          </ul>
        </GlassCard>
        <GlassCard>
          <p className="mb-3 text-sm font-semibold">Thèmes cités</p>
          <ul className="space-y-1.5 text-sm">
            {s.topics.map((t) => (
              <li key={t.topic} className="flex items-center justify-between">
                <span>{TOPIC_LABELS[t.topic]} <span className="text-muted-foreground">({t.count})</span></span>
                <span className={cn("font-semibold tabular", t.average >= 4 ? "text-ok" : t.average >= 3 ? "text-warn" : "text-alert")}>{t.average.toFixed(1).replace(".", ",")}</span>
              </li>
            ))}
          </ul>
        </GlassCard>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {([["a_repondre", "À répondre"], ["negatifs", "3 étoiles ou moins"], ["tous", "Tous"]] as const).map(([k, l]) => <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>{l}</Button>)}
        <NativeSelect aria-label="Plateforme" value={platform} onChange={(e) => setPlatform(e.target.value as Platform | "toutes")} className="ml-auto w-48">
          <option value="toutes">Toutes les plateformes</option>
          {(Object.keys(PLATFORM_META) as Platform[]).map((p) => <option key={p} value={p}>{PLATFORM_META[p].label}</option>)}
        </NativeSelect>
      </div>
      <div className="space-y-3">
        {list.length === 0 && <GlassCard className="text-center text-sm text-muted-foreground">Aucun avis dans cette sélection.</GlassCard>}
        {list.map((r) => <ReviewCard key={r.id} review={r} canReply={canReply} />)}
      </div>
      <p className="text-xs text-muted-foreground">Les avis sont centralisés par l’automatisation n8n (API Google Business Profile, TripAdvisor, TheFork). Les réponses proposées sont des brouillons à relire ; l’automatisation « Avis négatif » peut les faire rédiger par l’IA.</p>
    </div>
  );
}

function ReviewCard({ review: r, canReply }: { review: Review; canReply: boolean }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState(r.reply ?? r.suggestedReply ?? suggestReply(r));
  return (
    <GlassCard className={cn("space-y-2", r.rating <= 2 && !r.reply && "border-alert/40")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-brand" aria-label={`${r.rating} sur 5`}>{stars(r.rating)}</span>
        <span className="font-medium">{r.authorName}</span>
        <StatusBadge label={PLATFORM_META[r.platform].label} tone="neutral" />
        {r.topics.map((t) => <span key={t} className="text-xs text-muted-foreground">#{TOPIC_LABELS[t]?.toLowerCase()}</span>)}
        <span className="ml-auto text-xs text-muted-foreground">{formatDate(r.publishedAt)}</span>
      </div>
      {r.title && <p className="font-semibold">{r.title}</p>}
      <p className="text-sm">{r.content}</p>
      {r.reply && !open && (
        <div className="rounded-xl border-l-2 border-brand bg-muted/30 px-3 py-2 text-sm whitespace-pre-line">
          <p className="mb-1 text-xs text-muted-foreground">Réponse du restaurant · {r.repliedAt ? formatDate(r.repliedAt) : ""}</p>
          {r.reply}
        </div>
      )}
      {open ? (
        <div className="space-y-2">
          <Label htmlFor={`rp-${r.id}`} className="flex items-center gap-1.5"><Sparkles className="size-3.5 text-brand" /> Réponse proposée (à relire avant publication)</Label>
          <Textarea id={`rp-${r.id}`} rows={7} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
            <Button size="sm" variant="outline" onClick={() => setText(suggestReply(r))}>Régénérer</Button>
            <Button
              size="sm"
              disabled={pending}
              onClick={() => start(async () => {
                const res = await replyAction(r.id, text);
                if (!res.ok) return void toast.error(res.error);
                toast.success("Réponse enregistrée", { description: `Publication sur ${PLATFORM_META[r.platform].label} via l’automatisation n8n.` });
                setOpen(false);
                router.refresh();
              })}
            >
              <Check /> Publier la réponse
            </Button>
          </div>
        </div>
      ) : (
        canReply && <Button size="sm" variant={r.reply ? "ghost" : "outline"} onClick={() => setOpen(true)}><MessageSquareReply /> {r.reply ? "Modifier la réponse" : "Répondre"}</Button>
      )}
    </GlassCard>
  );
}
