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
const DASHBOARD_SECTIONS: ReadonlyArray<readonly [string, string]> = [
  ["overview", "Overview"],
  ["trend", "Trend"],
  ["daily", "Daily"],
  ["reconciliation", "Reconciliation"],
  ["performance", "Performance"],
];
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
  const [activeSection, setActiveSection] = useState("overview");
  const todayIso = new Date().toISOString().slice(0, 10);
  const [customFrom, setCustomFrom] = useState(() => new Date(Date.now() - 13 * 86_400_000).toISOString().slice(0, 10));
  const [customTo, setCustomTo] = useState(todayIso);
  const [appliedCustom, setAppliedCustom] = useState(false);
  const [, startTransition] = useTransition();
  const { data, error, isLoading, isFetching, isError, refetch } = useDashboard({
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
      {/* ── Page header ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[24px] font-semibold leading-tight tracking-tight">Monetization revenue</h1>
            {data?.demo && (
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-amber-50 px-2.5 text-[11px] font-medium text-warn ring-1 ring-amber-200">
                <AlertTriangle size={12} /> Demo data
              </span>
            )}
          </div>
          <p className="mt-1 text-[13px] text-ink-muted">LevelPlay mediation estimates vs network-dashboard payable truth.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button" onClick={() => void refetch()} disabled={isFetching}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-medium text-white transition hover:bg-stone-800 disabled:opacity-50"
          >
            <RefreshCw size={14} className={isFetching ? "animate-spin" : undefined} /> Refresh
          </button>
          <button
            type="button" disabled={!data} onClick={() => data && exportDailyCsv(data)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-ink ring-1 ring-hairline transition hover:bg-stone-100 disabled:opacity-50"
          >
            <Download size={14} /> Daily CSV
          </button>
          <button
            type="button" disabled={!data} onClick={() => data && exportReconciliationCsv(data)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-ink ring-1 ring-hairline transition hover:bg-stone-100 disabled:opacity-50"
          >
            <Download size={14} /> Reconciliation CSV
          </button>
          {isFetching && !isLoading && <span className="text-[12px] text-ink-faint">Updating…</span>}
        </div>
      </div>

      {/* ── Filter bar ──────────────────────────────────────────────── */}
      <section aria-label="Dashboard filters" className="mt-5 border border-hairline bg-white px-4 py-3.5" style={{ borderRadius: tokens.radius.lg }}>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <span id="filter-range-label" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">Date range</span>
            <div role="tablist" aria-labelledby="filter-range-label" className="inline-flex h-9 items-center overflow-hidden rounded-full ring-1 ring-hairline">
              {RANGES.map((r) => (
                <button
                  key={r} type="button" role="tab" aria-selected={range === r && !appliedCustom} onClick={() => pickRange(r)}
                  className={`h-full px-4 text-[13px] font-medium transition ${range === r && !appliedCustom ? "bg-ink text-white" : "bg-white text-ink-muted hover:bg-stone-100"}`}
                >
                  {RANGE_LABEL[r]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="app-filter" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">App</label>
            <select
              id="app-filter" value={appFilter} onChange={(e) => startTransition(() => setAppFilter(e.target.value))}
              className="tnum h-9 rounded-full bg-white px-3 text-[13px] font-medium text-ink ring-1 ring-hairline"
            >
              <option value={ALL_APPS}>All apps</option>
              {APP_CATALOG.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">Custom range</span>
            <div className="flex h-9 items-center gap-1.5">
              <input
                aria-label="Custom range start" type="date" value={customFrom} max={customTo}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="tnum h-9 w-[146px] rounded-md bg-white px-2 text-[12px] text-ink ring-1 ring-hairline"
              />
              <span className="text-ink-faint" aria-hidden>→</span>
              <input
                aria-label="Custom range end" type="date" value={customTo} min={customFrom}
                onChange={(e) => setCustomTo(e.target.value)}
                className="tnum h-9 w-[146px] rounded-md bg-white px-2 text-[12px] text-ink ring-1 ring-hairline"
              />
              <button
                type="button" onClick={() => startTransition(() => setAppliedCustom(true))}
                className={`h-9 rounded-full px-3.5 text-[12px] font-semibold ring-1 ${appliedCustom ? "bg-ink text-white ring-ink" : "text-ink ring-hairline hover:bg-stone-100"}`}
              >
                Apply{appliedCustom ? " ✓" : ""}
              </button>
              {appliedCustom && (
                <button type="button" onClick={() => pickRange("14d")} className="text-[12px] font-medium text-ink-muted underline">Reset</button>
              )}
            </div>
          </div>
          <div className="ml-auto text-right">
            <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">Window · UTC</span>
            <p className="tnum text-[13px] font-medium leading-5 text-ink">{data ? `${data.fromDate} → ${data.toDate}` : "—"}</p>
            <p className="tnum mt-0.5 text-[11px] leading-4 text-ink-faint">
              {data ? `${data.sync.filter((s) => s.state === "OK" || s.state === "VERIFIED_ZERO").length}/${data.sync.length} sources synced` : "— sources"}
              {data && <> · {new Date(data.generatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</>}
            </p>
          </div>
        </div>
      </section>

      {data && (
        <nav aria-label="Dashboard sections" className="mt-3 flex overflow-x-auto border-b border-hairline">
          {DASHBOARD_SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={(event) => {
                event.preventDefault();
                setActiveSection(id);
                const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
              }}
              className={`shrink-0 border-b-2 px-3 py-2 text-[12px] font-medium transition ${activeSection === id ? "border-ink text-ink" : "border-transparent text-ink-muted hover:border-hairlineStrong hover:text-ink"}`}
            >
              {label}
            </a>
          ))}
        </nav>
      )}

      {isError && (
        <div className="mt-6 flex items-center justify-between border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-bad" style={{ borderRadius: tokens.radius.md }}>
          <span className="min-w-0">
            Could not load the dashboard: {error instanceof Error ? error.message : "The dashboard request failed."}
            <span className="mt-1 block text-[12px] text-ink-muted">Check the API connection, then retry. For local development, start it with <code className="rounded bg-white px-1 py-0.5 ring-1 ring-red-100">pnpm --filter @safon/api dev</code>.</span>
          </span>
          <button type="button" onClick={() => void refetch()} className="ml-4 shrink-0 font-medium underline">Retry</button>
        </div>
      )}
      {isLoading && !data && <p className="mt-10 text-[13px] text-ink-muted">Loading reconciliation…</p>}

      {data && (
        <main className="mt-5 space-y-4">
          <section id="overview" className="scroll-mt-5 space-y-4">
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
            <div id="spend">
              <SpendCard spend={data.spend} payableMatched={data.summary.payableMatched} />
            </div>
          </section>

          <div id="trend" className="scroll-mt-5">
            <GapChart data={data} />
          </div>

          <div id="daily" className="scroll-mt-5">
            <DailyTable data={data} />
          </div>

          <div id="reconciliation" className="scroll-mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
            <ReconTable data={data} />
            <aside aria-label="Sync health" className="h-fit border border-hairline bg-white px-5 py-4" style={{ borderRadius: tokens.radius.lg }}>
              <h2 className="text-[13px] font-semibold tracking-wide">Sync health</h2>
              <p className="mt-0.5 text-[12px] text-ink-muted">Daily pull 06:00 UTC · 14-day rolling lookback</p>
              <ul className="mt-3 divide-y divide-hairline">
                {data.sync.map((s) => (
                  <li key={s.networkId} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium">{s.label}</span>
                      <span className={`h-2 w-2 rounded-full ${s.state === "OK" || s.state === "VERIFIED_ZERO" ? "bg-emerald-600" : s.state === "SYNC_ERROR" ? "bg-red-600" : s.state === "PENDING_CREDENTIALS" || s.state === "THRESHOLD_SUPPRESSED" ? "bg-amber-500" : "bg-stone-300"}`} aria-label={s.state} />
                    </div>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">{s.detail}</p>
                    {s.lastSyncedAt && (
                      <p className="tnum mt-0.5 text-[11px] text-ink-faint">Last successful sync {s.lastSyncedAt.slice(0, 16).replace("T", " ")} UTC</p>
                    )}
                    {s.lastAttemptAt && s.lastAttemptAt !== s.lastSyncedAt && (
                      <p className="tnum mt-0.5 text-[11px] text-ink-faint">
                        Latest attempt {s.lastAttemptAt.slice(0, 16).replace("T", " ")} UTC{s.lastAttemptStatus === "error" ? " · failed" : s.lastAttemptStatus === "pending_credentials" ? " · skipped (credentials)" : " · succeeded"}
                      </p>
                    )}
                    {!s.lastSyncedAt && s.lastAttemptStatus !== "ok" && (
                      <p className="mt-0.5 text-[11px] text-ink-faint">No successful sync recorded</p>
                    )}
                  </li>
                ))}
              </ul>
            </aside>
          </div>

          <div id="performance" className="scroll-mt-5">
            <PerformanceTable data={data} />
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
    <div className="flex min-h-screen">
      {/* ── Left sidebar (desktop) ─────────────────────────────── */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-hairline bg-white md:flex" aria-label="Sidebar">
        <button type="button" onClick={() => go("revenue")} className="border-b border-hairline px-5 py-5 text-left">
          <span className="block text-[17px] font-bold leading-tight tracking-tight">Safon</span>
          <span className="mt-0.5 block text-[11px] font-medium uppercase tracking-[0.16em] text-ink-faint">Ad Performance</span>
        </button>
        <nav aria-label="Main navigation" className="flex flex-col gap-1 p-3">
          <p className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Dashboards</p>
          <button
            type="button" onClick={() => go("revenue")} aria-current={page === "revenue"}
            className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13px] font-medium transition ${page === "revenue" ? "bg-ink text-white" : "text-ink-muted hover:bg-stone-100"}`}
          >
            <BarChart3 size={16} /> Revenue Dashboard
          </button>
          {isAdmin && (
            <button
              type="button" onClick={() => go("settings")} aria-current={page === "settings"}
              className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13px] font-medium transition ${page === "settings" ? "bg-ink text-white" : "text-ink-muted hover:bg-stone-100"}`}
            >
              <Settings2 size={16} /> Settings
            </button>
          )}
        </nav>
        <div className="mt-auto border-t border-hairline p-4">
          <p className="tnum truncate text-[13px] font-medium text-ink">{me.data.email}</p>
          <p className="mt-0.5 text-[12px] capitalize text-ink-faint">{me.data.role}</p>
          <button
            type="button" onClick={() => logout.mutate()} disabled={logout.isPending}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium text-ink ring-1 ring-hairline transition hover:bg-stone-100 disabled:opacity-50"
          >
            <LogOut size={13} /> Log out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* ── Top bar (mobile / tablet) ────────────────────────── */}
        <header className="sticky top-0 z-40 border-b-2 border-ink bg-paper md:hidden">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
            <button type="button" onClick={() => go("revenue")} className="flex items-baseline gap-2 text-left">
              <span className="text-[15px] font-bold tracking-tight">Safon</span>
              <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">Ad Performance</span>
            </button>
            <nav aria-label="Main navigation" className="flex items-center gap-1">
              <button type="button" onClick={() => go("revenue")} aria-current={page === "revenue"} className={navBtn(page === "revenue")} style={{ borderRadius: tokens.radius.md }}>
                <BarChart3 size={14} /> Revenue
              </button>
              {isAdmin && (
                <button type="button" onClick={() => go("settings")} aria-current={page === "settings"} className={navBtn(page === "settings")} style={{ borderRadius: tokens.radius.md }}>
                  <Settings2 size={14} /> Settings
                </button>
              )}
            </nav>
            <button
              type="button" onClick={() => logout.mutate()} disabled={logout.isPending} aria-label="Log out"
              className="ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium text-ink ring-1 ring-hairline transition hover:bg-stone-100 disabled:opacity-50"
            >
              <LogOut size={13} />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-5 sm:px-6">
          {page === "revenue" && <RevenueDashboard />}
          {page === "settings" && isAdmin && <SettingsPage key={settingsTabFromHash()} initialTab={settingsTabFromHash()} />}
          {page === "settings" && !isAdmin && (
            <p className="text-[13px] text-ink-muted">Settings are available to administrators only. Your role: {me.data.role}.</p>
          )}
        </main>
      </div>
    </div>
  );
}