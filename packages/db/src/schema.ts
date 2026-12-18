import { pgTable, date, text, numeric, integer, timestamp, uniqueIndex, jsonb, boolean } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  email: text("email").notNull().unique(),
  // Format: scrypt:<saltHex>:<hashHex> (node:crypto scrypt, never plaintext)
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("user"), // admin | user
  disabled: boolean("disabled").notNull().default(false),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Money is NUMERIC(14,6) — never float. The two ledgers live in separate
 * column groups on the same (date, network, format) row so a LevelPlay
 * UPSERT can never overwrite payable truth and vice-versa.
 * NULL means "unknown / not yet synced / threshold-suppressed" — never 0.
 */
export const dailyMetrics = pgTable(
  "daily_metrics",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    date: date("date", { mode: "string" }).notNull(), // UTC day
    appId: text("app_id").notNull().default("safon"), // safon | future games
    networkId: text("network_id").notNull(), // meta | unity_ads | inmobi | liftoff | ironsource_ads
    format: text("format").notNull(), // banner | interstitial | rewarded | native

    // --- Ledger A: LevelPlay mediation estimate ---
    estimateRevenue: numeric("estimate_revenue", { precision: 14, scale: 6 }),
    estimateImpressions: integer("estimate_impressions"),
    estimateRequests: integer("estimate_requests"),

    // --- Ledger B: network-dashboard payable truth ---
    payableRevenue: numeric("payable_revenue", { precision: 14, scale: 6 }),
    payableImpressions: integer("payable_impressions"),
    payableRequests: integer("payable_requests"),
    payableClicks: integer("payable_clicks"),
    filledRequests: integer("filled_requests"),
    showRate: numeric("show_rate", { precision: 10, scale: 4 }), // percent 0-100 as reported/derived
    payableState: text("payable_state").notNull().default("OK"),

    sourceUpdatedAt: timestamp("source_updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("daily_metrics_unique").on(t.date, t.appId, t.networkId, t.format)],
);

/** Spend side (Google Ads / GA4), one row per UTC day per source. Cost is NUMERIC money. */
export const spendDaily = pgTable(
  "spend_daily",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    date: date("date", { mode: "string" }).notNull(),
    appId: text("app_id").notNull().default("safon"),
    source: text("source").notNull(), // google_ads | ga4
    cost: numeric("cost", { precision: 14, scale: 6 }),
    impressions: integer("impressions"),
    clicks: integer("clicks"),
    conversions: integer("conversions"),
    users: integer("users"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("spend_daily_unique").on(t.date, t.appId, t.source)],
);

export const syncRuns = pgTable("sync_runs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  connector: text("connector").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  ok: boolean("ok").notNull().default(false),
  rowsFetched: integer("rows_fetched").notNull().default(0),
  error: text("error"),
});

/** Raw connector responses, kept so retroactive network adjustments are auditable. */
export const rawSnapshots = pgTable("raw_snapshots", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  connector: text("connector").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  fromDate: date("from_date", { mode: "string" }),
  toDate: date("to_date", { mode: "string" }),
  payload: jsonb("payload").notNull(),
});
