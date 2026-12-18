import { PostHog } from "posthog-node";

// Server-side capture for route handlers. Route handlers are short-lived, so
// every capture is sent immediately and awaited with a short timeout. Missing
// configuration or a PostHog outage must never fail the caller's own work.

// AI Observability: a long-lived client for $ai_generation events. Events are
// queued and flushed in the background, so a slow or unreachable PostHog never
// delays or fails the LLM call that was just made. Deliberately has no
// enableExceptionAutocapture (error tracking owns that).
let aiClient: PostHog | null | undefined;
let warnedMissingToken = false;

function getAiClient(): PostHog | null {
  if (aiClient !== undefined) return aiClient;
  const token = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!token) {
    if (process.env.NODE_ENV !== "production" && !warnedMissingToken) {
      warnedMissingToken = true;
      console.warn(
        "NEXT_PUBLIC_POSTHOG_KEY variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_KEY is configured"
      );
    }
    return null;
  }
  aiClient = new PostHog(token, {
    host:
      process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() ||
      "https://us.i.posthog.com",
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
    // Prompt and completion content is captured. Set to true to enable privacy
    // mode; captureAiGeneration then omits $ai_input / $ai_output_choices.
    // https://posthog.com/docs/ai-observability/privacy-mode
    privacyMode: false,
  });
  return aiClient;
}

export function captureAiGeneration(
  distinctId: string | undefined,
  traceId: string,
  properties: Record<string, unknown>
): void {
  try {
    const client = getAiClient();
    if (!client) return;
    const { $ai_input, $ai_output_choices, ...rest } = properties;
    client.captureAi({
      distinctId: distinctId || traceId,
      event: "$ai_generation",
      properties: {
        ...rest,
        ...(client.privacyMode ? {} : { $ai_input, $ai_output_choices }),
        $ai_trace_id: traceId,
        // Anonymous callers get no person profile.
        ...(distinctId ? {} : { $process_person_profile: false }),
      },
    });
    void client.flush().catch(() => {});
  } catch {
    // Analytics must never break the LLM call.
  }
}

export async function captureServerEvent(
  distinctId: string,
  event: string,
  properties?: Record<string, string | number | boolean | null | undefined>
): Promise<void> {
  const token = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!token) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "NEXT_PUBLIC_POSTHOG_KEY variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_KEY is configured"
      );
    }
    return;
  }
  if (!distinctId) return;

  const client = new PostHog(token, {
    host:
      process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() ||
      "https://us.i.posthog.com",
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
    enableExceptionAutocapture: true,
  });

  try {
    client.capture({ distinctId, event, properties });
    await client.shutdown();
  } catch {
    // Analytics must never break the request.
  }
}
