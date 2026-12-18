import { Hono } from "hono";
import { cors } from "hono/cors";
import { dashboardQuerySchema } from "@safon/shared";
import { env } from "./env.js";
import { getDashboard } from "./services/dashboard.js";
import { runSync } from "./services/sync.js";

export const app = new Hono();

app.use("*", cors({ origin: ["http://localhost:5173", "http://127.0.0.1:5173", "exp://localhost:8081"] }));

// Token gate: only enforced when API_TOKEN is set (local demo stays open, with a warning at boot).
app.use("/api/*", async (c, next) => {
  if (env.API_TOKEN && c.req.header("authorization") !== `Bearer ${env.API_TOKEN}`) {
    return c.json({ error: "unauthorized" }, 401);
  }
  await next();
});

app.get("/health", (c) => c.json({ ok: true, demo: env.DEMO_MODE, time: new Date().toISOString() }));

app.get("/api/dashboard", async (c) => {
  const parsed = dashboardQuerySchema.safeParse({ range: c.req.query("range") ?? undefined });
  if (!parsed.success) return c.json({ error: "invalid range", expected: ["7d", "14d", "30d", "mtd"] }, 400);
  return c.json(await getDashboard(parsed.data.range));
});

app.get("/api/sync/status", async (c) => {
  const dash = await getDashboard("7d");
  return c.json({ demo: env.DEMO_MODE, sources: dash.sync, generatedAt: dash.generatedAt });
});

app.post("/api/sync/run", async (c) => {
  const result = await runSync();
  return c.json(result, result.ok ? 200 : 207);
});

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error", message: err.message }, 500);
});
