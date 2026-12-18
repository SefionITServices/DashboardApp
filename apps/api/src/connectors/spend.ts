import { env } from "../env.js";
import { CredentialMissingError, asRows, fetchJsonRetry, num, str, type FetchWindow } from "./types.js";

/**
 * Spend-side connectors (env-gated). Without Google credentials these throw
 * CredentialMissingError and the dashboard shows "not connected" — never
 * invented numbers.
 *
 * Google Ads: GAQL via googleAds:search (v17). Requires an approved
 * developer token + OAuth refresh token with the adwords scope.
 * GA4: Data API runReport (sessions/totalUsers by date). Requires OAuth
 * refresh token with analytics.readonly scope.
 */
export interface SpendRow {
  date: string;
  appId: string;
  source: "google_ads" | "ga4";
  cost: number | null;
  impressions: number | null;
  clicks: number | null;
  conversions: number | null;
  users: number | null;
}

function googleConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN);
}
export function spendConfigured(): boolean {
  return Boolean(
    (googleConfigured() && env.GOOGLE_ADS_CUSTOMER_ID && env.GOOGLE_ADS_DEVELOPER_TOKEN) ||
      (googleConfigured() && env.GA4_PROPERTY_ID),
  );
}

let cachedToken: { token: string; expiresAt: number } | null = null;
export function resetGoogleTokenCache(): void {
  cachedToken = null;
}

async function googleAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
  if (!googleConfigured()) throw new CredentialMissingError("google");
  const body = (await fetchJsonRetry("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      refresh_token: env.GOOGLE_REFRESH_TOKEN!,
      grant_type: "refresh_token",
    }).toString(),
  })) as Record<string, unknown>;
  const token = str(body.access_token);
  if (!token) throw new Error("google: token refresh returned no access_token");
  cachedToken = { token, expiresAt: Date.now() + 50 * 60 * 1000 };
  return token;
}

export async function fetchGoogleAdsDaily({ from, to }: FetchWindow): Promise<SpendRow[]> {
  if (!env.GOOGLE_ADS_CUSTOMER_ID || !env.GOOGLE_ADS_DEVELOPER_TOKEN) throw new CredentialMissingError("google_ads");
  const token = await googleAccessToken();
  const customerId = env.GOOGLE_ADS_CUSTOMER_ID.replace(/-/g, "");
  const query = `SELECT segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM customer WHERE segments.date BETWEEN '${from}' AND '${to}'`;
  const body = (await fetchJsonRetry(`https://googleads.googleapis.com/v17/customers/${customerId}/googleAds:search`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "developer-token": env.GOOGLE_ADS_DEVELOPER_TOKEN, "content-type": "application/json" },
    body: JSON.stringify({ query }),
  })) as Record<string, unknown>;
  return asRows(body).flatMap((r) => {
    const seg = (r.segments ?? {}) as Record<string, unknown>;
    const met = (r.metrics ?? {}) as Record<string, unknown>;
    const date = str(seg.date);
    if (!date) return [];
    const micros = num(met.costMicros ?? met.cost_micros);
    return [{
      date, appId: env.APP_ID, source: "google_ads" as const,
      cost: micros === null ? null : micros / 1_000_000,
      impressions: num(met.impressions), clicks: num(met.clicks),
      conversions: num(met.conversions), users: null,
    }];
  });
}

export async function fetchGa4Daily({ from, to }: FetchWindow): Promise<SpendRow[]> {
  if (!env.GA4_PROPERTY_ID) throw new CredentialMissingError("ga4");
  const token = await googleAccessToken();
  const propertyId = env.GA4_PROPERTY_ID.replace(/\D/g, "");
  const body = (await fetchJsonRetry(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      dateRanges: [{ startDate: from, endDate: to }],
      dimensions: [{ name: "date" }],
      metrics: [{ name: "totalUsers" }, { name: "sessions" }],
    }),
  })) as Record<string, unknown>;
  return asRows(body).flatMap((r) => {
    const dims = Array.isArray(r.dimensionValues) ? (r.dimensionValues as Record<string, unknown>[]) : [];
    const mets = Array.isArray(r.metricValues) ? (r.metricValues as Record<string, unknown>[]) : [];
    const rawDate = str(dims[0]?.value) ?? ""; // GA4 date format YYYYMMDD
    const m = rawDate.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (!m) return [];
    return [{
      date: `${m[1]}-${m[2]}-${m[3]}`, appId: env.APP_ID, source: "ga4" as const,
      cost: null, impressions: null, clicks: num(mets[1]?.value), conversions: null, users: num(mets[0]?.value),
    }];
  });
}
