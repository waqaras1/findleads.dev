import { captureAiGeneration } from "../analytics/server.ts";

export type LlmProvider = "gemini" | "openai";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

function resolveGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (!configured) return DEFAULT_GEMINI_MODEL;
  return configured.replace(/^models\//, "") || DEFAULT_GEMINI_MODEL;
}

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
    const generationConfig: Record<string, unknown> = {
      responseMimeType: "application/json",
      temperature: 0.2,
    };
    if (/gemini-3/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
    }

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
  trace?: LlmTraceContext
): Promise<T | null> {
  const model = resolveGeminiModel();
  const startedAt = Date.now();
  const first = await attemptGeminiJson<T>(
    apiKey,
    model,
    systemPrompt,
    userPrompt,
    timeoutMs,
    trace
  );
  if (first.data !== null) return first.data;

  const remainingMs = timeoutMs - (Date.now() - startedAt);
  if (first.transientError && remainingMs >= 2_500) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const retry = await attemptGeminiJson<T>(
      apiKey,
      model,
      systemPrompt,
      userPrompt,
      remainingMs - 150,
      trace
    );
    return retry.data;
  }

  return null;
}

async function callOpenAiJson<T>(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number,
  trace?: LlmTraceContext
): Promise<T | null> {
  const requestUrl = "https://api.openai.com/v1/chat/completions";
  const gen: GenerationRecord = {
    provider: "openai",
    model: "gpt-4o-mini",
    baseUrl: "https://api.openai.com/v1",
    requestUrl,
    systemPrompt,
    userPrompt,
    temperature: 0.2,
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
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    gen.httpStatus = response.status;
    if (!response.ok) {
      recordGeneration(trace, gen);
      return null;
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
    if (!text) return null;
    return parseJsonPayload<T>(text);
  } catch (error) {
    gen.error = error;
    recordGeneration(trace, gen);
    throw error;
  }
}

export async function callStructuredJson<T>(
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 10_000,
  trace?: LlmTraceContext
): Promise<{ data: T; provider: LlmProvider } | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  if (geminiKey) {
    try {
      const data = await callGeminiJson<T>(
        geminiKey,
        systemPrompt,
        userPrompt,
        Math.min(timeoutMs, 6_500),
        trace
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
        Math.min(timeoutMs, 6_500),
        trace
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
