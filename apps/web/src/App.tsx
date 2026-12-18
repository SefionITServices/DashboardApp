import { useState, useTransition } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { RANGES, fmtNum, fmtPct, fmtUsd, type RangeKey } from "@safon/shared";
import { tokens } from "@safon/shared/tokens";
import { useDashboard } from "./api";
import { GapChart } from "./components/GapChart";
import { ReconTable, varianceTone } from "./components/ReconTable";

const RANGE_LABEL: Record<RangeKey, string> = { "7d": "7D", "14d": "14D", "30d": "30D", mtd: "MTD" };

export function App() {
  const [range, setRange] = useState<RangeKey>("14d");
  const [, startTransition] = useTransition();
  const { data, isLoading, isFetching, isError, refetch } = useDashboard(range);

  const pickRange = (r: RangeKey) => startTransition(() => setRange(r));

  return (
    <div className="mx-auto min-h-screen max-w-[1240px] px-4 pb-16 pt-6 sm:px-6">
      {/* ── Context bar ─────────────────────────────────────────────── */}
      <header className="border-b-2 border-ink pb-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">Safon · Revenue operations</p>
            <h1 className="mt-1 text-[26px] font-semibold leading-tight tracking-tight">Ad revenue reconciliation</h1>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              LevelPlay mediation estimates vs network-dashboard payable truth — one page, five consoles retired.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data?.demo && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-medium text-warn ring-1 ring-amber-200">
                <AlertTriangle size={13} /> Demo data — connect API keys to go live
              </span>
            )}
            <span className="inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-medium text-ink-muted ring-1 ring-hairline">
              {data ? `${data.sync.filter((s) => s.state === "OK").length}/${data.sync.length} sources synced` : "— sources"}
              {data && <span className="tnum ml-1.5 text-ink-faint">· {new Date(data.generatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</span>}
            </span>
            <button
              type="button" onClick={() => void refetch()} disabled={isFetching}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-ink ring-1 ring-hairline transition hover:bg-stone-100 disabled:opacity-50"
            >
              <RefreshCw size={13} className={isFetching ? "animate-spin" : undefined} /> Refresh
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Date range" className="inline-flex overflow-hidden rounded-full ring-1 ring-hairline">
            {RANGES.map((r) => (
              <button
                key={r} type="button" role="tab" aria-selected={range === r} onClick={() => pickRange(r)}
                className={`px-3.5 py-1.5 text-[13px] font-medium transition ${range === r ? "bg-ink text-white" : "bg-white text-ink-muted hover:bg-stone-100"}`}
              >
                {RANGE_LABEL[r]}
              </button>
            ))}
          </div>
          <span className="text-[12px] text-ink-muted">
            All dates <strong className="font-semibold text-ink">UTC</strong>
            {data && <> · {data.fromDate} → {data.toDate}</>}
          </span>
          {isFetching && !isLoading && <span className="text-[12px] text-ink-faint">Updating…</span>}
        </div>
      </header>

      {isError && (
        <div className="mt-6 flex items-center justify-between border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-bad" style={{ borderRadius: tokens.radius.md }}>
          <span>Could not load the dashboard. Is the API running on <span className="tnum">:3001</span>? Start it with <code className="rounded bg-white px-1 py-0.5 ring-1 ring-red-100">pnpm --filter @safon/api dev</code></span>
          <button type="button" onClick={() => void refetch()} className="ml-4 shrink-0 font-medium underline">Retry</button>
        </div>
      )}

      {isLoading && !data && (
        <p className="mt-10 text-[13px] text-ink-muted">Loading reconciliation…</p>
      )}

      {data && (
        <main className="mt-5 space-y-4">
          {/* ── Dual-ledger strip ─────────────────────────────────────── */}
          <section aria-label="Headline reconciliation" className="grid grid-cols-2 border border-hairline bg-white lg:grid-cols-4" style={{ borderRadius: tokens.radius.lg }}>
            <div className="border-b border-r border-hairline px-5 py-4 lg:border-b-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-payable">Payable truth</p>
              <p className="tnum mt-1 text-[26px] font-semibold leading-none">{fmtUsd(data.summary.payableMatched)}</p>
              <p className="mt-1.5 text-[12px] text-ink-muted">What networks will actually pay · matched networks</p>
            </div>
            <div className="border-b border-hairline px-5 py-4 lg:border-b-0 lg:border-r">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-estimate">LevelPlay estimate</p>
              <p className="tnum mt-1 text-[26px] font-semibold leading-none text-estimate">{fmtUsd(data.summary.estimateMatched)}</p>
              <p className="mt-1.5 text-[12px] text-ink-muted">Same matched subset, mediation estimate</p>
            </div>
            <div className="border-r border-hairline px-5 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Reconciliation delta</p>
              <p className={`tnum mt-1 text-[26px] font-semibold leading-none ${varianceTone(data.summary.variancePct) === "bad" ? "text-bad" : varianceTone(data.summary.variancePct) === "warn" ? "text-warn" : ""}`}>
                {data.summary.varianceAbs === null ? "—" : `${data.summary.varianceAbs > 0 ? "+" : ""}${fmtUsd(data.summary.varianceAbs)}`}
                <span className="ml-2 text-[15px] font-medium">{fmtPct(data.summary.variancePct)}</span>
              </p>
              <p className="mt-1.5 text-[12px] text-ink-muted">Estimate − payable · alerts fire on settled days only</p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Estimate-only</p>
              <p className="tnum mt-1 text-[26px] font-semibold leading-none">{fmtUsd(data.summary.estimateOnlyUnreconciled)}</p>
              <p className="mt-1.5 text-[12px] text-ink-muted">No payable counterpart yet (Liftoff pending, sunset) · {fmtNum(data.summary.totalImpressions)} impressions</p>
            </div>
          </section>

          <GapChart data={data} />

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
            <ReconTable data={data} />

            {/* ── Sync health ─────────────────────────────────────────── */}
            <aside aria-label="Sync health" className="h-fit border border-hairline bg-white px-5 py-4" style={{ borderRadius: tokens.radius.lg }}>
              <h2 className="text-[13px] font-semibold tracking-wide">Sync health</h2>
              <p className="mt-0.5 text-[12px] text-ink-muted">Daily pull 06:00 UTC · 14-day rolling lookback</p>
              <ul className="mt-3 divide-y divide-hairline">
                {data.sync.map((s) => (
                  <li key={s.networkId} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium">{s.label}</span>
                      <span className={`h-2 w-2 rounded-full ${s.state === "OK" ? "bg-emerald-600" : s.state === "PENDING_CREDENTIALS" ? "bg-amber-500" : "bg-stone-300"}`} aria-label={s.state} />
                    </div>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">{s.detail}</p>
                    {s.lastSyncedAt && <p className="tnum mt-0.5 text-[11px] text-ink-faint">Last sync {s.lastSyncedAt.slice(0, 16).replace("T", " ")} UTC</p>}
                  </li>
                ))}
              </ul>
            </aside>
          </div>

          <footer className="pt-2 text-[12px] leading-relaxed text-ink-muted">
            <p>
              <strong className="font-medium text-ink">How to read this:</strong> LevelPlay revenue is an estimate from winning bids; network dashboards are payable truth.
              The two are shown side by side and never summed. Missing payable values mean <em>unknown / below reporting threshold / awaiting credentials</em> — they are
              displayed as “—”, never as $0.00. Meta buckets part of its reporting in Pacific Time and may return no rows at low volume; the 7-day view absorbs that jitter.
              ironSource Ads demand ends 31 Dec 2026 — expect that row to go to zero and stay there.
            </p>
            <p className="mt-1 text-ink-faint">
              {data.demo
                ? "Demo dataset (deterministic, seeded around the real 2026-12-17 Meta observation: LevelPlay estimate $15.53 since 7 Dec vs Meta payable ≈ $0). Set live credentials in apps/api/.env and DEMO_MODE=false to use real pulls."
                : "Live data. Amounts in USD, dates in UTC."}
            </p>
          </footer>
        </main>
      )}
    </div>
  );
}
