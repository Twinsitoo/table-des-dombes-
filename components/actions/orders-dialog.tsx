"use client";

import * as React from "react";
import { toast } from "sonner";
import { Check, Loader2, Send, Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { TodayActions } from "@/lib/data/today-actions";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";
import { draftSupplierEmailAction, sendSupplierOrdersAction } from "@/app/(app)/dashboard/actions";

// ------------------------------------------------------------------ Emails fournisseurs
type MailDraft = { subject: string; body: string; source: "ia" | "modele" };

export function OrdersDialog({
  open, onOpenChange, orders, ai, onSent,
}: { open: boolean; onOpenChange: (o: boolean) => void; orders: TodayActions["orders"]; ai: boolean; onSent: () => void }) {
  const [sel, setSel] = React.useState(0);
  const [mails, setMails] = React.useState<Record<string, MailDraft>>({});
  const [included, setIncluded] = React.useState<Set<string>>(new Set());
  const [writing, setWriting] = React.useState<string | null>(null);
  const [typed, setTyped] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const order = orders[sel];

  React.useEffect(() => {
    if (open) setIncluded(new Set(orders.map((o) => o.supplierId)));
  }, [open, orders]);

  const write = React.useCallback(async (supplierId: string) => {
    setWriting(supplierId);
    const res = await draftSupplierEmailAction(supplierId);
    setWriting(null);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Rédaction impossible" : res.error);
      return;
    }
    const m = res.data;
    setMails((x) => ({ ...x, [supplierId]: m }));
    // Effet machine à écrire
    setTyped("");
    const step = Math.max(3, Math.round(m.body.length / 60));
    for (let i = step; i < m.body.length + step; i += step) {
      await new Promise((r) => setTimeout(r, 16));
      setTyped(m.body.slice(0, i));
    }
    setTyped(null);
  }, []);

  // Rédaction automatique à l'ouverture de chaque fournisseur
  React.useEffect(() => {
    if (open && order && !mails[order.supplierId] && writing !== order.supplierId) void write(order.supplierId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uniquement au changement de fournisseur
  }, [open, order?.supplierId]);

  const current = order ? mails[order.supplierId] : undefined;
  const setCurrent = (patch: Partial<MailDraft>) => order && setMails((x) => ({ ...x, [order.supplierId]: { ...(x[order.supplierId] ?? { ...order.draft, source: "modele" }), ...patch } }));

  async function send() {
    const list = orders.filter((o) => included.has(o.supplierId)).map((o) => {
      const m = mails[o.supplierId] ?? { ...o.draft, source: "modele" as const };
      return { supplierId: o.supplierId, subject: m.subject, body: m.body, source: m.source };
    });
    if (!list.length) return;
    setSending(true);
    const res = await sendSupplierOrdersAction(list);
    setSending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${res.data ?? 0} commande${(res.data ?? 0) > 1 ? "s" : ""} envoyée${(res.data ?? 0) > 1 ? "s" : ""} aux fournisseurs`, { description: "Bons de commande créés dans Stocks & achats." });
    onSent();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif text-xl"><Wand2 className="size-5 text-brand" /> Commandes fournisseurs</DialogTitle>
          <DialogDescription>
            {ai ? "Emails rédigés par Claude à partir de vos stocks." : "Emails pré-rédigés à partir de vos stocks."} Relisez, modifiez si besoin, puis envoyez tout d’un coup.
          </DialogDescription>
        </DialogHeader>

        {order && (
          <div className="grid gap-4 md:grid-cols-[220px_1fr]">
            <ul className="space-y-1.5">
              {orders.map((o, i) => (
                <li key={o.supplierId}>
                  <button type="button" onClick={() => setSel(i)}
                    className={cn("relative w-full rounded-xl border p-3 text-left transition-colors", i === sel ? "border-brand/50 bg-brand/10" : "border-border/50 hover:bg-muted/40", !included.has(o.supplierId) && "opacity-50")}>
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-sm leading-tight font-medium">{o.supplierName}</span>
                      <input type="checkbox" aria-label={`Inclure ${o.supplierName}`} className="mt-0.5 accent-[var(--brand)]" checked={included.has(o.supplierId)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setIncluded((s) => { const n = new Set(s); if (e.target.checked) n.add(o.supplierId); else n.delete(o.supplierId); return n; })} />
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground tabular">{o.lines.length} article{o.lines.length > 1 ? "s" : ""} · {formatCents(o.totalCents)}</span>
                    {mails[o.supplierId] && <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-ok"><Check className="size-3" /> Prêt</span>}
                  </button>
                </li>
              ))}
            </ul>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-muted-foreground">À : <span className="text-foreground">{order.email ?? "email non renseigné"}</span></span>
                <Button size="sm" variant="outline" onClick={() => write(order.supplierId)} disabled={writing === order.supplierId} className="gap-1.5">
                  {writing === order.supplierId ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} Réécrire
                </Button>
              </div>
              {writing === order.supplierId ? (
                <div className="space-y-2.5 rounded-xl border border-border/50 p-4">
                  <p className="flex items-center gap-2 text-sm text-brand"><Sparkles className="size-4 animate-pulse" /> {ai ? "Claude rédige l’email…" : "Rédaction de l’email…"}</p>
                  {[90, 70, 95, 60, 80].map((w, i) => <div key={i} className="h-3 animate-pulse rounded bg-muted" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} />)}
                </div>
              ) : (
                <>
                  <Input value={current?.subject ?? order.draft.subject} onChange={(e) => setCurrent({ subject: e.target.value })} aria-label="Objet" className="font-medium" />
                  <Textarea value={typed ?? current?.body ?? order.draft.body} onChange={(e) => setCurrent({ body: e.target.value })} readOnly={typed != null} rows={13} aria-label="Message" className="text-sm leading-relaxed" />
                  {current && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      {current.source === "ia" ? <><Sparkles className="size-3 text-brand" /> Rédigé par Claude</> : <>Modèle intégré{!ai && " · ajoutez ANTHROPIC_API_KEY pour la rédaction par IA"}</>}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Plus tard</Button>
          <Button onClick={send} disabled={sending || !included.size || !!writing} className="gap-2">
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Envoyer {included.size} commande{included.size > 1 ? "s" : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
