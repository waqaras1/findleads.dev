export type LlmTier = "fast" | "reply";
export type ResearchModelChoice = "auto" | "gemini" | "claude" | "openai";
export type ResearchModelProvider = "gemini" | "claude" | "openai";

const DEFAULT_GEMINI_FAST_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_GEMINI_REPLY_MODEL = "gemini-4-hydrogen";
const DEFAULT_OPENAI_FAST_MODEL = "gpt-6-luna";
const DEFAULT_OPENAI_REPLY_MODEL = "gpt-6.2-sol";
const DEFAULT_ANTHROPIC_CHAT_MODEL = "claude-sonnet-5-5";

export function normalizeResearchModelChoice(raw: unknown): ResearchModelChoice {
  if (raw === "gemini" || raw === "claude" || raw === "openai" || raw === "auto") {
    return raw;
  }
  return "auto";
}

export function resolveAnthropicChatModel(): string {
  return cleanModelId(
    process.env.ANTHROPIC_CHAT_MODEL,
    DEFAULT_ANTHROPIC_CHAT_MODEL
  );
}

export function getAvailableResearchModels(): Record<ResearchModelChoice, boolean> {
  return {
    auto: true,
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    claude: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
  };
}

export function getResearchModelProviderOrder(
  choice: ResearchModelChoice
): ResearchModelProvider[] {
  if (choice === "claude") return ["claude", "gemini", "openai"];
  if (choice === "openai") return ["openai", "gemini", "claude"];
  return ["gemini", "openai", "claude"];
}

export function formatResearchModelLabel(
  provider: ResearchModelProvider,
  options?: { googleGrounded?: boolean }
): string {
  const base =
    provider === "claude"
      ? "Claude 5.5"
      : provider === "openai"
        ? "GPT-6.2"
        : "Gemini 4";
  return options?.googleGrounded ? `${base} · Google Search` : base;
}

export async function callAnthropicText(params: {
  system: string;
  userPrompt: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<string | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;

  const model = params.model?.trim() || resolveAnthropicChatModel();
  const fetchFn = params.fetchImpl ?? fetch;

  try {
    const response = await fetchFn("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: AbortSignal.timeout(params.timeoutMs ?? 12_000),
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: params.maxTokens ?? 1024,
        temperature: params.temperature ?? 0.35,
        system: params.system,
        messages: [{ role: "user", content: params.userPrompt }],
      }),
    });

    if (!response.ok) return null;

    const payload = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    if (!Array.isArray(payload.content)) return null;

    const text = payload.content
      .filter(
        (block): block is { type: "text"; text: string } =>
          block?.type === "text" && typeof block.text === "string"
      )
      .map((block) => block.text)
      .join("\n")
      .trim();

    return text || null;
  } catch {
    return null;
  }
}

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
