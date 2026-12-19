/** InMobi account-total probe (30d, no groupBy). Aggregates only. */
import { addDaysUtc, utcToday } from "@safon/shared";
import { env } from "../src/env.js";

const to = utcToday();
const from = addDaysUtc(to, -29);

const sres = await fetch("https://api.inmobi.com/v1.0/generatesession/generate", {
  headers: { userName: env.INMOBI_USERNAME ?? "", secretKey: env.INMOBI_API_KEY ?? "" },
});
const sbody = (await sres.json().catch(() => ({}))) as Record<string, unknown>;
const slist = Array.isArray(sbody.respList) ? (sbody.respList as Record<string, unknown>[]) : [];
const sid = typeof slist[0]?.sessionId === "string" ? slist[0].sessionId : null;
console.log(`session HTTP ${sres.status} obtained=${sid !== null}`);
if (!sid) process.exit(0);

const res = await fetch("https://api.inmobi.com/v3.0/reporting/publisher", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    accept: "application/json",
    accountId: env.INMOBI_ACCOUNT_ID,
    secretKey: env.INMOBI_API_KEY ?? "",
    sessionId: sid,
  },
  body: JSON.stringify({
    reportRequest: {
      metrics: ["earnings", "adImpressions", "adRequests", "clicks"],
      timeFrame: `${from}:${to}`,
    },
  }),
});
const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
const rows = Array.isArray(body.respList) ? (body.respList as Record<string, unknown>[]) : [];
console.log(`account total 30d (${from}:${to}): HTTP ${res.status} rows=${rows.length} errors=${JSON.stringify(body.errorList ?? []).slice(0, 160)}`);
for (const r of rows) console.log(`  row keys=${Object.keys(r).join(",")} earnings=${String(r.earnings)} impressions=${String(r.adImpressions)} requests=${String(r.adRequests)}`);
console.log("Probe done.");
