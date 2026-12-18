import { captureAiGeneration } from "../analytics/server.ts";
import {
  buildGeminiGenerationConfig,
  buildOpenAiChatBody,
  type LlmTier,
  resolveGeminiModelChain,
  resolveOpenAiModelChain,
} from "./llm-models.ts";

export type LlmProvider = "gemini" | "openai";
export type { LlmTier } from "./llm-models.ts";

// Identity for AI Observability. One trace id per user-facing turn (a scan or
// a reply draft), shared by every LLM call in it; the session id groups the
// traces that belong together (a reply draft shares its scan's id).
export interface LlmTraceContext {
  name: string;
  traceId: string;
  sessionId?: string | null;
  distinctId?: string;
}

interface GenerationRecord {
  provider: string;
  model: string;
  baseUrl: string;
  requestUrl: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  startedAt: number;
  httpStatus?: number;
  outputText?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  error?: unknown;
}

function recordGeneration(
  trace: LlmTraceContext | undefined,
  g: GenerationRecord
): void {
  if (!trace) return;
  const isError = g.error !== undefined || (g.httpStatus ?? 200) >= 400;
  captureAiGeneration(trace.distinctId, trace.traceId, {
    $ai_session_id: trace.sessionId ?? null,
    $ai_span_name: trace.name,
    $ai_provider: g.provider,
    $ai_model: g.model,
    $ai_base_url: g.baseUrl,
    $ai_request_url: g.requestUrl,
    $ai_input: [
      { role: "system", content: g.systemPrompt },
      { role: "user", content: g.userPrompt },
    ],
    $ai_output_choices: g.outputText
      ? [{ role: "assistant", content: g.outputText }]
      : [],
    $ai_input_tokens: g.inputTokens,
    $ai_output_tokens: g.outputTokens,
    $ai_latency: (Date.now() - g.startedAt) / 1000,
    $ai_temperature: g.temperature,
    $ai_stream: false,
    $ai_http_status: g.httpStatus,
    $ai_is_error: isError,
    ...(isError
      ? {
          $ai_error:
            g.error instanceof Error
              ? g.error.message
              : g.error !== undefined
                ? String(g.error)
                : `HTTP ${g.httpStatus}`,
        }
      : {}),
  });
}

function stripJsonFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function parseJsonPayload<T>(raw: string): T | null {
  try {
    return JSON.parse(stripJsonFences(raw)) as T;
  } catch {
    return null;
  }
}

async function attemptGeminiJson<T>(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number,
  trace?: LlmTraceContext
): Promise<{ data: T | null; transientError: boolean }> {
  const requestUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const gen: GenerationRecord = {
    provider: "gemini",
    model,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    requestUrl,
    systemPrompt,
    userPrompt,
    temperature: 0.2,
    startedAt: Date.now(),
  };

  try {
    const generationConfig = buildGeminiGenerationConfig(model, {
      temperature: 0.2,
    });

    const response = await fetch(requestUrl, {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig,
      }),
    });

    gen.httpStatus = response.status;
    if (!response.ok) {
      recordGeneration(trace, gen);
      return {
        data: null,
        transientError: response.status >= 500 || response.status === 429,
      };
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
      };
    };

    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    gen.outputText = text;
    gen.inputTokens = payload.usageMetadata?.promptTokenCount;
    gen.outputTokens = payload.usageMetadata?.candidatesTokenCount;
    recordGeneration(trace, gen);
    if (!text) return { data: null, transientError: false };
    return { data: parseJsonPayload<T>(text), transientError: false };
  } catch (error) {
    gen.error = error;
    recordGeneration(trace, gen);
    throw error;
  }
}

async function callGeminiJson<T>(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number,
  trace: LlmTraceContext | undefined,
  tier: LlmTier
): Promise<T | null> {
  const models = resolveGeminiModelChain(tier);
  const startedAt = Date.now();

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    const remainingMs = timeoutMs - (Date.now() - startedAt);
    if (remainingMs < 1_500) break;

    const perAttemptBudget =
      i === 0 && models.length > 1 && remainingMs >= 8_000
        ? Math.min(4_500, remainingMs - 5_000)
        : remainingMs;

    try {
      const first = await attemptGeminiJson<T>(
        apiKey,
        model,
        systemPrompt,
        userPrompt,
        perAttemptBudget,
        trace
      );
      if (first.data !== null) return first.data;

      const afterFirstMs = timeoutMs - (Date.now() - startedAt);
      if (first.transientError && i === models.length - 1 && afterFirstMs >= 2_500) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        const retry = await attemptGeminiJson<T>(
          apiKey,
          model,
          systemPrompt,
          userPrompt,
          afterFirstMs - 150,
          trace
        );
        if (retry.data !== null) return retry.data;
      }
    } catch {
      // Try next Gemini model in chain
    }
  }

  return null;
}

