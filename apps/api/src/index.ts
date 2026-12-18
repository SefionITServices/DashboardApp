import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { env } from "./env.js";
import { startScheduler } from "./services/sync.js";

void startScheduler();

console.log(`[api] Safon Ads API on :${env.PORT} (demo=${env.DEMO_MODE}) — /api/* requires login (JWT cookie/bearer)`);
serve({ fetch: app.fetch, port: env.PORT });
