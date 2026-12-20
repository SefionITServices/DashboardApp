import { env } from "../env.js";
import { CredentialMissingError, PendingConnectorError, asRows, fetchJsonRetry, num, str, type ConnectorRow, type FetchWindow, type NetworkConnector } from "./types.js";
import type { AdFormat } from "@safon/shared";

/**
 * Payable-truth connectors (v2). Each is env-gated: without its key it
 * throws CredentialMissingError and the dashboard shows PENDING_CREDENTIALS
 * instead of inventing numbers. Verify response field names against each
 * network's current docs before go-live (parsing here is defensive).
 */

const FORMAT_MAP: Record<string, AdFormat> = {
  banner: "banner", interstitial: "interstitial", rewarded: "rewarded", native: "native",
};
function fmtOf(r: Record<string, unknown>): AdFormat {
  const f = (str(r.format) ?? str(r.placementType) ?? str(r.adType) ?? "").toLowerCase();
  return FORMAT_MAP[f] ?? "interstitial";
}

function metaFormat(placementName: string): AdFormat {
  const p = placementName.toLowerCase();
  if (p.includes("reward")) return "rewarded";
  if (p.includes("banner")) return "banner";
  if (p.includes("native")) return "native";
  return "interstitial"; // includes interstitial placements + unlabelled fallbacks
}

/**
 * Meta Audience Network Reporting API v2 (`adnetworkanalytics`, verified live
 * 2026-12-18): GET /{property_id}/adnetworkanalytics with day aggregation,
 * placement_name breakdown (names like "Banner #1" carry the format).
 * Constraints: max ~8 days per sync request (we chunk 7), dates are Pacific
 * (result times are 07:00/08:00 UTC = midnight Pacific, so the date part is
 * the Pacific day), and low-volume revenue lands in `omitted_results`
 * instead of `results` — those become THRESHOLD_SUPPRESSED rows, never $0.
 */
