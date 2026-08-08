import type { Config } from "@netlify/functions";
import { createDb } from "../../server/src/db/index.js";
import { runJob } from "../../server/src/pipeline/runner.js";

/**
 * Triggered internally by videos.ts (POST /api/videos) right after a job row
 * is created — not user-facing. `runJob` already catches its own errors and
 * writes `status: "failed"` rather than throwing, so a normal pipeline
 * failure won't cause Netlify to retry this invocation; only genuine
 * infra failures (bad jobId, DB unreachable) will.
 */
export default async (req: Request): Promise<Response> => {
  const body = (await req.json().catch(() => undefined)) as { jobId?: string } | undefined;
  if (!body?.jobId) return new Response("missing jobId", { status: 400 });

  const { db } = createDb();
  await runJob(db, body.jobId);

  return new Response("ok");
};

export const config: Config = { background: true };
