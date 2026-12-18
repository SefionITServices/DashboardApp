import { useEffect, useState, useTransition } from "react";
import { AlertTriangle, BarChart3, Download, LogOut, RefreshCw, Settings2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { ALL_APPS, APP_CATALOG, RANGES, fmtNum, fmtPct, fmtSignedPct, fmtUsd, type RangeKey } from "@safon/shared";
import { tokens } from "@safon/shared/tokens";
import { UNAUTHORIZED_EVENT, useDashboard, useLogout, useMe } from "./api";
import { GapChart } from "./components/GapChart";
import { ReconTable, varianceTone } from "./components/ReconTable";
import { AlertBanner } from "./components/AlertBanner";
import { DailyTable } from "./components/DailyTable";
import { PerformanceTable } from "./components/PerformanceTable";
import { SpendCard } from "./components/SpendCard";
import { exportDailyCsv, exportReconciliationCsv } from "./exportCsv";
import { LoginPage } from "./components/LoginPage";
import { SettingsPage, type SettingsTab } from "./components/SettingsPage";

type Page = "revenue" | "settings";
const RANGE_LABEL: Record<RangeKey, string> = { "7d": "7D", "14d": "14D", "30d": "30D", mtd: "MTD" };

function pageFromHash(): Page {
  const h = window.location.hash.replace("#/", "");
  return h === "settings" || h === "users" ? "settings" : "revenue";
}

function settingsTabFromHash(): SettingsTab {
  return window.location.hash.replace("#/", "") === "users" ? "users" : "keys";
}

function RevenueDashboard() {
  const [range, setRange] = useState<RangeKey>("14d");
  const [appFilter, setAppFilter] = useState<string>(ALL_APPS);
  const todayIso = new Date().toISOString().slice(0, 10);
  const [customFrom, setCustomFrom] = useState(() => new Date(Date.now() - 13 * 86_400_000).toISOString().slice(0, 10));
  const [customTo, setCustomTo] = useState(todayIso);
  const [appliedCustom, setAppliedCustom] = useState(false);
  const [, startTransition] = useTransition();
  const { data, isLoading, isFetching, isError, refetch } = useDashboard({
    range,
    from: appliedCustom ? customFrom : undefined,
    to: appliedCustom ? customTo : undefined,
    app: appFilter,
  });
  const pickRange = (r: RangeKey) => startTransition(() => { setRange(r); setAppliedCustom(false); });
  const cmpPct = (curr: number | null | undefined, prev: number | null | undefined): string => {
    if (curr === null || curr === undefined || prev === null || prev === undefined || prev === 0) return "";
    return ` · vs prev ${fmtSignedPct(((curr - prev) / Math.abs(prev)) * 100)}`;
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-tight tracking-tight">Monetization revenue</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">LevelPlay mediation estimates vs network-dashboard payable truth.</p>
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
        <select
          aria-label="App filter" value={appFilter} onChange={(e) => startTransition(() => setAppFilter(e.target.value))}
          className="tnum rounded-full bg-white px-3 py-1.5 text-[13px] font-medium text-ink ring-1 ring-hairline"
        >
          <option value={ALL_APPS}>All apps</option>
          {APP_CATALOG.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <label className="text-[12px] text-ink-muted" htmlFor="custom-from">From</label>
          <input
            id="custom-from" type="date" value={customFrom} max={customTo}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="tnum rounded-full bg-white px-2.5 py-1 text-[12px] ring-1 ring-hairline"
          />
          <label className="text-[12px] text-ink-muted" htmlFor="custom-to">To</label>
          <input
            id="custom-to" type="date" value={customTo} min={customFrom}
            onChange={(e) => setCustomTo(e.target.value)}
            className="tnum rounded-full bg-white px-2.5 py-1 text-[12px] ring-1 ring-hairline"
          />
          <button
            type="button" onClick={() => startTransition(() => setAppliedCustom(true))}
            className={`rounded-full px-3 py-1 text-[12px] font-medium ring-1 ${appliedCustom ? "bg-ink text-white ring-ink" : "text-ink ring-hairline hover:bg-stone-100"}`}
          >
            Apply{appliedCustom ? " ✓" : ""}
          </button>
          {appliedCustom && (
            <button type="button" onClick={() => pickRange("14d")} className="text-[12px] font-medium text-ink-muted underline">Reset</button>
          )}
        </span>
        <span className="text-[12px] text-ink-muted">
          All dates <strong className="font-semibold text-ink">UTC</strong>
          {data && <> · {data.fromDate} → {data.toDate}</>}
        </span>
        {data?.demo && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-medium text-warn ring-1 ring-amber-200">
            <AlertTriangle size={13} /> Demo data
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
        <button
          type="button" disabled={!data} onClick={() => data && exportDailyCsv(data)}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-ink ring-1 ring-hairline transition hover:bg-stone-100 disabled:opacity-50"
        >
          <Download size={13} /> Daily CSV
        </button>
        <button
          type="button" disabled={!data} onClick={() => data && exportReconciliationCsv(data)}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-ink ring-1 ring-hairline transition hover:bg-stone-100 disabled:opacity-50"
        >
          <Download size={13} /> Reconciliation CSV
        </button>
        {isFetching && !isLoading && <span className="text-[12px] text-ink-faint">Updating…</span>}
      </div>

      {isError && (
        <div className="mt-6 flex items-center justify-between border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-bad" style={{ borderRadius: tokens.radius.md }}>
          <span>Could not load the dashboard. Is the API running? Start it with <code className="rounded bg-white px-1 py-0.5 ring-1 ring-red-100">pnpm --filter @safon/api dev</code></span>
          <button type="button" onClick={() => void refetch()} className="ml-4 shrink-0 font-medium underline">Retry</button>
        </div>
      )}
      {isLoading && !data && <p className="mt-10 text-[13px] text-ink-muted">Loading reconciliation…</p>}

      {data && (
        <main className="mt-5 space-y-4">
          <AlertBanner alerts={data.alerts} />
          <section aria-label="Headline reconciliation" className="grid grid-cols-2 border border-hairline bg-white lg:grid-cols-4" style={{ borderRadius: tokens.radius.lg }}>
            <div className="border-b border-r border-hairline px-5 py-4 lg:border-b-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-payable">Payable truth</p>
              <p className="tnum mt-1 text-[26px] font-semibold leading-none">{fmtUsd(data.summary.payableMatched)}</p>
              <p className="mt-1.5 text-[12px] text-ink-muted">What networks will actually pay · matched networks</p>
              {data.comparison && <p className="tnum mt-0.5 text-[11px] text-ink-faint">vs prev period{cmpPct(data.summary.payableMatched, data.comparison.payableMatched)}</p>}
            </div>
            <div className="border-b border-hairline px-5 py-4 lg:border-b-0 lg:border-r">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-estimate">LevelPlay estimate</p>
              <p className="tnum mt-1 text-[26px] font-semibold leading-none text-estimate">{fmtUsd(data.summary.estimateMatched)}</p>
              <p className="mt-1.5 text-[12px] text-ink-muted">Same matched subset, mediation estimate</p>
              {data.comparison && <p className="tnum mt-0.5 text-[11px] text-ink-faint">vs prev period{cmpPct(data.summary.estimateMatched, data.comparison.estimateMatched)}</p>}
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
              {data.comparison && <p className="tnum mt-0.5 text-[11px] text-ink-faint">total est. vs prev{cmpPct(data.summary.estimateMatched + data.summary.estimateOnlyUnreconciled, data.comparison.estimateTotal)}</p>}
            </div>
          </section>

          <SpendCard spend={data.spend} payableMatched={data.summary.payableMatched} />

          <GapChart data={data} />

          <DailyTable data={data} />

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
            <ReconTable data={data} />
            <aside aria-label="Sync health" className="h-fit border border-hairline bg-white px-5 py-4" style={{ borderRadius: tokens.radius.lg }}>
              <h2 className="text-[13px] font-semibold tracking-wide">Sync health</h2>
              <p className="mt-0.5 text-[12px] text-ink-muted">Daily pull 06:00 UTC · 14-day rolling lookback</p>
              <ul className="mt-3 divide-y divide-hairline">
                {data.sync.map((s) => (
                  <li key={s.networkId} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium">{s.label}</span>
                      <span className={`h-2 w-2 rounded-full ${s.state === "OK" ? "bg-emerald-600" : s.state === "PENDING_CREDENTIALS" || s.state === "THRESHOLD_SUPPRESSED" ? "bg-amber-500" : "bg-stone-300"}`} aria-label={s.state} />
                    </div>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">{s.detail}</p>
                    {s.lastSyncedAt && <p className="tnum mt-0.5 text-[11px] text-ink-faint">Last sync {s.lastSyncedAt.slice(0, 16).replace("T", " ")} UTC</p>}
                  </li>
                ))}
              </ul>
            </aside>
          </div>

          <PerformanceTable data={data} />

          <footer className="pt-2 text-[12px] leading-relaxed text-ink-muted">
            <p>
              <strong className="font-medium text-ink">How to read this:</strong> LevelPlay revenue is an estimate from winning bids; network dashboards are payable truth.
              The two are shown side by side and never summed. Missing payable values mean <em>unknown / below reporting threshold / awaiting credentials</em> — they are
              displayed as “—”, never as $0.00. Meta buckets part of its reporting in Pacific Time and may return no rows at low volume; the 7-day view absorbs that jitter.
              ironSource Ads demand ends 31 Dec 2026 — expect that row to go to zero and stay there.
            </p>
            <p className="mt-1 text-ink-faint">
              {data.demo
                ? "Demo dataset. Set live credentials in Settings and DEMO_MODE=false to use real pulls."
                : "Live data. Amounts in USD, dates in UTC. Manage credentials in Settings (admins only)."}
            </p>
          </footer>
        </main>
      )}
    </>
  );
}

export function App() {
  const me = useMe();
  const logout = useLogout();
  const qc = useQueryClient();
  const [page, setPage] = useState<Page>(() => pageFromHash());

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    const onUnauth = () => void qc.invalidateQueries({ queryKey: ["me"] });
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauth);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauth);
    };
  }, [qc]);

  const go = (p: Page) => {
    window.location.hash = `/${p}`;
    setPage(p);
  };

  if (me.isLoading) {
    return <div className="flex min-h-screen items-center justify-center text-[13px] text-ink-muted">Loading Safon…</div>;
  }
  if (!me.data) return <LoginPage />;

  const isAdmin = me.data.role === "admin";
  const navBtn = (active: boolean) =>
    `inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium transition ${active ? "bg-ink text-white" : "text-ink-muted hover:bg-stone-100"}`;

  return (
    <div className="min-h-screen">
      {/* ── Navigation banner (sticky) ─────────────────────────────── */}
      <header className="sticky top-0 z-40 border-b-2 border-ink bg-paper">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          <button type="button" onClick={() => go("revenue")} className="flex items-baseline gap-2 text-left">
            <span className="text-[15px] font-bold tracking-tight">Safon</span>
            <span className="hidden text-[12px] font-medium uppercase tracking-[0.14em] text-ink-faint sm:inline">Ad Performance</span>
          </button>
          <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-1">
            <button type="button" onClick={() => go("revenue")} aria-current={page === "revenue"} className={navBtn(page === "revenue")} style={{ borderRadius: tokens.radius.md }}>
              <BarChart3 size={14} /> Revenue Dashboard
            </button>
            {isAdmin && (
              <button type="button" onClick={() => go("settings")} aria-current={page === "settings"} className={navBtn(page === "settings")} style={{ borderRadius: tokens.radius.md }}>
                <Settings2 size={14} /> Settings
              </button>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="tnum hidden text-[12px] text-ink-muted md:inline">
              {me.data.email} <span className="capitalize text-ink-faint">· {me.data.role}</span>
            </span>
            <button
              type="button" onClick={() => logout.mutate()} disabled={logout.isPending}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-ink ring-1 ring-hairline transition hover:bg-stone-100 disabled:opacity-50"
            >
              <LogOut size={13} /> Log out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1240px] px-4 pb-16 pt-5 sm:px-6">
        {page === "revenue" && <RevenueDashboard />}
        {page === "settings" && isAdmin && <SettingsPage key={settingsTabFromHash()} initialTab={settingsTabFromHash()} />}
        {page === "settings" && !isAdmin && (
          <p className="text-[13px] text-ink-muted">Settings are available to administrators only. Your role: {me.data.role}.</p>
        )}
      </div>
    </div>
  );
}
