import { and, desc, gte, lte } from "drizzle-orm";
import { getDb, schema } from "@safon/db";
import {
  maturityFor, previousWindow, resolveWindow, ALL_APPS,
  type DashboardResponse, type DataState, type DailyMetric, type NetworkId, type RangeKey, type SpendSummary,
} from "@safon/shared";
import { buildDashboard, demoMetrics } from "@safon/shared/demo";
import { env } from "../env.js";
import { spendConfigured } from "../connectors/spend.js";

function numOrNull(v: string | null): number | null {
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface DashboardQuery {
  range?: RangeKey;
  from?: string;
  to?: string;
  app?: string;
}

const CONNECTOR_TO_NETWORK: Record<string, NetworkId> = {
  meta: "meta",
  unity_ads: "unity_ads",
  inmobi: "inmobi",
  liftoff: "liftoff",
};

/**
 * Demo mode: deterministic demo metrics (140 days so previous-period windows work).
 * Live mode: read daily_metrics + spend_daily + latest sync_runs from Postgres.
 * The shared aggregation is identical either way.
 */
export async function getDashboard(q: DashboardQuery = {}): Promise<DashboardResponse> {
  const win = resolveWindow(q.range, q.from, q.to);
  const appId = q.app && q.app.length > 0 ? q.app : ALL_APPS;
  const prev = previousWindow(win.from, win.to);

  if (env.DEMO_MODE) {
    const all = demoMetrics(140);
    return buildDashboard(all, win.range, { demo: true, from: win.from, to: win.to, custom: win.custom, appId, previousMetrics: all });
  }

  const db = getDb();
  if (!db) {
    return buildDashboard([], win.range, { demo: false, from: win.from, to: win.to, custom: win.custom, appId });
  }

  const rows = await db
    .select()
    .from(schema.dailyMetrics)
    .where(and(gte(schema.dailyMetrics.date, prev.from), lte(schema.dailyMetrics.date, win.to)));

  const metrics: DailyMetric[] = rows.map((r) => ({
    date: r.date,
    appId: r.appId,
    networkId: r.networkId as DailyMetric["networkId"],
    format: r.format as DailyMetric["format"],
    estimateRevenue: numOrNull(r.estimateRevenue),
    payableRevenue: numOrNull(r.payableRevenue),
    impressions: r.estimateImpressions ?? r.payableImpressions ?? null,
    requests: r.estimateRequests ?? r.payableRequests ?? null,
    clicks: r.payableClicks ?? null,
    filledRequests: r.filledRequests ?? null,
    showRatePct: numOrNull(r.showRate),
    state: (r.payableState as DataState) ?? "OK",
    maturity: maturityFor(r.date),
  }));

  // Latest successful sync per connector → per-network sync-health timestamps.
  const syncTimes: Partial<Record<NetworkId, string | null>> = {};
  try {
    const runs = await db.select().from(schema.syncRuns).orderBy(desc(schema.syncRuns.startedAt)).limit(200);
    const seen = new Set<string>();
    for (const run of runs) {
      if (!run.ok || seen.has(run.connector)) continue;
      seen.add(run.connector);
      const ts = run.startedAt.toISOString();
      const net = CONNECTOR_TO_NETWORK[run.connector];
      if (net && !syncTimes[net]) syncTimes[net] = ts;
      if (run.connector === "levelplay") {
        for (const id of ["meta", "unity_ads", "inmobi", "liftoff", "ironsource_ads"] as NetworkId[]) {
          syncTimes[id] ??= ts;
        }
      }
    }
  } catch {
    // sync_runs may not exist on very old DBs — health panel degrades gracefully.
  }

  // Spend aggregation over the current window.
  const spend: SpendSummary = { configured: false, totalCost: null, impressions: null, clicks: null, conversions: null, users: null, roas: null };
  try {
    const spendRows = await db
      .select()
      .from(schema.spendDaily)
      .where(and(gte(schema.spendDaily.date, win.from), lte(schema.spendDaily.date, win.to)));
    const inApp = spendRows.filter((r) => appId === ALL_APPS || r.appId === appId);
    const ads = inApp.filter((r) => r.source === "google_ads");
    const ga4 = inApp.filter((r) => r.source === "ga4");
    const sumOrNull = (vals: (number | null)[]): number | null =>
      vals.some((v) => v !== null) ? vals.reduce<number>((s, v) => s + (v ?? 0), 0) : null;
    spend.configured = spendConfigured() || inApp.length > 0;
    spend.totalCost = sumOrNull(ads.map((r) => numOrNull(r.cost)));
    spend.impressions = sumOrNull(ads.map((r) => r.impressions));
    spend.clicks = sumOrNull(ads.map((r) => r.clicks));
    spend.conversions = sumOrNull(ads.map((r) => r.conversions));
    spend.users = sumOrNull(ga4.map((r) => r.users));
    if (!spend.configured) spend.note = "Spend tracking not connected — add Google Ads credentials in Settings.";
    else if (spend.totalCost === null) spend.note = "Spend connected — no spend rows in this window yet (run a sync).";
  } catch {
    spend.note = "Spend table unavailable.";
  }

  return buildDashboard(metrics, win.range, {
    demo: false, from: win.from, to: win.to, custom: win.custom, appId,
    previousMetrics: metrics, syncTimes, spend,
  });
}
