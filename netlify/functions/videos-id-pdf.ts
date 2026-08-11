import { createDb } from "../../server/src/db/index.js";
import { VideoJobRepo } from "../../server/src/db/repositories.js";
import { requireAuth } from "../../server/src/lib/auth.js";
import { downloadPdf } from "../../server/src/lib/storage.js";
import { asyncHandler, fail } from "./_shared.js";

const { db } = createDb();
const jobs = new VideoJobRepo(db);

export default asyncHandler(async (req) => {
  if (req.method !== "GET") return fail(405, "method_not_allowed");

  const userId = requireAuth(req);
  if (!userId) return fail(401, "not_authenticated");

  // Redirect-target query-string substitution (?id=:splat) isn't reflected
  // in req.url for these Request/Response-based functions — req.url is the
  // original request URL (".../videos/:id/pdf"), so the id is the second-to-
  // last path segment.
  const segments = new URL(req.url).pathname.split("/").filter(Boolean);
  const id = segments.at(-2);
  if (!id) return fail(400, "invalid_request");

  const job = await jobs.findForUser(id, userId);
  if (!job) return fail(404, "not_found");
  if (job.status !== "done" || !job.pdfPath) return fail(409, "not_ready");

  const bytes = await downloadPdf(job.pdfPath);
  const filename = `${(job.title ?? job.videoId ?? "transcript").replace(/[^\w\- ]+/g, "")}.pdf`;

  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
});
