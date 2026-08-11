import { createDb } from "../../server/src/db/index.js";
import { ChapterRepo, VideoJobRepo } from "../../server/src/db/repositories.js";
import { requireAuth } from "../../server/src/lib/auth.js";
import { deletePdf } from "../../server/src/lib/storage.js";
import { asyncHandler, fail, json } from "./_shared.js";

const { db } = createDb();
const jobs = new VideoJobRepo(db);
const chapterRepo = new ChapterRepo(db);

export default asyncHandler(async (req) => {
  const userId = requireAuth(req);
  if (!userId) return fail(401, "not_authenticated");

  // Redirect-target query-string substitution (?id=:splat) isn't reflected
  // in req.url for these Request/Response-based functions — req.url is the
  // original request URL, so the id is parsed from the path instead.
  const id = new URL(req.url).pathname.split("/").filter(Boolean).pop();
  if (!id) return fail(400, "invalid_request");

  const job = await jobs.findForUser(id, userId);
  if (!job) return fail(404, "not_found");

  if (req.method === "GET") {
    const chapters = job.status === "done" ? await chapterRepo.listForJob(job.id) : [];
    return json(200, { job, chapters });
  }

  if (req.method !== "DELETE") return fail(405, "method_not_allowed");

  if (job.pdfPath) {
    await deletePdf(job.pdfPath).catch(() => undefined);
  }
  await jobs.delete(job.id, userId);
  return json(200, { ok: true });
});
