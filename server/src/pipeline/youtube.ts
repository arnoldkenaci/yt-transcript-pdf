import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile, chmod as chmodFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { ProxyAgent } from "undici";
import type { VideoMetadata } from "./types.js";

const execFileAsync = promisify(execFile);

/**
 * Replaces shelling out to yt-dlp: fetches the YouTube watch page directly
 * and scrapes the embedded `ytInitialPlayerResponse` JSON blob (the same
 * data yt-dlp itself parses internally). Metadata and caption track URLs
 * both live in this one blob, so every export here shares one HTTP fetch
 * per call. Traded yt-dlp's maturity/resilience for a footprint small enough
 * to bundle in a serverless function — this is more fragile to YouTube
 * changing its page structure, and won't get yt-dlp's community fixes.
 */
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// YouTube blocks requests from most datacenter/serverless IP ranges (including
// Netlify's), so requests are routed through a residential proxy when configured.
const proxyAgent = process.env.PROXY_URL ? new ProxyAgent(process.env.PROXY_URL) : undefined;

async function fetchWithUserAgent(url: string, userAgent: string = USER_AGENT): Promise<Response> {
  return fetch(url, {
    headers: { "User-Agent": userAgent, "Accept-Language": "en-US,en;q=0.9" },
    ...(proxyAgent ? { dispatcher: proxyAgent } : {}),
  });
}

function extractVideoId(url: string): string {
  const u = new URL(url);
  const host = u.hostname.replace(/^www\./, "");
  if (host === "youtu.be") return u.pathname.slice(1);
  if (host === "youtube.com" || host === "m.youtube.com") {
    if (u.pathname === "/watch") {
      const id = u.searchParams.get("v");
      if (id) return id;
    } else if (u.pathname.startsWith("/shorts/")) {
      return u.pathname.slice("/shorts/".length);
    } else if (u.pathname.startsWith("/live/")) {
      return u.pathname.slice("/live/".length);
    }
  }
  throw new Error(`not a recognizable YouTube URL: ${url}`);
}

export function isValidYoutubeUrl(url: string): boolean {
  try {
    return extractVideoId(url).length > 0;
  } catch {
    return false;
  }
}

/**
 * Scans forward from the first `{` after `marker`, tracking brace/string
 * depth, to find the JSON blob's real end. A lazy regex (`/= (\{.*?\});/`)
 * would truncate early on any `};` that happens to appear inside a nested
 * string value, which real player-response payloads do contain.
 */
function extractJsonAfter(html: string, marker: string): unknown {
  const markerIndex = html.indexOf(marker);
  if (markerIndex === -1) throw new Error(`youtube: could not find "${marker}" in page`);

  const start = html.indexOf("{", markerIndex);
  if (start === -1) throw new Error(`youtube: no JSON object after "${marker}"`);

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) return JSON.parse(html.slice(start, i + 1));
    }
  }
  throw new Error(`youtube: unbalanced JSON after "${marker}"`);
}

interface CaptionTrackRaw {
  baseUrl: string;
  languageCode: string;
  kind?: string; // "asr" for auto-generated
}

interface PlayerResponse {
  playabilityStatus?: { status?: string; reason?: string };
  videoDetails?: {
    videoId: string;
    title: string;
    author?: string;
    lengthSeconds?: string;
    thumbnail?: { thumbnails?: Array<{ url: string }> };
  };
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: CaptionTrackRaw[];
    };
  };
}

async function fetchPlayerResponse(videoId: string): Promise<PlayerResponse> {
  const res = await fetchWithUserAgent(`https://www.youtube.com/watch?v=${videoId}`);
  if (!res.ok) throw new Error(`youtube: failed to fetch video page (${res.status})`);

  const html = await res.text();
  const player = extractJsonAfter(html, "var ytInitialPlayerResponse = ") as PlayerResponse;

  const status = player.playabilityStatus?.status;
  if (status && status !== "OK") {
    const reason = player.playabilityStatus?.reason;
    throw new Error(`youtube: video is not playable (${status}${reason ? `: ${reason}` : ""})`);
  }

  return player;
}

export async function fetchMetadata(url: string): Promise<VideoMetadata> {
  const player = await fetchPlayerResponse(extractVideoId(url));
  const details = player.videoDetails;
  if (!details) throw new Error("youtube: no videoDetails in player response");

  // YouTube lists thumbnails smallest-first.
  const thumbnails = details.thumbnail?.thumbnails ?? [];

  return {
    videoId: details.videoId,
    title: details.title,
    channel: details.author ?? "Unknown",
    durationSeconds: details.lengthSeconds ? Number(details.lengthSeconds) : 0,
    thumbnailUrl: thumbnails.at(-1)?.url ?? null,
  };
}

export interface CaptionTrack {
  language: string;
  kind: "manual" | "auto";
}

