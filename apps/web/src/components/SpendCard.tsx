import { fmtNum, fmtUsd, type SpendSummary } from "@safon/shared";
import { tokens } from "@safon/shared/tokens";

/**
 * Spend vs revenue strip. When Google Ads/GA4 aren't connected yet this is a
 * quiet placeholder explaining exactly what to add in Settings — never fake numbers.
 */
export function SpendCard({ spend, payableMatched }: { spend: SpendSummary; payableMatched: number | null }) {
  if (!spend.configured) {
    return (
      <section aria-label="Spend" className="border border-dashed border-hairlineStrong bg-white px-5 py-3.5" style={{ borderRadius: tokens.radius.lg }}>
        <p className="text-[13px] font-semibold text-ink">Spend vs revenue</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">
          Not connected yet. Add Google Ads + GA4 credentials under **Settings → API Keys**, then Run sync — cost, installs/users and ROAS will appear here beside payable revenue.
          {spend.note ? ` ${spend.note}` : ""}
        </p>
      </section>
    );
  }
  const cpc = spend.totalCost !== null && spend.clicks ? spend.totalCost / spend.clicks : null;
  const costPerConv = spend.totalCost !== null && spend.conversions ? spend.totalCost / spend.conversions : null;
  return (
    <section aria-label="Spend versus revenue" className="border border-hairline bg-white px-5 py-4" style={{ borderRadius: tokens.radius.lg }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-semibold tracking-wide text-ink">Spend vs revenue</h2>
        <span className="text-[12px] text-ink-muted">Google Ads spend in window · revenue = payable truth</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Ad spend</p>
          <p className="tnum mt-1 text-[20px] font-semibold leading-none">{fmtUsd(spend.totalCost)}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-payable">ROAS (payable ÷ spend)</p>
          <p className="tnum mt-1 text-[20px] font-semibold leading-none">{spend.roas === null ? "—" : `${spend.roas.toFixed(2)}×`}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Conversions</p>
          <p className="tnum mt-1 text-[20px] font-semibold leading-none">{fmtNum(spend.conversions)}</p>
          <p className="mt-0.5 text-[12px] text-ink-muted">{costPerConv === null ? "" : `${fmtUsd(costPerConv)} / conv.`}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">GA4 users</p>
          <p className="tnum mt-1 text-[20px] font-semibold leading-none">{fmtNum(spend.users)}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">CPC</p>
          <p className="tnum mt-1 text-[20px] font-semibold leading-none">{cpc === null ? "—" : fmtUsd(cpc)}</p>
          <p className="mt-0.5 text-[12px] text-ink-muted">{fmtNum(spend.clicks)} clicks · {fmtNum(spend.impressions)} impressions</p>
        </div>
      </div>
      {spend.note && <p className="mt-2 text-[12px] text-ink-muted">{spend.note}</p>}
      <p className="mt-1 text-[12px] text-ink-faint">Payable revenue in window: <span className="tnum font-medium text-ink">{fmtUsd(payableMatched)}</span>. ROAS uses payable truth only — never estimates.</p>
    </section>
  );
}
