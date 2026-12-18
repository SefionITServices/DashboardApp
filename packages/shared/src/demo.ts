import {
  addDaysUtc, ecpm, fmtUsd, pctOf, rangeBounds, utcToday, variance,
  FORMATS, NETWORK_IDS, NETWORK_META, FORMAT_LABEL,
  type DailyMetric, type DashboardResponse, type DataState, type NetworkId, type RangeKey,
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

export function networkState(networkId: NetworkId, today: string): DataState {
  if (networkId === "liftoff") return "PENDING_CREDENTIALS";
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
      const state = networkState(networkId, today);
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
        out.push({
          date, networkId, format,
          estimateRevenue: rowState === "SUNSET" ? 0 : est,
          payableRevenue: payable,
          impressions: rowState === "SUNSET" ? 0 : impressions,
          requests: rowState === "SUNSET" ? 0 : requests,
          clicks: Math.round(impressions * 0.012),
          state: rowState, maturity,
        });
      }
    }
  }
  return out;
}

/** Aggregate daily metrics → dashboard payload. Used by the API for both demo and DB-backed data. */
export function buildDashboard(metrics: DailyMetric[], range: RangeKey, opts: { demo: boolean; today?: string } = { demo: true }): DashboardResponse {
  const today = opts.today ?? utcToday();
  const { from, to } = rangeBounds(range, today);
  const rows = metrics.filter((m) => m.date >= from && m.date <= to);

  const networks = NETWORK_IDS.map((networkId) => {
    const mine = rows.filter((r) => r.networkId === networkId);
    const estimateRevenue = mine.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0);
    const matched = mine.filter((r) => r.payableRevenue !== null);
    const estimateMatched = matched.reduce((s, r) => s + (r.estimateRevenue ?? 0), 0);
    const payableRevenue = matched.length ? matched.reduce((s, r) => s + (r.payableRevenue ?? 0), 0) : null;
    const v = variance(estimateMatched, payableRevenue);
    const impressions = mine.some((r) => r.impressions !== null) ? mine.reduce((s, r) => s + (r.impressions ?? 0), 0) : null;
    const requests = mine.some((r) => r.requests !== null) ? mine.reduce((s, r) => s + (r.requests ?? 0), 0) : null;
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
    let derivedState: DataState = networkState(networkId, today);
    if (derivedState === "OK") {
      if (mine.length === 0) derivedState = opts.demo ? "OK" : "SYNC_ERROR";
      else if (payableRevenue === null && mine.some((r) => r.state === "THRESHOLD_SUPPRESSED")) derivedState = "THRESHOLD_SUPPRESSED";
    }
    return {
      networkId, name: NETWORK_META[networkId].name,
      state: derivedState,
      estimateRevenue, payableRevenue,
      varianceAbs: v.abs, variancePct: v.pct,
      impressions, requests,
      fillRatePct: pctOf(impressions, requests),
      showRatePct: null, // reported per-network; not in demo generator
      payableEcpm: ecpm(payableRevenue, impressions),
      estimateEcpm: ecpm(estimateRevenue, impressions),
      formats,
    };
  });

  const matchedNetworks = networks.filter((n) => n.payableRevenue !== null);
  const payableMatched = matchedNetworks.length ? matchedNetworks.reduce((s, n) => s + (n.payableRevenue ?? 0), 0) : null;
  const estimateMatchedTotal = matchedNetworks.reduce((s, n) => {
    // recompute matched-only estimate for the headline (same subset as payable)
    const mine = rows.filter((r) => r.networkId === n.networkId && r.payableRevenue !== null);
    return s + mine.reduce((a, r) => a + (r.estimateRevenue ?? 0), 0);
  }, 0);
  const v = variance(estimateMatchedTotal, payableMatched);
  const estimateOnly = networks.filter((n) => n.payableRevenue === null).reduce((s, n) => s + n.estimateRevenue, 0);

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

  return {
    range, fromDate: from, toDate: to, timezone: "UTC",
    generatedAt: new Date().toISOString(), demo: opts.demo,
    summary: {
      payableMatched, estimateMatched: estimateMatchedTotal,
      varianceAbs: v.abs, variancePct: v.pct,
      estimateOnlyUnreconciled: estimateOnly,
      totalImpressions: networks.reduce<number | null>((s, n) => (n.impressions === null ? s : (s ?? 0) + n.impressions), null),
    },
    series, networks,
    sync: NETWORK_IDS.map((networkId) => ({
      networkId, label: NETWORK_META[networkId].name, state: networks.find((n) => n.networkId === networkId)?.state ?? networkState(networkId, today),
      detail: syncDetail(networkId, today, networks.find((n) => n.networkId === networkId)?.state ?? "OK"),
      lastSyncedAt: opts.demo ? `${today}T06:00:00.000Z` : null,
    })),
  };
}

function syncDetail(networkId: NetworkId, today: string, state: DataState = "OK"): string {
  if (state === "SYNC_ERROR") return "No rows synced yet — connector error or missing credentials (see POST /api/sync/run output).";
  if (state === "THRESHOLD_SUPPRESSED") return "Reporting OK, but revenue is threshold-suppressed at current volume (Meta omits it rather than showing $0).";
  switch (networkId) {
    case "meta": return "LevelPlay estimate present; Meta payable threshold-suppressed on low-volume days (never shown as $0).";
    case "liftoff": return "Reporting API key requested 2026-12-06, not yet issued — estimate-only until it arrives.";
    case "ironsource_ads": return today > SUNSET_DATE ? "Network demand ended 31 Dec 2026 — row held at SUNSET." : "Demand ends 31 Dec 2026; expect this row to go to zero.";
    default: return "Daily pull OK (06:00 UTC, 14-day rolling lookback).";
  }
}

/** Human-readable one-liner used in the UI footnote / API docs. */
export const demoNote = `Demo data is deterministic and seeded around the real 2026-12-17 observation (LevelPlay Meta estimate ${fmtUsd(15.53)} since 7 Dec vs Meta payable ≈ $0).`;
