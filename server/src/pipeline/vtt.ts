import type { TranscriptSegment } from "./types.js";

interface Cue {
  start: number;
  end: number;
  lines: string[];
}

const TIME_RE = /(\d{2}):(\d{2}):(\d{2})\.(\d{3})/;
const CUE_TIMING_RE = /^(\d{2}:\d{2}:\d{2}\.\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}\.\d{3})/;

function parseTimestamp(raw: string): number {
  const m = raw.match(TIME_RE);
  if (!m) return 0;
  const [, h, min, s, ms] = m;
  return Number(h) * 3600 + Number(min) * 60 + Number(s) + Number(ms) / 1000;
}

/** Strip `<c>...</c>` word wrappers and inline `<00:00:00.000>` word-timing tags. */
function stripTags(line: string): string {
  return line.replace(/<[^>]+>/g, "").trim();
}

function parseCues(vtt: string): Cue[] {
  const lines = vtt.replace(/\r\n/g, "\n").split("\n");
  const cues: Cue[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const m = line.match(CUE_TIMING_RE);
    if (m) {
      const start = parseTimestamp(m[1]!);
      const end = parseTimestamp(m[2]!);
      i++;
      const textLines: string[] = [];
      // A truly empty line ends the cue block. YouTube's auto-captions also
      // sprinkle in lines containing a single space around the real text —
      // those aren't cue separators, so only a zero-length line counts.
      while (i < lines.length && lines[i] !== "") {
        textLines.push(stripTags(lines[i]!));
        i++;
      }
      cues.push({ start, end, lines: textLines.filter((l) => l.length > 0) });
    } else {
      i++;
    }
  }

  return cues;
}

/**
 * YouTube auto-generated captions render as a rolling "karaoke" window: each
 * cue repeats the previous cue's last line verbatim and appends the newly
 * spoken words as a fresh line, plus a near-zero-duration "transition" cue
 * between them. Naively joining every cue's text would duplicate most of the
 * transcript.
 *
 * A single rule handles both this and plain (manual/non-rolling) captions
 * uniformly: within each cue, keep a line only if it differs from the last
 * line already kept. For rolling captions that drops every repeated line and
 * keeps exactly the new fragment; for plain captions no line ever repeats, so
 * nothing is dropped.
 */
export function parseVtt(vtt: string): TranscriptSegment[] {
  const cues = parseCues(vtt);
  const raw: Array<{ start: number; text: string }> = [];
  let lastLine = "";

  for (const cue of cues) {
    const kept: string[] = [];
    for (const line of cue.lines) {
      if (line === lastLine) continue;
      kept.push(line);
      lastLine = line;
    }

    // Multiple new lines in one cue (e.g. a two-line manual caption) share no
    // sub-cue timing info, so spread them evenly across the cue's own span
    // instead of stamping them all with cue.start — otherwise every line but
    // the last collapses to a zero-duration segment against its follower.
    const span = cue.end - cue.start;
    kept.forEach((text, idx) => {
      raw.push({ start: cue.start + (span * idx) / kept.length, text });
    });
  }

  const finalEnd = cues.at(-1)?.end ?? 0;
  const segments: TranscriptSegment[] = raw.map((seg, i) => ({
    start: seg.start,
    end: raw[i + 1]?.start ?? finalEnd,
    text: seg.text,
  }));

  // Guard against a cue whose transition collapsed start === end.
  return segments.filter((s) => s.end > s.start && s.text.length > 0);
}
