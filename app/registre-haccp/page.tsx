import { requireUser } from "@/lib/auth/session";
import { getHygiene } from "@/lib/data/hygiene";
import { parisParts } from "@/lib/menu/service";
import { ALLERGEN_BY_CODE } from "@/lib/constants/allergens";
import { formatDate, formatDateTime, formatTime } from "@/lib/format";
import { BATCH_KINDS, BATCH_STATUS, FREQUENCY_LABELS, NC_CATEGORIES, NC_SEVERITY, NC_STATUS, addDays, formatC, rangeLabel } from "@/lib/hygiene/engine";
import { PrintButton } from "./print-button";

export const metadata = { title: "Registre HACCP" };
export const dynamic = "force-dynamic";

const parisDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
const valid = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

/** Registre imprimable (à enregistrer en PDF) pour les contrôles de la DDPP. */
export default async function RegistrePage({ searchParams }: { searchParams: Promise<{ du?: string; au?: string }> }) {
  const user = await requireUser("hygiene");
  const sp = await searchParams;
  const today = parisParts(new Date()).date;
  const to = valid(sp.au) ?? today;
  const from = valid(sp.du) ?? addDays(to, -30);
  const h = await getHygiene();
  const inR = (iso: string | null) => !!iso && parisDate(iso) >= from && parisDate(iso) <= to;
  const days: string[] = [];
  for (let d = to; d >= from && days.length < 120; d = addDays(d, -1)) days.push(d);
  const cold = h.equipment.filter((e) => e.checksPerDay > 0);
  const temps = h.temps.filter((l) => inR(l.recordedAt));
  const cleaning = h.cleaning.filter((l) => inR(l.doneAt));
  const batches = h.batches.filter((b) => inR(b.producedAt));
  const labels = h.labels.filter((l) => inR(l.printedAt));
  const oil = h.oil.filter((o) => inR(o.recordedAt));
  const ncs = h.ncs.filter((n) => inR(n.occurredAt));
  const out = temps.filter((l) => !l.compliant);

  return (
    <div className="registre min-h-dvh bg-white text-[11px] leading-snug text-black">
      <style>{`
        .registre h2{font-size:14px;font-weight:700;margin:18px 0 6px;border-bottom:2px solid #000;padding-bottom:2px;break-after:avoid}
        .registre table{width:100%;border-collapse:collapse;margin-bottom:6px}
        .registre th,.registre td{border:1px solid #888;padding:2px 4px;text-align:left;vertical-align:top}
        .registre th{background:#eee;font-weight:600}
        .registre tr{break-inside:avoid}
        .registre .nc{color:#b00020;font-weight:700}
        @page{size:A4;margin:12mm}
        @media print{.no-print{display:none!important}}
      `}</style>
      <div className="mx-auto max-w-[1000px] p-8 print:p-0">
        <div className="no-print mb-6 flex items-center justify-between rounded-lg bg-neutral-100 p-3 text-sm">
          <span>Aperçu du registre. Utilisez « Enregistrer au format PDF » dans la fenêtre d’impression.</span>
          <PrintButton />
        </div>
        <header className="mb-4 flex items-start justify-between border-b-4 border-black pb-3">
          <div>
            <h1 className="text-2xl font-bold">Registre HACCP</h1>
            <p className="text-sm">La Table des Dombes · restaurant bistronomique · Ain</p>
          </div>
          <div className="text-right text-sm">
            <p><b>Période :</b> du {formatDate(from)} au {formatDate(to)}</p>
            <p>Édité le {formatDateTime(new Date())} par {user.fullName}</p>
          </div>
        </header>

        <h2>1. Synthèse</h2>
        <table>
          <tbody>
            <tr><th>Relevés de température</th><td>{temps.length} relevés, dont <span className={out.length ? "nc" : ""}>{out.length} hors norme</span></td></tr>
            <tr><th>Plan de nettoyage</th><td>{cleaning.length} tâches validées</td></tr>
            <tr><th>Productions maison</th><td>{batches.length} lots, {labels.length} étiquettes imprimées</td></tr>
            <tr><th>Huiles de friture</th><td>{oil.length} contrôles, {oil.filter((o) => o.action === "changement").length} changements d’huile</td></tr>
            <tr><th>Non-conformités</th><td>{ncs.length} déclarées, {ncs.filter((n) => n.status === "cloturee").length} clôturées</td></tr>
          </tbody>
        </table>

        <h2>2. Relevés de température des enceintes froides</h2>
        <table>
          <thead>
            <tr><th>Date</th>{cold.map((e) => <th key={e.id}>{e.name}<br /><span className="font-normal">{rangeLabel(e)}</span></th>)}</tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d}>
                <td className="whitespace-nowrap">{formatDate(d)}</td>
                {cold.map((e) => {
                  const ls = temps.filter((l) => l.equipmentId === e.id && parisDate(l.recordedAt) === d).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
                  return (
                    <td key={e.id} className="whitespace-nowrap">
                      {ls.length === 0 ? "—" : ls.map((l) => <span key={l.id} className={l.compliant ? "" : "nc"}>{l.moment === "matin" ? "M" : l.moment === "soir" ? "S" : "P"} {l.temperatureC.toLocaleString("fr-FR")}° </span>)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {out.length > 0 && (
          <table>
            <thead><tr><th>Relevé hors norme</th><th>Valeur</th><th>Par</th><th>Action corrective</th></tr></thead>
            <tbody>
              {out.map((l) => (
                <tr key={l.id}>
                  <td>{h.equipment.find((e) => e.id === l.equipmentId)?.name} · {formatDateTime(l.recordedAt)}</td>
                  <td className="nc">{formatC(l.temperatureC)}</td>
                  <td>{l.recordedBy}</td>
                  <td>{l.correctiveAction ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2>3. Plan de nettoyage et de désinfection</h2>
        <table>
          <thead><tr><th>Tâche</th><th>Zone</th><th>Fréquence</th><th>Produit / méthode</th><th>Réalisations</th><th>Dernière</th></tr></thead>
          <tbody>
            {h.tasks.map((t) => {
              const ls = cleaning.filter((l) => l.taskId === t.id);
              return (
                <tr key={t.id}>
                  <td>{t.name}</td><td>{t.area}</td><td>{FREQUENCY_LABELS[t.frequency]}</td><td>{[t.product, t.method].filter((x) => x && x !== "—").join(" · ")}</td>
                  <td>{ls.length}</td><td>{ls[0] ? `${formatDateTime(ls[0].doneAt)} · ${ls[0].doneBy}` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <h2>4. Traçabilité des productions maison</h2>
        <table>
          <thead><tr><th>Lot</th><th>Produit</th><th>Quantité</th><th>Fabrication</th><th>Contrôles</th><th>Refroidissement</th><th>DLC</th><th>Statut</th></tr></thead>
          <tbody>
            {batches.map((b) => (
              <tr key={b.id}>
                <td className="whitespace-nowrap">{b.lotNumber}</td>
                <td>{b.name}<br /><span className="text-neutral-600">{BATCH_KINDS[b.kind].label}</span></td>
                <td>{b.quantity.toLocaleString("fr-FR")} {b.unit}</td>
                <td>{b.producedAt ? formatDate(b.producedAt) : "—"}</td>
                <td>{b.checks.map((c) => <div key={c.step} className={c.ok ? "" : "nc"}>{c.step}{c.tempC != null ? ` : ${formatC(c.tempC)}` : ""} ({formatTime(c.at)}, {c.by.split(" ")[0]})</div>)}</td>
                <td>{b.coolingMinutes != null ? `${formatC(b.coolingStartC)} → ${formatC(b.coolingEndC)} en ${b.coolingMinutes} min` : "—"}</td>
                <td>{b.dlc ? formatDate(b.dlc) : "—"}</td>
                <td>{BATCH_STATUS[b.status].label}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>5. Étiquettes de production</h2>
        <table>
          <thead><tr><th>Produit</th><th>Lot</th><th>Fabriqué le</th><th>DLC</th><th>Conservation</th><th>Allergènes</th><th>Par</th></tr></thead>
          <tbody>
            {labels.map((l) => (
              <tr key={l.id}>
                <td>{l.productName}</td><td>{l.lotNumber}</td><td>{formatDateTime(l.producedAt)}</td><td>{formatDate(l.dlc)}</td><td>{l.storage}</td>
                <td>{l.allergens.map((a) => ALLERGEN_BY_CODE[a]?.fr ?? a).join(", ") || "—"}</td><td>{l.printedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>6. Huiles de friture</h2>
        <table>
          <thead><tr><th>Date</th><th>Composés polaires</th><th>Action</th><th>Par</th></tr></thead>
          <tbody>
            {oil.map((o) => (
              <tr key={o.id}>
                <td>{formatDateTime(o.recordedAt)}</td><td className={(o.polarPct ?? 0) >= 25 ? "nc" : ""}>{o.polarPct != null ? `${o.polarPct.toLocaleString("fr-FR")} %` : "—"}</td>
                <td>{o.action === "controle" ? "Contrôle" : o.action === "filtrage" ? "Filtrage" : "Changement d’huile"}</td><td>{o.recordedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>7. Non-conformités et actions correctives</h2>
        <table>
          <thead><tr><th>Date</th><th>Catégorie</th><th>Gravité</th><th>Constat</th><th>Action corrective</th><th>Prévention</th><th>Statut</th></tr></thead>
          <tbody>
            {ncs.map((n) => (
              <tr key={n.id}>
                <td className="whitespace-nowrap">{formatDateTime(n.occurredAt)}<br />{n.reportedBy}</td><td>{NC_CATEGORIES[n.category]}</td><td>{NC_SEVERITY[n.severity].label}</td>
                <td>{n.description}</td><td>{n.correctiveAction ?? "—"}</td><td>{n.preventiveAction ?? "—"}</td>
                <td>{NC_STATUS[n.status].label}{n.closedAt ? ` le ${formatDate(n.closedAt)}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <footer className="mt-8 grid grid-cols-2 gap-8 text-sm">
          <div className="border-t border-black pt-2">Visa du responsable</div>
          <div className="border-t border-black pt-2">Visa du contrôleur</div>
        </footer>
      </div>
    </div>
  );
}
