/**
 * LevelPlay Reporting API parameter probe. Prints ONLY statuses, counts,
 * row field names, and API error messages. Never prints the bearer token.
 */
import { addDaysUtc, utcToday } from "@safon/shared";
import { env } from "../src/env.js";

const to = utcToday();
const from = addDaysUtc(to, -2);

const authRes = await fetch("https://platform.ironsrc.com/partners/publisher/auth", {
  headers: { secretkey: env.LEVELPLAY_SECRET_KEY ?? "", refreshToken: env.LEVELPLAY_REFRESH_TOKEN ?? "" },
});
const authText = (await authRes.text()).trim();
let token = authText.replace(/^"|"$/g, "");
try {
  const p: unknown = JSON.parse(authText);
  if (typeof p === "string") token = p;
} catch { /* plain */ }
console.log(`auth: HTTP ${authRes.status} tokenObtained=${token.length > 10} tokenLen=${token.length}`);
if (!token) process.exit(1);

async function variant(label: string, metrics: string, breakdowns: string) {
  const url = new URL("https://platform.ironsrc.com/levelPlay/reporting/v1");
  url.searchParams.set("startDate", from);
  url.searchParams.set("endDate", to);
  url.searchParams.set("metrics", metrics);
  url.searchParams.set("breakdowns", breakdowns);
  url.searchParams.set("resultsPerPage", "5");
  const res = await fetch(url.toString(), { headers: { authorization: `Bearer ${token}` } });
  const text = await res.text();
  let rows: unknown[] = [];
  let total: unknown = null;
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    rows = Array.isArray(j.data) ? j.data : [];
    total = j.totalResults ?? null;
  } catch { /* non-json */ }
  const firstKeys = rows.length > 0 && typeof rows[0] === "object" && rows[0] !== null ? Object.keys(rows[0] as object).join(",") : "none";
  console.log(`\n${label}: HTTP ${res.status} rows=${rows.length} totalResults=${String(total)} firstRowKeys=${firstKeys}`);
  if (res.status !== 200) console.log(`  error: ${text.slice(0, 260)}`);
  else if (rows.length > 0) console.log(`  first row: ${JSON.stringify(rows[0]).slice(0, 260)}`);
}

await variant("A date,adNetwork,adFormat | revenue,impressions", "revenue,impressions", "date,adNetwork,adFormat");
await variant("B date,adNetwork | revenue,impressions,appRequests,clicks", "revenue,impressions,appRequests,clicks", "date,adNetwork");
await variant("C date,adFormat | revenue,impressions,appRequests", "revenue,impressions,appRequests", "date,adFormat");
await variant("D date,adNetwork,adFormat | revenue,impressions,appRequests,clicks", "revenue,impressions,appRequests,clicks", "date,adNetwork,adFormat");
console.log("\nProbe done.");