/**
 * Caption tracks/content are fetched via a real yt-dlp binary rather than a
 * hand-rolled request, unlike metadata above. The default WEB client (as
 * used by fetchPlayerResponse) returns caption URLs that respond HTTP 200
 * with an empty body for auto-generated tracks — YouTube enforces anti-bot
 * checks there that a bare fetch() can't clear, and hand-rolling an
 * alternate InnerTube client request (tried and reverted) wasn't convincing
 * enough either. yt-dlp constructs a genuinely complete client request
 * (proper session context, matched headers) that clears it reliably, which
 * this project's own yt-dlp-based sibling service (reel-creator) also
 * depends on for the same reason.
 *
 * Pinned to a specific release rather than "latest" so a yt-dlp update can't
 * silently change behavior underneath a deployed function — bump
 * deliberately, re-validating against a real video first.
 */
const YTDLP_VERSION = "2026.07.04";
const DEFAULT_YTDLP_BINARY_URL = `https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp_linux`;
const YTDLP_PATH = join(tmpdir(), "yt-dlp");

// Matches this project's own reel-creator service's validated combo — falls
// through clients until one returns real caption data instead of an empty
// PoToken-gated response.
const YTDLP_EXTRACTOR_ARGS = "youtube:player_client=default,tv_embedded,web_safari";

/**
 * Downloads the yt-dlp standalone binary into /tmp on first use, mirroring
 * the lazy-fetch-at-cold-start pattern already used for the Chromium pack in
 * render.ts — keeps the deployed function bundle small. Cached across warm
 * invocations of the same execution environment.
 */
async function ensureYtDlpBinary(): Promise<string> {
  if (existsSync(YTDLP_PATH)) return YTDLP_PATH;

  const binaryUrl = process.env.YTDLP_BINARY_URL || DEFAULT_YTDLP_BINARY_URL;
  const res = await fetch(binaryUrl);
  if (!res.ok) throw new Error(`yt-dlp: failed to download binary (${res.status})`);

  await writeFile(YTDLP_PATH, new Uint8Array(await res.arrayBuffer()));
  await chmodFile(YTDLP_PATH, 0o755);
  return YTDLP_PATH;
}

function ytDlpCommonArgs(): string[] {
  const args = ["--extractor-args", YTDLP_EXTRACTOR_ARGS, "--no-warnings"];
  if (process.env.PROXY_URL) args.push("--proxy", process.env.PROXY_URL);
  return args;
}

interface YtDlpInfo {
  subtitles?: Record<string, unknown>;
  automatic_captions?: Record<string, unknown>;
}

export async function listCaptionTracks(url: string): Promise<CaptionTrack[]> {
  const bin = await ensureYtDlpBinary();
  const { stdout } = await execFileAsync(
    bin,
    ["--dump-json", "--skip-download", ...ytDlpCommonArgs(), url],
    { maxBuffer: 32 * 1024 * 1024 },
  );
  const info = JSON.parse(stdout) as YtDlpInfo;

  const manual = Object.keys(info.subtitles ?? {});
  // automatic_captions also lists ~150 auto-*translated* pseudo-languages
  // alongside the real track — only the "-orig" suffixed key marks the
  // actual untranslated auto-generated track, so only those are surfaced.
  const auto = Object.keys(info.automatic_captions ?? {})
    .filter((lang) => lang.endsWith("-orig"))
    .map((lang) => lang.slice(0, -"-orig".length));

  return [
    ...manual.map((language) => ({ language, kind: "manual" as const })),
    ...auto.map((language) => ({ language, kind: "auto" as const })),
  ];
}

/**
 * Thrown only when the requested language genuinely has no caption track —
 * the one case where retrying with a different track is the right move. Any
 * other failure (network error, rate limit, video unavailable, …) propagates
 * as a plain Error instead, since falling back to a random other-language
 * track would just mask the real problem.
 */
export class CaptionsUnavailableError extends Error {}

/** Fetches captions for `lang` (preferring manual over auto) and returns the raw VTT text. */
export async function fetchCaptionsVtt(url: string, lang: string): Promise<string> {
  const bin = await ensureYtDlpBinary();
  const workDir = await mkdtemp(join(tmpdir(), "yt-captions-"));
  try {
    await execFileAsync(
      bin,
      [
        "--skip-download",
        "--write-subs",
        "--write-auto-subs",
        "--sub-langs",
        lang,
        "--sub-format",
        "vtt",
        "-o",
        join(workDir, "%(id)s"),
        ...ytDlpCommonArgs(),
        url,
      ],
      { maxBuffer: 32 * 1024 * 1024 },
    );

    // yt-dlp exits 0 and writes nothing when the language genuinely has no
    // track, rather than erroring — that's the CaptionsUnavailableError case.
    const files = await readdir(workDir);
    const vttFile = files.find((f) => f.endsWith(".vtt"));
    if (!vttFile) {
      throw new CaptionsUnavailableError(`no captions available for language "${lang}"`);
    }
    return await readFile(join(workDir, vttFile), "utf8");
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
