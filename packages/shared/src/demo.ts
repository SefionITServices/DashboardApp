import {
  addDaysUtc, ecpm, fmtUsd, pctOf, previousWindow, rangeBounds, utcToday, variance, ALL_APPS, DEFAULT_APP_ID,
  FORMATS, NETWORK_IDS, NETWORK_META, FORMAT_LABEL,
  type DailyMetric, type DashboardAlert, type DashboardResponse, type DataState, type NetworkId, type RangeKey, type SpendSummary, type WindowSummary,
} from "./index.js";

/** Deterministic hash → [0,1). Same inputs always produce the same demo series. */
function hash01(...parts: (string | number)[]): number {
  const s = parts.join("|");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

const BASE_ESTIMATE_USD: Record<NetworkId, number> = {
  meta: 2.4, unity_ads: 38.5, inmobi: 11.2, liftoff: 4.6, ironsource_ads: 1.1,
};
const FORMAT_WEIGHT: Record<string, number> = { interstitial: 0.52, rewarded: 0.31, banner: 0.11, native: 0.06 };
const SUNSET_DATE = "2026-12-31"; // ironSource Ads network demand ends (per source plan)

export function networkState(networkId: NetworkId, today: string, demo = false): DataState {
  // Liftoff payable is pending in the demo dataset only. In live mode its
  // state must come from actual sync attempts/rows — hardcoding it here
  // labelled Liftoff "API key pending" even after the key was saved.
  if (demo && networkId === "liftoff") return "PENDING_CREDENTIALS";
  if (networkId === "ironsource_ads" && today > SUNSET_DATE) return "SUNSET";
  return "OK";
}

/** Generate 40 days of demo metrics ending today (UTC). Demo only — real data comes from connectors. */
export function demoMetrics(days = 40, today = utcToday()): DailyMetric[] {
  const out: DailyMetric[] = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = addDaysUtc(today, -offset);
    const maturity = date >= today ? "LIVE" : date === addDaysUtc(today, -1) ? "PROVISIONAL" : "SETTLED";
    for (const networkId of NETWORK_IDS) {
      const state = networkState(networkId, today, true);
      for (const format of FORMATS) {
        const w = FORMAT_WEIGHT[format] ?? 0.1;
        const wave = 0.75 + 0.5 * hash01(networkId, format, date);
        const est = +(BASE_ESTIMATE_USD[networkId] * w * wave).toFixed(4);
        const impressions = Math.round(est * 4200 * (0.8 + hash01(date, networkId, "imp")));
        const requests = Math.round(impressions / (0.55 + 0.3 * hash01(date, networkId, "fill")));
        let payable: number | null;
        let rowState: DataState = state;
        if (networkId === "liftoff") {
          payable = null; // no payable API yet — estimate only
        } else if (networkId === "ironsource_ads" && date > SUNSET_DATE) {
          payable = null; rowState = "SUNSET";
        } else if (networkId === "meta") {
          // Mirrors the real 2026-12-17 observation: LevelPlay estimates, Meta payable ~0 / threshold-suppressed at low volume.
          const r = hash01(date, "meta-payable");
          if (r < 0.55) { payable = null; rowState = "THRESHOLD_SUPPRESSED"; }
          else payable = +(est * (0.02 + 0.25 * hash01(date, "meta-p2"))).toFixed(4);
        } else {
          const drift = networkId === "unity_ads" ? 0.96 : 0.91;
          payable = +(est * drift * (0.97 + 0.06 * hash01(date, networkId, "pay"))).toFixed(4);
        }
        const filledRequests = Math.round(requests * 0.92);
        out.push({
          date, appId: DEFAULT_APP_ID, networkId, format,
          estimateRevenue: rowState === "SUNSET" ? 0 : est,
          payableRevenue: payable,
          impressions: rowState === "SUNSET" ? 0 : impressions,
          requests: rowState === "SUNSET" ? 0 : requests,
          clicks: Math.round(impressions * 0.012),
          filledRequests,
          showRatePct: filledRequests > 0 ? +((impressions / filledRequests) * 100).toFixed(2) : null,
          state: rowState, maturity,
        });
      }
    }
  }
  return out;
}

