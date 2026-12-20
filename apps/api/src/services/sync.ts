import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@safon/db";
import { addDaysUtc, rangeBounds, utcToday } from "@safon/shared";
import { env } from "../env.js";
import { levelPlayConnector } from "../connectors/levelplay.js";
import { payableConnectors } from "../connectors/payable.js";
import { fetchGa4Daily, fetchGoogleAdsDaily, ga4Configured, googleAdsConfigured, type SpendRow } from "../connectors/spend.js";
import { CredentialMissingError, PendingConnectorError, type ConnectorRow, type NetworkConnector } from "../connectors/types.js";

/**
 * Daily sync orchestration (invoked by pg-boss at 06:00 UTC and by
 * POST /api/sync/run). Always a rolling 14-day lookback because networks
 * retroactively adjust payable revenue. Every connector attempt is recorded
 * in sync_runs (ok/rows/error) so the dashboard's sync health is auditable.
 * In demo mode this is a no-op that reports the demo dataset as current.
 */
export async function runSync(): Promise<{ ok: boolean; demo: boolean; rows: number; connectors: { id: string; status: string; rows: number }[] }> {
  if (env.DEMO_MODE) {
    return { ok: true, demo: true, rows: 0, connectors: [{ id: "demo", status: "demo dataset active (no live pull)", rows: 0 }] };
  }
  const today = utcToday();
  const window = { from: addDaysUtc(today, -13), to: rangeBounds("7d", today).to };
  const startedAt = new Date();
  const connectors: NetworkConnector[] = [levelPlayConnector, ...payableConnectors];
  const summary: { id: string; status: string; rows: number }[] = [];
  let allRows: ConnectorRow[] = [];

  for (const conn of connectors) {
    const connStart = new Date();
    try {
      const rows = await conn.fetchDaily(window);
      allRows = allRows.concat(rows);
      summary.push({ id: conn.id, status: "ok", rows: rows.length });
      await recordRun(conn.id, connStart, true, rows.length, null);
    } catch (err) {
      const status = err instanceof CredentialMissingError || err instanceof PendingConnectorError ? "pending_credentials" : `error: ${(err as Error).message}`;
      summary.push({ id: conn.id, status, rows: 0 });
      await recordRun(conn.id, connStart, false, 0, status.slice(0, 500));
    }
  }

  // Spend side (Google Ads + GA4) when configured — failures never block revenue sync.
  let spendRows: SpendRow[] = [];
  {
    // Attempt only the spend sources that are actually configured, so an
    // unconfigured source doesn't record a misleading pending/error run.
    const spendSources = [
      ...(googleAdsConfigured() ? [["google_ads", fetchGoogleAdsDaily] as const] : []),
      ...(ga4Configured() ? [["ga4", fetchGa4Daily] as const] : []),
    ];
    for (const [id, fn] of spendSources) {
      const connStart = new Date();
      try {
        const rows = await fn(window);
        spendRows = spendRows.concat(rows);
        summary.push({ id, status: "ok", rows: rows.length });
        await recordRun(id, connStart, true, rows.length, null);
      } catch (err) {
        const status = err instanceof CredentialMissingError ? "pending_credentials" : `error: ${(err as Error).message}`;
        summary.push({ id, status, rows: 0 });
        await recordRun(id, connStart, false, 0, status.slice(0, 500));
      }
    }
  }

  // Persist revenue rows: UPSERT per (date, app, network, format), merging
  // ledgers so an estimate row never overwrites payable truth and vice-versa.
  const db = getDb();
  let persisted = 0;
  if (db && allRows.length > 0) {
    try {
      for (const row of allRows) {
        const appId = row.appId ?? env.APP_ID;
        const set: Partial<typeof schema.dailyMetrics.$inferInsert> = { sourceUpdatedAt: new Date() };
        if (row.estimateRevenue !== undefined) {
          set.estimateRevenue = row.estimateRevenue === null ? null : String(row.estimateRevenue);
          set.estimateImpressions = row.impressions ?? null;
          set.estimateRequests = row.requests ?? null;
        }
        if (row.payableRevenue !== undefined) {
          set.payableRevenue = row.payableRevenue === null ? null : String(row.payableRevenue);
          set.payableImpressions = row.impressions ?? null;
          set.payableRequests = row.requests ?? null;
          set.payableClicks = row.clicks ?? null;
          set.filledRequests = row.filledRequests ?? null;
          set.showRate = row.showRatePct === null || row.showRatePct === undefined ? null : String(row.showRatePct);
          set.payableState = row.state ?? "OK";
        }
        await db
          .insert(schema.dailyMetrics)
          .values({
            date: row.date,
            appId,
            networkId: row.networkId,
            format: row.format,
            estimateRevenue: row.estimateRevenue === null || row.estimateRevenue === undefined ? null : String(row.estimateRevenue),
            estimateImpressions: row.estimateRevenue === undefined ? null : (row.impressions ?? null),
            estimateRequests: row.estimateRevenue === undefined ? null : (row.requests ?? null),
            payableRevenue: row.payableRevenue === null || row.payableRevenue === undefined ? null : String(row.payableRevenue),
            payableImpressions: row.payableRevenue === undefined ? null : (row.impressions ?? null),
            payableRequests: row.payableRevenue === undefined ? null : (row.requests ?? null),
            payableClicks: row.payableRevenue === undefined ? null : (row.clicks ?? null),
            filledRequests: row.payableRevenue === undefined ? null : (row.filledRequests ?? null),
            showRate: row.payableRevenue === undefined || row.showRatePct == null ? null : String(row.showRatePct),
            payableState: row.payableRevenue === undefined ? "OK" : (row.state ?? "OK"),
          })
          .onConflictDoUpdate({
            target: [schema.dailyMetrics.date, schema.dailyMetrics.appId, schema.dailyMetrics.networkId, schema.dailyMetrics.format],
            set,
          });
        persisted++;
      }
      await db.insert(schema.rawSnapshots).values({ connector: "sync-all", fromDate: window.from, toDate: window.to, payload: { revenue: allRows, spend: spendRows } });
    } catch (err) {
      summary.push({ id: "persistence", status: `error: ${(err as Error).message}`, rows: 0 });
    }
  }

  if (db && spendRows.length > 0) {
    try {
      for (const r of spendRows) {
        await db
          .insert(schema.spendDaily)
          .values({
            date: r.date, appId: r.appId, source: r.source,
            cost: r.cost === null ? null : String(r.cost),
            impressions: r.impressions, clicks: r.clicks, conversions: r.conversions, users: r.users,
          })
          .onConflictDoUpdate({
            target: [schema.spendDaily.date, schema.spendDaily.appId, schema.spendDaily.source],
            set: {
              cost: r.cost === null ? null : String(r.cost),
              impressions: r.impressions, clicks: r.clicks, conversions: r.conversions, users: r.users,
              updatedAt: new Date(),
            },
          });
      }
    } catch (err) {
      summary.push({ id: "spend-persistence", status: `error: ${(err as Error).message}`, rows: 0 });
    }
  }

  void startedAt;
  return { ok: summary.some((s) => s.status === "ok"), demo: false, rows: persisted, connectors: summary };
}

