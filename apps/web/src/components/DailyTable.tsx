import { fmtPct, fmtSignedUsd, fmtUsd, type DashboardResponse, type Maturity } from "@safon/shared";
import { tokens } from "@safon/shared/tokens";
import { varianceTone } from "./ReconTable";

function fmtDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

const MATURITY_CLS: Record<Maturity, string> = {
  SETTLED: "text-ink-muted ring-hairline bg-stone-50",
  PROVISIONAL: "text-warn ring-amber-200 bg-amber-50",
  LIVE: "text-bad ring-red-200 bg-red-50",
};
const MATURITY_LABEL: Record<Maturity, string> = { SETTLED: "Settled", PROVISIONAL: "Provisional", LIVE: "Live today" };

/**
 * Daily revenue ledger: one row per UTC day in the selected range.
 * Payable is network truth; Estimated is the all-network LevelPlay estimate
 * (so it is never blank while mediation is running — e.g. Meta today).
 * Delta is computed on the matched subset only (apples-to-apples) and shows
 * "—" whenever no payable figure is known for that day.
 */
export function DailyTable({ data }: { data: DashboardResponse }) {
  const rows = [...data.series].reverse(); // newest first
  const totalPayable = data.series.reduce<number | null>((s, r) => (r.payable === null ? s : (s ?? 0) + r.payable), null);
  const totalEstimate = data.series.reduce((s, r) => s + r.estimateTotal, 0);
  const totalMatched = data.series.reduce((s, r) => s + r.estimateMatched, 0);
  const totalDelta = totalPayable === null ? null : totalMatched - totalPayable;
  const totalPct = totalPayable === null || totalPayable === 0 ? null : ((totalMatched - totalPayable) / totalPayable) * 100;

  return (
    <section aria-label="Daily revenue" className="border border-hairline bg-white" style={{ borderRadius: tokens.radius.lg }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4">
        <h2 className="text-[13px] font-semibold tracking-wide text-ink">Daily revenue</h2>
        <span className="text-[12px] text-ink-muted">Payable (network truth) vs estimated (LevelPlay, all networks) · UTC · newest first</span>
      </div>
      <div className="max-h-[420px] overflow-auto px-2 pb-2 pt-2">
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 bg-white">
            <tr className="border-b border-hairline text-left text-[11px] uppercase tracking-wide text-ink-faint">
              <th className="px-3 py-2 font-medium">Date (UTC)</th>
              <th className="px-3 py-2 text-right font-medium">Payable</th>
              <th className="px-3 py-2 text-right font-medium">Estimated</th>
              <th className="px-3 py-2 text-right font-medium">Delta</th>
              <th className="px-3 py-2 text-right font-medium">Delta %</th>
              <th className="px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const delta = r.payable === null ? null : r.estimateMatched - r.payable;
              const pct = delta === null || !r.payable ? null : (delta / r.payable) * 100;
              const tone = varianceTone(pct);
              const deltaCls = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : tone === "ok" ? "text-payable" : "text-ink-faint";
              return (
                <tr key={r.date} className="tnum border-b border-hairline hover:bg-stone-50">
                  <td className="px-3 py-2 font-medium text-ink">{fmtDate(r.date)}</td>
                  <td className="px-3 py-2 text-right font-medium">{fmtUsd(r.payable)}</td>
                  <td className="px-3 py-2 text-right text-estimate">{fmtUsd(r.estimateTotal)}</td>
                  <td className={`px-3 py-2 text-right ${deltaCls}`}>{fmtSignedUsd(delta)}</td>
                  <td className={`px-3 py-2 text-right ${deltaCls}`}>{fmtPct(pct)}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${MATURITY_CLS[r.maturity]}`}>
                      {MATURITY_LABEL[r.maturity]}
                    </span>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-muted">No daily rows in this range yet — run a sync from Settings.</td></tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="text-[13px]">
                <td className="px-3 py-3 font-semibold">Range total</td>
                <td className="tnum px-3 py-3 text-right font-semibold">{fmtUsd(totalPayable)}</td>
                <td className="tnum px-3 py-3 text-right font-semibold text-estimate">{fmtUsd(totalEstimate)}</td>
                <td className="tnum px-3 py-3 text-right font-semibold">{fmtSignedUsd(totalDelta)}</td>
                <td className="tnum px-3 py-3 text-right font-semibold">{fmtPct(totalPct)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="border-t border-hairline px-5 py-3 text-[12px] leading-relaxed text-ink-muted">
        Estimated includes every network's LevelPlay figure for the day (this is the same money as “Estimate-only” in the headline when payable is suppressed).
        Delta is computed only on the matched subset (networks with known payable) so it stays apples-to-apples; when no payable is known for a day, Delta shows “—” — Meta suppression is never treated as $0.
        Only <strong className="font-medium text-ink">Settled</strong> days (T−2 and older) are final; Provisional/Live move as networks settle.
      </p>
    </section>
  );
}