export const metaConnector: NetworkConnector = {
  id: "meta",
  label: "Meta Audience Network (payable)",
  async fetchDaily({ from, to }: FetchWindow): Promise<ConnectorRow[]> {
    if (!env.META_SYSTEM_USER_TOKEN) throw new CredentialMissingError("meta", "missing Meta Access Token (Settings → API Keys)");
    const grouped = new Map<string, ConnectorRow>();
    const ensure = (date: string, format: AdFormat): ConnectorRow => {
      const k = `${date}|${format}`;
      let row = grouped.get(k);
      if (!row) {
        row = { date, appId: env.APP_ID, networkId: "meta", format, payableRevenue: null, impressions: null, requests: null, clicks: null, filledRequests: null, showRatePct: null };
        grouped.set(k, row);
      }
      return row;
    };
    const addDays = (d: string, n: number): string => {
      const x = new Date(`${d}T00:00:00Z`);
      x.setUTCDate(x.getUTCDate() + n);
      return x.toISOString().slice(0, 10);
    };

    let cursor = from;
    const endExclusive = addDays(to, 1); // `until` behaves exclusive for day aggregation
    while (cursor < endExclusive) {
      const chunkUntil = addDays(cursor, 7) < endExclusive ? addDays(cursor, 7) : endExclusive;
      let pageUrl: string | null = null;
      {
        const url = new URL(`https://graph.facebook.com/v21.0/${env.META_PROPERTY_ID}/adnetworkanalytics`);
        url.searchParams.set("metrics", JSON.stringify(["fb_ad_network_revenue", "fb_ad_network_imp", "fb_ad_network_request", "fb_ad_network_click", "fb_ad_network_filled_request", "fb_ad_network_show_rate"]));
        url.searchParams.set("breakdowns", JSON.stringify(["placement_name"]));
        url.searchParams.set("aggregation_period", "day");
        url.searchParams.set("since", cursor);
        url.searchParams.set("until", chunkUntil);
        url.searchParams.set("limit", "2000");
        url.searchParams.set("access_token", env.META_SYSTEM_USER_TOKEN);
        pageUrl = url.toString();
      }
      for (let page = 0; page < 10 && pageUrl; page++) {
        const body = (await fetchJsonRetry(pageUrl, {})) as Record<string, unknown>;
        const graphError = body.error as Record<string, unknown> | undefined;
        if (graphError) throw new Error(`meta: ${String(graphError.message)} (code ${String(graphError.code)})`);
        const data = Array.isArray(body.data) ? (body.data as Record<string, unknown>[]) : [];
        const block = data[0] ?? {};
        const results = Array.isArray(block.results) ? (block.results as Record<string, unknown>[]) : [];
        const omitted = Array.isArray(block.omitted_results) ? (block.omitted_results as Record<string, unknown>[]) : [];
        const parseEntry = (e: Record<string, unknown>): { date: string; format: AdFormat } | null => {
          const time = str(e.time);
          if (!time) return null;
          const bds = Array.isArray(e.breakdowns) ? (e.breakdowns as Record<string, unknown>[]) : [];
          const placement = bds.find((b) => b.key === "placement_name");
          return { date: time.slice(0, 10), format: metaFormat(str(placement?.value) ?? "") };
        };
        for (const e of results) {
          const parsed = parseEntry(e);
          if (!parsed) continue;
          const row = ensure(parsed.date, parsed.format);
          const v = num(e.value); // Meta sends numeric strings ("1200", "21.21")
          switch (String(e.metric)) {
            case "fb_ad_network_revenue": row.payableRevenue = (row.payableRevenue ?? 0) + (v ?? 0); break;
            case "fb_ad_network_imp": row.impressions = (row.impressions ?? 0) + (v ?? 0); break;
            case "fb_ad_network_request": row.requests = (row.requests ?? 0) + (v ?? 0); break;
            case "fb_ad_network_click": row.clicks = (row.clicks ?? 0) + (v ?? 0); break;
            case "fb_ad_network_filled_request": row.filledRequests = (row.filledRequests ?? 0) + (v ?? 0); break;
            case "fb_ad_network_show_rate":
              // Reported as a fraction (0-1) or percent depending on endpoint version — normalize to percent.
              if (v !== null) row.showRatePct = v <= 1 ? v * 100 : v;
              break;
          }
        }
        for (const e of omitted) {
          if (String(e.metric) !== "fb_ad_network_revenue") continue;
          const parsed = parseEntry(e);
          if (!parsed) continue;
          const row = ensure(parsed.date, parsed.format);
          if (row.payableRevenue === null) row.state = "THRESHOLD_SUPPRESSED";
        }
        const paging = body.paging as Record<string, unknown> | undefined;
        const next = str(paging?.next);
        pageUrl = next && next.includes("adnetworkanalytics") ? next : null;
      }
      cursor = chunkUntil;
    }
    return [...grouped.values()];
  },
};

export const unityConnector: NetworkConnector = {
  id: "unity_ads",
  label: "Unity Ads (payable)",
  async fetchDaily({ from, to }: FetchWindow): Promise<ConnectorRow[]> {
    if (!env.UNITY_API_KEY) throw new CredentialMissingError("unity_ads", "missing Unity Ads API Key (Settings → API Keys)");
    const url = new URL(`https://monetization.api.unity.com/stats/v1/operate/organizations/${env.UNITY_ORG_ID}`);
    url.searchParams.set("startDate", from);
    url.searchParams.set("endDate", to);
    url.searchParams.set("metrics", "revenue_sum,view_count,adrequest_count");
    url.searchParams.set("groupBy", "placement");
    url.searchParams.set("format", "json");
    const body = await fetchJsonRetry(url.toString(), { headers: { authorization: `Bearer ${env.UNITY_API_KEY}` } });
    return asRows(body).flatMap((r) => {
      const date = str(r.date ?? r.day);
      if (!date) return [];
      return [{
        date: date.slice(0, 10), networkId: "unity_ads" as const, format: fmtOf(r),
        payableRevenue: num(r.revenue_sum ?? r.revenue),
        impressions: num(r.view_count ?? r.impressions), requests: num(r.adrequest_count ?? r.requests),
      }];
    });
  },
};

let inmobiSession: { id: string; expiresAt: number } | null = null;

export function resetInMobiSession(): void {
  inmobiSession = null;
}

