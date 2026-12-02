"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, Languages, Leaf, Moon, ShieldAlert, ShoppingBag, Sparkles, Sun, Utensils, X } from "lucide-react";
import { AnimatedBackground } from "@/components/glass";
import { Logo } from "@/components/layout/logo";
import { AllergenBadge } from "@/components/carte/allergen-badge";
import { ALLERGEN_BY_CODE, type AllergenCode } from "@/lib/constants/allergens";
import { PUBLIC_STRINGS, formatPublicDate, formatPublicPrice } from "@/lib/menu/i18n";
import type { PublicDish, PublicMenu, PublicPrice, PublicSetMenu } from "@/lib/menu/public";
import type { Service } from "@/lib/carte/types";
import { cn } from "@/lib/utils";

interface SlotInfo {
  date: string;
  service: Service;
  now: boolean;
  opensAt: string;
  closesAt: string;
}

export function PublicMenuView({
  menu,
  slot,
  services,
  selectedService,
  table,
}: {
  menu: PublicMenu;
  slot: SlotInfo | null;
  services: Service[];
  selectedService: Service | null;
  table: string | null;
}) {
  const t = PUBLIC_STRINGS[menu.lang];
  const lang = menu.lang;
  const [avoid, setAvoid] = React.useState<AllergenCode[]>([]);
  const [hide, setHide] = React.useState(false);
  const [filterOpen, setFilterOpen] = React.useState(false);

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | null> = {
      lang: lang === "en" ? "en" : null,
      service: selectedService,
      mode: menu.mode === "emporter" ? "emporter" : null,
      table,
      ...patch,
    };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/menu?${s}` : "/menu";
  };

  const conflicts = (d: PublicDish) => d.allergens.filter((a) => avoid.includes(a));
  const keep = (d: PublicDish) => !hide || conflicts(d).length === 0;

  const nav = [
    menu.specials && { id: "suggestions", label: t.specials },
    menu.setMenus.length > 0 && { id: "menus", label: t.menus },
    ...menu.sections.map((s) => ({ id: `cat-${s.id}`, label: s.name })),
    menu.byWeight.length > 0 && { id: "commande", label: t.byWeight },
  ].filter(Boolean) as { id: string; label: string }[];

  const activeService = slot?.service ?? null;

  return (
    <div lang={lang} className="relative min-h-dvh">
      <AnimatedBackground />

      {/* En-tête */}
      <header className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 pt-5 sm:px-6">
        <Logo />
        <Link
          href={href({ lang: lang === "en" ? null : "en" })}
          className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium"
          hrefLang={lang === "en" ? "fr" : "en"}
        >
          <Languages className="size-4 text-brand" /> {t.language}
        </Link>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
        {/* Titre + service */}
        <section className="pt-8 pb-5 text-center">
          <p className="text-xs tracking-[0.25em] text-muted-foreground uppercase">{t.tagline}</p>
          <h1 className="mt-2 font-serif text-4xl font-semibold sm:text-5xl">{t.title}</h1>
          {slot ? (
            <p className="mt-3 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {slot.now ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-ok">
                  <span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-full bg-ok/60" /><span className="relative size-2 rounded-full bg-ok" /></span>
                  {t.serviceNow[slot.service]}
                </span>
              ) : (
                <span className="font-medium text-foreground">{t.serviceNext[slot.service]}</span>
              )}
              <span className="capitalize">{formatPublicDate(slot.date, lang)}</span>
              <span className="inline-flex items-center gap-1 tabular"><Clock className="size-3.5" />{slot.opensAt}–{slot.closesAt}</span>
              {menu.holiday && <span className="rounded-full bg-warn/15 px-2 py-0.5 text-xs text-warn">{t.holiday} · {menu.holiday}</span>}
            </p>
          ) : (
            <p className="mt-3 text-sm text-warn">{t.closedLong}</p>
          )}
          {table && <p className="mt-1 text-xs text-muted-foreground">Table {table}</p>}
        </section>

        {/* Sélecteurs service / mode / allergènes */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {services.length > 1 && (
            <Segmented
              items={services.map((s) => ({
                key: s,
                label: s === "midi" ? t.lunch : t.dinner,
                icon: s === "midi" ? Sun : Moon,
                href: href({ service: s }),
                active: activeService === s,
              }))}
            />
          )}
          <Segmented
            items={[
              { key: "sur_place", label: t.dineIn, icon: Utensils, href: href({ mode: null }), active: menu.mode === "sur_place" },
              { key: "emporter", label: t.takeaway, icon: ShoppingBag, href: href({ mode: "emporter" }), active: menu.mode === "emporter" },
            ]}
          />
          <button
            onClick={() => setFilterOpen((o) => !o)}
            aria-expanded={filterOpen}
            className={cn(
              "glass inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors",
              avoid.length && "border-alert/40 text-alert",
            )}
          >
            <ShieldAlert className="size-4" />
            {t.allergenFilter}
            {avoid.length > 0 && <span className="rounded-full bg-alert/20 px-1.5 text-xs tabular">{avoid.length}</span>}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {filterOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="glass mt-3 rounded-2xl p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{t.allergenPrompt}</p>
                  {avoid.length > 0 && (
                    <button onClick={() => setAvoid([])} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                      <X className="size-3.5" /> {t.clear}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {menu.allergens.map((code) => {
                    const on = avoid.includes(code);
                    return (
                      <button
                        key={code}
                        onClick={() => setAvoid((a) => (on ? a.filter((x) => x !== code) : [...a, code]))}
                        aria-pressed={on}
                        className={cn(
                          "rounded-full border px-3 py-1 text-sm transition-colors",
                          on ? "border-alert/50 bg-alert/20 text-alert" : "border-glass-border bg-glass text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {lang === "en" ? ALLERGEN_BY_CODE[code].en : ALLERGEN_BY_CODE[code].fr}
                      </button>
                    );
                  })}
                </div>
                <label className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                  <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} className="size-4 accent-[var(--alert)]" />
                  {t.hideDishes}
                </label>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {menu.mode === "emporter" && <p className="mt-3 text-center text-xs text-emporter">{t.takeawayHint}</p>}

        {/* Navigation par section */}
        {nav.length > 1 && (
          <nav className="sticky top-0 z-20 -mx-4 mt-6 px-4 py-2 backdrop-blur-xl sm:-mx-6 sm:px-6">
            <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
              {nav.map((n) => (
                <a key={n.id} href={`#${n.id}`} className="shrink-0 rounded-full border border-glass-border bg-glass px-3 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
                  {n.label}
                </a>
              ))}
            </div>
          </nav>
        )}

        <div className="mt-6 space-y-10">
          {menu.specials && (
            <Section id="suggestions" title={t.specials} icon={Sparkles} accent="brand"
              hint={t.specialsHint(formatPublicDate(menu.specials.validFrom, lang, false), formatPublicDate(menu.specials.validTo, lang, false))}>
              <DishList dishes={menu.specials.dishes.filter(keep)} lang={lang} conflicts={conflicts} empty={t.nothing} />
            </Section>
          )}

          {menu.setMenus.length > 0 && (
            <Section id="menus" title={t.menus} icon={Utensils} accent="cuisine">
              <div className="grid gap-4 sm:grid-cols-2">
                {menu.setMenus.map((m) => <SetMenuCard key={m.id} menu={m} lang={lang} />)}
              </div>
            </Section>
          )}

          {menu.sections.map((s) => (
            <Section key={s.id} id={`cat-${s.id}`} title={s.name}>
              <DishList dishes={s.dishes.filter(keep)} lang={lang} conflicts={conflicts} empty={t.nothing} />
            </Section>
          ))}

          {menu.mode === "emporter" && menu.sections.length === 0 && !menu.specials && (
            <p className="py-10 text-center text-sm text-muted-foreground">{t.noTakeaway}</p>
          )}

          {menu.byWeight.length > 0 && (
            <Section id="commande" title={t.byWeight} icon={ShoppingBag} accent="emporter" hint={t.byWeightHint(menu.byWeight[0].leadDays ?? 7)}>
              <DishList dishes={menu.byWeight.filter(keep)} lang={lang} conflicts={conflicts} empty={t.nothing} />
            </Section>
          )}
        </div>

        <footer className="mt-14 space-y-2 border-t border-glass-border pt-6 text-center text-xs text-muted-foreground">
          <p className="inline-flex items-center gap-1.5"><Leaf className="size-3.5 text-ok" /> {t.homemade} — {t.homemadeLegend}</p>
          <p className="mx-auto max-w-xl">{t.legal}</p>
          <p className="pt-2 font-serif text-sm text-brand">La Table des Dombes</p>
        </footer>
      </main>
    </div>
  );
}

