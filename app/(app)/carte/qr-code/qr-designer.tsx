"use client";

import * as React from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { AlertTriangle, Copy, Download, ExternalLink, Printer, QrCode } from "lucide-react";
import { GlassCard, GlassCardHeader } from "@/components/glass";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Lang = "fr" | "en";

export function QrDesigner({ baseUrl, fromEnv }: { baseUrl: string; fromEnv: boolean }) {
  const [lang, setLang] = React.useState<Lang>("fr");
  const [table, setTable] = React.useState("");
  const [tablesFrom, setTablesFrom] = React.useState("1");
  const [tablesTo, setTablesTo] = React.useState("12");
  const [batch, setBatch] = React.useState(false);
  const canvasRef = React.useRef<HTMLDivElement>(null);

  const cleanTable = table.trim().replace(/[^\w-]/g, "").slice(0, 12);
  const url = menuUrl(baseUrl, lang, cleanTable);
  const isLocal = /localhost|127\.0\.0\.1/.test(baseUrl);

  const from = Math.max(1, Number(tablesFrom) || 1);
  const to = Math.min(from + 59, Math.max(from, Number(tablesTo) || from));
  const tables = Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

  function downloadPng() {
    const canvas = canvasRef.current?.querySelector("canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `qr-carte${cleanTable ? `-table-${cleanTable}` : ""}${lang === "en" ? "-en" : ""}.png`;
    a.click();
  }

  function downloadSvg() {
    const svg = document.getElementById("qr-main-svg");
    if (!svg) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `qr-carte${cleanTable ? `-table-${cleanTable}` : ""}${lang === "en" ? "-en" : ""}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Lien copié");
    } catch {
      toast.error("Copie impossible : sélectionnez le lien à la main.");
    }
  }

  function print(all: boolean) {
    setBatch(all);
    // Laisse React rendre la planche avant d'ouvrir la boîte d'impression.
    setTimeout(() => window.print(), 50);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <GlassCard>
        <GlassCardHeader
          icon={QrCode}
          accent="brand"
          title="QR code de la carte digitale"
          description="À poser sur les tables : les clients ouvrent la carte du service en cours, en français ou en anglais, avec les allergènes."
        />

        {isLocal && !fromEnv && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>
              Le lien pointe vers <strong>{baseUrl}</strong>, inaccessible depuis le téléphone d&apos;un client. Renseignez{" "}
              <code className="font-mono text-xs">NEXT_PUBLIC_APP_URL</code> (l&apos;adresse publique sur Vercel) avant d&apos;imprimer.
            </p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Langue d&apos;ouverture</Label>
            <div className="flex gap-1.5">
              {(["fr", "en"] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => setLang(l)}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 text-sm transition-colors",
                    lang === l ? "border-brand/40 bg-brand/15 text-foreground" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground",
                  )}
                >
                  {l === "fr" ? "Français" : "English"}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Le client peut changer de langue sur la carte.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qr-table">Numéro de table (facultatif)</Label>
            <Input id="qr-table" value={table} onChange={(e) => setTable(e.target.value)} placeholder="ex. 12 ou T1" className="max-w-40" />
            <p className="text-xs text-muted-foreground">Affiché en haut de la carte, utile pour les futures commandes à table.</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2 rounded-xl border border-glass-border bg-glass px-3 py-2">
          <code className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground" title={url}>{url}</code>
          <Button variant="ghost" size="sm" onClick={copy}><Copy /> Copier</Button>
          <a href={url.replace(baseUrl, "")} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <ExternalLink /> Ouvrir
          </a>
        </div>

        <div className="mt-6 border-t border-glass-border pt-5">
          <p className="mb-2 text-sm font-medium">Planche de chevalets numérotés</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor="qr-from" className="text-xs">De la table</Label>
              <Input id="qr-from" value={tablesFrom} onChange={(e) => setTablesFrom(e.target.value)} inputMode="numeric" className="w-20 tabular" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="qr-to" className="text-xs">à la table</Label>
              <Input id="qr-to" value={tablesTo} onChange={(e) => setTablesTo(e.target.value)} inputMode="numeric" className="w-20 tabular" />
            </div>
            <Button variant="outline" onClick={() => print(true)}><Printer /> Imprimer {tables.length} chevalets</Button>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">Six chevalets par page A4, à découper. 60 tables au maximum par impression.</p>
        </div>
      </GlassCard>

      <GlassCard className="flex flex-col items-center">
        <TableCard url={url} table={cleanTable} lang={lang} svgId="qr-main-svg" />
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button onClick={() => print(false)}><Printer /> Imprimer</Button>
          <Button variant="outline" onClick={downloadPng}><Download /> PNG</Button>
          <Button variant="outline" onClick={downloadSvg}><Download /> SVG</Button>
        </div>
        {/* Canvas haute définition pour l'export PNG (1024 px) */}
        <div ref={canvasRef} className="hidden">
          <QRCodeCanvas value={url} size={1024} marginSize={4} level="M" />
        </div>
      </GlassCard>

      {/* Zone imprimée : une carte ou une planche de chevalets */}
      <div className="print-area hidden print:block">
        {batch ? (
          <div className="grid grid-cols-2 gap-6 p-6">
            {tables.map((t) => (
              <div key={t} className="break-inside-avoid">
                <TableCard url={menuUrl(baseUrl, lang, t)} table={t} lang={lang} printable />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex justify-center p-10">
            <TableCard url={url} table={cleanTable} lang={lang} printable />
          </div>
        )}
      </div>
    </div>
  );
}

function menuUrl(base: string, lang: Lang, table: string) {
  const p = new URLSearchParams();
  if (lang === "en") p.set("lang", "en");
  if (table) p.set("table", table);
  const s = p.toString();
  return `${base}/menu${s ? `?${s}` : ""}`;
}

/** Chevalet : nom du restaurant, QR code, consigne bilingue. */
function TableCard({ url, table, lang, svgId, printable }: { url: string; table: string; lang: Lang; svgId?: string; printable?: boolean }) {
  return (
    <div
      className={cn(
        "flex w-64 flex-col items-center rounded-2xl border px-6 py-5 text-center",
        printable ? "border-neutral-300 bg-white text-neutral-900" : "border-glass-border bg-white text-neutral-900 shadow-lg",
      )}
    >
      <p className="font-serif text-lg font-semibold text-[#0f766e]">La Table des Dombes</p>
      <p className="mb-3 text-[10px] tracking-[0.2em] text-neutral-500 uppercase">Bistronomie · Ain</p>
      <QRCodeSVG id={svgId} value={url} size={176} marginSize={2} level="M" fgColor="#111827" bgColor="#ffffff" title="QR code de la carte" />
      <p className="mt-3 text-sm font-medium">{lang === "en" ? "Scan for our menu" : "Scannez pour la carte"}</p>
      <p className="text-xs text-neutral-500">{lang === "en" ? "Allergens · Français" : "Allergènes · English menu"}</p>
      {table && <p className="mt-2 rounded-full bg-neutral-900 px-3 py-0.5 text-xs font-semibold text-white">Table {table}</p>}
    </div>
  );
}