function appMatches(m: DailyMetric, appId: string | undefined): boolean {
  if (!appId || appId === ALL_APPS) return true;
  return (m.appId ?? DEFAULT_APP_ID) === appId;
}

/** Window sums used for headline + previous-period comparison. */
function windowSummary(rows: DailyMetric[]): WindowSummary {
  const matched = rows.filter((r) => r.payableRevenue !== null);
  const payableMatched = matched.length ? matched.reduce((s, r) => s + (r.payableRevenue ?? 0), 0) : null;
  const estimateMatched = matched.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0);
  const estimateTotal = rows.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0);
  const v = variance(estimateMatched, payableMatched);
  return { payableMatched, estimateMatched, estimateTotal, varianceAbs: v.abs, variancePct: v.pct };
}

export interface BuildDashboardOpts {
  demo: boolean;
  today?: string;
  from?: string;
  to?: string;
  custom?: boolean;
  appId?: string;
  /** Rows for the previous equal-length window (comparison). */
  previousMetrics?: DailyMetric[];
  /** Last successful sync instant per network (ISO strings) for sync-health UI + missed-sync alert. */
  syncTimes?: Partial<Record<NetworkId, string | null>>;
  /** Latest sync attempt per network, including failures, for accurate health reporting. */
  syncAttempts?: Partial<Record<NetworkId, { at: string; status: "ok" | "pending_credentials" | "error" }>>;
  levelplayAttempt?: { at: string; status: "ok" | "pending_credentials" | "error" };
  levelplayLastSyncedAt?: string;
  spend?: SpendSummary;
}

const NO_SPEND: SpendSummary = { configured: false, totalCost: null, impressions: null, clicks: null, conversions: null, users: null, roas: null };

