/** InMobi final probe: verify session accountId matches env, then report on non-.json endpoint (14d, impressions+earnings). Prints only aggregates/keys. */
import { addDaysUtc, utcToday } from "@safon/shared";
import { env } from "../src/env.js";

const to = utcToday();
const from = addDaysUtc(to, -13);

const sres = await fetch("https://api.inmobi.com/v1.0/generatesession/generate", {
  headers: { userName: env.INMOBI_USERNAME ?? "", secretKey: env.INMOBI_API_KEY ?? "" },
});
const sbody = (await sres.json().catch(() => ({}))) as Record<string, unknown>;
const slist = Array.isArray(sbody.respList) ? (sbody.respList as Record<string, unknown>[]) : [];
const first = slist[0] ?? {};
const sid = typeof first.sessionId === "string" ? first.sessionId : null;
console.log(`session HTTP ${sres.status} obtained=${sid !== null} sessionAccountMatchesEnv=${String(first.accountId) === env.INMOBI_ACCOUNT_ID}`);
if (!sid) process.exit(0);

for (const [label, reportRequest] of [
  ["earnings+impressions by date (14d)", { metrics: ["earnings", "adImpressions", "adRequests"], groupBy: ["date"], timeFrame: `${from}:${to}` }],
  ["earnings by date+adUnitType (14d)", { metrics: ["earnings", "adImpressions", "adRequests", "clicks"], groupBy: ["date", "adUnitType"], timeFrame: `${from}:${to}` }],
] as const) {
  const res = await fetch("https://api.inmobi.com/v3.0/reporting/publisher", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      accountId: env.INMOBI_ACCOUNT_ID,
      secretKey: env.INMOBI_API_KEY ?? "",
      sessionId: sid,
    },
    body: JSON.stringify({ reportRequest }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const rows = Array.isArray(body.respList) ? (body.respList as Record<string, unknown>[]) : [];
  const earn = rows.reduce((s, r) => s + (typeof r.earnings === "number" ? r.earnings : 0), 0);
  const imp = rows.reduce((s, r) => s + (typeof r.adImpressions === "number" ? r.adImpressions : 0), 0);
  console.log(`${label}: HTTP ${res.status} rows=${rows.length} totalEarnings=$${earn.toFixed(2)} totalImpressions=${imp} errors=${JSON.stringify(body.errorList ?? []).slice(0, 160)}`);
  if (rows.length > 0) console.log(`  first keys=${Object.keys(rows[0]!).join(",")} first=${JSON.stringify(rows[0]).slice(0, 180)}`);
  await new Promise((r) => setTimeout(r, 3000));
}
console.log("Probe done.");
