import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

export type DB = ReturnType<typeof createDb>["db"];

/**
 * Open a connection to Supabase Postgres via the Transaction Pooler
 * (Supavisor, port 6543). `prepare: false` is required for transaction-mode
 * pooling — prepared statements don't survive across pooled connections.
 *
 * Call this once per function file at module scope, not per-request/per-
 * invocation — a warm serverless instance should reuse one connection
 * across calls rather than opening a fresh pool slot every time.
 */
export function createDb(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const sql = postgres(connectionString, { prepare: false });
  const db = drizzle(sql, { schema });
  return { db, sql };
}

export { schema };
