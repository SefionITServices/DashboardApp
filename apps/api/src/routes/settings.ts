import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../auth.js";
import { CREDENTIAL_FIELDS, credentialStatus, env, reloadCredentials, saveCredentials } from "../env.js";
import { levelPlayConnector } from "../connectors/levelplay.js";
import { inmobiConnector, liftoffConnector, metaConnector, unityConnector } from "../connectors/payable.js";
import { resetInMobiSession } from "../connectors/payable.js";
import { resetLevelPlayAuthCache } from "../connectors/levelplay.js";
import { fetchGa4Daily, fetchGoogleAdsDaily, resetGoogleTokenCache } from "../connectors/spend.js";
import { CredentialMissingError, PendingConnectorError } from "../connectors/types.js";
import { runSync } from "../services/sync.js";
import { addDaysUtc, utcToday } from "@safon/shared";

export const settingsRoutes = new Hono();

const TESTABLE: Record<string, { label: string; run: (from: string, to: string) => Promise<unknown[]> }> = {
  levelplay: { label: "LevelPlay", run: (from, to) => levelPlayConnector.fetchDaily({ from, to }) },
  meta: { label: "Meta", run: (from, to) => metaConnector.fetchDaily({ from, to }) },
  unity_ads: { label: "Unity Ads", run: (from, to) => unityConnector.fetchDaily({ from, to }) },
  inmobi: { label: "InMobi", run: (from, to) => inmobiConnector.fetchDaily({ from, to }) },
  liftoff: { label: "Liftoff", run: (from, to) => liftoffConnector.fetchDaily({ from, to }) },
  google_ads: { label: "Google Ads (spend)", run: (from, to) => fetchGoogleAdsDaily({ from, to }) },
  ga4: { label: "GA4 (users)", run: (from, to) => fetchGa4Daily({ from, to }) },
};

settingsRoutes.get("/credentials", requireAuth, requireAdmin, (c) => {
  return c.json({
    demo: env.DEMO_MODE,
    credentials: credentialStatus(),
    fields: CREDENTIAL_FIELDS.map((f) => ({ envName: f.envName, label: f.label, hint: f.hint })),
  });
});

settingsRoutes.post("/credentials", requireAuth, requireAdmin, async (c) => {
  const schemaBody = z.object({ values: z.record(z.string()) });
  const parsed = schemaBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
  const allowed = new Set(CREDENTIAL_FIELDS.map((f) => f.envName));
  const updates: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed.data.values)) {
    if (!allowed.has(k)) continue;
    updates[k] = v.trim();
  }
  if (Object.keys(updates).length === 0) return c.json({ error: "no_recognized_fields" }, 400);
  saveCredentials(updates);
  reloadCredentials();
  // Drop cached auth tokens/sessions so new credentials take effect immediately.
  resetLevelPlayAuthCache();
  resetInMobiSession();
  resetGoogleTokenCache();
  return c.json({ ok: true, credentials: credentialStatus() });
});

settingsRoutes.post("/test/:id", requireAuth, requireAdmin, async (c) => {
  const id = c.req.param("id");
  const target = TESTABLE[id];
  if (!target) return c.json({ error: "unknown_connector" }, 404);
  const to = utcToday();
  const from = addDaysUtc(to, -2);
  try {
    const rows = await target.run(from, to);
    return c.json({ id, label: target.label, ok: true, rows: rows.length, window: { from, to } });
  } catch (err) {
    if (err instanceof CredentialMissingError) {
      return c.json({ id, label: target.label, ok: false, pending: true, error: (err as Error).message.slice(0, 220) });
    }
    if (err instanceof PendingConnectorError) {
      return c.json({ id, label: target.label, ok: false, pending: true, error: (err as Error).message.slice(0, 220) });
    }
    return c.json({ id, label: target.label, ok: false, error: (err as Error).message.slice(0, 220) });
  }
});

settingsRoutes.post("/sync-now", requireAuth, requireAdmin, async (c) => {
  const result = await runSync();
  return c.json(result, result.ok ? 200 : 207);
});
