/** InMobi 429 diagnosis: prints response HEADERS (rate-limit info) for one report attempt. No credential values printed. */
import { addDaysUtc, utcToday } from "@safon/shared";
import { env } from "../src/env.js";

const to = utcToday();
const from = addDaysUtc(to, -2);

const sres = await fetch("https://api.inmobi.com/v1.0/generatesession/generate", {
  headers: { userName: env.INMOBI_USERNAME ?? "", secretKey: env.INMOBI_API_KEY ?? "" },
});
const sbody = (await sres.json().catch(() => ({}))) as Record<string, unknown>;
const slist = Array.isArray(sbody.respList) ? (sbody.respList as Record<string, unknown>[]) : [];
const sid = typeof slist[0]?.sessionId === "string" ? slist[0].sessionId : null;
console.log(`session HTTP ${sres.status} obtained=${sid !== null}`);
if (!sid) process.exit(0);

for (const url of ["https://api.inmobi.com/v3.0/reporting/publisher.json", "https://api.inmobi.com/v3.0/reporting/publisher"]) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      accountId: env.INMOBI_ACCOUNT_ID,
      secretKey: env.INMOBI_API_KEY ?? "",
      sessionId: sid,
    },
    body: JSON.stringify({ reportRequest: { metrics: ["earnings"], groupBy: ["date"], timeFrame: `${from}:${to}` } }),
  });
  constInterestingHeaders(res.headers);
  const text = await res.text();
  console.log(`${url}: HTTP ${res.status} bodyLen=${text.length} bodyStart=${text.slice(0, 120).replace(/\s+/g, " ")}`);
  await new Promise((r) => setTimeout(r, 5000));
}
function constInterestingHeaders(h: Headers) {
  const interesting = ["retry-after", "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "ratelimit-limit", "ratelimit-remaining", "ratelimit-reset", "content-type", "server"];
  const found = interesting.filter((k) => h.get(k)).map((k) => `${k}=${h.get(k)}`);
  console.log(`  headers: ${found.join(" | ") || "(none interesting)"}`);
}
console.log("Probe done.");
