import { createSign } from "node:crypto";
import { env } from "../env.js";
import { CredentialMissingError, asRows, fetchJsonRetry, num, str, type FetchWindow } from "./types.js";

/**
 * Spend-side connectors (env-gated). Without Google credentials these throw
 * CredentialMissingError and the dashboard shows "not connected" — never
 * invented numbers.
 *
 * Google Ads: GAQL via googleAds:search (v17). Requires OAuth refresh
 * token with the adwords scope. Developer tokens were sunset 2026-09-09 —
 * the header is sent only if one is configured, never required.
 * GA4: Data API runReport (sessions/totalUsers by date). Auth is either a
 * service-account JSON (Viewer on the property, analytics.readonly) or the
 * OAuth refresh token with analytics.readonly scope.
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
export function googleAdsConfigured(): boolean {
  return Boolean(googleConfigured() && env.GOOGLE_ADS_CUSTOMER_ID);
}
export function ga4Configured(): boolean {
  return Boolean(env.GA4_PROPERTY_ID && (env.GA4_SERVICE_ACCOUNT_JSON || googleConfigured()));
}
export function spendConfigured(): boolean {
  return googleAdsConfigured() || ga4Configured();
}

/** Names of the Google OAuth fields still missing, for precise UI labels. */
function missingGoogleOAuth(): string[] {
  const missing: string[] = [];
  if (!env.GOOGLE_CLIENT_ID) missing.push("Google OAuth Client ID");
  if (!env.GOOGLE_CLIENT_SECRET) missing.push("Google OAuth Client Secret");
  if (!env.GOOGLE_REFRESH_TOKEN) missing.push("Google Refresh Token");
  return missing;
}

let cachedToken: { token: string; expiresAt: number } | null = null;
let cachedGa4Token: { token: string; expiresAt: number } | null = null;
export function resetGoogleTokenCache(): void {
  cachedToken = null;
  cachedGa4Token = null;
}

async function googleAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
  if (!googleConfigured()) throw new CredentialMissingError("google", `missing ${missingGoogleOAuth().join(", ")} (Settings → API Keys)`);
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

/** GA4 access token from the service-account JSON (JWT bearer flow). */
async function ga4ServiceAccountToken(): Promise<string> {
  if (cachedGa4Token && cachedGa4Token.expiresAt > Date.now() + 60_000) return cachedGa4Token.token;
  let sa: { client_email?: string; private_key?: string };
  try {
    sa = JSON.parse(env.GA4_SERVICE_ACCOUNT_JSON ?? "") as typeof sa;
  } catch {
    throw new Error("ga4: GA4 Service Account JSON is not valid JSON — paste the key file contents as one line");
  }
  if (!sa.client_email || !sa.private_key) {
    throw new Error("ga4: GA4 Service Account JSON is missing client_email/private_key — paste the full key file contents");
  }
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/analytics.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  const body = (await fetchJsonRetry("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }).toString(),
  })) as Record<string, unknown>;
  const token = str(body.access_token);
  if (!token) throw new Error("ga4: service-account token exchange returned no access_token");
  cachedGa4Token = { token, expiresAt: Date.now() + 50 * 60 * 1000 };
  return token;
}

export async function fetchGoogleAdsDaily({ from, to }: FetchWindow): Promise<SpendRow[]> {
  if (!env.GOOGLE_ADS_CUSTOMER_ID) throw new CredentialMissingError("google_ads", "missing Google Ads Customer ID (Settings → API Keys)");
  if (!googleConfigured()) throw new CredentialMissingError("google_ads", `missing ${missingGoogleOAuth().join(", ")} (Settings → API Keys)`);
  const token = await googleAccessToken();
  const customerId = env.GOOGLE_ADS_CUSTOMER_ID.replace(/-/g, "");
  const query = `SELECT segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM customer WHERE segments.date BETWEEN '${from}' AND '${to}'`;
  const body = (await fetchJsonRetry(`https://googleads.googleapis.com/v17/customers/${customerId}/googleAds:search`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      // Developer tokens were sunset 2026-09-09: send only if configured.
      ...(env.GOOGLE_ADS_DEVELOPER_TOKEN ? { "developer-token": env.GOOGLE_ADS_DEVELOPER_TOKEN } : {}),
      "content-type": "application/json",
    },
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
  if (!env.GA4_PROPERTY_ID) throw new CredentialMissingError("ga4", "missing GA4 Property ID (Settings → API Keys)");
  if (!env.GA4_SERVICE_ACCOUNT_JSON && !googleConfigured()) {
    throw new CredentialMissingError("ga4", `property ID is set, but GA4 auth is missing — add the GA4 Service Account JSON, or ${missingGoogleOAuth().join(", ")} (Settings → API Keys)`);
  }
  const token = env.GA4_SERVICE_ACCOUNT_JSON ? await ga4ServiceAccountToken() : await googleAccessToken();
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
