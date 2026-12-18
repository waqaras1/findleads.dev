import type {
  Platform,
  ProductProfile,
  ScanResponse,
  ScanStreamEvent,
} from "@/lib/radar/types";

export interface StreamingScanCallbacks {
  onStage?: (stage: "reading" | "profiling" | "searching" | "scoring", message: string) => void;
  onProductUnderstood?: (
    profile: Omit<ProductProfile, "queries">,
    jinaFallback: boolean
  ) => void;
  onPlatformDone?: (platform: Platform, count: number) => void;
}

export async function runStreamingScan(
  requestBody: Record<string, unknown>,
  signal: AbortSignal,
  callbacks?: StreamingScanCallbacks
): Promise<ScanResponse> {
  const response = await fetch("/api/scan?stream=1", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson, application/json",
    },
    body: JSON.stringify(requestBody),
    signal,
  });

  if (!response.ok) {
    const errorPayload = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      errorPayload?.error ||
        "Could not complete the live buyer search. Please try again."
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return (await response.json()) as ScanResponse;
  }

  if (!response.body) {
    throw new Error("Live search stream closed unexpectedly.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResponse: ScanResponse | null = null;

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line) return;

    let event: ScanStreamEvent;
    try {
      event = JSON.parse(line) as ScanStreamEvent;
    } catch {
      return;
    }

    switch (event.type) {
      case "stage":
        callbacks?.onStage?.(event.stage, event.message);
        break;
      case "product_understood":
        callbacks?.onProductUnderstood?.(event.profile, event.jinaFallback);
        break;
      case "platform_done":
        callbacks?.onPlatformDone?.(event.platform, event.count);
        break;
      case "complete":
        finalResponse = event.data;
        break;
      case "error":
        throw new Error(event.error || "Unable to complete live scan.");
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newlineIdx = buffer.indexOf("\n");
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx);
      buffer = buffer.slice(newlineIdx + 1);
      processLine(line);
      newlineIdx = buffer.indexOf("\n");
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    processLine(buffer);
  }

  if (!finalResponse) {
    throw new Error("Live search ended before results arrived.");
  }

  return finalResponse;
}
