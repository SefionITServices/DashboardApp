import { getDb, schema } from "@safon/db";
import { addDaysUtc, rangeBounds, utcToday } from "@safon/shared";
import { env } from "../env.js";
import { levelPlayConnector } from "../connectors/levelplay.js";
import { payableConnectors } from "../connectors/payable.js";
import { CredentialMissingError, type ConnectorRow, type NetworkConnector } from "../connectors/types.js";

/**
 * Daily sync orchestration (invoked by pg-boss at 06:00 UTC and by
 * POST /api/sync/run). Always a rolling 14-day lookback because networks
 * retroactively adjust payable revenue. In demo mode this is a no-op that
 * reports the demo dataset as current — the UI labels it "Demo data".
 */
export async function runSync(): Promise<{ ok: boolean; demo: boolean; rows: number; connectors: { id: string; status: string; rows: number }[] }> {
  if (env.DEMO_MODE) {
    return { ok: true, demo: true, rows: 0, connectors: [{ id: "demo", status: "demo dataset active (no live pull)", rows: 0 }] };
  }
  const today = utcToday();
  const window = { from: addDaysUtc(today, -13), to: rangeBounds("7d", today).to };
  const connectors: NetworkConnector[] = [levelPlayConnector, ...payableConnectors];
  const summary: { id: string; status: string; rows: number }[] = [];
  let allRows: ConnectorRow[] = [];
  for (const conn of connectors) {
    try {
      const rows = await conn.fetchDaily(window);
      allRows = allRows.concat(rows);
      summary.push({ id: conn.id, status: "ok", rows: rows.length });
    } catch (err) {
      const status = err instanceof CredentialMissingError ? "pending_credentials" : `error: ${(err as Error).message}`;
      summary.push({ id: conn.id, status, rows: 0 });
    }
  }
  // Persist: UPSERT per (date, network, format), merging ledgers so an
  // estimate row never overwrites payable truth and vice-versa. Raw rows are
  // kept in raw_snapshots so retroactive network adjustments stay auditable.
  const db = getDb();
  let persisted = 0;
  if (db && allRows.length > 0) {
    try {
      const startedAt = new Date();
      for (const row of allRows) {
        const set: Partial<typeof schema.dailyMetrics.$inferInsert> = { sourceUpdatedAt: new Date() };
        if (row.estimateRevenue !== undefined) {
          set.estimateRevenue = row.estimateRevenue === null ? null : String(row.estimateRevenue);
          set.estimateImpressions = row.impressions ?? null;
          set.estimateRequests = row.requests ?? null;
        }
        if (row.payableRevenue !== undefined) {
          set.payableRevenue = row.payableRevenue === null ? null : String(row.payableRevenue);
          set.payableImpressions = row.impressions ?? null;
          set.payableClicks = row.clicks ?? null;
          set.payableState = row.state ?? "OK";
        }
        await db
          .insert(schema.dailyMetrics)
          .values({
            date: row.date,
            networkId: row.networkId,
            format: row.format,
            estimateRevenue: row.estimateRevenue === null || row.estimateRevenue === undefined ? null : String(row.estimateRevenue),
            estimateImpressions: row.estimateRevenue === undefined ? null : (row.impressions ?? null),
            estimateRequests: row.estimateRevenue === undefined ? null : (row.requests ?? null),
            payableRevenue: row.payableRevenue === null || row.payableRevenue === undefined ? null : String(row.payableRevenue),
            payableImpressions: row.payableRevenue === undefined ? null : (row.impressions ?? null),
            payableClicks: row.payableRevenue === undefined ? null : (row.clicks ?? null),
            payableState: row.payableRevenue === undefined ? "OK" : (row.state ?? "OK"),
          })
          .onConflictDoUpdate({
            target: [schema.dailyMetrics.date, schema.dailyMetrics.networkId, schema.dailyMetrics.format],
            set,
          });
        persisted++;
      }
      await db.insert(schema.rawSnapshots).values({ connector: "sync", fromDate: window.from, toDate: window.to, payload: allRows });
      await db.insert(schema.syncRuns).values({
        connector: "sync-all",
        startedAt,
        finishedAt: new Date(),
        ok: true,
        rowsFetched: allRows.length,
      });
    } catch (err) {
      summary.push({ id: "persistence", status: `error: ${(err as Error).message}`, rows: 0 });
    }
  }
  return { ok: summary.some((s) => s.status === "ok"), demo: false, rows: persisted, connectors: summary };
}

/** pg-boss daily job — only starts when a DATABASE_URL exists (prod), never in pure demo. */
export async function startScheduler(): Promise<void> {
  if (!env.DATABASE_URL) {
    console.log("[scheduler] skipped — no DATABASE_URL (demo mode)");
    return;
  }
  try {
    const { PgBoss } = await import("pg-boss");
    const boss = new PgBoss(env.DATABASE_URL);
    await boss.start();
    try {
      await boss.createQueue("sync-daily");
    } catch {
      // already exists — fine
    }
    await boss.schedule("sync-daily", "0 6 * * *", undefined, { tz: "UTC" });
    await boss.work("sync-daily", async () => {
      await runSync();
    });
    console.log("[scheduler] pg-boss daily sync armed (06:00 UTC, 14-day lookback)");
  } catch (err) {
    console.warn("[scheduler] failed to start (non-fatal in demo):", (err as Error).message);
  }
}