async function attemptOpenAiJson<T>(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number,
  trace: LlmTraceContext | undefined,
  includeTemperature?: boolean
): Promise<{ data: T | null; httpStatus: number }> {
  const requestUrl = "https://api.openai.com/v1/chat/completions";
  const gen: GenerationRecord = {
    provider: "openai",
    model,
    baseUrl: "https://api.openai.com/v1",
    requestUrl,
    systemPrompt,
    userPrompt,
    temperature: includeTemperature ? 0.2 : 1,
    startedAt: Date.now(),
  };

  try {
    const response = await fetch(requestUrl, {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(
        buildOpenAiChatBody(model, systemPrompt, userPrompt, {
          includeTemperature,
          temperature: 0.2,
          maxCompletionTokens: 1600,
        })
      ),
    });

    gen.httpStatus = response.status;
    if (!response.ok) {
      recordGeneration(trace, gen);
      return { data: null, httpStatus: response.status };
    }

    const payload = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string;
        };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
      };
    };

    const text = payload.choices?.[0]?.message?.content;
    gen.outputText = text;
    gen.inputTokens = payload.usage?.prompt_tokens;
    gen.outputTokens = payload.usage?.completion_tokens;
    recordGeneration(trace, gen);
    if (!text) return { data: null, httpStatus: response.status };
    return { data: parseJsonPayload<T>(text), httpStatus: response.status };
  } catch (error) {
    gen.error = error;
    recordGeneration(trace, gen);
    return { data: null, httpStatus: 0 };
  }
}

async function callOpenAiJson<T>(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number,
  trace: LlmTraceContext | undefined,
  tier: LlmTier
): Promise<T | null> {
  const models = resolveOpenAiModelChain(tier);
  const startedAt = Date.now();

  for (const model of models) {
    const remainingMs = timeoutMs - (Date.now() - startedAt);
    if (remainingMs < 1_500) break;

    const first = await attemptOpenAiJson<T>(
      apiKey,
      model,
      systemPrompt,
      userPrompt,
      remainingMs,
      trace
    );
    if (first.data !== null) return first.data;

    // Retry cleanly once without temperature if a model rejected optional parameters
    const afterFirstMs = timeoutMs - (Date.now() - startedAt);
    if (first.httpStatus === 400 && afterFirstMs >= 1_500) {
      const retry = await attemptOpenAiJson<T>(
        apiKey,
        model,
        systemPrompt,
        userPrompt,
        afterFirstMs,
        trace,
        false
      );
      if (retry.data !== null) return retry.data;
    }
  }

  return null;
}

export async function callStructuredJson<T>(
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 10_000,
  trace?: LlmTraceContext,
  options?: { tier?: LlmTier }
): Promise<{ data: T; provider: LlmProvider } | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const tier: LlmTier = options?.tier ?? "fast";
  const geminiModels = resolveGeminiModelChain(tier);
  const geminiCap =
    tier === "reply" ? 10_500 : geminiModels.length > 1 ? 9_500 : 6_500;

  if (geminiKey) {
    try {
      const data = await callGeminiJson<T>(
        geminiKey,
        systemPrompt,
        userPrompt,
        Math.min(timeoutMs, geminiCap),
        trace,
        tier
      );
      if (data !== null) {
        return { data, provider: "gemini" };
      }
    } catch {
      // Fall through to OpenAI if available
    }
  }

  if (openaiKey) {
    try {
      const data = await callOpenAiJson<T>(
        openaiKey,
        systemPrompt,
        userPrompt,
        Math.min(timeoutMs, 9_500),
        trace,
        tier
      );
      if (data !== null) {
        return { data, provider: "openai" };
      }
    } catch {
      return null;
    }
  }

  return null;
}
