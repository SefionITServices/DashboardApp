import { fmtNum, fmtPct, fmtUsd, type DashboardResponse } from "@safon/shared";
import { tokens } from "@safon/shared/tokens";

/**
 * Fill / Show / eCPM deep-dive per network.
 * Fill % = impressions ÷ requests; Show % = impressions ÷ filled requests
 * (or the network-reported rate). Requests/filled come from payable-side
 * reporting where available (LevelPlay per-network requests are not exposed
 * with the adNetwork breakdown, so estimate-side fill may show "—").
 */
export function PerformanceTable({ data }: { data: DashboardResponse }) {
  return (
    <section aria-label="Network performance" className="border border-hairline bg-white" style={{ borderRadius: tokens.radius.lg }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4">
        <h2 className="text-[13px] font-semibold tracking-wide text-ink">Network performance — fill, show &amp; eCPM</h2>
        <span className="text-[12px] text-ink-muted">{data.fromDate} → {data.toDate} · UTC</span>
      </div>
      <div className="overflow-x-auto px-2 pb-2 pt-2">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-hairline text-left text-[11px] uppercase tracking-wide text-ink-faint">
              <th className="px-3 py-2 font-medium">Network</th>
              <th className="px-3 py-2 text-right font-medium">Impressions</th>
              <th className="px-3 py-2 text-right font-medium">Requests</th>
              <th className="px-3 py-2 text-right font-medium">Filled</th>
              <th className="px-3 py-2 text-right font-medium">Fill %</th>
              <th className="px-3 py-2 text-right font-medium">Show %</th>
              <th className="px-3 py-2 text-right font-medium">Clicks</th>
              <th className="px-3 py-2 text-right font-medium">Payable eCPM</th>
              <th className="px-3 py-2 text-right font-medium">Estimate eCPM</th>
            </tr>
          </thead>
          <tbody>
            {data.networks.map((n) => (
              <tr key={n.networkId} className="tnum border-b border-hairline hover:bg-stone-50">
                <td className="px-3 py-2.5 font-medium text-ink">{n.name}</td>
                <td className="px-3 py-2.5 text-right">{fmtNum(n.impressions)}</td>
                <td className="px-3 py-2.5 text-right text-ink-muted">{fmtNum(n.requests)}</td>
                <td className="px-3 py-2.5 text-right text-ink-muted">{fmtNum(n.filledRequests)}</td>
                <td className="px-3 py-2.5 text-right font-medium">{fmtPct(n.fillRatePct)}</td>
                <td className="px-3 py-2.5 text-right font-medium">{fmtPct(n.showRatePct)}</td>
                <td className="px-3 py-2.5 text-right text-ink-muted">{fmtNum(n.clicks)}</td>
                <td className="px-3 py-2.5 text-right font-medium text-payable">{n.payableEcpm === null ? "—" : fmtUsd(n.payableEcpm)}</td>
                <td className="px-3 py-2.5 text-right text-estimate">{n.estimateEcpm === null ? "—" : fmtUsd(n.estimateEcpm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-hairline px-5 py-3 text-[12px] leading-relaxed text-ink-muted">
        Fill % = impressions ÷ requests and Show % = impressions ÷ filled requests, using payable-side reporting where available.
        “—” means the network didn't report that metric at this breakdown (e.g. LevelPlay doesn't expose per-network requests),
        never a fabricated zero. eCPM = revenue ÷ impressions × 1,000, shown per ledger.
      </p>
    </section>
  );
}
