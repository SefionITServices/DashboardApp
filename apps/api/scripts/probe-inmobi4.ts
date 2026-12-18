/**
 * InMobi minimal report probe. Prints ONLY statuses + error codes + row counts.
 * Never prints session tokens or credentials.
 */
import { addDaysUtc, utcToday } from "@safon/shared";
import { env } from "../src/env.js";

const to = utcToday();
const from = addDaysUtc(to, -6);

const sres = await fetch("https://api.inmobi.com/v1.0/generatesession/generate", {
  headers: { userName: env.INMOBI_USERNAME ?? "", secretKey: env.INMOBI_API_KEY ?? "" },
});
const sbody = (await sres.json().catch(() => ({}))) as Record<string, unknown>;
const slist = Array.isArray(sbody.respList) ? (sbody.respList as Record<string, unknown>[]) : [];
const sid = typeof slist[0]?.sessionId === "string" ? slist[0].sessionId : null;
console.log(`session: HTTP ${sres.status} obtained=${sid !== null} errors=${JSON.stringify(sbody.errorList ?? []).slice(0, 160)}`);
if (!sid) process.exit(0);

async function report(label: string, reportRequest: unknown) {
  const res = await fetch("https://api.inmobi.com/v3.0/reporting/publisher.json", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      accountId: env.INMOBI_ACCOUNT_ID,
      secretKey: env.INMOBI_API_KEY ?? "",
      sessionId: sid!,
    },
    body: JSON.stringify({ reportRequest }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const rows = Array.isArray(body.respList) ? body.respList : [];
  console.log(`${label}: HTTP ${res.status} rows=${rows.length} errors=${JSON.stringify(body.errorList ?? []).slice(0, 200)}`);
  if (rows.length > 0) {
    const r0 = rows[0] as Record<string, unknown>;
    console.log(`  first row keys=${Object.keys(r0).join(",")}`);
  }
  await new Promise((r) => setTimeout(r, 3000));
}

await report("minimal earnings by date", { metrics: ["earnings"], groupBy: ["date"], timeFrame: `${from}:${to}` });
await report("full metrics + adUnitType groupBy", {
  metrics: ["earnings", "adImpressions", "adRequests", "clicks"],
  groupBy: ["date", "adUnitType"],
  timeFrame: `${from}:${to}`,
});
console.log("Probe done.");
