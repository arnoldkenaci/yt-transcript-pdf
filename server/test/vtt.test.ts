import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseVtt } from "../src/pipeline/vtt.js";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const readFixture = (name: string) => readFileSync(join(FIXTURES, name), "utf-8");

describe("parseVtt: manual (non-rolling) captions", () => {
  const segments = parseVtt(readFixture("manual-caption-sample.vtt"));

  it("keeps every line, since none repeat", () => {
    expect(segments.map((s) => s.text)).toEqual([
      "All right, so here we are, in front of the",
      "elephants",
      "the cool thing about these guys is that they",
      "have really...",
      "really really long trunks",
      "and that's cool",
      "(baaaaaaaaaaahhh!!)",
      "and that's pretty much all there is to",
      "say",
    ]);
  });

  it("is ordered and gap-free between start/end", () => {
    for (const s of segments) expect(s.end).toBeGreaterThan(s.start);
    for (let i = 1; i < segments.length; i++) {
      expect(segments[i]!.start).toBeGreaterThanOrEqual(segments[i - 1]!.start);
    }
  });
});

describe("parseVtt: YouTube auto-generated rolling captions", () => {
  const segments = parseVtt(readFixture("auto-caption-sample.vtt"));

  it("drops the repeated rolling-window text", () => {
    // The raw fixture repeats almost every line across 2-3 consecutive cues;
    // a naive join would duplicate most of the transcript.
    for (let i = 1; i < segments.length; i++) {
      expect(segments[i]!.text).not.toBe(segments[i - 1]!.text);
    }
  });

  it("reconstructs the first spoken line at its cue start time", () => {
    expect(segments[0]).toMatchObject({
      start: 13.28,
      text: "a few years ago I broke into my own",
    });
  });

  it("produces non-empty, non-degenerate segments", () => {
    expect(segments.length).toBeGreaterThan(10);
    for (const s of segments) {
      expect(s.text.length).toBeGreaterThan(0);
      expect(s.end).toBeGreaterThan(s.start);
    }
  });
});
