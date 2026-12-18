import type { DashboardResponse, RangeKey } from "@safon/shared";
import { buildDashboard, demoMetrics } from "@safon/shared/demo";
import { env } from "../env.js";

/**
 * v1 data path: demo metrics → shared aggregation.
 * Live path (DEMO_MODE=false): read `daily_metrics` from Postgres after the
 * connectors + scheduler have populated it (see `sync.ts`). The aggregation
 * function is identical either way, so web/mobile never care which source ran.
 */
export function getDashboard(range: RangeKey): DashboardResponse {
  if (env.DEMO_MODE) {
    return buildDashboard(demoMetrics(), range, { demo: true });
  }
  // Live DB read is wired in sync.ts (v2). Until rows exist, fall back to an
  // honest empty-shaped payload rather than demo numbers pretending to be real.
  return buildDashboard([], range, { demo: false });
}