function Segmented({ items }: { items: { key: string; label: string; icon: React.ComponentType<{ className?: string }>; href: string; active: boolean }[] }) {
  return (
    <div className="glass inline-flex h-9 items-center rounded-full p-1">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          scroll={false}
          aria-current={i.active ? "page" : undefined}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors",
            i.active ? "bg-brand/20 text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <i.icon className={cn("size-3.5", i.active && "text-brand")} />
          {i.label}
        </Link>
      ))}
    </div>
  );
}

function Section({
  id, title, hint, icon: Icon, accent, children,
}: {
  id: string;
  title: string;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  accent?: "brand" | "cuisine" | "emporter";
  children: React.ReactNode;
}) {
  const tone = { brand: "text-brand", cuisine: "text-cuisine", emporter: "text-emporter" }[accent ?? "brand"];
  return (
    <motion.section
      id={id}
      className="scroll-mt-16"
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.35 }}
    >
      <div className="mb-3 flex items-end gap-3">
        {Icon && <Icon className={cn("mb-1.5 size-5 shrink-0", tone)} />}
        <div className="min-w-0">
          <h2 className="font-serif text-2xl font-semibold">{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        <span className="mb-2.5 h-px flex-1 bg-gradient-to-r from-glass-border to-transparent" />
      </div>
      {children}
    </motion.section>
  );
}