/** Aggregate daily metrics → dashboard payload. Used by the API for both demo and DB-backed data. */
export function buildDashboard(metrics: DailyMetric[], range: RangeKey, opts: BuildDashboardOpts = { demo: true }): DashboardResponse {
  const today = opts.today ?? utcToday();
  const custom = opts.custom ?? Boolean(opts.from && opts.to);
  const { from, to } = custom ? { from: opts.from!, to: opts.to! } : rangeBounds(range, today);
  const appId = opts.appId ?? ALL_APPS;
  const rows = metrics.filter((m) => m.date >= from && m.date <= to && appMatches(m, appId));
  const settledBefore = addDaysUtc(today, -2); // dates <= this are SETTLED

  const settledByNetwork = new Map<NetworkId, { est: number; pay: number; n: number }>();

  const networks = NETWORK_IDS.map((networkId) => {
    const mine = rows.filter((r) => r.networkId === networkId);
    const estimateRevenue = mine.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0);
    const matched = mine.filter((r) => r.payableRevenue !== null);
    const estimateMatched = matched.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0);
    const payableRevenue = matched.length ? matched.reduce((s, r) => s + (r.payableRevenue ?? 0), 0) : null;
    const v = variance(estimateMatched, payableRevenue);
    const impressions = mine.some((r) => r.impressions !== null) ? mine.reduce((s, r) => s + (r.impressions ?? 0), 0) : null;
    const requests = mine.some((r) => r.requests !== null) ? mine.reduce((s, r) => s + (r.requests ?? 0), 0) : null;
    const clicks = mine.some((r) => r.clicks !== null) ? mine.reduce((s, r) => s + (r.clicks ?? 0), 0) : null;
    const filledRequests = mine.some((r) => r.filledRequests != null) ? mine.reduce((s, r) => s + (r.filledRequests ?? 0), 0) : null;

    // Show rate: impressions ÷ filled (preferred), else impression-weighted mean of reported daily rates.
    let showRatePct: number | null = null;
    if (filledRequests && impressions) showRatePct = pctOf(impressions, filledRequests);
    if (showRatePct === null) {
      const withRate = mine.filter((r) => r.showRatePct != null);
      const wSum = withRate.reduce((s, r) => s + (r.impressions ?? 0), 0);
      if (withRate.length && wSum > 0) showRatePct = withRate.reduce((s, r) => s + (r.showRatePct ?? 0) * (r.impressions ?? 0), 0) / wSum;
    }

    const settledMatched = matched.filter((r) => r.date <= settledBefore);
    const settledPay = settledMatched.length ? settledMatched.reduce((s, r) => s + (r.payableRevenue ?? 0), 0) : null;
    const settledEst = settledMatched.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0);
    if (settledPay !== null) settledByNetwork.set(networkId, { est: settledEst, pay: settledPay, n: settledMatched.length });
    const settledVariancePct = settledPay === null || settledPay === 0 ? null : ((settledEst - settledPay) / settledPay) * 100;

    const formats = FORMATS.map((format) => {
      const f = mine.filter((r) => r.format === format);
      const fPay = f.filter((r) => r.payableRevenue !== null);
      return {
        format, label: FORMAT_LABEL[format],
        estimateRevenue: f.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0),
        payableRevenue: fPay.length ? fPay.reduce((s, r) => s + (r.payableRevenue ?? 0), 0) : null,
        impressions: f.some((r) => r.impressions !== null) ? f.reduce((s, r) => s + (r.impressions ?? 0), 0) : null,
      };
    });
    // Derived state: credential/sunset states win; otherwise reflect what the
    // rows actually say (all-threshold-suppressed payable, or no rows at all).
    let derivedState: DataState = networkState(networkId, today, opts.demo);
    if (derivedState === "OK") {
      if (mine.length === 0) {
        // No rows in window: a recent successful sync means verified zero
        // volume (e.g. InMobi account with genuinely $0 traffic), not an error.
        const lastSync = opts.syncTimes?.[networkId];
        const syncFresh = Boolean(lastSync && Date.now() - Date.parse(lastSync) <= 26 * 60 * 60 * 1000);
        derivedState = opts.demo || syncFresh ? (opts.demo ? "OK" : "VERIFIED_ZERO") : "SYNC_ERROR";
      }
      else if (payableRevenue === null && mine.some((r) => r.state === "THRESHOLD_SUPPRESSED")) derivedState = "THRESHOLD_SUPPRESSED";
    }
    const attempt = opts.syncAttempts?.[networkId];
    if (attempt?.status === "error") derivedState = "SYNC_ERROR";
    else if (attempt?.status === "pending_credentials" && derivedState !== "SUNSET" && payableRevenue === null) derivedState = "PENDING_CREDENTIALS";
    return {
      networkId, name: NETWORK_META[networkId].name,
      state: derivedState,
      estimateRevenue, payableRevenue,
      varianceAbs: v.abs, variancePct: v.pct,
      impressions, requests, clicks, filledRequests,
      fillRatePct: pctOf(impressions, requests),
      showRatePct,
      payableEcpm: ecpm(payableRevenue, impressions),
      estimateEcpm: ecpm(estimateRevenue, impressions),
      settledVariancePct,
      formats,
    };
  });

  const main = windowSummary(rows);
  const payableMatched = main.payableMatched;
  const estimateMatchedTotal = main.estimateMatched;
  const v = { abs: main.varianceAbs, pct: main.variancePct };
  const estimateOnly = networks.filter((n) => n.payableRevenue === null).reduce((s, n) => s + n.estimateRevenue, 0);

  let comparison: DashboardResponse["comparison"] = null;
  if (opts.previousMetrics) {
    const pw = previousWindow(from, to);
    const prevRows = opts.previousMetrics.filter((m) => m.date >= pw.from && m.date <= pw.to && appMatches(m, appId));
    comparison = { ...windowSummary(prevRows), fromDate: pw.from, toDate: pw.to };
  }

  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const series = dates.map((date) => {
    const day = rows.filter((r) => r.date === date);
    const matchedDay = day.filter((r) => r.payableRevenue !== null && networkState(r.networkId, today) === "OK");
    const payable = matchedDay.length ? matchedDay.reduce((s, r) => s + (r.payableRevenue ?? 0), 0) : null;
    return {
      date, payable,
      estimateMatched: matchedDay.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0),
      // All-network estimate for the day — includes networks whose payable is
      // threshold-suppressed/pending (e.g. Meta today), so the daily view is
      // never blank just because the matched subset is empty.
      estimateTotal: day.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0),
      maturity: date >= today ? ("LIVE" as const) : date === addDaysUtc(today, -1) ? ("PROVISIONAL" as const) : ("SETTLED" as const),
    };
  });

  /* ---------- Alerts (settled-day grade only for variance) ---------- */
  const alerts: DashboardAlert[] = [];
  for (const n of networks) {
    const settled = settledByNetwork.get(n.networkId);
    if (n.settledVariancePct !== null && settled) {
      const abs = Math.abs(n.settledVariancePct);
      if (abs >= 25) {
        alerts.push({
          id: `variance-bad-${n.networkId}`, level: "bad", networkId: n.networkId,
          title: `${n.name}: settled estimate/payable gap ${n.settledVariancePct.toFixed(1)}%`,
          detail: `LevelPlay estimated $${settled.est.toFixed(2)} vs $${settled.pay.toFixed(2)} payable on settled days in range — investigate before month-end reconciliation.`,
        });
      } else if (abs >= 10) {
        alerts.push({
          id: `variance-warn-${n.networkId}`, level: "warn", networkId: n.networkId,
          title: `${n.name}: settled variance ${n.settledVariancePct.toFixed(1)}%`,
          detail: `Settled estimate $${settled.est.toFixed(2)} vs payable $${settled.pay.toFixed(2)}. Watch next sync.`,
        });
      }
    }
    if (n.state === "SYNC_ERROR") {
      const attemptFailed = opts.syncAttempts?.[n.networkId]?.status === "error";
      alerts.push({
        id: `sync-error-${n.networkId}`, level: "bad", networkId: n.networkId,
        title: `${n.name}: ${attemptFailed ? "latest sync failed" : "no synced rows"}`,
        detail: attemptFailed
          ? "Previously synced data is retained. Check Settings → Test connection, then run sync again."
          : "Connector error or missing credentials — check Settings → Test connection, then Run sync now.",
      });
    } else if (n.state === "THRESHOLD_SUPPRESSED") {
      alerts.push({
        id: `threshold-${n.networkId}`, level: "info", networkId: n.networkId,
        title: `${n.name}: payable below reporting threshold`,
        detail: "Revenue is being omitted by the network at current volume (shown as —, never $0). Estimates remain visible.",
      });
    }
  }
  if (opts.levelplayAttempt?.status === "error") {
    alerts.push({
      id: "sync-error-levelplay", level: "bad",
      title: "LevelPlay estimate sync failed",
      detail: "Previously synced estimates are retained. Check Settings → Test connection, then run sync again.",
    });
  }
  if (!opts.demo) {
    const times = [...Object.values(opts.syncTimes ?? {}), opts.levelplayLastSyncedAt].filter((t): t is string => Boolean(t));
    const latest = times.length ? times.map((t) => Date.parse(t)).sort((a, b) => b - a)[0]! : null;
    if (latest === null || Date.now() - latest > 26 * 60 * 60 * 1000) {
      alerts.push({
        id: "sync-stale", level: "bad",
        title: "Daily sync may have missed a run",
        detail: latest === null
          ? "No successful connector sync recorded yet. Run sync from Settings."
          : `Last successful sync was ${new Date(latest).toISOString().slice(0, 16).replace("T", " ")} UTC (>26h ago). Check the API scheduler/logs.`,
      });
    }
  }
  const levelRank: Record<DashboardAlert["level"], number> = { bad: 0, warn: 1, info: 2 };
  alerts.sort((a, b) => levelRank[a.level] - levelRank[b.level]);

  const spend: SpendSummary = opts.spend ?? { ...NO_SPEND, note: opts.demo ? "Spend tracking connects in live mode (Google Ads + GA4)." : "Spend tracking not connected — add Google Ads / GA4 credentials in Settings." };
  if (spend.configured && spend.totalCost && spend.totalCost > 0 && payableMatched !== null) {
    spend.roas = payableMatched / spend.totalCost;
  }

  return {
    range, custom, appId, fromDate: from, toDate: to, timezone: "UTC",
    generatedAt: new Date().toISOString(), demo: opts.demo,
    alerts, comparison, spend,
    summary: {
      payableMatched, estimateMatched: estimateMatchedTotal,
      varianceAbs: v.abs, variancePct: v.pct,
      estimateOnlyUnreconciled: estimateOnly,
      totalImpressions: networks.reduce<number | null>((s, n) => (n.impressions === null ? s : (s ?? 0) + n.impressions), null),
    },
    series, networks,
    sync: NETWORK_IDS.map((networkId) => ({
      networkId, label: NETWORK_META[networkId].name, state: networks.find((n) => n.networkId === networkId)?.state ?? networkState(networkId, today, opts.demo),
      detail: syncAttemptsDetail(opts.syncAttempts?.[networkId], networkId, today, networks.find((n) => n.networkId === networkId)?.state ?? "OK"),
      lastSyncedAt: opts.syncTimes?.[networkId] ?? (opts.demo ? `${today}T06:00:00.000Z` : null),
      lastAttemptAt: opts.syncAttempts?.[networkId]?.at ?? (opts.demo ? `${today}T06:00:00.000Z` : null),
      lastAttemptStatus: opts.syncAttempts?.[networkId]?.status ?? (opts.demo ? "ok" : null),
    })),
  };
}

