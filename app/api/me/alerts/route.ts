import { NextResponse } from "next/server";
import { type AlertFrequency, getCurrentUserContext } from "@/lib/auth/plan";
import { isPlatform, type Platform } from "@/lib/radar/types";
import { parseAllowedWebhookUrl } from "@/lib/radar/webhook";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function isValidFrequency(value: unknown): value is AlertFrequency {
  return value === "instant" || value === "daily" || value === "off";
}

function isValidPlatform(value: unknown): value is Platform {
  return isPlatform(value);
}

export async function PATCH(request: Request) {
  let body: {
    alertFrequency?: unknown;
    alertPlatforms?: unknown;
    alertWebhookUrl?: unknown;
    emailDigestEnabled?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required to update alert preferences." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!ctx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to customize live buyer alerts.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  const nextFrequency =
    body.alertFrequency !== undefined
      ? isValidFrequency(body.alertFrequency)
        ? body.alertFrequency
        : null
      : ctx.alertFrequency;

  if (!nextFrequency) {
    return NextResponse.json(
      { error: "Invalid alertFrequency value." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let nextPlatforms = ctx.alertPlatforms;
  if (body.alertPlatforms !== undefined) {
    if (!Array.isArray(body.alertPlatforms)) {
      return NextResponse.json(
        { error: "alertPlatforms must be an array of platform IDs." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    const valid = Array.from(new Set(body.alertPlatforms.filter(isValidPlatform)));
    if (valid.length === 0) {
      return NextResponse.json(
        { error: "Select at least one platform for alerts." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    nextPlatforms = valid;
  }

  let nextWebhookUrl = ctx.alertWebhookUrl;
  if (body.alertWebhookUrl !== undefined) {
    if (
      body.alertWebhookUrl === null ||
      (typeof body.alertWebhookUrl === "string" && !body.alertWebhookUrl.trim())
    ) {
      nextWebhookUrl = null;
    } else if (typeof body.alertWebhookUrl === "string") {
      const checked = parseAllowedWebhookUrl(body.alertWebhookUrl);
      if (!checked.ok) {
        return NextResponse.json(
          { error: checked.error },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }
      nextWebhookUrl = checked.url;
    } else {
      return NextResponse.json(
        { error: "alertWebhookUrl must be a string or null." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  const nextEmailDigestEnabled =
    typeof body.emailDigestEnabled === "boolean"
      ? body.emailDigestEnabled
      : ctx.emailDigestEnabled;

  const client = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!client) {
    return NextResponse.json(
      { error: "Supabase is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const baseUpdates: Record<string, unknown> = {
    alert_frequency: nextFrequency,
    alert_platforms: nextPlatforms,
    alert_webhook_url: nextWebhookUrl,
    email_digest_enabled: nextEmailDigestEnabled,
    updated_at: new Date().toISOString(),
  };

  let { error } = await client
    .from("profiles")
    .update(baseUpdates)
    .eq("id", ctx.user.id);

  if (error && error.message.includes("email_digest_enabled")) {
    const fallbackUpdates = { ...baseUpdates };
    delete fallbackUpdates.email_digest_enabled;
    const retryRes = await client
      .from("profiles")
      .update(fallbackUpdates)
      .eq("id", ctx.user.id);
    error = retryRes.error;
  }

  if (error) {
    return NextResponse.json(
      { error: "Unable to save alert preferences." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      alertFrequency: nextFrequency,
      alertPlatforms: nextPlatforms,
      alertWebhookUrl: nextWebhookUrl,
      emailDigestEnabled: nextEmailDigestEnabled,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
