import { env } from "../env.js";
import { CredentialMissingError, asRows, fetchJsonRetry, num, str, type FetchWindow, type NetworkConnector, type ConnectorRow } from "./types.js";
import type { AdFormat, NetworkId } from "@safon/shared";

/**
 * LevelPlay Reporting API v1 (Unity docs, verified 2026-12-18):
 *   GET https://platform.ironsrc.com/levelPlay/reporting/v1
 *   ?startDate&endDate&metrics=revenue,impressions,appRequests,clicks
 *   &breakdowns=date,adNetwork,adFormat&page&resultsPerPage
 * Auth: POST partners/publisher/auth (Secret Key + Refresh Token) → 24h bearer.
 * Response rows carry `networkName` (e.g. "unityAds") and `adFormat` ("Rewarded").
 * This connector yields mediation ESTIMATES for every network.
 */
let cachedToken: { token: string; expiresAt: number } | null = null;

export function resetLevelPlayAuthCache(): void {
  cachedToken = null;
}

async function bearerToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
  if (!env.LEVELPLAY_SECRET_KEY || !env.LEVELPLAY_REFRESH_TOKEN) throw new CredentialMissingError("levelplay");
  // Official flow (Unity docs): GET partners/publisher/auth with
  // `secretkey` + `refreshToken` HEADERS; response body is the token itself
  // (a quoted string). Never log the returned value.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch("https://platform.ironsrc.com/partners/publisher/auth", {
        headers: { secretkey: env.LEVELPLAY_SECRET_KEY, refreshToken: env.LEVELPLAY_REFRESH_TOKEN },
      });
      if (!res.ok) throw new Error(`levelplay auth HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
      const text = (await res.text()).trim();
      let token = text.replace(/^"|"$/g, "");
      try {
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed === "string") token = parsed;
        else if (parsed && typeof parsed === "object") {
          const rec = parsed as Record<string, unknown>;
          token = str(rec.token) ?? str(rec.accessToken) ?? token;
        }
      } catch {
        /* plain-text token */
      }
      if (!token) throw new Error("levelplay: token exchange returned empty token");
      cachedToken = { token, expiresAt: Date.now() + 23 * 60 * 60 * 1000 };
      return token;
    } catch (err) {
      lastErr = err;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
  throw lastErr;
}

function mapNetwork(raw: string): NetworkId | null {
  const n = raw.toLowerCase().replace(/[^a-z]/g, "");
  if (n.includes("unity")) return "unity_ads";
  if (n.includes("inmobi")) return "inmobi";
  if (n.includes("vungle") || n.includes("liftoff")) return "liftoff";
  if (n.includes("meta") || n.includes("facebook") || n.includes("audience")) return "meta";
  if (n.includes("ironsource")) return "ironsource_ads";
  return null;
}

function mapFormat(raw: string): AdFormat | null {
  const f = raw.toLowerCase();
  if (f.includes("reward")) return "rewarded";
  if (f.includes("interstitial")) return "interstitial";
  if (f.includes("banner")) return "banner";
  if (f.includes("native")) return "native";
  return null; // e.g. offerwall — not one of our four formats
}

export const levelPlayConnector: NetworkConnector = {
  id: "levelplay",
  label: "LevelPlay (estimates)",
  async fetchDaily({ from, to }: FetchWindow): Promise<ConnectorRow[]> {
    const token = await bearerToken();
    const rows: ConnectorRow[] = [];
    const resultsPerPage = 5000;
    for (let page = 1; page <= 20; page++) {
      const url = new URL("https://platform.ironsrc.com/levelPlay/reporting/v1");
      url.searchParams.set("startDate", from);
      url.searchParams.set("endDate", to);
      // Verified live 2026-12-18: appRequests/clicks metrics are rejected when
      // combined with the adNetwork breakdown (ERR-5352). revenue+impressions
      // per date×network×format is the reliable grain; requests stay null here
      // (payable-side connectors supply requests where available).
      url.searchParams.set("metrics", "revenue,impressions");
      url.searchParams.set("breakdowns", "date,adNetwork,adFormat");
      url.searchParams.set("page", String(page));
      url.searchParams.set("resultsPerPage", String(resultsPerPage));
      if (env.LEVELPLAY_APP_KEY) url.searchParams.set("appKey", env.LEVELPLAY_APP_KEY);
      const body = await fetchJsonRetry(url.toString(), { headers: { authorization: `Bearer ${token}` } });
      const pageRows = asRows(body);
      for (const r of pageRows) {
        const networkId = mapNetwork(str(r.networkName) ?? str(r.network) ?? "");
        const format = mapFormat(str(r.adFormat) ?? str(r.format) ?? "");
        const date = str(r.date);
        if (!networkId || !format || !date) continue;
        rows.push({
          date: date.slice(0, 10),
          appId: env.APP_ID,
          networkId,
          format,
          estimateRevenue: num(r.revenue),
          impressions: num(r.impressions),
          requests: num(r.appRequests),
          clicks: num(r.clicks),
        });
      }
      const total = num((body as Record<string, unknown>).totalResults);
      if (pageRows.length < resultsPerPage) break;
      if (total !== null && rows.length >= total) break;
    }
    return rows;
  },
};
