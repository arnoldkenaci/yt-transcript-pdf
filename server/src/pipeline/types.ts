export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface Chapter {
  order: number;
  title: string;
  overview: string;
  startTime: number;
  endTime: number;
  paragraphBreaks: number[];
}

export interface ChapterPlan {
  chapters: Chapter[];
}

export interface VideoMetadata {
  videoId: string;
  title: string;
  channel: string;
  durationSeconds: number;
  thumbnailUrl: string | null;
}

export interface RenderedParagraph {
  order: number;
  startTime: number;
  text: string;
}

export interface RenderedChapter {
  order: number;
  title: string;
  overview: string;
  startTime: number;
  endTime: number;
  paragraphs: RenderedParagraph[];
}
