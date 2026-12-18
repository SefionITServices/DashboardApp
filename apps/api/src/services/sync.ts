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
  // TODO(v2): UPSERT allRows into daily_metrics + raw_snapshots via @safon/db,
  // merging ledgers per (date, network, format) so estimates never overwrite payable.
  void allRows;
  return { ok: summary.some((s) => s.status === "ok"), demo: false, rows: allRows.length, connectors: summary };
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
    await boss.schedule("sync-daily", "0 6 * * *", undefined, { tz: "UTC" });
    await boss.work("sync-daily", async () => {
      await runSync();
    });
    console.log("[scheduler] pg-boss daily sync armed (06:00 UTC, 14-day lookback)");
  } catch (err) {
    console.warn("[scheduler] failed to start (non-fatal in demo):", (err as Error).message);
  }
}
