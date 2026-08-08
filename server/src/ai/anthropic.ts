import Anthropic from "@anthropic-ai/sdk";
import {
  buildSystemPrompt,
  buildTranscriptBlock,
  chapterPlanJsonSchema,
  validateChapterPlan,
  type ChapteringProvider,
} from "./provider.js";
import type { ChapterPlan, TranscriptSegment } from "../pipeline/types.js";

const DEFAULT_MODEL = "claude-sonnet-5";

export class AnthropicProvider implements ChapteringProvider {
  readonly name = "anthropic";
  private client: Anthropic;
  private model: string;

  constructor(apiKey: string, model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL) {
    this.client = new Anthropic({ apiKey });
    this.model = model;
  }

  async planChapters(segments: TranscriptSegment[]): Promise<ChapterPlan> {
    const totalDuration = segments.at(-1)?.end ?? 0;
    const transcriptBlock = buildTranscriptBlock(segments);

    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: 8192,
      system: buildSystemPrompt(),
      messages: [
        {
          role: "user",
          content: [
            `Transcript (start-end: text per line):\n${transcriptBlock}`,
            "",
            "Respond with ONLY a JSON object matching this shape (no prose, no markdown fences):",
            JSON.stringify(chapterPlanJsonSchema()),
          ].join("\n"),
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      throw new Error("anthropic: request was declined by safety classifiers");
    }
    if (response.stop_reason === "max_tokens") {
      throw new Error("anthropic: response truncated before the chapter plan was complete");
    }

    const text = response.content.find((block): block is Anthropic.TextBlock => block.type === "text")?.text;
    if (!text) throw new Error("anthropic: empty response");

    const jsonText = extractJson(text);
    return validateChapterPlan(JSON.parse(jsonText), totalDuration);
  }
}

/** Strip markdown code fences if the model wrapped the JSON in one despite instructions. */
function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  return fenced ? fenced[1]!.trim() : text.trim();
}
