import { describe, expect, it } from "vitest";
import { groupIntoChapters } from "../src/pipeline/paragraphs.js";
import type { ChapterPlan, TranscriptSegment } from "../src/pipeline/types.js";

const segments: TranscriptSegment[] = [
  { start: 0, end: 5, text: "Intro sentence one." },
  { start: 5, end: 8, text: "Intro sentence two." },
  { start: 8, end: 12, text: "Second para of chapter one." },
  { start: 12, end: 15, text: "More of second para." },
  { start: 15, end: 20, text: "Chapter two starts here." },
  { start: 20, end: 30, text: "Chapter two continues." },
];

const plan: ChapterPlan = {
  chapters: [
    { order: 0, title: "Chapter One", overview: "", startTime: 0, endTime: 15, paragraphBreaks: [0, 8] },
    { order: 1, title: "Chapter Two", overview: "", startTime: 15, endTime: 30, paragraphBreaks: [15, 20] },
  ],
};

describe("groupIntoChapters", () => {
  const result = groupIntoChapters(segments, plan);

  it("produces one rendered chapter per plan chapter, in order", () => {
    expect(result.map((c) => c.title)).toEqual(["Chapter One", "Chapter Two"]);
  });

  it("joins segments sharing a paragraph break, in segment order", () => {
    expect(result[0]!.paragraphs).toEqual([
      { order: 0, startTime: 0, text: "Intro sentence one. Intro sentence two." },
      { order: 1, startTime: 8, text: "Second para of chapter one. More of second para." },
    ]);
  });

  it("assigns each segment to the nearest preceding break, not just the chapter start", () => {
    expect(result[1]!.paragraphs).toEqual([
      { order: 0, startTime: 15, text: "Chapter two starts here." },
      { order: 1, startTime: 20, text: "Chapter two continues." },
    ]);
  });

  it("never invents or drops words: concatenating every paragraph reproduces every segment", () => {
    const allParagraphText = result.flatMap((c) => c.paragraphs.map((p) => p.text)).join(" ");
    for (const seg of segments) {
      expect(allParagraphText).toContain(seg.text);
    }
  });

  it("a segment right at a chapter boundary is not lost", () => {
    // segment starting exactly at 15 belongs to chapter two (start >= boundary),
    // not chapter one — chapters partition [start, end) ranges.
    const chapterOneText = result[0]!.paragraphs.map((p) => p.text).join(" ");
    expect(chapterOneText).not.toContain("Chapter two starts here.");
  });
});
