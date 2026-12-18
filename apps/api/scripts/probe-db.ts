import "../src/env.js"; // loads apps/api/.env (DATABASE_URL) as a side effect
import { getDb, schema } from "@safon/db";
import { eq, and } from "drizzle-orm";

const db = getDb();
if (!db) { console.log("no db"); process.exit(1); }
try {
  await db.insert(schema.dailyMetrics).values({
    date: "2026-01-01", networkId: "meta", format: "banner",
    estimateRevenue: "1.230000", estimateImpressions: 10, estimateRequests: null,
    payableRevenue: null, payableImpressions: null, payableClicks: null, payableState: "OK",
  }).onConflictDoUpdate({
    target: [schema.dailyMetrics.date, schema.dailyMetrics.networkId, schema.dailyMetrics.format],
    set: { estimateRevenue: "1.230000" },
  });
  const rows = await db.select().from(schema.dailyMetrics).where(and(eq(schema.dailyMetrics.date, "2026-01-01"), eq(schema.dailyMetrics.networkId, "meta")));
  console.log(`insert ok, rows=${rows.length}, estimate=${rows[0]?.estimateRevenue}`);
  await db.delete(schema.dailyMetrics).where(and(eq(schema.dailyMetrics.date, "2026-01-01"), eq(schema.dailyMetrics.networkId, "meta")));
  console.log("cleanup ok");
} catch (err) {
  const e = err as Error & { cause?: { code?: string; message?: string } };
  console.log(`ERROR message=${e.message.slice(0, 300)}`);
  console.log(`cause code=${e.cause?.code} causeMessage=${e.cause?.message}`);
}
process.exit(0);
