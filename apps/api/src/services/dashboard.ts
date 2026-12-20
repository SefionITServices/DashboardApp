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

  // Keep the latest attempt and latest success separately so failed pulls do
  // not masquerade as healthy just because older rows are still available.
  const syncTimes: Partial<Record<NetworkId, string | null>> = {};
  const syncAttempts: NonNullable<Parameters<typeof buildDashboard>[2]>["syncAttempts"] = {};
  let levelplayAttempt: NonNullable<Parameters<typeof buildDashboard>[2]>["levelplayAttempt"];
  let levelplayLastSyncedAt: string | undefined;
  try {
    const runs = await db.select().from(schema.syncRuns).orderBy(desc(schema.syncRuns.startedAt)).limit(200);
    const seenAttempts = new Set<string>();
    const seenSuccesses = new Set<string>();
    for (const run of runs) {
      const ts = run.startedAt.toISOString();
      const net = CONNECTOR_TO_NETWORK[run.connector];
      if (!seenAttempts.has(run.connector)) {
        seenAttempts.add(run.connector);
        const status = run.ok ? "ok" : run.error === "pending_credentials" ? "pending_credentials" : "error";
        if (net) syncAttempts[net] = { at: ts, status };
        if (run.connector === "levelplay") levelplayAttempt = { at: ts, status };
      }
      if (!run.ok || seenSuccesses.has(run.connector)) continue;
      seenSuccesses.add(run.connector);
      if (net) syncTimes[net] = ts;
      if (run.connector === "levelplay") levelplayLastSyncedAt = ts;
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
    if (!spend.configured) spend.note = "Spend tracking not connected — add Google Ads / GA4 credentials in Settings.";
    else if (spend.totalCost === null) spend.note = "Spend connected — no spend rows in this window yet (run a sync).";
  } catch {
    spend.note = "Spend table unavailable.";
  }

  return buildDashboard(metrics, win.range, {
    demo: false, from: win.from, to: win.to, custom: win.custom, appId,
    previousMetrics: metrics, syncTimes, syncAttempts, levelplayAttempt, levelplayLastSyncedAt, spend,
  });
}
