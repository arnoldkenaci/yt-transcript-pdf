import { describe, expect, it } from "vitest";
import { validateChapterPlan } from "../src/ai/provider.js";

describe("validateChapterPlan", () => {
  it("passes a well-formed plan through", () => {
    const plan = validateChapterPlan(
      {
        chapters: [
          { title: "Intro", overview: "Sets the scene.", start_time: 0, end_time: 10, paragraph_breaks: [0, 5] },
          { title: "Main point", overview: "The core idea.", start_time: 10, end_time: 20, paragraph_breaks: [10] },
        ],
      },
      20,
    );

    expect(plan.chapters).toHaveLength(2);
    expect(plan.chapters[0]).toMatchObject({ order: 0, startTime: 0, endTime: 10, paragraphBreaks: [0, 5] });
    expect(plan.chapters[1]).toMatchObject({ order: 1, startTime: 10, endTime: 20, paragraphBreaks: [10] });
  });

  it("throws when the model returns no usable chapters", () => {
    expect(() => validateChapterPlan({ chapters: [] }, 20)).toThrow();
    expect(() => validateChapterPlan({}, 20)).toThrow();
  });

  it("stitches gaps between chapters into a contiguous timeline", () => {
    // Chapter 1 claims to start at 12, but chapter 0 ends at 10 — a 2s gap.
    const plan = validateChapterPlan(
      {
        chapters: [
          { title: "A", overview: "", start_time: 0, end_time: 10, paragraph_breaks: [0] },
          { title: "B", overview: "", start_time: 12, end_time: 20, paragraph_breaks: [12] },
        ],
      },
      20,
    );

    expect(plan.chapters[0]!.endTime).toBe(plan.chapters[1]!.startTime);
  });

  it("forces the first chapter to start at 0 and the last to end at the transcript duration", () => {
    const plan = validateChapterPlan(
      {
        chapters: [
          { title: "A", overview: "", start_time: 1.5, end_time: 10, paragraph_breaks: [1.5] },
          { title: "B", overview: "", start_time: 10, end_time: 18, paragraph_breaks: [10] },
        ],
      },
      25,
    );

    expect(plan.chapters[0]!.startTime).toBe(0);
    expect(plan.chapters.at(-1)!.endTime).toBe(25);
  });

  it("ensures every chapter has at least the chapter start as a paragraph break", () => {
    const plan = validateChapterPlan(
      { chapters: [{ title: "A", overview: "", start_time: 0, end_time: 10, paragraph_breaks: [] }] },
      10,
    );
    expect(plan.chapters[0]!.paragraphBreaks).toEqual([0]);
  });

  it("sorts, dedupes, and drops out-of-range paragraph breaks", () => {
    const plan = validateChapterPlan(
      {
        chapters: [
          { title: "A", overview: "", start_time: 0, end_time: 10, paragraph_breaks: [5, 5, 2, -1, 10, 999] },
        ],
      },
      10,
    );
    expect(plan.chapters[0]!.paragraphBreaks).toEqual([0, 2, 5]);
  });

  it("drops degenerate chapters where end <= start", () => {
    const plan = validateChapterPlan(
      {
        chapters: [
          { title: "A", overview: "", start_time: 0, end_time: 10, paragraph_breaks: [0] },
          { title: "Bad", overview: "", start_time: 10, end_time: 8, paragraph_breaks: [] },
        ],
      },
      10,
    );
    expect(plan.chapters).toHaveLength(1);
  });
});
