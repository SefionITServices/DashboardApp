import { and, gte, lte } from "drizzle-orm";
import { getDb, schema } from "@safon/db";
import { maturityFor, rangeBounds, type DashboardResponse, type DataState, type DailyMetric, type RangeKey } from "@safon/shared";
import { buildDashboard, demoMetrics } from "@safon/shared/demo";
import { env } from "../env.js";

function numOrNull(v: string | null): number | null {
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Demo mode: deterministic demo metrics.
 * Live mode: read `daily_metrics` from Postgres (populated by sync.ts).
 * The shared aggregation is identical either way, so web/mobile never
 * care which source served the numbers.
 */
export async function getDashboard(range: RangeKey): Promise<DashboardResponse> {
  if (env.DEMO_MODE) {
    return buildDashboard(demoMetrics(), range, { demo: true });
  }
  const db = getDb();
  if (!db) return buildDashboard([], range, { demo: false });
  const { from, to } = rangeBounds(range);
  const rows = await db
    .select()
    .from(schema.dailyMetrics)
    .where(and(gte(schema.dailyMetrics.date, from), lte(schema.dailyMetrics.date, to)));
  const metrics: DailyMetric[] = rows.map((r) => ({
    date: r.date,
    networkId: r.networkId as DailyMetric["networkId"],
    format: r.format as DailyMetric["format"],
    estimateRevenue: numOrNull(r.estimateRevenue),
    payableRevenue: numOrNull(r.payableRevenue),
    impressions: r.estimateImpressions ?? r.payableImpressions ?? null,
    requests: r.estimateRequests ?? null,
    clicks: r.payableClicks ?? null,
    state: (r.payableState as DataState) ?? "OK",
    maturity: maturityFor(r.date),
  }));
  return buildDashboard(metrics, range, { demo: false });
}
