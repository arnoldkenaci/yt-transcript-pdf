import { tmpdir } from "node:os";
import { resolve } from "node:path";

/**
 * Scratch path for a job's PDF during rendering. Netlify Functions have no
 * persistent disk — this is only ever a staging location the background
 * function writes to, uploads to Supabase Storage from, then deletes.
 */
export function pdfScratchPath(jobId: string): string {
  return resolve(tmpdir(), `${jobId}.pdf`);
}

/** The Supabase Storage object key a job's rendered PDF is stored under. */
export function pdfObjectKey(jobId: string): string {
  return `${jobId}.pdf`;
}
