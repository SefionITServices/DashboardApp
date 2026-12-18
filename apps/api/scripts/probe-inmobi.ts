/**
 * InMobi auth variant probe. Prints ONLY HTTP statuses and API error
 * codes/messages — never credential values, never session IDs.
 */
import { addDaysUtc, utcToday } from "@safon/shared";
import { env } from "../src/env.js";

const to = utcToday();
const from = addDaysUtc(to, -6);
const headersBase: Record<string, string> = {
  "content-type": "application/json",
  accept: "application/json",
  accountId: env.INMOBI_ACCOUNT_ID,
  secretKey: env.INMOBI_API_KEY ?? "",
};
const body = JSON.stringify({
  reportRequest: {
    metrics: ["earnings", "adImpressions", "adRequests", "clicks"],
    groupBy: ["date", "adUnitType"],
    timeFrame: `${from}:${to}`,
  },
});

async function attempt(label: string, headers: Record<string, string>) {
  const res = await fetch("https://api.inmobi.com/v3.0/reporting/publisher.json", { method: "POST", headers, body });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const list = Array.isArray(json.respList) ? json.respList : [];
  const errs = Array.isArray(json.errorList) ? json.errorList : [];
  console.log(`${label}: HTTP ${res.status} rows=${list.length} errors=${JSON.stringify(errs).slice(0, 220)}`);
  if (list.length > 0) {
    const first = list[0] as Record<string, unknown>;
    const total = list.reduce((s, r) => s + (typeof (r as Record<string, unknown>).earnings === "number" ? ((r as Record<string, unknown>).earnings as number) : 0), 0);
    console.log(`  first row keys=${Object.keys(first).join(",")} totalEarnings=$${total.toFixed(2)}`);
  }
}

console.log(`Window ${from} -> ${to}`);
await attempt("A accountId+secretKey only", headersBase);
if (env.INMOBI_USERNAME) {
  const sres = await fetch("https://api.inmobi.com/v1.0/generatesession/generate", {
    headers: { userName: env.INMOBI_USERNAME, secretKey: env.INMOBI_API_KEY ?? "" },
  });
  const sjson = (await sres.json().catch(() => ({}))) as Record<string, unknown>;
  const slist = Array.isArray(sjson.respList) ? (sjson.respList as Record<string, unknown>[]) : [];
  const sid = typeof slist[0]?.sessionId === "string" ? (slist[0].sessionId as string) : null;
  console.log(`session generate: HTTP ${sres.status} sessionObtained=${sid !== null} errors=${JSON.stringify(sjson.errorList ?? []).slice(0, 220)}`);
  if (sid) {
    await attempt("B with sessionId", { ...headersBase, sessionId: sid });
  }
}
console.log("Probe done.");
