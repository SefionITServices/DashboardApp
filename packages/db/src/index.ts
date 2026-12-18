import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export { schema };
export type Db = NodePgDatabase<typeof schema>;

let cached: { db: Db; pool: Pool } | null = null;

/** Lazy Postgres client. Returns null when DATABASE_URL is unset (demo mode has no DB). */
export function getDb(): Db | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!cached) {
    const pool = new Pool({ connectionString: url });
    cached = { db: drizzle(pool, { schema }), pool };
  }
  return cached.db;
}

export async function closeDb(): Promise<void> {
  await cached?.pool.end();
  cached = null;
}
