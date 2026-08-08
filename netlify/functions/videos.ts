import { z } from "zod";
import { providerStatus } from "../../server/src/ai/index.js";
import { createDb } from "../../server/src/db/index.js";
import { VideoJobRepo } from "../../server/src/db/repositories.js";
import { requireAuth } from "../../server/src/lib/auth.js";
import { isValidYoutubeUrl } from "../../server/src/pipeline/youtube.js";
import { asyncHandler, fail, json } from "./_shared.js";

const { db } = createDb();
const jobs = new VideoJobRepo(db);

const createJobSchema = z.object({
  youtubeUrl: z.string().url(),
  language: z.string().trim().min(2).max(10).optional(),
});

async function triggerProcessing(jobId: string): Promise<boolean> {
  try {
    const res = await fetch(`${process.env.URL}/.netlify/functions/process-video-background`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    // Background Functions always return an empty 202 immediately — a
    // non-2xx here means the trigger request itself never made it in.
    return res.ok;
  } catch (err) {
    console.error(`[job ${jobId}] failed to trigger background processing`, err);
    return false;
  }
}

export default asyncHandler(async (req) => {
  const userId = requireAuth(req);
  if (!userId) return fail(401, "not_authenticated");

  if (req.method === "GET") {
    return json(200, { jobs: await jobs.listForUser(userId) });
  }

  if (req.method !== "POST") return fail(405, "method_not_allowed");

  const raw = await req.json().catch(() => undefined);
  const body = createJobSchema.safeParse(raw);
  if (!body.success) return fail(400, "invalid_request", body.error.flatten());

  if (!isValidYoutubeUrl(body.data.youtubeUrl)) {
    return fail(400, "not_a_youtube_url");
  }

  const status = providerStatus();
  if (!status.configured) {
    return fail(503, "ai_not_configured", status.reason);
  }

  const job = await jobs.create({
    userId,
    youtubeUrl: body.data.youtubeUrl,
    language: body.data.language || process.env.DEFAULT_CAPTION_LANGUAGE || "en",
  });

  // Must be awaited — an unawaited fetch can be dropped the instant this
  // function's response is sent, since the execution environment can be
  // frozen or torn down immediately after. If the trigger itself fails,
  // fail the job now rather than leaving it stuck at "pending" forever.
  const triggered = await triggerProcessing(job.id);
  if (!triggered) {
    await jobs.update(job.id, { status: "failed", error: "failed to start processing" });
    return json(201, { job: { ...job, status: "failed", error: "failed to start processing" } });
  }

  return json(201, { job });
});