function syncAttemptsDetail(
  attempt: { at: string; status: "ok" | "pending_credentials" | "error" } | undefined,
  networkId: NetworkId,
  today: string,
  state: DataState,
): string {
  if (attempt?.status === "error") return "Latest sync failed — previously synced data is retained. Check Settings → Test connection.";
  if (attempt?.status === "pending_credentials") return "Payable sync not connected yet — missing credentials or connector pending. Check Settings → API Keys and Test.";
  return syncDetail(networkId, today, state);
}

function syncDetail(networkId: NetworkId, today: string, state: DataState = "OK"): string {
  if (state === "SYNC_ERROR") return "No rows synced yet — connector error or missing credentials (see POST /api/sync/run output).";
  if (state === "VERIFIED_ZERO") return "Sync OK — network returned no rows in this window (verified zero volume, check placements are active).";
  if (state === "THRESHOLD_SUPPRESSED") return "Reporting OK, but revenue is threshold-suppressed at current volume (Meta omits it rather than showing $0).";
  switch (networkId) {
    case "meta": return "LevelPlay estimate present; Meta payable threshold-suppressed on low-volume days (never shown as $0).";
    case "liftoff": return "Estimate-only until the Liftoff publisher connector ships (v3) — a saved Reporting API Key alone does not enable payable sync yet.";
    case "ironsource_ads": return today > SUNSET_DATE ? "Network demand ended 31 Dec 2026 — row held at SUNSET." : "Demand ends 31 Dec 2026; expect this row to go to zero.";
    default: return "Daily pull OK (06:00 UTC, 14-day rolling lookback).";
  }
}

/** Human-readable one-liner used in the UI footnote / API docs. */
export const demoNote = `Demo data is deterministic and seeded around the real 2026-12-17 observation (LevelPlay Meta estimate ${fmtUsd(15.53)} since 7 Dec vs Meta payable ≈ $0).`;
