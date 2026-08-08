import type { Chapter, ChapterPlan, TranscriptSegment } from "../pipeline/types.js";

/**
 * One method, two implementations, picked at runtime from whichever API key
 * is set (see index.ts). Nothing above this interface should care which.
 */
export interface ChapteringProvider {
  readonly name: string;
  planChapters(segments: TranscriptSegment[]): Promise<ChapterPlan>;
}

/**
 * The model never rewrites the transcript — it only returns chapter titles,
 * overviews, and timestamp markers. Grouping the original words into
 * paragraphs is done deterministically afterwards (see pipeline/paragraphs.ts),
 * which keeps the call cheap (no need to echo a long transcript back) and the
 * output source-faithful (the model can't hallucinate replacement prose).
 */
export function chapterPlanJsonSchema() {
  const chapterSchema = {
    type: "object",
    properties: {
      title: { type: "string" },
      overview: { type: "string" },
      start_time: { type: "number" },
      end_time: { type: "number" },
      paragraph_breaks: { type: "array", items: { type: "number" } },
    },
    required: ["title", "overview", "start_time", "end_time", "paragraph_breaks"],
    additionalProperties: false,
  };

  return {
    type: "object",
    properties: {
      chapters: { type: "array", items: chapterSchema },
    },
    required: ["chapters"],
    additionalProperties: false,
  };
}

const DEFAULT_CHAPTER_LANGUAGE = "Albanian";

/**
 * `title`/`overview` are the only free-text the model writes (everything else
 * is structure), so they're the one place a language preference applies.
 * `CHAPTER_LANGUAGE` (e.g. "English") overrides the default below; transcript
 * content itself is never touched, so it stays in whatever language the
 * source captions are in regardless of this setting.
 */
function languageInstruction(): string {
  const language = process.env.CHAPTER_LANGUAGE?.trim() || DEFAULT_CHAPTER_LANGUAGE;
  return `\n\n## Language\nWrite \`title\` and \`overview\` in ${language}, regardless of the transcript's language.`;
}

export function buildSystemPrompt(): string {
  return (
    [
      "You are given a timestamped video transcript. Analyze it and return a JSON structure",
      "with semantic chapters. You do NOT rewrite, repeat, or paraphrase any transcript text —",
      "only return chapter titles, one-sentence overviews, and timestamp markers (float seconds).",
      "",
      "## Chapters",
      "- Break the video into semantically meaningful chapters (topic shifts). Prefer fewer,",
      "  meaningful chapters over many small ones; merge adjacent short topics.",
      "- `title`: 4-10 words.",
      "- `overview`: one sentence framing what the chapter covers, not a summary of conclusions.",
      "",
      "## paragraph_breaks",
      "Timestamps (float seconds) marking where each paragraph begins within a chapter.",
      "Identify breaks at natural topic micro-shifts, new examples, pauses, or rhetorical",
      "transitions. Aim for roughly 3-8 sentences of speech per paragraph.",
      "",
      "## Hard constraints",
      "1. The first chapter's start_time must be 0.0.",
      "2. The last chapter's end_time must equal the transcript's final timestamp.",
      "3. Chapters are contiguous: chapters[N+1].start_time equals chapters[N].end_time.",
      "   No gaps, no overlaps.",
      "4. The first entry in each chapter's paragraph_breaks must equal that chapter's start_time.",
      "5. All paragraph_breaks fall within [start_time, end_time) and are strictly increasing.",
      "6. Every chapter has at least one paragraph break (the chapter start itself).",
      "7. Do not include or paraphrase transcript text in any field.",
      "",
      "## Quality guidance",
      "Use structural cues (\"let's move on to\", \"the second point is\", \"now,\") as strong",
      "chapter signals.",
    ].join("\n") + languageInstruction()
  );
}

export function buildTranscriptBlock(segments: TranscriptSegment[]): string {
  return segments.map((s) => `${s.start.toFixed(2)}-${s.end.toFixed(2)}: ${s.text}`).join("\n");
}

/**
 * Validate and repair whatever the model returned.
 *
 * A schema constrains the shape, not the invariants (contiguity, ordering) —
 * those are re-checked and repaired here so a slightly-off response still
 * produces a usable, gap-free chapter plan instead of a downstream crash.
 */
export function validateChapterPlan(raw: unknown, totalDuration: number): ChapterPlan {
  const input = raw as { chapters?: unknown };
  const rawChapters = Array.isArray(input?.chapters) ? input.chapters : [];

  type RawChapter = {
    title?: unknown;
    overview?: unknown;
    start_time?: unknown;
    end_time?: unknown;
    paragraph_breaks?: unknown;
  };

  const parsed = rawChapters
    .map((c) => c as RawChapter)
    .map((c) => ({
      title: typeof c.title === "string" && c.title.trim() ? c.title.trim() : "Pa titull",
      overview: typeof c.overview === "string" ? c.overview.trim() : "",
      startTime: Number(c.start_time),
      endTime: Number(c.end_time),
      paragraphBreaks: Array.isArray(c.paragraph_breaks)
        ? c.paragraph_breaks.map(Number).filter((n) => Number.isFinite(n))
        : [],
    }))
    .filter((c) => Number.isFinite(c.startTime) && Number.isFinite(c.endTime) && c.endTime > c.startTime)
    .sort((a, b) => a.startTime - b.startTime);

  if (parsed.length === 0) throw new Error("chaptering model returned no usable chapters");

  const chapters: Chapter[] = parsed.map((c, i) => {
    // Stitch chapters into a contiguous, gap-free timeline covering the whole
    // transcript: first starts at 0, last ends at the transcript's duration,
    // and every boundary in between is shared between neighbours.
    const startTime = i === 0 ? 0 : parsed[i - 1]!.endTime;
    const endTime = i === parsed.length - 1 ? totalDuration : c.endTime;

    const breaks = Array.from(new Set([startTime, ...c.paragraphBreaks]))
      .filter((t) => t >= startTime && t < endTime)
      .sort((a, b) => a - b);

    return {
      order: i,
      title: c.title,
      overview: c.overview,
      startTime,
      endTime,
      paragraphBreaks: breaks.length > 0 ? breaks : [startTime],
    };
  });

  return { chapters };
}
