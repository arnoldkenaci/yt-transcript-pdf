import { ProxyAgent } from "undici";
import type { VideoMetadata } from "./types.js";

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

async function fetchWithUserAgent(url: string): Promise<Response> {
  return fetch(url, {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9" },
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

export async function listCaptionTracks(url: string): Promise<CaptionTrack[]> {
  const player = await fetchPlayerResponse(extractVideoId(url));
  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  return tracks.map((t) => ({ language: t.languageCode, kind: t.kind === "asr" ? "auto" : "manual" }));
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
  const player = await fetchPlayerResponse(extractVideoId(url));
  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];

  const track =
    tracks.find((t) => t.languageCode === lang && t.kind !== "asr") ?? tracks.find((t) => t.languageCode === lang);
  if (!track) {
    throw new CaptionsUnavailableError(`no captions available for language "${lang}"`);
  }

  const res = await fetchWithUserAgent(`${track.baseUrl}&fmt=vtt`);
  if (!res.ok) throw new Error(`youtube: failed to fetch captions (${res.status})`);
  return res.text();
}
