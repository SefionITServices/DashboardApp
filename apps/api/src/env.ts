import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

/** Where credentials live. Local dev: apps/api/.env. Docker/VPS: CREDENTIALS_PATH (a mounted volume file). */
export function credentialsPath(): string {
  if (process.env.CREDENTIALS_PATH) return process.env.CREDENTIALS_PATH;
  const here = dirname(fileURLToPath(import.meta.url));
  const local = join(here, "..", ".env");
  if (existsSync(local)) return local;
  const cwdLocal = join(process.cwd(), ".env");
  return existsSync(cwdLocal) ? cwdLocal : local;
}

/** Parse the credentials file. Values may be JSON-quoted (saveCredentials
 * quotes anything containing whitespace/# /quotes, e.g. a service-account
 * JSON pasted as one line) — unquote those back to the raw value. */
export function parseCredentialsFile(path: string): Map<string, string> {
  const out = new Map<string, string>();
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:#\s*)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2]!.trim();
    if (v.startsWith('"')) {
      try { v = JSON.parse(v) as string; } catch { /* keep raw */ }
    }
    out.set(m[1]!, v);
  }
  return out;
}

// Load credentials into process.env (values are never logged). Real env vars win.
try {
  for (const [k, v] of parseCredentialsFile(credentialsPath())) {
    if (process.env[k] === undefined) process.env[k] = v;
  }
} catch {
  // No credentials file yet (fresh VPS) — defaults + Settings UI will populate it.
}

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3002),
  NODE_ENV: z.string().default("development"),
  DEMO_MODE: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  DATABASE_URL: z.string().optional(),
  API_TOKEN: z.string().optional(),
  AUTH_SECRET: z.string().optional(),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  LEVELPLAY_SECRET_KEY: z.string().optional(),
  LEVELPLAY_REFRESH_TOKEN: z.string().optional(),
  META_SYSTEM_USER_TOKEN: z.string().optional(),
  META_PROPERTY_ID: z.string().default("2347780156015366"),
  UNITY_API_KEY: z.string().optional(),
  UNITY_ORG_ID: z.string().default("sefiontech"),
  INMOBI_API_KEY: z.string().optional(),
  INMOBI_ACCOUNT_ID: z.string().default("5c4adf5ead674641a370a68f436cef17"),
  INMOBI_USERNAME: z.string().optional(),
  LIFTOFF_REPORTING_API_KEY: z.string().optional(),
  APP_ID: z.string().default("safon"),
  LEVELPLAY_APP_KEY: z.string().default("2a40dbb35"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_ADS_CUSTOMER_ID: z.string().optional(),
  GOOGLE_ADS_DEVELOPER_TOKEN: z.string().optional(),
  GA4_PROPERTY_ID: z.string().optional(),
  GA4_SERVICE_ACCOUNT_JSON: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

/** Mutable singleton: Settings saves hot-reload by re-parsing (see reloadCredentials). */
export const env: Env = envSchema.parse(process.env);

if (!env.AUTH_SECRET) {
  console.warn("[api] AUTH_SECRET not set — using an ephemeral dev secret (all sessions die on restart). Set AUTH_SECRET in production!");
}

export function authSecret(): string {
  if (env.AUTH_SECRET) return env.AUTH_SECRET;
  ephemeralSecret ??= crypto.randomUUID() + crypto.randomUUID();
  return ephemeralSecret;
}
let ephemeralSecret: string | null = null;

/** Re-read the credentials file and hot-apply values (used after Settings saves). */
export function reloadCredentials(): Env {
  // NOTE: process.loadEnvFile() never overwrites existing process.env vars,
  // so rotated/cleared credentials saved from Settings would stay stale
  // until restart. Parse the file ourselves and apply it authoritatively
  // for credential keys (set present values, delete removed ones).
  try {
    const fileValues = parseCredentialsFile(credentialsPath());
    for (const field of CREDENTIAL_FIELDS) {
      const v = fileValues.get(field.envName);
      if (v === undefined || v === "") delete process.env[field.envName];
      else process.env[field.envName] = v;
    }
    for (const [k, v] of fileValues) {
      if (process.env[k] === undefined) process.env[k] = v;
    }
  } catch { /* keep current env */ }
  const fresh = envSchema.parse(process.env);
  // Object.assign alone would keep stale values for keys that became
  // undefined (zod omits them), so clear credential keys first.
  for (const field of CREDENTIAL_FIELDS) delete (env as Record<string, unknown>)[field.key];
  Object.assign(env, fresh);
  return env;
}

export interface CredentialFieldDef {
  key: keyof Env;
  envName: string;
  label: string;
  hint: string;
}

export const CREDENTIAL_FIELDS: CredentialFieldDef[] = [
  { key: "LEVELPLAY_SECRET_KEY", envName: "LEVELPLAY_SECRET_KEY", label: "LevelPlay Secret Key", hint: "LevelPlay console → My Account → API tab" },
  { key: "LEVELPLAY_REFRESH_TOKEN", envName: "LEVELPLAY_REFRESH_TOKEN", label: "LevelPlay Refresh Token", hint: "Same API tab as the Secret Key" },
  { key: "META_SYSTEM_USER_TOKEN", envName: "META_SYSTEM_USER_TOKEN", label: "Meta Access Token", hint: "Token with read_audience_network_insights permission" },
  { key: "UNITY_API_KEY", envName: "UNITY_API_KEY", label: "Unity Ads API Key", hint: "Unity Monetization → Settings → API management → Monetization Stats API" },
  { key: "INMOBI_API_KEY", envName: "INMOBI_API_KEY", label: "InMobi Reporting API Key", hint: "InMobi My Account → Account Settings → API Key tab" },
  { key: "INMOBI_USERNAME", envName: "INMOBI_USERNAME", label: "InMobi Username (email)", hint: "Account email used for session generation" },
  { key: "LIFTOFF_REPORTING_API_KEY", envName: "LIFTOFF_REPORTING_API_KEY", label: "Liftoff Reporting API Key", hint: "Liftoff Monetize → Reports → Reporting API Key (issued by Liftoff support)" },
  { key: "GOOGLE_ADS_CUSTOMER_ID", envName: "GOOGLE_ADS_CUSTOMER_ID", label: "Google Ads Customer ID", hint: "10-digit Ads customer id (digits only)" },
  { key: "GOOGLE_ADS_DEVELOPER_TOKEN", envName: "GOOGLE_ADS_DEVELOPER_TOKEN", label: "Google Ads Developer Token (optional)", hint: "Optional — developer tokens were sunset 2026-09-09; leave blank unless Google issued you one" },
  { key: "GOOGLE_CLIENT_ID", envName: "GOOGLE_CLIENT_ID", label: "Google OAuth Client ID", hint: "Google Cloud Console → APIs & Services → Credentials (OAuth client)" },
  { key: "GOOGLE_CLIENT_SECRET", envName: "GOOGLE_CLIENT_SECRET", label: "Google OAuth Client Secret", hint: "Same OAuth client as above" },
  { key: "GOOGLE_REFRESH_TOKEN", envName: "GOOGLE_REFRESH_TOKEN", label: "Google Refresh Token", hint: "Mint via OAuth consent (adwords + analytics.readonly scopes)" },
  { key: "GA4_PROPERTY_ID", envName: "GA4_PROPERTY_ID", label: "GA4 Property ID", hint: "GA4 → Admin → Property details → Property ID (numbers only)" },
  { key: "GA4_SERVICE_ACCOUNT_JSON", envName: "GA4_SERVICE_ACCOUNT_JSON", label: "GA4 Service Account JSON", hint: "Paste the service-account key file contents as one line (service account needs Viewer on the GA4 property). Alternative to the OAuth refresh token for GA4." },
];

/** Status view for the Settings UI — present/length only, NEVER values. */
export function credentialStatus(): { envName: string; label: string; hint: string; present: boolean; length: number }[] {
  return CREDENTIAL_FIELDS.map((f) => {
    const v = env[f.key];
    const s = typeof v === "string" ? v : "";
    return { envName: f.envName, label: f.label, hint: f.hint, present: s.trim().length > 0, length: s.trim().length };
  });
}

/**
 * Merge updates into the credentials file (atomic tmp+rename). Empty string
 * clears a key; implementation details/values are never returned to clients.
 */
export function saveCredentials(updates: Record<string, string>): void {
  const path = credentialsPath();
  const current = parseCredentialsFile(path);
  for (const [k, v] of Object.entries(updates)) {
    if (v === "") current.delete(k);
    else current.set(k, v);
  }
  const order = ["PORT", "NODE_ENV", "DEMO_MODE", "DATABASE_URL", "AUTH_SECRET", "COOKIE_SECURE", ...CREDENTIAL_FIELDS.map((f) => f.envName), "META_PROPERTY_ID", "UNITY_ORG_ID", "INMOBI_ACCOUNT_ID", "API_TOKEN"];
  // Quote values that would break .env parsing (whitespace, #, quotes —
  // e.g. a pasted service-account JSON); parseCredentialsFile unquotes.
  const encode = (v: string): string => (/[\s#"\\]/.test(v) ? JSON.stringify(v) : v);
  const lines: string[] = [];
  const written = new Set<string>();
  for (const k of order) {
    if (current.has(k)) {
      lines.push(`${k}=${encode(current.get(k)!)}`);
      written.add(k);
    }
  }
  for (const [k, v] of current) {
    if (!written.has(k)) lines.push(`${k}=${encode(v)}`);
  }
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${lines.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, path);
}
