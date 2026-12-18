import { env } from "../env.js";
import { CredentialMissingError, asRows, fetchJsonRetry, num, str, type FetchWindow, type NetworkConnector, type ConnectorRow } from "./types.js";
import type { AdFormat, NetworkId } from "@safon/shared";

/**
 * LevelPlay Reporting API (mediation *estimates* for every network).
 * Auth: exchange Secret Key + Refresh Token for a 24h bearer token at
 * platform.ironsrc.com/partners/publisher/auth, then query the mediation
 * applications v6 stats endpoint. Verify field names against the live
 * console docs before switching DEMO_MODE off — parsing below is defensive.
 */
let cachedToken: { token: string; expiresAt: number } | null = null;

async function bearerToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
  if (!env.LEVELPLAY_SECRET_KEY || !env.LEVELPLAY_REFRESH_TOKEN) throw new CredentialMissingError("levelplay");
  const body = await fetchJsonRetry("https://platform.ironsrc.com/partners/publisher/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ secretKey: env.LEVELPLAY_SECRET_KEY, refreshToken: env.LEVELPLAY_REFRESH_TOKEN }),
  });
  const rec = body as Record<string, unknown>;
  const token = str(rec.token) ?? str(rec.accessToken) ?? str(rec.bearerToken);
  if (!token) throw new Error("levelplay: token exchange returned no token");
  cachedToken = { token, expiresAt: Date.now() + 23 * 60 * 60 * 1000 }; // 24h tokens — refresh early
  return token;
}

const NETWORK_MAP: Record<string, NetworkId> = {
  meta: "meta", facebook: "meta", audience_network: "meta",
  unityads: "unity_ads", unity: "unity_ads",
  inmobi: "inmobi", vungle: "liftoff", liftoff: "liftoff",
  ironsource: "ironsource_ads", ironsource_ads: "ironsource_ads",
};
const FORMAT_MAP: Record<string, AdFormat> = {
  banner: "banner", interstitial: "interstitial", rewarded: "rewarded", native: "native",
};

export const levelPlayConnector: NetworkConnector = {
  id: "levelplay",
  label: "LevelPlay (estimates)",
  async fetchDaily({ from, to }: FetchWindow): Promise<ConnectorRow[]> {
    const token = await bearerToken();
    const url = new URL("https://platform.ironsrc.com/partners/publisher/mediation/applications/v6/stats");
    url.searchParams.set("startDate", from);
    url.searchParams.set("endDate", to);
    const body = await fetchJsonRetry(url.toString(), { headers: { authorization: `Bearer ${token}` } });
    const rows: ConnectorRow[] = [];
    for (const r of asRows(body)) {
      const networkId = NETWORK_MAP[(str(r.network) ?? str(r.networkName) ?? "").toLowerCase()];
      const format = FORMAT_MAP[(str(r.format) ?? str(r.adFormat) ?? "").toLowerCase()];
      const date = str(r.date) ?? str(r.day);
      if (!networkId || !format || !date) continue;
      rows.push({
        date: date.slice(0, 10), networkId, format,
        estimateRevenue: num(r.revenue ?? r.estimatedRevenue),
        impressions: num(r.impressions), requests: num(r.requests),
      });
    }
    return rows;
  },
};
