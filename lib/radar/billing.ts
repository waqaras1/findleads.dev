import type { PipelineStatus } from "./types.ts";

export function mapSubscriptionStatusToPlan(
  status: string | null | undefined
): "pro" | "free" {
  if (status === "active" || status === "trialing") {
    return "pro";
  }
  return "free";
}

export function isValidPipelineStatus(value: unknown): value is PipelineStatus {
  return value === "new" || value === "replied" || value === "won";
}
