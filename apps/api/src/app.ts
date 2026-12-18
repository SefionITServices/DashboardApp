import { Hono } from "hono";
import { cors } from "hono/cors";
import { dashboardQuerySchema } from "@safon/shared";
import { requireAuth } from "./auth.js";
import { env } from "./env.js";
import { getDashboard } from "./services/dashboard.js";
import { runSync } from "./services/sync.js";
import { authRoutes } from "./routes/auth.js";
import { settingsRoutes } from "./routes/settings.js";

export const app = new Hono();

app.use(
  "*",
  cors({
    origin: ["http://localhost:5173", "http://127.0.0.1:5173", "exp://localhost:8081"],
    credentials: true,
  }),
);

app.get("/health", (c) => c.json({ ok: true, demo: env.DEMO_MODE, time: new Date().toISOString() }));

// Public auth endpoints (register is gated inside: open only before first admin exists)
app.route("/api/auth", authRoutes);

// Everything below requires a logged-in user (cookie session or Bearer token for mobile)
app.use("/api/dashboard", requireAuth);
app.use("/api/sync/*", requireAuth);
app.use("/api/settings/*", requireAuth);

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
  const user = c.get("user") as { role: string } | undefined;
  if (user?.role !== "admin") return c.json({ error: "admin_required" }, 403);
  const result = await runSync();
  return c.json(result, result.ok ? 200 : 207);
});

app.route("/api/settings", settingsRoutes);

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error", message: err.message }, 500);
});
