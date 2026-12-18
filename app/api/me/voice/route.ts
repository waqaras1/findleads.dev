import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { isEmptyBrandVoice, sanitizeBrandVoice } from "@/lib/radar/brand-voice";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  let body: { brandVoice?: unknown };
  try {
    body = (await request.json()) as { brandVoice?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required to save brand voice." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!ctx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to save your brand voice.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  const sanitized = sanitizeBrandVoice(body.brandVoice ?? body);

  const client =
    createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!client) {
    return NextResponse.json(
      { error: "Supabase is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { error } = await client
    .from("profiles")
    .update({
      brand_voice: sanitized,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ctx.user.id);

  if (error) {
    return NextResponse.json(
      {
        error: error.message.includes("brand_voice")
          ? "Database migration pending for brand voice."
          : "Unable to save brand voice.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      brandVoice: isEmptyBrandVoice(sanitized) ? null : sanitized,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