/** InMobi sessions last 8h (docs): cache 7h, then regenerate. */
async function inmobiSessionId(): Promise<string> {
  if (inmobiSession && inmobiSession.expiresAt > Date.now() + 60_000) return inmobiSession.id;
  if (!env.INMOBI_USERNAME) throw new Error("inmobi: INMOBI_USERNAME (account email) not set in .env");
  const body = await fetchJsonRetry("https://api.inmobi.com/v1.0/generatesession/generate", {
    method: "GET",
    headers: { userName: env.INMOBI_USERNAME, secretKey: env.INMOBI_API_KEY ?? "" },
  });
  const list = asRows(body);
  const sessionId = str(list[0]?.sessionId);
  if (!sessionId) {
    const errs = (body as Record<string, unknown>).errorList;
    throw new Error(`inmobi: session generation failed: ${JSON.stringify(errs ?? []).slice(0, 200)}`);
  }
  inmobiSession = { id: sessionId, expiresAt: Date.now() + 7 * 60 * 60 * 1000 };
  return sessionId;
}

function inmobiFormat(r: Record<string, unknown>): AdFormat {
  const t = (str(r.adUnitType) ?? "").toLowerCase();
  if (t.includes("reward")) return "rewarded";
  if (t.includes("banner")) return "banner";
  if (t.includes("native")) return "native";
  return "interstitial"; // includes interstitial + video variants
}

export const inmobiConnector: NetworkConnector = {
  id: "inmobi",
  label: "InMobi (payable)",
  async fetchDaily({ from, to }: FetchWindow): Promise<ConnectorRow[]> {
    // Real API (verified 2026-12-18): POST /v3.0/reporting/publisher.json with
    // accountId + secretKey + sessionId headers; body reportRequest envelope;
    // all timestamps GMT. Response rows live under `respList`.
    if (!env.INMOBI_API_KEY) throw new CredentialMissingError("inmobi", "missing InMobi Reporting API Key (Settings → API Keys)");
    const sessionId = await inmobiSessionId();
    // NOTE: the .json variant returns hollow 429s on this account (verified
    // 2026-12-18, quota remaining 1499/1500); the canonical URL without .json
    // returns 200. Session header auth is identical.
    const body = await fetchJsonRetry("https://api.inmobi.com/v3.0/reporting/publisher", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        accountId: env.INMOBI_ACCOUNT_ID,
        secretKey: env.INMOBI_API_KEY,
        sessionId,
      },
      body: JSON.stringify({
        reportRequest: {
          metrics: ["earnings", "adImpressions", "adRequests", "clicks"],
          groupBy: ["date", "adUnitType"],
          timeFrame: `${from}:${to}`,
        },
      }),
    });
    const errorList = (body as Record<string, unknown>).errorList;
    if (Array.isArray(errorList) && errorList.length > 0) {
      throw new Error(`inmobi: ${JSON.stringify(errorList).slice(0, 200)}`);
    }
    const respList = asRows(body);
    return respList.flatMap((r) => {
      const date = str(r.date ?? r.day);
      if (!date) return [];
      return [{
        date: date.slice(0, 10), networkId: "inmobi" as const, format: inmobiFormat(r),
        payableRevenue: num(r.earnings ?? r.revenue),
        impressions: num(r.adImpressions ?? r.impressions), requests: num(r.adRequests ?? r.requests), clicks: num(r.clicks),
      }];
    });
  },
};

export const liftoffConnector: NetworkConnector = {
  id: "liftoff",
  label: "Liftoff (payable)",
  async fetchDaily(_w: FetchWindow): Promise<ConnectorRow[]> {
    // Publisher (Monetize) reporting endpoint mapping is not implemented yet (v3):
    // a Reporting API Key alone does not enable sync — the publisher API contract
    // (endpoint + auth: Reporting API Key/ID + Secret Token) must be verified with
    // Liftoff first. Classify as pending, not a sync failure.
    if (!env.LIFTOFF_REPORTING_API_KEY) throw new CredentialMissingError("liftoff", "missing Liftoff Reporting API Key (Settings → API Keys)");
    throw new PendingConnectorError("liftoff", "Reporting API Key saved, but the Liftoff publisher connector is not implemented yet (v3) — endpoint mapping awaiting verification with Liftoff support");
  },
};

export const payableConnectors: NetworkConnector[] = [metaConnector, unityConnector, inmobiConnector, liftoffConnector];
