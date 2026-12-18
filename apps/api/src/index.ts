import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { env } from "./env.js";
import { startScheduler } from "./services/sync.js";

void startScheduler();

if (!env.API_TOKEN) console.warn("[api] API_TOKEN not set — /api/* is open (local/demo only). Set it before any shared deployment.");
console.log(`[api] Safon Ads API on :${env.PORT} (demo=${env.DEMO_MODE})`);
serve({ fetch: app.fetch, port: env.PORT });
