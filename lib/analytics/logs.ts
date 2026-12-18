import { SeverityNumber, type Logger } from "@opentelemetry/api-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  BatchLogRecordProcessor,
  LoggerProvider,
} from "@opentelemetry/sdk-logs";

// PostHog Logs (OTLP). Only lines emitted through postHogLog() below are
// exported; the app's existing console/other logging is not routed here. To
// export more, call postHogLog() from that code path.
//
// The provider is created lazily on first use and batches in the background,
// so it never delays boot or the request that emitted the line. Server-only:
// import this from route handlers / server code, never from client components.

let provider: LoggerProvider | null | undefined;
let logger: Logger | null = null;

function getLogger(): Logger | null {
  if (provider !== undefined) return logger;
  const token = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!token) {
    provider = null;
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "NEXT_PUBLIC_POSTHOG_KEY variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_KEY is configured"
      );
    }
    return null;
  }
  const host = (
    process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com"
  ).replace(/\/+$/, "");
  provider = new LoggerProvider({
    resource: resourceFromAttributes({ "service.name": "findleads" }),
    processors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: `${host}/i/v1/logs`,
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          timeoutMillis: 3000,
        }),
      }),
    ],
  });
  // Dedicated logger from this provider (not the global logs API).
  logger = provider.getLogger("findleads-posthog-logs");
  return logger;
}

type LogLevel = "info" | "warn" | "error";

const SEVERITY: Record<LogLevel, SeverityNumber> = {
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};

export function postHogLog(
  level: LogLevel,
  body: string,
  attributes?: Record<string, string | number | boolean>
): void {
  try {
    getLogger()?.emit({
      body,
      severityNumber: SEVERITY[level],
      severityText: level.toUpperCase(),
      attributes,
    });
  } catch {
    // Logging must never break the request.
  }
}

// Route handlers finish before the batch timer fires; call this after the
// response (e.g. inside next/server `after()`) to deliver pending lines.
export async function flushPostHogLogs(): Promise<void> {
  try {
    await provider?.forceFlush();
  } catch {
    // Delivery failures are ignored.
  }
}
