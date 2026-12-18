import { z } from "zod";

/** Canonical enums — single source of truth for API, web, mobile. */

export const NETWORK_IDS = ["meta", "unity_ads", "inmobi", "liftoff", "ironsource_ads"] as const;
export type NetworkId = (typeof NETWORK_IDS)[number];

export const FORMATS = ["banner", "interstitial", "rewarded", "native"] as const;
export type AdFormat = (typeof FORMATS)[number];

export const DATA_STATES = [
  "OK",
  "VERIFIED_ZERO",
  "THRESHOLD_SUPPRESSED",
  "PENDING_CREDENTIALS",
  "SUNSET",
  "SYNC_ERROR",
] as const;
export type DataState = (typeof DATA_STATES)[number];

/** today = LIVE, yesterday = PROVISIONAL, <= T-2 = SETTLED (UTC days) */
export type Maturity = "LIVE" | "PROVISIONAL" | "SETTLED";

export const RANGES = ["7d", "14d", "30d", "mtd"] as const;
export type RangeKey = (typeof RANGES)[number];

export const NETWORK_META: Record<NetworkId, { name: string; short: string }> = {
  meta: { name: "Meta Audience Network", short: "Meta" },
  unity_ads: { name: "Unity Ads", short: "Unity" },
  inmobi: { name: "InMobi", short: "InMobi" },
  liftoff: { name: "Liftoff (Vungle)", short: "Liftoff" },
  ironsource_ads: { name: "ironSource Ads", short: "ironSource" },
};

export const FORMAT_LABEL: Record<AdFormat, string> = {
  banner: "Banner",
  interstitial: "Interstitial",
  rewarded: "Rewarded",
  native: "Native",
};

/** One network × format × UTC day. Either ledger may be null (unknown ≠ 0). */
export interface DailyMetric {
  date: string; // YYYY-MM-DD (UTC)
  networkId: NetworkId;
  format: AdFormat;
  /** LevelPlay mediation estimate, USD. Null if not yet synced. */
  estimateRevenue: number | null;
  /** Network-dashboard payable truth, USD. Null = unknown/threshold/pending — never coerced to 0. */
  payableRevenue: number | null;
  impressions: number | null;
  requests: number | null;
  clicks: number | null;
  state: DataState;
  maturity: Maturity;
}

export interface NetworkSummary {
  networkId: NetworkId;
  name: string;
  state: DataState;
  estimateRevenue: number;
  /** Payable summed only over days/formats where payable is known; null if none known. */
  payableRevenue: number | null;
  /** estimate − payable over the *matched* subset (both ledgers present). */
  varianceAbs: number | null;
  variancePct: number | null; // (estimate-payable)/payable*100 ; null when payable unknown/0
  impressions: number | null;
  requests: number | null;
  fillRatePct: number | null;
  showRatePct: number | null;
  payableEcpm: number | null;
  estimateEcpm: number | null;
  formats: FormatSummary[];
}

export interface FormatSummary {
  format: AdFormat;
  label: string;
  estimateRevenue: number;
  payableRevenue: number | null;
  impressions: number | null;
}

export interface SyncSource {
  networkId: NetworkId;
  label: string;
  state: DataState;
  detail: string;
  lastSyncedAt: string | null;
}

export interface DashboardResponse {
  range: RangeKey;
  fromDate: string;
  toDate: string;
  timezone: "UTC";
  generatedAt: string;
  demo: boolean;
  /** Payable truth over matched networks only. */
  summary: {
    payableMatched: number | null;
    estimateMatched: number;
    varianceAbs: number | null;
    variancePct: number | null;
    /** Mediation estimate with no payable counterpart yet (e.g. Liftoff, sunset). */
    estimateOnlyUnreconciled: number;
    totalImpressions: number | null;
  };
  series: {
    date: string;
    /** Payable truth summed over rows where payable is known; null = none known that day. */
    payable: number | null;
    /** LevelPlay estimate over the matched subset only (apples-to-apples with payable). */
    estimateMatched: number;
    /** LevelPlay estimate over ALL networks that day (includes threshold-suppressed/pending payable). */
    estimateTotal: number;
    maturity: Maturity;
  }[];
  networks: NetworkSummary[];
  sync: SyncSource[];
}

export const dashboardQuerySchema = z.object({
  range: z.enum(RANGES).default("14d"),
});

/* ---------- KPI math (pure, shared everywhere — web/mobile must agree) ---------- */

export function variance(estimate: number, payable: number | null): { abs: number | null; pct: number | null } {
  if (payable === null) return { abs: null, pct: null };
  const abs = estimate - payable;
  return { abs, pct: payable === 0 ? null : (abs / payable) * 100 };
}

export function ecpm(revenue: number | null, impressions: number | null): number | null {
  if (revenue === null || !impressions) return null;
  return (revenue / impressions) * 1000;
}

export function pctOf(part: number | null, whole: number | null): number | null {
  if (part === null || !whole) return null;
  return (part / whole) * 100;
}

/* ---------- Formatting ---------- */

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const num = new Intl.NumberFormat("en-US");

export const fmtUsd = (v: number | null | undefined): string => (v === null || v === undefined ? "—" : usd.format(v));
export const fmtUsd0 = (v: number | null | undefined): string => (v === null || v === undefined ? "—" : usd0.format(v));
export const fmtNum = (v: number | null | undefined): string => (v === null || v === undefined ? "—" : num.format(Math.round(v)));
export const fmtPct = (v: number | null | undefined, digits = 1): string =>
  v === null || v === undefined ? "—" : `${v.toFixed(digits)}%`;
export const fmtSignedUsd = (v: number | null | undefined): string =>
  v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${usd.format(v)}`;

/* ---------- Dates (UTC) ---------- */

export function utcToday(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}
export function addDaysUtc(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function maturityFor(date: string, today = utcToday()): Maturity {
  if (date >= today) return "LIVE";
  if (date === addDaysUtc(today, -1)) return "PROVISIONAL";
  return "SETTLED";
}
export function rangeBounds(range: RangeKey, today = utcToday()): { from: string; to: string } {
  if (range === "mtd") return { from: `${today.slice(0, 7)}-01`, to: today };
  const days = range === "7d" ? 6 : range === "14d" ? 13 : 29;
  return { from: addDaysUtc(today, -days), to: today };
}
