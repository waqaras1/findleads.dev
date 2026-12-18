export type LlmTier = "fast" | "reply";

const DEFAULT_GEMINI_FAST_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_GEMINI_REPLY_MODEL = "gemini-4-hydrogen";
const DEFAULT_OPENAI_FAST_MODEL = "gpt-6-luna";
const DEFAULT_OPENAI_REPLY_MODEL = "gpt-6.2-sol";

function cleanModelId(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim().replace(/^models\//, "");
  return trimmed || fallback;
}

export function resolveGeminiModelChain(tier: LlmTier = "fast"): string[] {
  const fastModel = cleanModelId(
    process.env.GEMINI_FAST_MODEL || process.env.GEMINI_MODEL,
    DEFAULT_GEMINI_FAST_MODEL
  );

  if (tier === "fast") {
    return Array.from(new Set([fastModel, DEFAULT_GEMINI_FAST_MODEL]));
  }

  const replyModel = cleanModelId(
    process.env.GEMINI_REPLY_MODEL,
    DEFAULT_GEMINI_REPLY_MODEL
  );
  return Array.from(
    new Set([replyModel, fastModel, DEFAULT_GEMINI_FAST_MODEL])
  );
}

export function resolveOpenAiModelChain(tier: LlmTier = "fast"): string[] {
  const fastModel = cleanModelId(
    process.env.OPENAI_FAST_MODEL,
    DEFAULT_OPENAI_FAST_MODEL
  );

  if (tier === "fast") {
    return [fastModel];
  }

  const replyModel = cleanModelId(
    process.env.OPENAI_REPLY_MODEL,
    DEFAULT_OPENAI_REPLY_MODEL
  );
  return Array.from(new Set([replyModel, fastModel]));
}

export function buildGeminiGenerationConfig(
  model: string,
  options?: { temperature?: number; maxOutputTokens?: number }
): Record<string, unknown> {
  const config: Record<string, unknown> = {
    responseMimeType: "application/json",
    temperature: options?.temperature ?? 0.2,
  };

  if (/gemini-4/i.test(model)) {
    config.thinkingConfig = { thinkingLevel: "LOW" };
    config.maxOutputTokens = Math.max(2048, options?.maxOutputTokens ?? 2048);
  } else if (/gemini-3/i.test(model)) {
    config.thinkingConfig = { thinkingLevel: "minimal" };
    if (options?.maxOutputTokens) {
      config.maxOutputTokens = options.maxOutputTokens;
    }
  } else if (options?.maxOutputTokens) {
    config.maxOutputTokens = options.maxOutputTokens;
  }

  return config;
}

export function buildOpenAiChatBody(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  options?: {
    includeTemperature?: boolean;
    temperature?: number;
    maxCompletionTokens?: number;
  }
): Record<string, unknown> {
  const isModernReasoningFamily = /^gpt-[56]/i.test(model);
  const body: Record<string, unknown> = {
    model,
    response_format: { type: "json_object" },
    max_completion_tokens: options?.maxCompletionTokens ?? 1600,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };

  if (!isModernReasoningFamily || options?.includeTemperature === true) {
    body.temperature = options?.temperature ?? 0.2;
  }

  return body;
}