function Prices({ prices, lang, perKg }: { prices: PublicPrice[]; lang: "fr" | "en"; perKg?: boolean }) {
  return (
    <span className="flex shrink-0 flex-col items-end gap-0.5">
      {prices.map((p, i) => (
        <span key={i} className="flex items-baseline gap-1.5 whitespace-nowrap">
          {p.label && <span className="text-[11px] text-muted-foreground">{p.label}</span>}
          <span className="font-semibold tabular text-brand">{formatPublicPrice(p.cents, lang)}{perKg && "/kg"}</span>
        </span>
      ))}
    </span>
  );
}

function DishList({
  dishes, lang, conflicts, empty,
}: {
  dishes: PublicDish[];
  lang: "fr" | "en";
  conflicts: (d: PublicDish) => AllergenCode[];
  empty: string;
}) {
  const t = PUBLIC_STRINGS[lang];
  if (!dishes.length) return <p className="glass rounded-2xl px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="glass divide-y divide-glass-border overflow-hidden rounded-2xl">
      {dishes.map((d) => {
        const bad = conflicts(d);
        return (
          <li key={d.id} className={cn("px-4 py-3.5 transition-opacity", bad.length && "bg-alert/[0.06]")}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className={cn("font-medium", bad.length && "opacity-60")}>
                  {d.name}
                  {d.homemade && <Leaf className="ml-1.5 inline size-3.5 align-[-2px] text-ok" aria-label={t.homemade} />}
                </p>
                {d.description && <p className="mt-0.5 text-sm text-muted-foreground">{d.description}</p>}
                {d.sides.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground/80">{t.sides}{lang === "fr" ? " : " : ": "}{d.sides.join(", ")}</p>}
                {d.options && <p className="mt-0.5 text-xs text-muted-foreground/80">{d.options.group}{lang === "fr" ? " : " : ": "}{d.options.labels.join(" · ")}</p>}
                {d.producerNote && <p className="mt-0.5 text-xs text-cuisine/90 italic">{d.producerNote}</p>}
                {d.packaging && <p className="mt-0.5 text-xs text-muted-foreground/80">{d.packaging}</p>}
              </div>
              <Prices prices={d.prices} lang={lang} perKg={d.perKg} />
            </div>
            {(d.allergens.length > 0 || bad.length > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-1">
                {bad.length > 0 && (
                  <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-alert">
                    <ShieldAlert className="size-3.5" /> {t.contains}
                  </span>
                )}
                {d.allergens.map((a) => <AllergenBadge key={a} code={a} lang={lang} highlight={bad.includes(a)} />)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function SetMenuCard({ menu, lang }: { menu: PublicSetMenu; lang: "fr" | "en" }) {
  const t = PUBLIC_STRINGS[lang];
  return (
    <article className={cn("glass flex flex-col rounded-2xl p-5", menu.weekly && "border-brand/30")}>
      <header className="mb-3">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-serif text-xl font-semibold">{menu.name}</h3>
          {menu.weekly && <Sparkles className="mt-1 size-4 shrink-0 text-brand" />}
        </div>
        {menu.maxAge && <p className="text-xs text-muted-foreground">{t.upTo(menu.maxAge)}</p>}
        {menu.description && <p className="mt-1 text-sm text-muted-foreground">{menu.description}</p>}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {menu.prices.map((p) => (
            <span key={p.label} className="flex items-baseline gap-1.5">
              {menu.prices.length > 1 && <span className="text-xs text-muted-foreground">{p.label}</span>}
              <span className="text-lg font-semibold tabular text-brand">{formatPublicPrice(p.cents, lang)}</span>
            </span>
          ))}
        </div>
      </header>
      <ol className="space-y-2.5">
        {menu.steps.map((st, i) => (
          <li key={i}>
            <p className="text-xs font-medium tracking-wide text-cuisine uppercase">
              {st.label}
              {st.onlyFor && <span className="ml-1 font-normal tracking-normal text-muted-foreground normal-case">({t.only}{lang === "fr" ? " : " : ": "}{st.onlyFor.join(", ")})</span>}
            </p>
            <ul className="mt-0.5 text-sm">
              {st.choices.map((c, j) => (
                <li key={j}>
                  {c.label}
                  {c.surchargeCents > 0 && <span className="ml-1 text-xs text-cuisine">+{formatPublicPrice(c.surchargeCents, lang)}</span>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {menu.supplements.length > 0 && (
        <div className="mt-3 border-t border-dashed border-glass-border pt-2 text-sm">
          <p className="text-xs text-muted-foreground">{t.supplements}</p>
          {menu.supplements.map((s, i) => (
            <p key={i}>
              {s.label} <span className="text-xs text-cuisine">+{formatPublicPrice(s.surchargeCents, lang)}</span>
              {s.replaces && <span className="text-xs text-muted-foreground"> — {t.replaces} « {s.replaces} »</span>}
            </p>
          ))}
        </div>
      )}
    </article>
  );
}