async function recordRun(connector: string, startedAt: Date, ok: boolean, rowsFetched: number, error: string | null): Promise<void> {
  try {
    const db = getDb();
    if (!db) return;
    await db.insert(schema.syncRuns).values({ connector, startedAt, finishedAt: new Date(), ok, rowsFetched, error });
  } catch {
    // sync_runs is best-effort telemetry; never fail the sync because of it.
  }
}

/** Latest successful run across all connectors, or null if none recorded. */
async function latestSuccessfulSyncAt(): Promise<Date | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select({ startedAt: schema.syncRuns.startedAt })
    .from(schema.syncRuns)
    .where(eq(schema.syncRuns.ok, true))
    .orderBy(desc(schema.syncRuns.startedAt))
    .limit(1);
  return row?.startedAt ?? null;
}

/**
 * pg-boss daily job — only starts when a DATABASE_URL exists (prod), never in pure demo.
 * Startup is resilient: if Postgres isn't up yet when the API boots, retry instead of
 * silently never scheduling (the Dec-20 miss: API started before the DB container).
 * Also catches up missed runs: if the last success is older than the 26h staleness
 * alert threshold, sync immediately instead of waiting for the next 06:00 UTC tick.
 */
export async function startScheduler(): Promise<void> {
  if (!env.DATABASE_URL) {
    console.log("[scheduler] skipped — no DATABASE_URL (demo mode)");
    return;
  }
  try {
    const { PgBoss } = await import("pg-boss");
    let boss: InstanceType<typeof PgBoss> | null = null;
    for (let attempt = 1; attempt <= 30 && !boss; attempt++) {
      try {
        const candidate = new PgBoss(env.DATABASE_URL);
        await candidate.start();
        boss = candidate;
      } catch (err) {
        if (attempt === 30) throw err;
        if (attempt === 1) console.warn("[scheduler] database not ready — retrying every 10s:", (err as Error).message);
        await new Promise((r) => setTimeout(r, 10_000));
      }
    }
    if (!boss) return;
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
    const lastOk = await latestSuccessfulSyncAt().catch(() => null);
    if (!lastOk || Date.now() - lastOk.getTime() > 26 * 60 * 60 * 1000) {
      console.log(`[scheduler] catch-up sync triggered (last success ${lastOk ? lastOk.toISOString() : "never"})`);
      void runSync()
        .then((r) => console.log(`[scheduler] catch-up sync done: ok=${r.ok} rows=${r.rows}`))
        .catch((err) => console.warn("[scheduler] catch-up sync failed:", (err as Error).message));
    }
  } catch (err) {
    console.warn("[scheduler] failed to start after retries:", (err as Error).message);
  }
}
