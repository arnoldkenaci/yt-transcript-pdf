import "../lib/env.js";
import { createDb } from "../db/index.js";

/**
 * One-off schema setup, run manually from a developer machine
 * (`npm run db:migrate`) — not on every function cold start. Plain
 * idempotent DDL rather than drizzle-kit migration files, matching the
 * original SQLite setup: `CREATE TABLE IF NOT EXISTS` keeps this safe to
 * re-run.
 *
 * Point DATABASE_URL at Supabase's Session Pooler (port 5432, IPv4-
 * compatible) when running this — the app's runtime DATABASE_URL uses the
 * Transaction Pooler (6543) instead, which is a separate connection string.
 */
const DDL = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS video_jobs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    youtube_url TEXT NOT NULL,
    video_id TEXT,
    title TEXT,
    channel TEXT,
    duration_seconds REAL,
    thumbnail_url TEXT,
    language TEXT NOT NULL DEFAULT 'en',
    status TEXT NOT NULL DEFAULT 'pending',
    error TEXT,
    pdf_path TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS video_jobs_user_idx ON video_jobs (user_id);
  CREATE INDEX IF NOT EXISTS video_jobs_status_idx ON video_jobs (status);

  CREATE TABLE IF NOT EXISTS chapters (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    title TEXT NOT NULL,
    overview TEXT NOT NULL DEFAULT '',
    start_time REAL NOT NULL,
    end_time REAL NOT NULL
  );
  CREATE INDEX IF NOT EXISTS chapters_job_idx ON chapters (job_id);

  CREATE TABLE IF NOT EXISTS paragraphs (
    id TEXT PRIMARY KEY,
    chapter_id TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    start_time REAL NOT NULL,
    text TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS paragraphs_chapter_idx ON paragraphs (chapter_id);
`;

async function main(): Promise<void> {
  const { sql } = createDb();
  try {
    await sql.unsafe(DDL);
    console.log("[db:migrate] schema is up to date");
  } finally {
    await sql.end();
  }
}

main().catch((err: unknown) => {
  console.error("[db:migrate] failed:", err);
  process.exit(1);
});
