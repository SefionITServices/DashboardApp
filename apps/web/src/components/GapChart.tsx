import {
  Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { fmtUsd, type DashboardResponse } from "@safon/shared";
import { tokens } from "@safon/shared/tokens";

function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function GapChart({ data }: { data: DashboardResponse }) {
  const provisionalFrom = data.series.find((p) => p.maturity !== "SETTLED")?.date;
  const lastDate = data.series[data.series.length - 1]?.date;

  return (
    <section aria-label="Daily payable versus estimate" className="border border-hairline bg-white px-5 pb-4 pt-4" style={{ borderRadius: tokens.radius.lg }}>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-semibold tracking-wide text-ink">Daily revenue — payable vs estimate</h2>
        <div className="flex items-center gap-4 text-[12px] text-ink-muted">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-[2px] w-5 bg-payable" /> Payable (network truth)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-5 border-t-2 border-dashed border-estimate" /> LevelPlay estimate (all networks)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-4 bg-stone-100 ring-1 ring-hairline" /> Provisional (today + yesterday)
          </span>
        </div>
      </div>
      <div className="h-[280px] w-full">
        <ResponsiveContainer>
          <ComposedChart data={data.series} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={tokens.color.hairline} strokeDasharray="2 4" vertical={false} />
            <XAxis
              dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11, fill: tokens.color.inkMuted }}
              axisLine={{ stroke: tokens.color.hairlineStrong }} tickLine={false} minTickGap={24}
            />
            <YAxis
              tickFormatter={(v: number) => `$${Math.round(v)}`} tick={{ fontSize: 11, fill: tokens.color.inkMuted }}
              axisLine={false} tickLine={false} width={52}
            />
            <Tooltip
              formatter={(value: unknown, name: unknown) => {
                const n = typeof value === "number" ? value : null;
                return [n === null ? "—" : fmtUsd(n), name === "payable" ? "Payable" : "Estimate (all networks)"];
              }}
              labelFormatter={(d: unknown) => `${shortDate(String(d ?? ""))} · UTC`}
              contentStyle={{ border: `1px solid ${tokens.color.hairlineStrong}`, borderRadius: tokens.radius.md, fontSize: 12 }}
            />
            {provisionalFrom && lastDate && (
              <ReferenceArea x1={provisionalFrom} x2={lastDate} fill={tokens.color.neutralSoft} fillOpacity={0.9} strokeOpacity={0} />
            )}
            <Area type="monotone" dataKey="payable" stroke={tokens.color.payable} strokeWidth={0} fill={tokens.color.payable} fillOpacity={0.07} dot={false} />
            <Line type="monotone" dataKey="payable" stroke={tokens.color.payable} strokeWidth={2} dot={false} connectNulls={false} />
            <Line type="monotone" dataKey="estimateTotal" stroke={tokens.color.estimate} strokeWidth={1.75} strokeDasharray="5 4" dot={false} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">
        The dashed line is the all-network LevelPlay estimate (includes networks whose payable is currently suppressed, e.g. Meta).
        Gaps on <strong className="font-medium text-ink">settled days (T−2 and older)</strong> are actionable; today and yesterday are still settling at the networks, so they are shaded provisional. The two ledgers are never added together.
      </p>
    </section>
  );
}
