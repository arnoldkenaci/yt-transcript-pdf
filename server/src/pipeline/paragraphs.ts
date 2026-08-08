import type { ChapterPlan, RenderedChapter, RenderedParagraph, TranscriptSegment } from "./types.js";

/**
 * Deterministic grouping: the AI never rewrites transcript text, only picks
 * paragraph-break timestamps (see ai/provider.ts). This buckets each original
 * segment into the paragraph whose break time is the nearest one at or before
 * the segment's own start time, then joins the bucket's segment texts in
 * order. Pure and AI-free, so it's cheap to unit-test against golden output.
 */
export function groupIntoChapters(segments: TranscriptSegment[], plan: ChapterPlan): RenderedChapter[] {
  const sorted = [...segments].sort((a, b) => a.start - b.start);

  return [...plan.chapters]
    .sort((a, b) => a.order - b.order)
    .map((chapter) => {
      const chapterSegments = sorted.filter((s) => s.start >= chapter.startTime && s.start < chapter.endTime);
      const breaks = [...chapter.paragraphBreaks].sort((a, b) => a - b);

      const buckets = new Map<number, string[]>();
      for (const seg of chapterSegments) {
        let bucket = breaks[0] ?? chapter.startTime;
        for (const b of breaks) {
          if (b <= seg.start) bucket = b;
          else break;
        }
        const list = buckets.get(bucket);
        if (list) list.push(seg.text);
        else buckets.set(bucket, [seg.text]);
      }

      const paragraphs: RenderedParagraph[] = [...buckets.entries()]
        .sort(([a], [b]) => a - b)
        .map(([startTime, texts], i) => ({
          order: i,
          startTime,
          text: texts.join(" "),
        }));

      return {
        order: chapter.order,
        title: chapter.title,
        overview: chapter.overview,
        startTime: chapter.startTime,
        endTime: chapter.endTime,
        paragraphs,
      };
    });
}
