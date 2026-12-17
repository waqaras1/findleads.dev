export type LlmProvider = "gemini" | "openai";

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

async function callGeminiJson<T>(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number
): Promise<T | null> {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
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
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      }),
    }
  );

  if (!response.ok) return null;

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return null;
  return parseJsonPayload<T>(text);
}

async function callOpenAiJson<T>(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number
): Promise<T | null> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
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

  if (!response.ok) return null;

  const payload = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: string;
      };
    }>;
  };

  const text = payload.choices?.[0]?.message?.content;
  if (!text) return null;
  return parseJsonPayload<T>(text);
}

export async function callStructuredJson<T>(
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 12_000
): Promise<{ data: T; provider: LlmProvider } | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  if (geminiKey) {
    try {
      const data = await callGeminiJson<T>(
        geminiKey,
        systemPrompt,
        userPrompt,
        timeoutMs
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
        timeoutMs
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
