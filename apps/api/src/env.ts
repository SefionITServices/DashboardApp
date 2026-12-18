import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// Load apps/api/.env (values are never logged). Real environment variables win.
try {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const candidate of [join(here, "..", ".env"), join(process.cwd(), ".env")]) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      break;
    }
  }
} catch {
  // No .env file (e.g. hosted env) — process.env alone is fine.
}

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  DEMO_MODE: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  DATABASE_URL: z.string().optional(),
  API_TOKEN: z.string().optional(),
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
});

export type Env = z.infer<typeof envSchema>;
export const env: Env = envSchema.parse(process.env);
