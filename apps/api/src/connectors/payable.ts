import { env } from "../env.js";
import { CredentialMissingError, asRows, fetchJsonRetry, num, str, type ConnectorRow, type FetchWindow, type NetworkConnector } from "./types.js";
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

export const metaConnector: NetworkConnector = {
  id: "meta",
  label: "Meta Audience Network (payable)",
  async fetchDaily({ from, to }: FetchWindow): Promise<ConnectorRow[]> {
    // Business System User token — avoids the 60-day expiry of user tokens.
    if (!env.META_SYSTEM_USER_TOKEN) throw new CredentialMissingError("meta");
    const url = new URL(`https://graph.facebook.com/v21.0/${env.META_PROPERTY_ID}/audience_network_insights`);
    url.searchParams.set("since", from);
    url.searchParams.set("until", to);
    url.searchParams.set("metrics", "revenue,impressions,requests,clicks,fill_rate,show_rate");
    url.searchParams.set("access_token", env.META_SYSTEM_USER_TOKEN);
    const body = await fetchJsonRetry(url.toString(), {});
    const rows: ConnectorRow[] = [];
    for (const r of asRows(body)) {
      const date = str(r.date ?? r.time_start);
      if (!date) continue;
      const revenue = num(r.revenue);
      rows.push({
        date: date.slice(0, 10), networkId: "meta", format: fmtOf(r),
        // Meta suppresses rows at very low volume — an absent date stays absent (null), never $0.
        payableRevenue: revenue,
        impressions: num(r.impressions), requests: num(r.requests), clicks: num(r.clicks),
      });
    }
    return rows;
  },
};

export const unityConnector: NetworkConnector = {
  id: "unity_ads",
  label: "Unity Ads (payable)",
  async fetchDaily({ from, to }: FetchWindow): Promise<ConnectorRow[]> {
    if (!env.UNITY_API_KEY) throw new CredentialMissingError("unity_ads");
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

export const inmobiConnector: NetworkConnector = {
  id: "inmobi",
  label: "InMobi (payable)",
  async fetchDaily({ from, to }: FetchWindow): Promise<ConnectorRow[]> {
    if (!env.INMOBI_API_KEY) throw new CredentialMissingError("inmobi");
    const url = new URL("https://api.inmobi.com/v3.0/reporting/publisher");
    url.searchParams.set("from", from);
    url.searchParams.set("to", to);
    url.searchParams.set("metrics", "earnings,adImpressions,adRequests,clicks");
    const body = await fetchJsonRetry(url.toString(), { headers: { secretKey: env.INMOBI_API_KEY } });
    return asRows(body).flatMap((r) => {
      const date = str(r.date ?? r.day);
      if (!date) return [];
      return [{
        date: date.slice(0, 10), networkId: "inmobi" as const, format: fmtOf(r),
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
    // Blocked until Liftoff issues the Reporting API Key (requested 2026-12-06).
    if (!env.LIFTOFF_REPORTING_API_KEY) throw new CredentialMissingError("liftoff");
    throw new Error("liftoff: connector endpoint mapping pending API key issuance — see MASTER_PLAN phase v3");
  },
};

export const payableConnectors: NetworkConnector[] = [metaConnector, unityConnector, inmobiConnector, liftoffConnector];
