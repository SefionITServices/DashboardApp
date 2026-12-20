import type { AdFormat, DataState, NetworkId } from "@safon/shared";

export interface ConnectorRow {
  date: string; // YYYY-MM-DD UTC
  appId?: string;
  networkId: NetworkId;
  format: AdFormat;
  estimateRevenue?: number | null;
  payableRevenue?: number | null;
  impressions?: number | null;
  requests?: number | null;
  clicks?: number | null;
  filledRequests?: number | null;
  showRatePct?: number | null;
  state?: DataState;
}

export interface FetchWindow {
  from: string;
  to: string;
}

/**
 * One adapter per reporting API. Implementations must:
 * - never return 0 for "unknown" (use null + a DataState),
 * - retry 429/5xx with backoff (shared `fetchJsonRetry` below),
 * - normalize all dates to UTC days before returning rows.
 */
export interface NetworkConnector {
  readonly id: string;
  readonly label: string;
  fetchDaily(window: FetchWindow): Promise<ConnectorRow[]>;
}

export class CredentialMissingError extends Error {
  readonly code = "CREDENTIAL_MISSING";
  /** detail names exactly which field(s) are missing so UI labels can say
   * what to add instead of a generic "not set yet". */
  constructor(connector: string, detail?: string) {
    super(detail ? `${connector}: ${detail}` : `${connector}: credentials not configured (see Settings → API Keys)`);
  }
}

/** Connector exists but its API mapping/implementation is not ready yet (e.g. Liftoff v3). Recorded as pending, never as a sync error. */
export class PendingConnectorError extends Error {
  readonly code = "CONNECTOR_PENDING";
  constructor(connector: string, detail: string) {
    super(`${connector}: ${detail}`);
  }
}

export async function fetchJsonRetry(url: string, init: RequestInit, attempts = 3): Promise<unknown> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init);
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}: ${await res.text()}`);
      return (await res.json()) as unknown;
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
  throw lastErr;
}

export function asRecord(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === "object" ? (v as Record<string, unknown>) : {};
}
export function asRows(v: unknown): Record<string, unknown>[] {
  if (Array.isArray(v)) return v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null);
  const rec = asRecord(v);
  for (const k of ["data", "rows", "results", "series", "respList"]) {
    if (Array.isArray(rec[k])) return asRows(rec[k]);
  }
  return [];
}
export function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}
export function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}
