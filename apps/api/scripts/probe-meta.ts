/**
 * Meta Audience Network Reporting API v2 probe (adnetworkanalytics).
 * Prints ONLY statuses, counts, time ranges, and error messages.
 * The access token is sent as a query param and never printed.
 */
import { addDaysUtc, utcToday } from "@safon/shared";
import { env } from "../src/env.js";

const to = utcToday();
const from = addDaysUtc(to, -6); // v2 sync requests allow max 8 days
const token = env.META_SYSTEM_USER_TOKEN ?? "";
console.log(`tokenPresent=${token.length > 10} window=${from} -> ${to}`);

async function probe(label: string, id: string, breakdowns?: string) {
  const url = new URL(`https://graph.facebook.com/v21.0/${id}/adnetworkanalytics`);
  url.searchParams.set("metrics", JSON.stringify(["fb_ad_network_revenue", "fb_ad_network_imp", "fb_ad_network_request", "fb_ad_network_click"]));
  url.searchParams.set("aggregation_period", "day");
  url.searchParams.set("since", from);
  url.searchParams.set("until", to);
  url.searchParams.set("limit", "50");
  if (breakdowns) url.searchParams.set("breakdowns", breakdowns);
  url.searchParams.set("access_token", token);
  const res = await fetch(url.toString());
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const err = body.error as Record<string, unknown> | undefined;
  const data = Array.isArray(body.data) ? (body.data as Record<string, unknown>[]) : [];
  const first = data[0];
  const results = first && Array.isArray(first.results) ? (first.results as Record<string, unknown>[]) : [];
  const omitted = first && Array.isArray(first.omitted_results) ? (first.omitted_results as unknown[]) : [];
  const times = results.map((r) => String(r.time ?? "")).sort();
  console.log(`\n${label}: HTTP ${res.status} results=${results.length} omitted=${omitted.length} timeRange=${times[0] ?? "-"}..${times[times.length - 1] ?? "-"}`);
  if (err) console.log(`  error code=${String(err.code)} type=${String(err.type)} message=${String(err.message).slice(0, 200)}`);
  if (results.length > 0) {
    const r = results[0]!;
    console.log(`  first: time=${String(r.time)} metric=${String(r.metric)} value=${String(r.value)} breakdowns=${JSON.stringify(r.breakdowns ?? []).slice(0, 160)}`);
  }
}

await probe("property + placement_name", env.META_PROPERTY_ID, JSON.stringify(["placement_name"]));
await probe("property + no breakdowns", env.META_PROPERTY_ID);
await probe("business + no breakdowns", process.env.META_BUSINESS_ID ?? "2656731658123064");
console.log("\nProbe done.");
