import OpenAI from "openai";
import {
  buildSystemPrompt,
  buildTranscriptBlock,
  chapterPlanJsonSchema,
  validateChapterPlan,
  type ChapteringProvider,
} from "./provider.js";
import type { ChapterPlan, TranscriptSegment } from "../pipeline/types.js";

const DEFAULT_MODEL = "gpt-4o-2024-08-06"; // first GPT-4o snapshot with strict structured outputs

export class OpenAIProvider implements ChapteringProvider {
  readonly name = "openai";
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model = process.env.OPENAI_MODEL || DEFAULT_MODEL) {
    this.client = new OpenAI({ apiKey });
    this.model = model;
  }

  async planChapters(segments: TranscriptSegment[]): Promise<ChapterPlan> {
    const totalDuration = segments.at(-1)?.end ?? 0;
    const transcriptBlock = buildTranscriptBlock(segments);

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: "system", content: buildSystemPrompt() },
        { role: "user", content: `Transcript (start-end: text per line):\n${transcriptBlock}` },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "chapter_plan",
          strict: true,
          schema: chapterPlanJsonSchema(),
        },
      },
    });

    const choice = response.choices[0];
    if (choice?.finish_reason === "length") {
      throw new Error("openai: response truncated before the chapter plan was complete");
    }
    if (choice?.message.refusal) {
      throw new Error(`openai refused: ${choice.message.refusal}`);
    }

    const content = choice?.message.content;
    if (!content) throw new Error("openai: empty response");

    return validateChapterPlan(JSON.parse(content), totalDuration);
  }
}
