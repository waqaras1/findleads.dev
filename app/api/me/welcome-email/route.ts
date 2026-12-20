import { NextResponse } from "next/server";
import { createServerSupabaseClient, createServiceRoleClient } from "@/lib/supabase/server";
import { getFirstName } from "@/lib/radar/onboarding";
import { sendWelcomeEmail } from "@/lib/radar/email";

export const dynamic = "force-dynamic";

const WELCOME_EMAIL_WINDOW_MS = 48 * 60 * 60 * 1000;

export async function POST() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Authentication is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return NextResponse.json(
      { error: "Sign in required." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  if (metadata.welcome_email_sent === true) {
    return NextResponse.json(
      { sent: false, alreadySent: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const createdAtMs = Date.parse(user.created_at ?? "");
  if (
    !Number.isFinite(createdAtMs) ||
    Date.now() - createdAtMs > WELCOME_EMAIL_WINDOW_MS
  ) {
    return NextResponse.json(
      { sent: false, skipped: true, reason: "account_too_old" },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const recipient = (user.email ?? "").trim();
  if (!recipient) {
    return NextResponse.json(
      { sent: false, skipped: true, reason: "no_email" },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://findleads.dev";
  const displayName =
    typeof metadata.full_name === "string" && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : typeof metadata.name === "string" && metadata.name.trim()
        ? metadata.name.trim()
        : null;
  const firstName = getFirstName(displayName, recipient);

  const result = await sendWelcomeEmail({
    to: recipient,
    userId: user.id,
    appUrl,
    firstName,
  });

  if (result.ok) {
    const admin = createServiceRoleClient();
    if (admin) {
      try {
        await admin.auth.admin.updateUserById(user.id, {
          user_metadata: { ...metadata, welcome_email_sent: true },
        });
      } catch {
        // Fail-safe: email was already accepted by the provider
      }
    }
    return NextResponse.json(
      { sent: true, id: result.id ?? null },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      sent: false,
      skipped: Boolean(result.skipped),
      error: result.error ?? "Unable to send welcome email right now.",
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
