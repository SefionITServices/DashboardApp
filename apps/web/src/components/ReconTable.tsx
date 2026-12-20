import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { fmtNum, fmtPct, fmtSignedUsd, fmtUsd, fmtUsd0, type DashboardResponse, type DataState, type NetworkSummary } from "@safon/shared";
import { tokens } from "@safon/shared/tokens";

const warnPct = tokens.variance.warnPct;
const badPct = tokens.variance.badPct;

export function varianceTone(pct: number | null): "bad" | "warn" | "ok" | "na" {
  if (pct === null) return "na";
  const a = Math.abs(pct);
  if (a >= badPct) return "bad";
  if (a >= warnPct) return "warn";
  return "ok";
}

const STATE_LABEL: Record<DataState, string> = {
  OK: "Synced",
  VERIFIED_ZERO: "Verified $0",
  THRESHOLD_SUPPRESSED: "Below reporting threshold",
  PENDING_CREDENTIALS: "Payable not connected",
  SUNSET: "Demand ended 31 Dec 2026",
  SYNC_ERROR: "Sync error",
};

function StateBadge({ state }: { state: DataState }) {
  const cls =
    state === "OK"
      ? "text-payable ring-hairline"
      : state === "PENDING_CREDENTIALS" || state === "THRESHOLD_SUPPRESSED"
        ? "text-warn ring-amber-200 bg-amber-50"
        : "text-ink-muted ring-hairline bg-stone-50";
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${cls}`}>
      {STATE_LABEL[state]}
    </span>
  );
}

function VarianceCell({ net, maxAbs }: { net: NetworkSummary; maxAbs: number }) {
  const tone = varianceTone(net.variancePct);
  const color = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : tone === "ok" ? "text-payable" : "text-ink-faint";
  const barPct = net.varianceAbs !== null && maxAbs > 0 ? Math.min(100, (Math.abs(net.varianceAbs) / maxAbs) * 100) : 0;
  const barColor = tone === "bad" ? "#DC2626" : tone === "warn" ? "#D97706" : "#059669";
  return (
    <div className="min-w-[132px]">
      <div className={`tnum ${color}`}>
        {fmtSignedUsd(net.varianceAbs)} <span className="text-[12px]">({fmtPct(net.variancePct)})</span>
      </div>
      <div className="mt-1 h-[3px] w-full bg-stone-100" aria-hidden>
        <div className="h-full" style={{ width: `${barPct}%`, background: barColor }} />
      </div>
    </div>
  );
}

export function ReconTable({ data }: { data: DashboardResponse }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const maxAbs = Math.max(1, ...data.networks.map((n) => Math.abs(n.varianceAbs ?? 0)));
  const sorted = [...data.networks].sort((a, b) => (b.payableRevenue ?? b.estimateRevenue) - (a.payableRevenue ?? a.estimateRevenue));

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section aria-label="Reconciliation by network" className="border border-hairline bg-white" style={{ borderRadius: tokens.radius.lg }}>
      <div className="flex items-baseline justify-between px-5 pt-4">
        <h2 className="text-[13px] font-semibold tracking-wide text-ink">Reconciliation by network</h2>
        <span className="tnum text-[12px] text-ink-muted">{data.fromDate} → {data.toDate} · UTC</span>
      </div>
      <div className="overflow-x-auto px-2 pb-2 pt-2">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-hairline text-left text-[11px] uppercase tracking-wide text-ink-faint">
              <th className="px-3 py-2 font-medium">Network</th>
              <th className="px-3 py-2 text-right font-medium">Payable</th>
              <th className="px-3 py-2 text-right font-medium">Estimate</th>
              <th className="px-3 py-2 font-medium">Variance</th>
              <th className="px-3 py-2 text-right font-medium">Impressions</th>
              <th className="px-3 py-2 text-right font-medium">Fill %</th>
              <th className="px-3 py-2 text-right font-medium">Payable eCPM</th>
              <th className="px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((net) => {
              const open = expanded.has(net.networkId);
              return (
                <Fragment key={net.networkId}>
                  <tr className="border-b border-hairline align-top hover:bg-stone-50">
                    <td className="px-3 py-2.5">
                      <button
                        type="button" onClick={() => toggle(net.networkId)} aria-expanded={open}
                        className="flex items-center gap-1.5 font-medium text-ink"
                      >
                        {open ? <ChevronDown size={14} className="text-ink-faint" /> : <ChevronRight size={14} className="text-ink-faint" />}
                        {net.name}
                      </button>
                    </td>
                    <td className="tnum px-3 py-2.5 text-right font-medium">{fmtUsd(net.payableRevenue)}</td>
                    <td className="tnum px-3 py-2.5 text-right text-estimate">{fmtUsd(net.estimateRevenue)}</td>
                    <td className="px-3 py-2.5"><VarianceCell net={net} maxAbs={maxAbs} /></td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{fmtNum(net.impressions)}</td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{fmtPct(net.fillRatePct)}</td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{net.payableEcpm === null ? "—" : fmtUsd(net.payableEcpm)}</td>
                    <td className="px-3 py-2.5"><StateBadge state={net.state} /></td>
                  </tr>
                  {open && net.formats.map((f) => (
                    <tr key={f.format} className="border-b border-hairline bg-stone-50/60 text-[12px] text-ink-muted">
                      <td className="px-3 py-1.5 pl-9">{f.label}</td>
                      <td className="tnum px-3 py-1.5 text-right">{fmtUsd(f.payableRevenue)}</td>
                      <td className="tnum px-3 py-1.5 text-right">{fmtUsd(f.estimateRevenue)}</td>
                      <td className="tnum px-3 py-1.5">{f.payableRevenue === null ? "—" : fmtSignedUsd(f.estimateRevenue - f.payableRevenue)}</td>
                      <td className="tnum px-3 py-1.5 text-right">{fmtNum(f.impressions)}</td>
                      <td colSpan={3} />
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="text-[13px]">
              <td className="px-3 py-3 font-semibold">Matched networks total</td>
              <td className="tnum px-3 py-3 text-right font-semibold">{fmtUsd(data.summary.payableMatched)}</td>
              <td className="tnum px-3 py-3 text-right font-semibold text-estimate">{fmtUsd(data.summary.estimateMatched)}</td>
              <td className="tnum px-3 py-3 font-semibold">{fmtSignedUsd(data.summary.varianceAbs)} <span className="text-[12px] font-normal text-ink-muted">({fmtPct(data.summary.variancePct)})</span></td>
              <td className="tnum px-3 py-3 text-right text-ink-muted">{fmtNum(data.summary.totalImpressions)}</td>
              <td colSpan={3} className="px-3 py-3 text-[12px] text-ink-muted">Estimate-only (no payable yet): <span className="tnum font-medium text-ink">{fmtUsd0(data.summary.estimateOnlyUnreconciled)}</span></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
