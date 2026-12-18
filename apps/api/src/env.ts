import { z } from "zod";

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
  LIFTOFF_REPORTING_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;
export const env: Env = envSchema.parse(process.env);
