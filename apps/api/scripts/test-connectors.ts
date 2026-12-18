/**
 * Live connector probe: calls every connector for the last 7 UTC days and
 * prints ONLY aggregates (row counts + USD sums per network). No credential
 * values are ever printed. Run: pnpm --filter @safon/api exec tsx scripts/test-connectors.ts
 */
import { addDaysUtc, utcToday, type NetworkId } from "@safon/shared";
import { env } from "../src/env.js";
import { levelPlayConnector } from "../src/connectors/levelplay.js";
import { payableConnectors } from "../src/connectors/payable.js";
import { CredentialMissingError } from "../src/connectors/types.js";

const to = utcToday();
const from = addDaysUtc(to, -6);
console.log(`Window: ${from} -> ${to} (UTC) · DEMO_MODE=${env.DEMO_MODE}`);

for (const conn of [levelPlayConnector, ...payableConnectors]) {
  try {
    const rows = await conn.fetchDaily({ from, to });
    const sums = new Map<NetworkId, { est: number; pay: number; n: number }>();
    for (const r of rows) {
      const s = sums.get(r.networkId) ?? { est: 0, pay: 0, n: 0 };
      s.est += r.estimateRevenue ?? 0;
      s.pay += r.payableRevenue ?? 0;
      s.n++;
      sums.set(r.networkId, s);
    }
    const parts = [...sums.entries()].map(([id, s]) => `${id}: rows=${s.n} est=$${s.est.toFixed(2)} pay=$${s.pay.toFixed(2)}`);
    console.log(`\n[${conn.id}] OK rows=${rows.length}`);
    for (const p of parts) console.log(`  ${p}`);
    if (rows.length > 0) {
      const first = rows[0]!;
      console.log(`  first row: date=${first.date} network=${first.networkId} format=${first.format}`);
    }
  } catch (err) {
    if (err instanceof CredentialMissingError) {
      console.log(`\n[${conn.id}] PENDING_CREDENTIALS (key not set)`);
    } else {
      console.log(`\n[${conn.id}] ERROR ${(err as Error).message}`);
    }
  }
}
console.log("\nDone.");
