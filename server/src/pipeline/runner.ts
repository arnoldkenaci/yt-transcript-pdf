import { readFile, unlink } from "node:fs/promises";
import { planChapters } from "../ai/index.js";
import type { DB } from "../db/index.js";
import { ChapterRepo, VideoJobRepo } from "../db/repositories.js";
import { uploadPdf } from "../lib/storage.js";
import { pdfObjectKey, pdfScratchPath } from "../lib/paths.js";
import { groupIntoChapters } from "./paragraphs.js";
import { renderPdf } from "./render.js";
import type { CaptionTrack } from "./youtube.js";
import { CaptionsUnavailableError, fetchCaptionsVtt, fetchMetadata, listCaptionTracks } from "./youtube.js";
import { parseVtt } from "./vtt.js";

async function fetchTranscript(url: string, requestedLang: string) {
  try {
    const vtt = await fetchCaptionsVtt(url, requestedLang);
    return { vtt, language: requestedLang };
  } catch (err) {
    // Only fall back to a different track when the requested language truly
    // isn't available. Any other failure (rate limit, network error, video
    // unavailable, …) should surface as-is — retrying with a random other
    // track would just mask the real problem behind a confusing language.
    if (!(err instanceof CaptionsUnavailableError)) throw err;

    const tracks: CaptionTrack[] = await listCaptionTracks(url);
    const fallback = tracks.find((t) => t.kind === "manual") ?? tracks[0];
    if (!fallback) {
      throw new Error("no captions available for this video");
    }
    const vtt = await fetchCaptionsVtt(url, fallback.language);
    return { vtt, language: fallback.language };
  }
}

/**
 * Runs the full pipeline for a job that already exists in the DB (status
 * `pending`), updating its status at each phase and writing `error` on
 * failure. Invoked from the `process-video-background` Netlify Background
 * Function — callers should not await this from a user-facing handler.
 */
export async function runJob(db: DB, jobId: string): Promise<void> {
  const jobs = new VideoJobRepo(db);
  const chapterRepo = new ChapterRepo(db);

  const job = await jobs.findById(jobId);
  if (!job) return;

  try {
    await jobs.update(jobId, { status: "fetching_captions" });

    const metadata = await fetchMetadata(job.youtubeUrl);
    await jobs.update(jobId, {
      videoId: metadata.videoId,
      title: metadata.title,
      channel: metadata.channel,
      durationSeconds: metadata.durationSeconds,
      thumbnailUrl: metadata.thumbnailUrl,
    });

    const { vtt, language } = await fetchTranscript(job.youtubeUrl, job.language);
    await jobs.update(jobId, { language });

    const segments = parseVtt(vtt);
    if (segments.length === 0) {
      throw new Error("transcript was empty after parsing captions");
    }

    await jobs.update(jobId, { status: "organizing" });
    const plan = await planChapters(segments);
    const renderedChapters = groupIntoChapters(segments, plan);

    await jobs.update(jobId, { status: "rendering" });
    await chapterRepo.replaceForJob(jobId, renderedChapters);

    const scratchPath = pdfScratchPath(jobId);
    try {
      await renderPdf(metadata, renderedChapters, scratchPath);
      const pdfBytes = await readFile(scratchPath);
      const objectKey = pdfObjectKey(jobId);
      await uploadPdf(objectKey, pdfBytes);
      await jobs.update(jobId, { status: "done", pdfPath: objectKey, error: null });
    } finally {
      await unlink(scratchPath).catch(() => undefined);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await jobs.update(jobId, { status: "failed", error: message });
  }
}
