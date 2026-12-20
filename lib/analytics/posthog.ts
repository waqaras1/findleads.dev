"use client";

import posthog from "posthog-js";

export type FunnelEvent =
  | "scan_started"
  | "leads_loaded"
  | "paywall_viewed"
  | "checkout_started"
  | "upgraded"
  | "reply_copied"
  | "report_shared"
  | "user_signed_up"
  | "user_signed_in"
  | "user_signed_out"
  | "onboarding_viewed"
  | "onboarding_step_completed"
  | "onboarding_skipped"
  | "onboarding_completed";

let initialized = false;

export function initPostHog(): void {
  if (typeof window === "undefined" || initialized) return;

  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!key) return;

  const host =
    process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com";

  posthog.init(key, {
    api_host: host,
    person_profiles: "identified_only",
    capture_pageview: true,
    autocapture: true,
    capture_exceptions: true,
    disable_scroll_properties: true,
  });

  initialized = true;
}

export function trackEvent(
  event: FunnelEvent,
  props?: Record<string, string | number | boolean | null | undefined>
): void {
  if (typeof window === "undefined" || !initialized) return;
  posthog.capture(event, props);
}

export function identifyUser(
  userId: string,
  props?: { plan?: "free" | "pro"; email?: string }
): void {
  if (typeof window === "undefined" || !initialized || !userId) return;
  posthog.identify(userId, props);
}

export function resetAnalyticsUser(): void {
  if (typeof window === "undefined" || !initialized) return;
  posthog.reset();
}
