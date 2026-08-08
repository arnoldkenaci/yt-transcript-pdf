import { AnthropicProvider } from "./anthropic.js";
import { OpenAIProvider } from "./openai.js";
import type { ChapteringProvider } from "./provider.js";
import type { ChapterPlan, TranscriptSegment } from "../pipeline/types.js";

export interface ProviderStatus {
  configured: boolean;
  provider: string | null;
  reason?: string;
}

let cached: ChapteringProvider | null | undefined;

/**
 * Pick a provider from the environment. `AI_PROVIDER` forces a choice;
 * otherwise whichever key is present wins, OpenAI first. Resolution is
 * memoised but not at module load, so tests and scripts can set env vars
 * first.
 */
function resolveProvider(): ChapteringProvider | null {
  if (cached !== undefined) return cached;

  const forced = process.env.AI_PROVIDER?.toLowerCase();
  const openaiKey = process.env.OPENAI_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;

  if (forced === "openai") {
    cached = openaiKey ? new OpenAIProvider(openaiKey) : null;
  } else if (forced === "anthropic") {
    cached = anthropicKey ? new AnthropicProvider(anthropicKey) : null;
  } else if (openaiKey) {
    cached = new OpenAIProvider(openaiKey);
  } else if (anthropicKey) {
    cached = new AnthropicProvider(anthropicKey);
  } else {
    cached = null;
  }

  return cached;
}

/** Forget the memoised provider. For tests. */
export function resetProvider(): void {
  cached = undefined;
}

export function providerStatus(): ProviderStatus {
  const provider = resolveProvider();
  if (provider) return { configured: true, provider: provider.name };

  const forced = process.env.AI_PROVIDER?.toLowerCase();
  if (forced) {
    return {
      configured: false,
      provider: null,
      reason: `AI_PROVIDER is set to "${forced}" but its API key is missing`,
    };
  }
  return {
    configured: false,
    provider: null,
    reason: "Set OPENAI_API_KEY or ANTHROPIC_API_KEY to enable transcript organization",
  };
}

export async function planChapters(segments: TranscriptSegment[]): Promise<ChapterPlan> {
  const provider = resolveProvider();
  if (!provider) throw new Error(providerStatus().reason ?? "no AI provider configured");
  return provider.planChapters(segments);
}

export { validateChapterPlan, chapterPlanJsonSchema } from "./provider.js";
export type { ChapteringProvider } from "./provider.js";
